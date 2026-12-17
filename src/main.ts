import { registerSW } from 'virtual:pwa-register';
import './styles.css';
import { hintFor } from './domain/hints';
import {
  advance,
  backspace,
  clearCarry,
  clearDigits,
  createSession,
  currentQuestion,
  endEarly,
  markHintUsed,
  placeCarry,
  placeDigit,
  removeDigit,
  submit,
  summarize,
} from './domain/session';
import { DEFAULT_CONFIG } from './domain/types';
import type { OperationMode, Session, SessionConfig } from './domain/types';
import { clearSnapshot, loadSnapshot, saveSnapshot } from './storage';
import { EMPTY_PLAY_UI, renderPlayScreen } from './ui/play-screen';
import type { PlayUiState } from './ui/play-screen';
import { playCorrect, playPlace, playRetry, playReveal, setSoundEnabled } from './ui/sound';
import { renderStartScreen } from './ui/start-screen';
import { renderSummaryScreen } from './ui/summary-screen';
import { attachTileDrag } from './ui/tile-drag';

registerSW({ immediate: true });

const app = document.querySelector<HTMLDivElement>('#app')!;

let config: SessionConfig = structuredClone(DEFAULT_CONFIG);
let session: Session | null = null;
let playUi: PlayUiState = { ...EMPTY_PLAY_UI };
let detachDrag: (() => void) | null = null;
let advanceTimer: number | null = null;

const PRAISE = ['Yes! 🎉', 'You got it! ⭐', 'Nice work! 🙌', 'Exactly right! 🎯', 'Brilliant! ✨'];

function render(): void {
  detachDrag?.();
  detachDrag = null;

  if (session === null) {
    app.innerHTML = renderStartScreen(config);
    return;
  }
  if (session.state === 'complete') {
    app.innerHTML = renderSummaryScreen(summarize(session));
    return;
  }
  app.innerHTML = renderPlayScreen(session, playUi);
  const bank = app.querySelector<HTMLElement>('#number-bank');
  if (bank !== null) {
    detachDrag = attachTileDrag({
      bank,
      answerArea: () => app.querySelector<HTMLElement>('#answer-area'),
      isEnabled: () => session !== null && session.state === 'playing',
      onPlace: (digit, carrySlot) => {
        if (session === null) return;
        const targetCarry = carrySlot ?? playUi.selectedCarry;
        const next =
          targetCarry !== null
            ? placeCarry(session, targetCarry, digit)
            : placeDigit(session, digit);
        if (targetCarry !== null) playUi = { ...playUi, selectedCarry: null };
        if (next !== session) {
          session = next;
          playPlace();
          persistAndRender();
        }
      },
    });
  }
}

function persistAndRender(): void {
  if (session !== null) saveSnapshot(session);
  render();
}

function startSession(sessionConfig: SessionConfig, focusFamilyIds: string[] = []): void {
  config = { ...sessionConfig, tables: [...sessionConfig.tables] };
  setSoundEnabled(config.soundOn);
  session = createSession(config, Math.random, focusFamilyIds);
  playUi = { ...EMPTY_PLAY_UI };
  persistAndRender();
}

function scheduleAdvance(delayMs: number): void {
  if (advanceTimer !== null) window.clearTimeout(advanceTimer);
  advanceTimer = window.setTimeout(() => {
    advanceTimer = null;
    if (session === null) return;
    session = advance(session);
    playUi = { ...EMPTY_PLAY_UI };
    persistAndRender();
  }, delayMs);
}

function handleEnter(): void {
  if (session === null || session.state !== 'playing') return;
  const { session: next, outcome } = submit(session);
  session = next;

  if (outcome === 'empty') {
    playUi = {
      ...playUi,
      feedback: 'Build your answer first, then tap Enter. 🙂',
      feedbackKind: 'prompt',
    };
    render();
    return;
  }
  if (outcome === 'retry') {
    playRetry();
    playUi = {
      feedback: 'Not quite — you can do this. Try again! 💪',
      feedbackKind: 'retry',
      hint: playUi.hint,
      selectedCarry: null,
    };
    persistAndRender();
    return;
  }
  if (outcome === 'correct') {
    playCorrect();
    playUi = {
      feedback: PRAISE[Math.floor(Math.random() * PRAISE.length)]!,
      feedbackKind: 'correct',
      hint: null,
      selectedCarry: null,
    };
    persistAndRender();
    scheduleAdvance(1000);
    return;
  }
  // Revealed after two misses: show the answer kindly with the strategy.
  playReveal();
  const question = currentQuestion(session);
  playUi = {
    feedback:
      question === null
        ? ''
        : `Good try! ${question.prompt.replace(' = ?', '')} = ${question.answer}. You'll see this one again soon. 🌱`,
    feedbackKind: 'revealed',
    hint: question === null ? null : hintFor(question),
    selectedCarry: null,
  };
  persistAndRender();
  scheduleAdvance(3200);
}

