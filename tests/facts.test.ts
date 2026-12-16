import { describe, expect, it } from 'vitest';
import { buildFactFamilies, makeQuestion, maxAnswerDigits } from '../src/domain/facts';
import { DEFAULT_CONFIG } from '../src/domain/types';

describe('buildFactFamilies', () => {
  it('builds normalized families from selected tables only', () => {
    const families = buildFactFamilies([3, 2, 2]);
    expect(families.map((f) => f.id)).toEqual(['2x2', '2x3', '3x3']);
    expect(families.find((f) => f.id === '2x3')?.product).toBe(6);
  });

  it('defaults exclude 0 and 1 tables', () => {
    const families = buildFactFamilies(DEFAULT_CONFIG.tables);
    expect(families.some((f) => f.a === 0 || f.a === 1)).toBe(false);
    expect(families.some((f) => f.id === '12x12')).toBe(true);
  });

  it('ignores out-of-range tables', () => {
    expect(buildFactFamilies([-1, 13])).toEqual([]);
  });
});

describe('makeQuestion', () => {
  it('division is always exact with the quotient as answer', () => {
    for (const family of buildFactFamilies([0, 1, 2, 3, 7, 12])) {
      for (const roll of [0.1, 0.9]) {
        const q = makeQuestion(family, 'divide', () => roll);
        if (q.operation === 'divide') {
          expect(q.y).not.toBe(0);
          expect(q.x).toBe(family.product);
          expect(q.x / q.y).toBe(q.answer);
          expect(Number.isInteger(q.answer)).toBe(true);
        } else {
          // Only 0x0 falls back to multiplication.
          expect(family.id).toBe('0x0');
        }
      }
    }
  });

  it('multiplication answer is the product in either orientation', () => {
    const family = buildFactFamilies([7, 8]).find((f) => f.id === '7x8')!;
    for (const roll of [0.1, 0.9]) {
      const q = makeQuestion(family, 'multiply', () => roll);
      expect(q.answer).toBe(56);
      expect([q.x, q.y].sort((a, b) => a - b)).toEqual([7, 8]);
    }
  });
});

describe('maxAnswerDigits', () => {
  it('allows 3 digits for 12x12 products', () => {
    expect(maxAnswerDigits(DEFAULT_CONFIG)).toBe(3);
  });
  it('division answers need at most the table size digits', () => {
    expect(maxAnswerDigits({ ...DEFAULT_CONFIG, operation: 'divide' })).toBe(2);
  });
  it('small tables need fewer digits', () => {
    expect(maxAnswerDigits({ ...DEFAULT_CONFIG, tables: [2, 3] })).toBe(1);
  });
});
