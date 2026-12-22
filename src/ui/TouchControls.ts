import type { TouchButton } from '../systems/InputMap';

export const TOUCH_ROOT_ID = 'touch';
const STYLE_ID = 'touch-controls-style';

const BUTTONS: readonly { name: TouchButton; label: string; row: 'left' | 'right' }[] = [
  { name: 'left', label: '\u25c0', row: 'left' },
  { name: 'right', label: '\u25b6', row: 'left' },
  { name: 'glow', label: '\u2726', row: 'right' },
  { name: 'jump', label: '\u25b2', row: 'right' },
];

const CSS = `
#${TOUCH_ROOT_ID} {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 50;
  font-family: monospace;
}
#${TOUCH_ROOT_ID} .touch-row {
  position: absolute;
  bottom: max(12px, env(safe-area-inset-bottom, 0px));
  display: flex;
  gap: 12px;
  align-items: flex-end;
}
#${TOUCH_ROOT_ID} .touch-row.left { left: max(12px, env(safe-area-inset-left, 0px)); }
#${TOUCH_ROOT_ID} .touch-row.right { right: max(12px, env(safe-area-inset-right, 0px)); }
#${TOUCH_ROOT_ID} button {
  pointer-events: auto;
  width: 56px;
  height: 56px;
  min-width: 48px;
  min-height: 48px;
  padding: 0;
  border-radius: 50%;
  border: 2px solid rgba(53, 199, 192, 0.8);
  background: rgba(22, 16, 41, 0.55);
  color: #d6fbf2;
  font-size: 20px;
  line-height: 1;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  opacity: 0.65;
}
#${TOUCH_ROOT_ID} button.down,
#${TOUCH_ROOT_ID} button:active {
  opacity: 0.95;
  background: rgba(53, 199, 192, 0.35);
}
`;

export interface TouchControlsHandle {
  root: HTMLDivElement;
  destroy(): void;
}

export interface TouchControlsCallbacks {
  onButton(name: TouchButton, down: boolean): void;
}

/** Buat overlay tombol sentuh (kiri/kanan, glow, loncat). Aman dipanggil ulang: root lama diganti. */
export function createTouchControls(
  callbacks: TouchControlsCallbacks,
  doc: Document = document,
): TouchControlsHandle {
  doc.getElementById(TOUCH_ROOT_ID)?.remove();
  if (!doc.getElementById(STYLE_ID)) {
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    doc.head.appendChild(style);
  }

  const root = doc.createElement('div') as HTMLDivElement;
  root.id = TOUCH_ROOT_ID;
  root.setAttribute('aria-label', 'Kontrol sentuh');

  const rows: Record<'left' | 'right', HTMLDivElement> = {
    left: doc.createElement('div'),
    right: doc.createElement('div'),
  };
  for (const key of ['left', 'right'] as const) {
    rows[key].className = `touch-row ${key}`;
    root.appendChild(rows[key]);
  }

  const cleanups: Array<() => void> = [];

  for (const spec of BUTTONS) {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.textContent = spec.label;
    btn.dataset.touch = spec.name;
    btn.setAttribute('aria-label', spec.name);
    rows[spec.row].appendChild(btn);

    let down = false;
    const set = (next: boolean): void => {
      if (down === next) return;
      down = next;
      btn.classList.toggle('down', next);
      callbacks.onButton(spec.name, next);
    };
    const onDown = (event: Event): void => {
      event.preventDefault();
      set(true);
    };
    const onUp = (event: Event): void => {
      event.preventDefault();
      set(false);
    };

    btn.addEventListener('pointerdown', onDown);
    btn.addEventListener('pointerup', onUp);
    btn.addEventListener('pointercancel', onUp);
    btn.addEventListener('pointerleave', onUp);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    cleanups.push(() => {
      btn.removeEventListener('pointerdown', onDown);
      btn.removeEventListener('pointerup', onUp);
      btn.removeEventListener('pointercancel', onUp);
      btn.removeEventListener('pointerleave', onUp);
      if (down) callbacks.onButton(spec.name, false);
    });
  }

  // Fokus keyboard pada canvas tetap terjaga.
  doc.body.appendChild(root);

  return {
    root,
    destroy(): void {
      for (const fn of cleanups) fn();
      root.remove();
    },
  };
}
