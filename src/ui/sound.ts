/** Subtle Web Audio feedback sounds. No audio assets, no spoken prompts. */

let context: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

function ensureContext(): AudioContext | null {
  if (!enabled) return null;
  try {
    if (context === null) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor === undefined) return null;
      context = new Ctor();
    }
    if (context.state === 'suspended') void context.resume();
    return context;
  } catch {
    return null;
  }
}

function tone(frequency: number, startOffset: number, duration: number, gainValue: number): void {
  const ctx = ensureContext();
  if (ctx === null) return;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + startOffset;
  oscillator.type = 'sine';
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(gainValue, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.05);
}

export function playPlace(): void {
  tone(660, 0, 0.09, 0.05);
}

export function playCorrect(): void {
  tone(659, 0, 0.14, 0.07);
  tone(880, 0.1, 0.18, 0.07);
}

export function playRetry(): void {
  // Gentle, low, non-punishing.
  tone(392, 0, 0.16, 0.045);
}

export function playReveal(): void {
  tone(523, 0, 0.16, 0.05);
  tone(659, 0.12, 0.2, 0.05);
}
