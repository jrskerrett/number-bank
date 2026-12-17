import { maxAnswerDigits } from '../domain/facts';
import { currentQuestion, entryDirection, hasCarryBoxes } from '../domain/session';
import type { Hint } from '../domain/hints';
import type { Session } from '../domain/types';

export interface PlayUiState {
  feedback: string;
  feedbackKind: 'none' | 'correct' | 'retry' | 'revealed' | 'prompt';
  hint: Hint | null;
  /** Selected carry-box slot index, or null when placing answer digits. */
  selectedCarry: number | null;
}

export const EMPTY_PLAY_UI: PlayUiState = {
  feedback: '',
  feedbackKind: 'none',
  hint: null,
  selectedCarry: null,
};

function renderHint(hint: Hint): string {
  let visual = '';
  if (hint.visual !== undefined) {
    const { rows, cols } = hint.visual;
    const dots = Array.from({ length: rows * cols }, () => '<span class="array-dot"></span>').join(
      '',
    );
    visual = `<div class="array-visual" style="grid-template-columns: repeat(${cols}, 1fr)" aria-hidden="true">${dots}</div>`;
  }
  return `<div class="hint-box"><p>${hint.strategy}</p>${visual}</div>`;
}

export function renderPlayScreen(session: Session, ui: PlayUiState): string {
  const question = currentQuestion(session);
  if (question === null) return '<main class="screen"><p>All done!</p></main>';

  const total = session.config.length;
  const number = Math.min(session.currentIndex + 1, total);
  const slots = maxAnswerDigits(session.config);
  const locked = session.state !== 'playing';

  // Right-aligned slots (FR-016). Double-digit multiplication fills
  // ones-first, growing leftward from the ones slot. Single-digit
  // multiplication and division fill highest-place-first, so their offset is
  // based on the answer's digit count — a one-digit answer lands in the
  // ones slot.
  const placed = session.placedDigits;
  const rightToLeft = entryDirection(question) === 'right-to-left';
  const offset = rightToLeft ? slots - placed.length : slots - String(question.answer).length;
  const nextSlot =
    locked || placed.length >= slots ? -1 : rightToLeft ? offset - 1 : offset + placed.length;

  const carryHtml = hasCarryBoxes(session)
    ? `<div class="carry-row" aria-label="Carry-over boxes">${Array.from(
        { length: slots },
        (_, slotIndex) => {
          if (slotIndex === slots - 1) {
            return '<span class="carry-spacer" aria-hidden="true"></span>';
          }
          const carry = session.carryDigits?.[slotIndex] ?? null;
          const selected = ui.selectedCarry === slotIndex ? ' carry-selected' : '';
          return `<button type="button" class="carry-box${selected}" data-action="carry"
            data-carry="${slotIndex}" data-value="${slotIndex}"
            aria-label="Carry box${carry === null ? '' : ` with ${carry}, tap to clear`}"
            ${locked ? 'disabled' : ''}>${carry ?? ''}</button>`;
        },
      ).join('')}</div>`
    : '';

  const slotHtml = Array.from({ length: slots }, (_, slotIndex) => {
    const digitIndex = slotIndex - offset;
    const digit = digitIndex >= 0 ? placed[digitIndex] : undefined;
    if (digit === undefined) {
      const nextClass = slotIndex === nextSlot ? ' answer-slot-next' : '';
      return `<span class="answer-slot answer-slot-empty${nextClass}" aria-hidden="true"></span>`;
    }
    return `<button type="button" class="answer-slot answer-slot-filled"
      data-action="remove-digit" data-value="${digitIndex}"
      aria-label="Remove digit ${digit}" ${locked ? 'disabled' : ''}>${digit}</button>`;
  }).join('');

  const bank = Array.from({ length: 10 }, (_, digit) => digit)
    .map(
      (digit) =>
        `<button type="button" class="tile" data-digit="${digit}"
           aria-label="Number ${digit}">${digit}</button>`,
    )
    .join('');

  return `
  <main class="screen play-screen">
    <header class="play-header">
      <button type="button" class="quiet-button" data-action="end-early">End</button>
      <div class="progress-wrap" aria-label="Question ${number} of ${total}">
        <span class="progress-label">Question ${number} of ${total}</span>
        <div class="progress-bar"><div class="progress-fill"
          style="width: ${Math.round(((number - 1) / total) * 100)}%"></div></div>
      </div>
      <button type="button" class="quiet-button" data-action="toggle-sound"
        aria-label="Toggle sound">${session.config.soundOn ? '🔊' : '🔇'}</button>
    </header>

    <div class="question" aria-live="polite">${question.prompt}</div>

    <div class="answer-area" id="answer-area" aria-label="Your answer">
      ${carryHtml}
      <div class="answer-slots">${slotHtml}</div>
    </div>

    <div class="feedback feedback-${ui.feedbackKind}" aria-live="polite">${ui.feedback}</div>
    ${ui.hint !== null ? renderHint(ui.hint) : ''}

    <div class="number-bank" id="number-bank" aria-label="Number bank">${bank}</div>

    <div class="play-controls">
      <button type="button" class="control-button" data-action="hint" ${locked ? 'disabled' : ''}>💡 Hint</button>
      <button type="button" class="control-button" data-action="backspace" ${locked ? 'disabled' : ''} aria-label="Backspace">⌫</button>
      <button type="button" class="control-button" data-action="clear" ${locked ? 'disabled' : ''}>Clear</button>
      <button type="button" class="enter-button" data-action="enter">Enter ⏎</button>
    </div>
  </main>`;
}
