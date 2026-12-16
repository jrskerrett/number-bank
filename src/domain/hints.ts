import type { Question } from './types';

export interface ArrayModel {
  rows: number;
  cols: number;
}

export interface Hint {
  strategy: string;
  visual?: ArrayModel;
}

function skipCount(step: number, target: number): string {
  const terms: number[] = [];
  for (let value = step; value < target && terms.length < 8; value += step) {
    terms.push(value);
  }
  return terms.join(', ');
}

function multiplyHint(x: number, y: number): Hint {
  const [small, big] = x <= y ? [x, y] : [y, x];
  const visual: ArrayModel = { rows: small, cols: big };

  if (small === 0) {
    return { strategy: 'Zero groups of anything is always zero. What number is that?' };
  }
  if (small === 1) {
    return { strategy: 'One group — the answer is just the other number.' };
  }
  if (small === 2) {
    return { strategy: `Double ${big}: ${big} + ${big}. What do you get?`, visual };
  }
  if (small === 4) {
    return {
      strategy: `Double, then double again. Double ${big} is ${big * 2}. Now double that.`,
      visual,
    };
  }
  if (small === 5) {
    return {
      strategy: `Skip-count by fives: ${skipCount(5, 5 * big)}, … what comes next?`,
      visual,
    };
  }
  if (small === 9) {
    return {
      strategy: `Trick for nines: ${big} × 10 is ${big * 10}. Now take away one ${big}.`,
      visual,
    };
  }
  if (small === 10) {
    return { strategy: `Ten groups: write ${big} and put a zero after it.`, visual };
  }
  if (small === 11 && big < 10) {
    return {
      strategy: `Elevens trick: the digit repeats. ${big} becomes two of them side by side.`,
    };
  }
  // Known-fact bridge: (small - 1) groups, plus one more group.
  return {
    strategy:
      `Build from a fact you know: ${small - 1} × ${big} is ${(small - 1) * big}. ` +
      `Add one more group of ${big}.`,
    visual,
  };
}

function divideHint(dividend: number, divisor: number): Hint {
  if (dividend === 0) {
    return { strategy: 'Zero shared into groups is still zero. What number is that?' };
  }
  if (divisor === 1) {
    return { strategy: 'Dividing by one leaves the number exactly as it is.' };
  }
  if (divisor === dividend) {
    return { strategy: 'A number divided by itself always makes one group.' };
  }
  return {
    strategy:
      `Think of it backwards: ${divisor} × ? = ${dividend}. ` +
      `Skip-count by ${divisor}: ${skipCount(divisor, dividend)}, … ` +
      `how many jumps to land on ${dividend}?`,
  };
}

/** Strategy-first hint. The text never contains the answer as a standalone number. */
export function hintFor(question: Question): Hint {
  const hint =
    question.operation === 'divide'
      ? divideHint(question.x, question.y)
      : multiplyHint(question.x, question.y);
  // Safety net: some skip-count sequences pass through the answer value.
  const standalone = new RegExp(`(?<!\\d)${question.answer}(?!\\d)`);
  if (standalone.test(hint.strategy)) {
    return {
      strategy:
        question.operation === 'divide'
          ? 'Think of the times-table fact that builds this number, then work backwards.'
          : 'Break it into groups you know, then add the groups together.',
      ...(hint.visual !== undefined ? { visual: hint.visual } : {}),
    };
  }
  return hint;
}
