import { describe, expect, it } from 'vitest';
import { buildFactFamilies, makeQuestion } from '../src/domain/facts';
import { hintFor } from '../src/domain/hints';

describe('hintFor', () => {
  it('never contains the answer as a standalone number, for any fact', () => {
    const families = buildFactFamilies([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    for (const family of families) {
      for (const operation of ['multiply', 'divide'] as const) {
        for (const roll of [0.1, 0.9]) {
          const question = makeQuestion(family, operation, () => roll);
          const hint = hintFor(question);
          const standalone = new RegExp(`(?<!\\d)${question.answer}(?!\\d)`);
          expect(
            standalone.test(hint.strategy),
            `${question.prompt} hint "${hint.strategy}" leaks answer ${question.answer}`,
          ).toBe(false);
          expect(hint.strategy.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('gives a known-fact bridge for harder facts', () => {
    const family = buildFactFamilies([7, 8]).find((f) => f.id === '7x8')!;
    const hint = hintFor(makeQuestion(family, 'multiply', () => 0.1));
    expect(hint.strategy).toContain('48'); // 6 × 8, plus one more group of 8
    expect(hint.visual).toBeDefined();
  });

  it('frames division as the inverse multiplication', () => {
    const family = buildFactFamilies([7, 8]).find((f) => f.id === '7x8')!;
    const question = makeQuestion(family, 'divide', () => 0.1);
    const hint = hintFor(question);
    expect(hint.strategy).toContain('× ?');
  });
});
