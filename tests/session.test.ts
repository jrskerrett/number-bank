import { describe, expect, it } from 'vitest';
import {
  advance,
  clearDigits,
  createSession,
  currentQuestion,
  endEarly,
  markHintUsed,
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
  for (const digit of String(value)) next = placeDigit(next, Number(digit));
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
    session = placeDigit(session, 0);
    for (const digit of String(answer)) session = placeDigit(session, Number(digit));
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
    let session = createSession(config, () => 0.5, [], 1000);
    session = placeDigit(session, 4);
    session = placeDigit(session, 4);
    session = placeDigit(session, 2);
    expect(session.placedDigits).toEqual([4, 4, 2]);
    session = removeDigit(session, 1);
    expect(session.placedDigits).toEqual([4, 2]);
    session = clearDigits(session);
    expect(session.placedDigits).toEqual([]);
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
