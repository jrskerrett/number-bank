import { buildFactFamilies, maxAnswerDigits } from './facts';
import { createScheduler, nextQuestion, recordResult } from './scheduler';
import type {
  FactFamily,
  MissedFact,
  Question,
  Rng,
  Session,
  SessionConfig,
  SessionSummary,
  SlowFact,
} from './types';

function cloneSession(session: Session): Session {
  return structuredClone(session);
}

export function currentQuestion(session: Session): Question | null {
  return session.questions[session.currentIndex] ?? null;
}

/**
 * Creates a session and serves the first question.
 * `focusFamilyIds` (retry-missed) restricts practice to those fact families
 * and serves each of them first.
 */
export function createSession(
  config: SessionConfig,
  rng: Rng = Math.random,
  focusFamilyIds: string[] = [],
  now: number = Date.now(),
): Session {
  let families: FactFamily[] = buildFactFamilies(config.tables);
  if (focusFamilyIds.length > 0) {
    const focus = new Set(focusFamilyIds);
    const focused = families.filter((f) => focus.has(f.id));
    if (focused.length > 0) families = focused;
  }
  const scheduler = createScheduler(families, config, focusFamilyIds);
  const session: Session = {
    config,
    scheduler,
    questions: [],
    currentIndex: 0,
    placedDigits: [],
    carryDigits: Array.from({ length: maxAnswerDigits(config) }, () => null),
    state: 'playing',
    startedAt: now,
    questionStartedAt: now,
  };
  const first = nextQuestion(session.scheduler, session.questions, rng);
  if (first === null) {
    session.state = 'complete';
  } else {
    session.questions.push(first);
  }
  return session;
}

/**
 * Entry direction (FR-016): double-digit multiplication (either operand
 * 10-12) is built ones-first for carry-over; single-digit multiplication and
 * division are built highest-place-first.
 */
export function entryDirection(question: Question | null): 'right-to-left' | 'left-to-right' {
  if (question?.operation === 'multiply' && (question.x >= 10 || question.y >= 10)) {
    return 'right-to-left';
  }
  return 'left-to-right';
}

export function placeDigit(session: Session, digit: number): Session {
  if (session.state !== 'playing') return session;
  if (digit < 0 || digit > 9) return session;
  const question = currentQuestion(session);
  const cap =
    entryDirection(question) === 'left-to-right' && question !== null
      ? String(question.answer).length
      : maxAnswerDigits(session.config);
  if (session.placedDigits.length >= cap) return session;
  const next = cloneSession(session);
  // Computation order (FR-016): double-digit multiplication is built
  // ones-first, so each new digit goes to the left; everything else appends.
  // placedDigits always stays in reading order.
  if (entryDirection(currentQuestion(next)) === 'right-to-left') {
    next.placedDigits.unshift(digit);
  } else {
    next.placedDigits.push(digit);
  }
  return next;
}

export function removeDigit(session: Session, index: number): Session {
  if (session.state !== 'playing') return session;
  if (index < 0 || index >= session.placedDigits.length) return session;
  const next = cloneSession(session);
  next.placedDigits.splice(index, 1);
  return next;
}

export function backspace(session: Session): Session {
  if (session.placedDigits.length === 0) return session;
  // Remove the most recently placed digit: leftmost for double-digit
  // multiplication (placed last, at the highest place), rightmost otherwise.
  const index =
    entryDirection(currentQuestion(session)) === 'right-to-left'
      ? 0
      : session.placedDigits.length - 1;
  return removeDigit(session, index);
}

export function clearDigits(session: Session): Session {
  if (session.state !== 'playing') return session;
  if (session.placedDigits.length === 0 && !(session.carryDigits ?? []).some((d) => d !== null)) {
    return session;
  }
  const next = cloneSession(session);
  next.placedDigits = [];
  next.carryDigits = (next.carryDigits ?? []).map(() => null);
  return next;
}

/** Carry boxes exist only for double-digit multiplication (FR-017). */
export function hasCarryBoxes(session: Session): boolean {
  return entryDirection(currentQuestion(session)) === 'right-to-left';
}

export function placeCarry(session: Session, slotIndex: number, digit: number): Session {
  if (session.state !== 'playing' || !hasCarryBoxes(session)) return session;
  if (digit < 0 || digit > 9) return session;
  const slots = maxAnswerDigits(session.config);
  // No carry box above the ones column (last slot).
  if (slotIndex < 0 || slotIndex >= slots - 1) return session;
  const next = cloneSession(session);
  next.carryDigits = Array.from({ length: slots }, (_, i) => next.carryDigits?.[i] ?? null);
  next.carryDigits[slotIndex] = digit;
  return next;
}

export function clearCarry(session: Session, slotIndex: number): Session {
  if (session.state !== 'playing' || session.carryDigits?.[slotIndex] == null) return session;
  const next = cloneSession(session);
  next.carryDigits[slotIndex] = null;
  return next;
}

export function markHintUsed(session: Session): Session {
  const question = currentQuestion(session);
  if (session.state !== 'playing' || question === null || question.hintUsed) return session;
  const next = cloneSession(session);
  currentQuestion(next)!.hintUsed = true;
  return next;
}

export type SubmitOutcome = 'correct' | 'retry' | 'revealed' | 'empty';

