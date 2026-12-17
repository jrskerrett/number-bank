import { describe, expect, it } from 'vitest';
import {
  advance,
  backspace,
  clearDigits,
  clearCarry,
  createSession,
  currentQuestion,
  entryDirection,
  endEarly,
  hasCarryBoxes,
  markHintUsed,
  placeCarry,
  placeDigit,
  removeDigit,
  submit,
  summarize,
} from '../src/domain/session';
import type { Session, SessionConfig } from '../src/domain/types';
import { DEFAULT_CONFIG } from '../src/domain/types';

const config: SessionConfig = { ...DEFAULT_CONFIG, length: 10, operation: 'multiply' };

function placeAnswer(session: Session, value: number): Session {
  let next = clearDigits(session);
  // Computation order (FR-016): double-digit multiplication ones-first,
  // everything else highest-place-first.
  const digits = String(value).split('');
  if (entryDirection(currentQuestion(next)) === 'right-to-left') digits.reverse();
  for (const digit of digits) next = placeDigit(next, Number(digit));
  return next;
}

describe('session flow', () => {
  it('starts playing with a first question', () => {
    const session = createSession(config, () => 0.5, [], 1000);
    expect(session.state).toBe('playing');
    expect(currentQuestion(session)).not.toBeNull();
  });

  it('empty submit changes nothing and reports empty', () => {
    const session = createSession(config, () => 0.5, [], 1000);
    const { session: next, outcome } = submit(session, 2000);
    expect(outcome).toBe('empty');
    expect(next).toBe(session);
  });

  it('correct answer goes to feedback, then advances', () => {
    let session = createSession(config, () => 0.5, [], 1000);
    const answer = currentQuestion(session)!.answer;
    session = placeAnswer(session, answer);
    const result = submit(session, 3000);
    expect(result.outcome).toBe('correct');
    expect(result.session.state).toBe('feedback');
    const advanced = advance(result.session, () => 0.5, 4000);
    expect(advanced.state).toBe('playing');
    expect(advanced.currentIndex).toBe(1);
    expect(advanced.placedDigits).toEqual([]);
  });

  it('leading zeros are treated as the same number', () => {
    // Tables [2, 12] allow 3 digits; deterministic RNG serves 2 × 12 = 24.
    let session = createSession({ ...config, tables: [2, 12] }, () => 0.5, [], 1000);
    const answer = currentQuestion(session)!.answer;
    expect(answer).toBe(24);
    // Ones-first for multiplication; the leading zero is placed last.
    for (const digit of String(answer).split('').reverse()) {
      session = placeDigit(session, Number(digit));
    }
    session = placeDigit(session, 0);
    expect(submit(session, 3000).outcome).toBe('correct');
  });

  it('first miss allows retry, second miss reveals', () => {
    let session = createSession(config, () => 0.5, [], 1000);
    const answer = currentQuestion(session)!.answer;
    session = placeAnswer(session, answer + 1);
    const first = submit(session, 3000);
    expect(first.outcome).toBe('retry');
    expect(first.session.state).toBe('playing');

    session = placeAnswer(first.session, answer + 2);
    const second = submit(session, 5000);
    expect(second.outcome).toBe('revealed');
    expect(second.session.state).toBe('feedback');
    expect(currentQuestion(second.session)?.status).toBe('revealed');
  });

  it('hint-assisted correct answers are marked assisted', () => {
    let session = createSession(config, () => 0.5, [], 1000);
    session = markHintUsed(session);
    session = placeAnswer(session, currentQuestion(session)!.answer);
    const { session: done, outcome } = submit(session, 3000);
    expect(outcome).toBe('correct');
    expect(currentQuestion(done)?.status).toBe('assisted');
  });

  it('placed digits can be removed individually and cleared', () => {
    let session = createSession({ ...config, tables: [12] }, () => 0.5, [], 1000);
    // Double-digit entry is ones-first: 2 (ones), 4 (tens), 4 (hundreds).
    session = placeDigit(session, 2);
    session = placeDigit(session, 4);
    session = placeDigit(session, 4);
    expect(session.placedDigits).toEqual([4, 4, 2]);
    session = removeDigit(session, 1);
    expect(session.placedDigits).toEqual([4, 2]);
    session = clearDigits(session);
    expect(session.placedDigits).toEqual([]);
  });

  it('double-digit multiplication digits build right-to-left, backspace removes most recent', () => {
    let session = createSession({ ...config, tables: [12] }, () => 0.5, [], 1000);
    expect(entryDirection(currentQuestion(session))).toBe('right-to-left');
    session = placeDigit(session, 6); // ones
    expect(session.placedDigits).toEqual([6]);
    session = placeDigit(session, 5); // tens, lands to the left
    expect(session.placedDigits).toEqual([5, 6]);
    session = backspace(session); // removes the 5, placed most recently
    expect(session.placedDigits).toEqual([6]);
  });

  it('single-digit multiplication digits build left-to-right (9x9=81)', () => {
    let session = createSession({ ...config, tables: [9] }, () => 0.5, [], 1000);
    expect(currentQuestion(session)?.prompt).toContain('9');
    expect(entryDirection(currentQuestion(session))).toBe('left-to-right');
    session = placeDigit(session, 8); // tens first
    session = placeDigit(session, 1); // ones, lands to the right
    expect(session.placedDigits).toEqual([8, 1]);
    session = backspace(session); // removes the 1, placed most recently
    expect(session.placedDigits).toEqual([8]);
  });

  it('carry boxes: double-digit only, never ones column, ignored by submit', () => {
    let session = createSession({ ...config, tables: [12] }, () => 0.5, [], 1000);
    expect(hasCarryBoxes(session)).toBe(true);
    const slots = session.carryDigits.length;
    session = placeCarry(session, slots - 2, 3); // tens carry
    expect(session.carryDigits[slots - 2]).toBe(3);
    expect(placeCarry(session, slots - 1, 5)).toBe(session); // ones: no box
    session = placeAnswer(session, currentQuestion(session)!.answer);
    expect(submit(session).outcome).toBe('correct');
    session = clearCarry(session, slots - 2);
    expect(session.carryDigits[slots - 2]).toBeNull();

    const single = createSession({ ...config, tables: [9] }, () => 0.5, [], 1000);
    expect(hasCarryBoxes(single)).toBe(false);
    expect(placeCarry(single, 0, 3)).toBe(single);
  });

  it('division digits build left-to-right, backspace removes most recent', () => {
    let session = createSession(
      { ...config, operation: 'divide', tables: [12] },
      () => 0.5,
      [],
      1000,
    ); // 144 ÷ 12;
    expect(currentQuestion(session)?.operation).toBe('divide');
    session = placeDigit(session, 1); // tens
    session = placeDigit(session, 2); // ones, lands to the right
    expect(session.placedDigits).toEqual([1, 2]);
    session = backspace(session); // removes the 2, placed most recently
    expect(session.placedDigits).toEqual([1]);
  });

  it('placement is capped at the maximum answer digits', () => {
    let session = createSession({ ...config, tables: [2, 3] }, () => 0.5, [], 1000);
    session = placeDigit(session, 9);
    session = placeDigit(session, 9);
    expect(session.placedDigits).toHaveLength(1);
  });

  it('a full session completes after the configured length', () => {
    let session = createSession({ ...config, length: 10 }, Math.random, [], 0);
    let now = 0;
    let guard = 0;
    while (session.state !== 'complete' && guard < 100) {
      guard += 1;
      now += 1000;
      if (session.state === 'playing') {
        session = placeAnswer(session, currentQuestion(session)!.answer);
        session = submit(session, now).session;
      } else if (session.state === 'feedback') {
        session = advance(session, Math.random, now);
      }
    }
    expect(session.state).toBe('complete');
    expect(summarize(session).totalQuestions).toBe(10);
    expect(summarize(session).accuracy).toBe(1);
  });

  it('summary reflects misses, assisted, and slowest facts', () => {
    let session = createSession({ ...config, length: 10 }, () => 0.42, [], 0);
    // Q1: miss then correct.
    const q1 = currentQuestion(session)!;
    session = placeAnswer(session, q1.answer + 1);
    session = submit(session, 2000).session;
    session = placeAnswer(session, q1.answer);
    session = submit(session, 9000).session;
    session = advance(session, () => 0.42, 9000);
    // Q2: hint then correct.
    session = markHintUsed(session);
    session = placeAnswer(session, currentQuestion(session)!.answer);
    session = submit(session, 11000).session;
    session = advance(session, () => 0.42, 11000);
    // End early during Q3.
    session = endEarly(session);

    const summary = summarize(session);
    expect(summary.totalQuestions).toBe(2);
    expect(summary.correctCount).toBe(2);
    expect(summary.assistedCount).toBe(1);
    expect(summary.missedFacts).toHaveLength(1);
    expect(summary.missedFacts[0]?.correctAnswer).toBe(q1.answer);
    expect(summary.slowestFacts.length).toBeGreaterThan(0);
  });

  it('end early with nothing answered gives an empty summary', () => {
    const session = endEarly(createSession(config, () => 0.5, [], 0));
    const summary = summarize(session);
    expect(summary.totalQuestions).toBe(0);
    expect(summary.accuracy).toBe(0);
  });

  it('domain functions do not mutate the input session', () => {
    const session = createSession(config, () => 0.5, [], 1000);
    const snapshot = JSON.stringify(session);
    placeDigit(session, 5);
    submit(placeAnswer(session, currentQuestion(session)!.answer), 2000);
    expect(JSON.stringify(session)).toBe(snapshot);
  });
});
