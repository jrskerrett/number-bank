/**
 * Pointer Events tile interaction: drag a digit tile into the answer area,
 * or simply tap it to place. Works identically with Apple Pencil and finger.
 * Palm rejection: while a pen pointer is active, touch pointers are ignored;
 * a pen arriving during a touch contact takes over.
 */

export interface TileDragOptions {
  bank: HTMLElement;
  answerArea: () => HTMLElement | null;
  onPlace: (digit: number, carrySlot: number | null) => void;
  isEnabled: () => boolean;
}

const DRAG_THRESHOLD_PX = 10;

interface ActivePointer {
  id: number;
  type: string;
  digit: number;
  startX: number;
  startY: number;
  dragging: boolean;
  ghost: HTMLElement | null;
  source: HTMLElement;
}

export function attachTileDrag(options: TileDragOptions): () => void {
  let active: ActivePointer | null = null;

  function removeGhost(): void {
    active?.ghost?.remove();
    if (active !== null) active.ghost = null;
  }

  function cancelActive(): void {
    removeGhost();
    active?.source.classList.remove('tile-source-active');
    active = null;
  }

  function onPointerDown(event: PointerEvent): void {
    if (!options.isEnabled()) return;
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-digit]');
    if (target === null) return;

    if (active !== null) {
      // Palm rejection: ignore extra contacts while one is active. A pen
      // arriving during a touch (likely a resting palm) takes over.
      if (event.pointerType === 'pen' && active.type === 'touch') {
        cancelActive();
      } else {
        return;
      }
    }

    event.preventDefault();
    const digit = Number(target.dataset['digit']);
    active = {
      id: event.pointerId,
      type: event.pointerType,
      digit,
      startX: event.clientX,
      startY: event.clientY,
      dragging: false,
      ghost: null,
      source: target,
    };
    target.setPointerCapture(event.pointerId);
    target.classList.add('tile-source-active');
  }

  function onPointerMove(event: PointerEvent): void {
    if (active === null || event.pointerId !== active.id) return;
    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    if (!active.dragging && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
      active.dragging = true;
      const ghost = document.createElement('div');
      ghost.className = 'tile tile-ghost';
      ghost.textContent = String(active.digit);
      document.body.appendChild(ghost);
      active.ghost = ghost;
    }
    if (active.dragging && active.ghost !== null) {
      active.ghost.style.transform = `translate(${event.clientX}px, ${event.clientY}px) translate(-50%, -50%)`;
      const area = options.answerArea();
      if (area !== null) {
        const rect = area.getBoundingClientRect();
        const over =
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom;
        area.classList.toggle('answer-drop-hover', over);
      }
    }
  }

  function finish(event: PointerEvent, cancelled: boolean): void {
    if (active === null || event.pointerId !== active.id) return;
    const { digit, dragging } = active;
    const area = options.answerArea();
    area?.classList.remove('answer-drop-hover');
    cancelActive();
    if (cancelled || !options.isEnabled()) return;

    if (!dragging) {
      // Tap-to-place: no sustained contact required.
      options.onPlace(digit, null);
      return;
    }
    if (area !== null) {
      const rect = area.getBoundingClientRect();
      const over =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      if (over) {
        const carryEl = document
          .elementFromPoint(event.clientX, event.clientY)
          ?.closest<HTMLElement>('[data-carry]');
        options.onPlace(digit, carryEl ? Number(carryEl.dataset['carry']) : null);
      }
      // Released outside the answer area: placement cancelled, no state change.
    }
  }

  const onPointerUp = (event: PointerEvent): void => finish(event, false);
  const onPointerCancel = (event: PointerEvent): void => finish(event, true);

  options.bank.addEventListener('pointerdown', onPointerDown);
  options.bank.addEventListener('pointermove', onPointerMove);
  options.bank.addEventListener('pointerup', onPointerUp);
  options.bank.addEventListener('pointercancel', onPointerCancel);

  return () => {
    cancelActive();
    options.bank.removeEventListener('pointerdown', onPointerDown);
    options.bank.removeEventListener('pointermove', onPointerMove);
    options.bank.removeEventListener('pointerup', onPointerUp);
    options.bank.removeEventListener('pointercancel', onPointerCancel);
  };
}
