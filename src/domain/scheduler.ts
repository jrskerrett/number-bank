import { canDivide, makeQuestion } from './facts';
import type {
  FactFamily,
  FactStats,
  Operation,
  Question,
  Rng,
  Scheduler,
  SessionConfig,
} from './types';

function freshStats(factFamilyId: string): FactStats {
  return {
    factFamilyId,
    seen: 0,
    correctFirstTry: 0,
    misses: 0,
    assisted: 0,
    totalResponseMs: 0,
    weight: 1,
  };
}

export function createScheduler(
  families: FactFamily[],
  config: SessionConfig,
  initialQueue: string[] = [],
): Scheduler {
  const stats: Record<string, FactStats> = {};
  for (const family of families) stats[family.id] = freshStats(family.id);
  return {
    families,
    config,
    stats,
    requeue: [],
    initialQueue: initialQueue.filter((id) => stats[id] !== undefined),
    served: 0,
    lastFamilyId: null,
    lastPrompt: null,
  };
}

function pickOperation(scheduler: Scheduler, family: FactFamily, rng: Rng): Operation {
  const mode = scheduler.config.operation;
  if (mode === 'multiply') return 'multiply';
  if (!canDivide(family)) return 'multiply';
  if (mode === 'divide') return 'divide';
  return rng() < 0.5 ? 'multiply' : 'divide';
}

function weightedPick(scheduler: Scheduler, candidates: FactFamily[], rng: Rng): FactFamily {
  const total = candidates.reduce((sum, f) => sum + (scheduler.stats[f.id]?.weight ?? 1), 0);
  let roll = rng() * total;
  for (const family of candidates) {
    roll -= scheduler.stats[family.id]?.weight ?? 1;
    if (roll <= 0) return family;
  }
  return candidates[candidates.length - 1]!;
}

/**
 * Returns the next question, or null when the configured session length has
 * been reached. Mutates the scheduler's bookkeeping (served count, queues);
 * callers that need purity clone the scheduler first (session.ts does).
 */
export function nextQuestion(
  scheduler: Scheduler,
  _history: Question[],
  rng: Rng = Math.random,
): Question | null {
  if (scheduler.served >= scheduler.config.length) return null;
  if (scheduler.families.length === 0) return null;

  const position = scheduler.served + 1; // 1-based position of the next question
  let family: FactFamily | undefined;

  // 1. Retry-missed sessions serve their queue first.
  while (scheduler.initialQueue.length > 0 && family === undefined) {
    const id = scheduler.initialQueue.shift()!;
    family = scheduler.families.find((f) => f.id === id);
  }

  // 2. Due re-queued misses (with at least one intervening question where
  //    the session length allowed it — see recordResult).
  if (family === undefined) {
    const dueIndex = scheduler.requeue.findIndex((entry) => entry.availableAt <= position);
    if (dueIndex >= 0) {
      const [entry] = scheduler.requeue.splice(dueIndex, 1);
      family = scheduler.families.find((f) => f.id === entry!.factFamilyId);
    }
  }

  // 3. Weighted sampling, avoiding an identical back-to-back repeat.
  if (family === undefined) {
    let candidates = scheduler.families;
    if (candidates.length > 1 && scheduler.lastFamilyId !== null) {
      const filtered = candidates.filter((f) => f.id !== scheduler.lastFamilyId);
      if (filtered.length > 0) candidates = filtered;
    }
    family = weightedPick(scheduler, candidates, rng);
  }

  let question = makeQuestion(family, pickOperation(scheduler, family, rng), rng);
  // Avoid the literally identical prompt twice in a row when a flip can fix it.
  if (question.prompt === scheduler.lastPrompt && family.a !== family.b) {
    question = makeQuestion(family, question.operation, () => 0.99);
    if (question.prompt === scheduler.lastPrompt) {
      question = makeQuestion(family, question.operation, () => 0.01);
    }
  }

  scheduler.served += 1;
  scheduler.lastFamilyId = family.id;
  scheduler.lastPrompt = question.prompt;
  const stats = scheduler.stats[family.id] ?? freshStats(family.id);
  stats.seen += 1;
  scheduler.stats[family.id] = stats;
  return question;
}

/** Updates weights/stats after a question reaches a terminal state. */
export function recordResult(scheduler: Scheduler, question: Question): void {
  const stats = scheduler.stats[question.factFamilyId] ?? freshStats(question.factFamilyId);
  const misses = question.attempts.filter((a) => !a.correct).length;
  const totalResponseMs = question.attempts.reduce((sum, a) => sum + a.responseMs, 0);
  const lastAttempt = question.attempts[question.attempts.length - 1];
  const firstTryCorrect =
    question.attempts.length === 1 && question.attempts[0]!.correct && !question.hintUsed;

  stats.misses += misses;
  stats.totalResponseMs += totalResponseMs;
  if (firstTryCorrect) stats.correctFirstTry += 1;
  if (question.status === 'assisted') stats.assisted += 1;

  if (question.status === 'revealed') {
    stats.weight = Math.min(8, stats.weight * 2.5);
  } else if (misses > 0) {
    stats.weight = Math.min(8, stats.weight * 1.8);
  } else if (question.hintUsed) {
    stats.weight = Math.min(8, stats.weight * 1.3);
  } else if (lastAttempt !== undefined && lastAttempt.responseMs > 10_000) {
    stats.weight = Math.min(8, stats.weight * 1.4);
  } else if (lastAttempt !== undefined && lastAttempt.responseMs < 4_000) {
    stats.weight = Math.max(0.15, stats.weight * 0.55);
  }
  scheduler.stats[question.factFamilyId] = stats;

  // Re-queue missed/revealed facts so the learner can succeed at them later
  // in the same session, unless that was the final question.
  const needsRequeue = misses > 0 || question.status === 'revealed';
  const alreadyQueued = scheduler.requeue.some((e) => e.factFamilyId === question.factFamilyId);
  if (needsRequeue && !alreadyQueued && scheduler.served < scheduler.config.length) {
    // Prefer at least one intervening question; if only one slot remains,
    // use it rather than dropping the retry.
    const availableAt = Math.min(scheduler.served + 2, scheduler.config.length);
    scheduler.requeue.push({ factFamilyId: question.factFamilyId, availableAt });
  }
}