export function submit(
  session: Session,
  now: number = Date.now(),
): { session: Session; outcome: SubmitOutcome } {
  const question = currentQuestion(session);
  if (session.state !== 'playing' || question === null || session.placedDigits.length === 0) {
    return { session, outcome: 'empty' };
  }
  const next = cloneSession(session);
  const current = currentQuestion(next)!;
  const submittedAnswer = Number(next.placedDigits.join('')); // leading zeros ignored
  const correct = submittedAnswer === current.answer;
  current.attempts.push({
    submittedAnswer,
    correct,
    responseMs: Math.max(0, now - next.questionStartedAt),
    hintUsedBefore: current.hintUsed,
  });

  if (correct) {
    current.status = current.hintUsed ? 'assisted' : 'correct';
    next.state = 'feedback';
    recordResult(next.scheduler, current);
    return { session: next, outcome: 'correct' };
  }

  const misses = current.attempts.filter((a) => !a.correct).length;
  if (misses >= 2) {
    current.status = 'revealed';
    current.hintUsed = true;
    next.state = 'feedback';
    recordResult(next.scheduler, current);
    return { session: next, outcome: 'revealed' };
  }

  // First miss: gentle retry. Keep placed digits so he can edit them, and
  // restart the response clock for the next attempt.
  next.questionStartedAt = now;
  return { session: next, outcome: 'retry' };
}

/** Moves from feedback to the next question, or completes the session. */
export function advance(
  session: Session,
  rng: Rng = Math.random,
  now: number = Date.now(),
): Session {
  if (session.state !== 'feedback') return session;
  const next = cloneSession(session);
  next.placedDigits = [];
  next.carryDigits = (next.carryDigits ?? []).map(() => null);
  const upcoming = nextQuestion(next.scheduler, next.questions, rng);
  if (upcoming === null) {
    next.currentIndex = next.questions.length;
    next.state = 'complete';
  } else {
    next.questions.push(upcoming);
    next.currentIndex = next.questions.length - 1;
    next.state = 'playing';
    next.questionStartedAt = now;
  }
  return next;
}

export function endEarly(session: Session): Session {
  if (session.state === 'complete') return session;
  const next = cloneSession(session);
  // A question still being answered does not count in the summary.
  const current = currentQuestion(next);
  if (current !== null && current.status === 'pending') {
    next.questions.splice(next.currentIndex, 1);
  }
  next.currentIndex = next.questions.length;
  next.placedDigits = [];
  next.carryDigits = (next.carryDigits ?? []).map(() => null);
  next.state = 'complete';
  return next;
}

export function summarize(session: Session): SessionSummary {
  const completed = session.questions.filter((q) => q.status !== 'pending');
  const correctCount = completed.filter(
    (q) => q.status === 'correct' || q.status === 'assisted',
  ).length;
  const assistedCount = completed.filter((q) => q.status === 'assisted').length;

  const missedByFamily = new Map<string, MissedFact>();
  for (const question of completed) {
    const hadMiss = question.attempts.some((a) => !a.correct) || question.status === 'revealed';
    if (hadMiss && !missedByFamily.has(question.factFamilyId)) {
      missedByFamily.set(question.factFamilyId, {
        factFamilyId: question.factFamilyId,
        label: question.prompt.replace(' = ?', ''),
        correctAnswer: question.answer,
      });
    }
  }

  const responseByFamily = new Map<string, { total: number; count: number; label: string }>();
  for (const question of completed) {
    const entry = responseByFamily.get(question.factFamilyId) ?? {
      total: 0,
      count: 0,
      label: question.prompt.replace(' = ?', ''),
    };
    for (const attempt of question.attempts) {
      entry.total += attempt.responseMs;
      entry.count += 1;
    }
    responseByFamily.set(question.factFamilyId, entry);
  }
  const slowestFacts: SlowFact[] = [...responseByFamily.entries()]
    .filter(([, entry]) => entry.count > 0)
    .map(([factFamilyId, entry]) => ({
      factFamilyId,
      label: entry.label,
      averageResponseMs: Math.round(entry.total / entry.count),
    }))
    .sort((a, b) => b.averageResponseMs - a.averageResponseMs)
    .slice(0, 3);

  // Average time to solve, overall and per table (FR-018). Each attempt
  // counts toward both operand tables of its fact family.
  const familyById = new Map(session.scheduler.families.map((f) => [f.id, f]));
  const byTable = new Map<number, { total: number; count: number }>();
  let totalMs = 0;
  let attemptCount = 0;
  for (const question of completed) {
    const family = familyById.get(question.factFamilyId);
    for (const attempt of question.attempts) {
      totalMs += attempt.responseMs;
      attemptCount += 1;
      if (family !== undefined) {
        for (const table of new Set([family.a, family.b])) {
          const entry = byTable.get(table) ?? { total: 0, count: 0 };
          entry.total += attempt.responseMs;
          entry.count += 1;
          byTable.set(table, entry);
        }
      }
    }
  }
  const tableAverages = [...byTable.entries()]
    .map(([table, entry]) => ({
      table,
      attempts: entry.count,
      averageResponseMs: Math.round(entry.total / entry.count),
    }))
    .sort((a, b) => b.averageResponseMs - a.averageResponseMs);

  return {
    averageResponseMs: attemptCount === 0 ? 0 : Math.round(totalMs / attemptCount),
    tableAverages,
    totalQuestions: completed.length,
    correctCount,
    accuracy: completed.length === 0 ? 0 : correctCount / completed.length,
    missedFacts: [...missedByFamily.values()],
    slowestFacts,
    assistedCount,
  };
}
