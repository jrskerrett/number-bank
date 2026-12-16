import type { FactFamily, Operation, Question, Rng, SessionConfig } from './types';

export function familyId(a: number, b: number): string {
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  return `${lo}x${hi}`;
}

/** All fact families whose operands both come from the selected tables. */
export function buildFactFamilies(tables: number[]): FactFamily[] {
  const unique = [...new Set(tables)].filter((t) => t >= 0 && t <= 12).sort((x, y) => x - y);
  const families: FactFamily[] = [];
  for (let i = 0; i < unique.length; i++) {
    for (let j = i; j < unique.length; j++) {
      const a = unique[i]!;
      const b = unique[j]!;
      families.push({ id: familyId(a, b), a, b, product: a * b });
    }
  }
  return families;
}

export function canDivide(family: FactFamily): boolean {
  // Division needs a non-zero divisor; 0x0 can only be asked as multiplication.
  return family.a !== 0 || family.b !== 0;
}

export function makeQuestion(family: FactFamily, operation: Operation, rng: Rng): Question {
  const flip = rng() < 0.5;
  if (operation === 'divide' && canDivide(family)) {
    // Divisor must be non-zero; answer is the other operand (always exact).
    let divisor = flip ? family.a : family.b;
    let quotient = flip ? family.b : family.a;
    if (divisor === 0) {
      divisor = quotient;
      quotient = 0;
    }
    return {
      factFamilyId: family.id,
      operation: 'divide',
      x: family.product,
      y: divisor,
      prompt: `${family.product} ÷ ${divisor} = ?`,
      answer: quotient,
      attempts: [],
      hintUsed: false,
      status: 'pending',
    };
  }
  const x = flip ? family.b : family.a;
  const y = flip ? family.a : family.b;
  return {
    factFamilyId: family.id,
    operation: 'multiply',
    x,
    y,
    prompt: `${x} × ${y} = ?`,
    answer: family.product,
    attempts: [],
    hintUsed: false,
    status: 'pending',
  };
}

export function maxAnswerDigits(config: SessionConfig): number {
  const tables = config.tables.length > 0 ? config.tables : [2];
  const maxTable = Math.max(...tables);
  let maxAnswer: number;
  if (config.operation === 'divide') {
    maxAnswer = maxTable;
  } else {
    maxAnswer = maxTable * maxTable;
  }
  return Math.max(1, String(maxAnswer).length);
}
