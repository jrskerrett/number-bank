import type { Session } from './domain/types';

const KEY = 'number-bank.session.v1';

/**
 * Same-session reload recovery only. Uses sessionStorage exclusively:
 * nothing is written to localStorage, cookies, or the network, and the
 * snapshot disappears when the tab/app session ends.
 */
export function saveSnapshot(session: Session): void {
  try {
    if (session.state === 'complete') {
      clearSnapshot();
      return;
    }
    sessionStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    // Storage unavailable (private mode etc.) — session continues in memory.
  }
}

export function loadSnapshot(): Session | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as Session;
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !Array.isArray(parsed.questions) ||
      typeof parsed.config !== 'object' ||
      parsed.state === 'complete'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearSnapshot(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Ignore — nothing else to do.
  }
}
