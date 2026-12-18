import { describe, expect, it } from 'vitest';
import { buildFactFamilies } from '../src/domain/facts';
import { createScheduler, nextQuestion, recordResult, tableFactor } from '../src/domain/scheduler';
import type { Question, SessionConfig } from '../src/domain/types';
import { DEFAULT_CONFIG } from '../src/domain/types';

/** Deterministic RNG for tests. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

function terminal(question: Question, overrides: Partial<Question>): Question {
  return { ...question, ...overrides };
}

describe('scheduler', () => {
  it('serves exactly the configured session length, then null', () => {
    const config: SessionConfig = { ...DEFAULT_CONFIG, length: 10 };
    const scheduler = createScheduler(buildFactFamilies(config.tables), config);
    const rng = seeded(42);
    const served: Question[] = [];
    let q = nextQuestion(scheduler, served, rng);
    while (q !== null) {
      served.push(q);
      q = nextQuestion(scheduler, served, rng);
    }
    expect(served).toHaveLength(10);
  });

  it('never repeats the identical prompt back-to-back', () => {
    const config: SessionConfig = { ...DEFAULT_CONFIG, length: 20, tables: [6, 7] };
    const scheduler = createScheduler(buildFactFamilies(config.tables), config);
    const rng = seeded(7);
    const prompts: string[] = [];
    let q = nextQuestion(scheduler, [], rng);
    while (q !== null) {
      prompts.push(q.prompt);
      q = nextQuestion(scheduler, [], rng);
    }
    for (let i = 1; i < prompts.length; i++) {
      expect(prompts[i]).not.toBe(prompts[i - 1]);
    }
  });

  it('only serves configured tables and operations', () => {
    const config: SessionConfig = {
      operation: 'divide',
      tables: [3, 4],
      length: 15,
      soundOn: true,
    };
    const scheduler = createScheduler(buildFactFamilies(config.tables), config);
    const rng = seeded(3);
    let q = nextQuestion(scheduler, [], rng);
    while (q !== null) {
      expect(q.operation).toBe('divide');
      expect([3, 4]).toContain(q.y);
      expect([3, 4]).toContain(q.answer);
      q = nextQuestion(scheduler, [], rng);
    }
  });

  it('re-queues a missed fact later in the session with an intervening question', () => {
    const config: SessionConfig = { ...DEFAULT_CONFIG, length: 10, operation: 'multiply' };
    const scheduler = createScheduler(buildFactFamilies(config.tables), config);
    const rng = seeded(11);
    const first = nextQuestion(scheduler, [], rng)!;
    recordResult(
      scheduler,
      terminal(first, {
        status: 'revealed',
        hintUsed: true,
        attempts: [
          { submittedAnswer: 1, correct: false, responseMs: 3000, hintUsedBefore: false },
          { submittedAnswer: 2, correct: false, responseMs: 3000, hintUsedBefore: false },
        ],
      }),
    );
    const rest: Question[] = [];
    let q = nextQuestion(scheduler, [], rng);
    while (q !== null) {
      rest.push(q);
      q = nextQuestion(scheduler, [], rng);
    }
    const requeueIndex = rest.findIndex((item) => item.factFamilyId === first.factFamilyId);
    expect(requeueIndex).toBeGreaterThanOrEqual(1); // at least one intervening question
  });

  it('raises weight after misses and lowers it after fast correct answers', () => {
    const config: SessionConfig = { ...DEFAULT_CONFIG, length: 15 };
    const scheduler = createScheduler(buildFactFamilies(config.tables), config);
    const rng = seeded(5);
    const q1 = nextQuestion(scheduler, [], rng)!;
    const before = scheduler.stats[q1.factFamilyId]!.weight;
    recordResult(
      scheduler,
      terminal(q1, {
        status: 'correct',
        attempts: [
          { submittedAnswer: 0, correct: false, responseMs: 2000, hintUsedBefore: false },
          { submittedAnswer: q1.answer, correct: true, responseMs: 2000, hintUsedBefore: false },
        ],
      }),
    );
    expect(scheduler.stats[q1.factFamilyId]!.weight).toBeGreaterThan(before);

    const q2 = nextQuestion(scheduler, [], rng)!;
    const before2 = scheduler.stats[q2.factFamilyId]!.weight;
    recordResult(
      scheduler,
      terminal(q2, {
        status: 'correct',
        attempts: [
          { submittedAnswer: q2.answer, correct: true, responseMs: 1000, hintUsedBefore: false },
        ],
      }),
    );
    expect(scheduler.stats[q2.factFamilyId]!.weight).toBeLessThan(before2);
  });

  it('serves the initial queue first (retry-missed)', () => {
    const config: SessionConfig = { ...DEFAULT_CONFIG, length: 2 };
    const scheduler = createScheduler(buildFactFamilies(config.tables), config, ['7x8', '6x9']);
    const rng = seeded(9);
    expect(nextQuestion(scheduler, [], rng)?.factFamilyId).toBe('7x8');
    expect(nextQuestion(scheduler, [], rng)?.factFamilyId).toBe('6x9');
    expect(nextQuestion(scheduler, [], rng)).toBeNull();
  });

  it('boosts slow tables relative to session median (FR-019)', () => {
    const config: SessionConfig = { ...DEFAULT_CONFIG, length: 20, tables: [5, 7] };
    const families = buildFactFamilies(config.tables);
    const scheduler = createScheduler(families, config);
    const slow7 = families.find((f) => f.a === 7 && f.b === 7)!;
    const fast5 = families.find((f) => f.a === 5 && f.b === 5)!;
    const mk = (familyId: string, ms: number): Question =>
      terminal(
        {
          factFamilyId: familyId,
          operation: 'multiply',
          x: 0,
          y: 0,
          prompt: '',
          answer: 0,
          attempts: [{ submittedAnswer: 0, correct: true, responseMs: ms, hintUsedBefore: false }],
          hintUsed: false,
          status: 'correct',
        },
        {},
      );
    recordResult(scheduler, mk(slow7.id, 12000));
    recordResult(scheduler, mk(slow7.id, 12000));
    recordResult(scheduler, mk(fast5.id, 3000));
    recordResult(scheduler, mk(fast5.id, 3000));
    expect(tableFactor(scheduler, slow7)).toBeGreaterThan(1.5);
    expect(tableFactor(scheduler, fast5)).toBeLessThan(1);
    expect(scheduler.tableStats['7']?.attempts).toBe(2);
  });
});