function handleAction(action: string, value: string | undefined): void {
  switch (action) {
    case 'config-operation':
      config = { ...config, operation: value as OperationMode };
      render();
      break;
    case 'config-length':
      config = { ...config, length: Number(value) };
      render();
      break;
    case 'config-table': {
      const table = Number(value);
      const tables = config.tables.includes(table)
        ? config.tables.filter((t) => t !== table)
        : [...config.tables, table].sort((a, b) => a - b);
      config = { ...config, tables };
      render();
      break;
    }
    case 'toggle-sound': {
      const soundOn = !(session?.config.soundOn ?? config.soundOn);
      config = { ...config, soundOn };
      setSoundEnabled(soundOn);
      if (session !== null) {
        session = { ...session, config: { ...session.config, soundOn } };
        persistAndRender();
      } else {
        render();
      }
      break;
    }
    case 'start':
      if (config.tables.length > 0) startSession(config);
      break;
    case 'enter':
      handleEnter();
      break;
    case 'carry': {
      if (session === null) break;
      const slot = Number(value);
      if (session.carryDigits?.[slot] != null) {
        session = clearCarry(session, slot);
        playUi = { ...playUi, selectedCarry: null };
      } else {
        playUi = { ...playUi, selectedCarry: playUi.selectedCarry === slot ? null : slot };
      }
      persistAndRender();
      break;
    }
    case 'remove-digit':
      if (session !== null) {
        session = removeDigit(session, Number(value));
        persistAndRender();
      }
      break;
    case 'backspace':
      if (session !== null) {
        session = backspace(session);
        persistAndRender();
      }
      break;
    case 'clear':
      if (session !== null) {
        session = clearDigits(session);
        persistAndRender();
      }
      break;
    case 'hint': {
      if (session === null) break;
      const question = currentQuestion(session);
      if (question === null) break;
      session = markHintUsed(session);
      playUi = { ...playUi, hint: hintFor(question) };
      persistAndRender();
      break;
    }
    case 'end-early':
      if (advanceTimer !== null) window.clearTimeout(advanceTimer);
      if (session !== null) {
        session = endEarly(session);
        clearSnapshot();
        render();
      }
      break;
    case 'retry-missed': {
      if (session === null) break;
      const missed = summarize(session).missedFacts;
      if (missed.length === 0) break;
      startSession(
        { ...session.config, length: missed.length },
        missed.map((fact) => fact.factFamilyId),
      );
      break;
    }
    case 'new-session':
      session = null;
      playUi = { ...EMPTY_PLAY_UI };
      clearSnapshot();
      render();
      break;
  }
}

app.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if (target === null || target.hasAttribute('disabled')) return;
  handleAction(target.dataset['action']!, target.dataset['value']);
});

// Physical keyboard support (desktop development / external keyboard).
window.addEventListener('keydown', (event) => {
  if (session === null || session.state !== 'playing') return;
  if (/^[0-9]$/.test(event.key)) {
    const next =
      playUi.selectedCarry !== null
        ? placeCarry(session, playUi.selectedCarry, Number(event.key))
        : placeDigit(session, Number(event.key));
    playUi = { ...playUi, selectedCarry: null };
    if (next !== session) {
      session = next;
      playPlace();
      persistAndRender();
    }
  } else if (event.key === 'Backspace') {
    session = backspace(session);
    persistAndRender();
  } else if (event.key === 'Enter') {
    handleEnter();
  }
});

// Restore an in-progress session after an accidental reload (same tab only).
const restored = loadSnapshot();
if (restored !== null) {
  session = restored;
  config = { ...restored.config };
  setSoundEnabled(config.soundOn);
  if (session.state === 'feedback') {
    // The answer was already recorded; move on rather than re-asking.
    session = advance(session);
  }
}
render();
