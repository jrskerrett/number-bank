import { maxAnswerDigits } from '../domain/facts';
import { currentQuestion } from '../domain/session';
import type { Hint } from '../domain/hints';
import type { Session } from '../domain/types';

export interface PlayUiState {
  feedback: string;
  feedbackKind: 'none' | 'correct' | 'retry' | 'revealed' | 'prompt';
  hint: Hint | null;
}

export const EMPTY_PLAY_UI: PlayUiState = { feedback: '', feedbackKind: 'none', hint: null };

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

  const slotHtml = Array.from({ length: slots }, (_, index) => {
    const digit = session.placedDigits[index];
    if (digit === undefined) {
      return `<span class="answer-slot answer-slot-empty" aria-hidden="true"></span>`;
    }
    return `<button type="button" class="answer-slot answer-slot-filled"
      data-action="remove-digit" data-value="${index}"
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

    <div class="answer-area" id="answer-area" aria-label="Your answer">${slotHtml}</div>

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
