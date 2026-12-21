/** Kode tombol Phaser (KeyCodes) yang dipetakan InputMap. */
export const KEY_CODES = {
  left: [37, 65], // ArrowLeft, A
  right: [39, 68], // ArrowRight, D
  up: [38, 87], // ArrowUp, W
  down: [40, 83], // ArrowDown, S
  jump: [32, 90], // Space, Z
  glow: [88, 16], // X, Shift
  pause: [27], // Escape
  enter: [13], // Enter
} as const;

export type TouchButton = 'left' | 'right' | 'up' | 'down' | 'jump' | 'glow' | 'pause' | 'enter';

export interface KeySource {
  isDown(keyCode: number): boolean;
}

export const ALL_KEY_CODES: readonly number[] = [
  ...new Set(Object.values(KEY_CODES).flat()),
];

/**
 * Adaptor keyboard Phaser → KeySource. Import tipe saja (tidak memuat Phaser saat runtime),
 * supaya InputMap tetap teruji di vitest tanpa canvas.
 */
export function keyboardSource(keyboard: {
  addKey(keyCode: number, enableCapture?: boolean, emitOnRepeat?: boolean): { isDown: boolean };
}): KeySource {
  const keys = new Map<number, { isDown: boolean }>();
  for (const code of ALL_KEY_CODES) keys.set(code, keyboard.addKey(code, true, false));
  return { isDown: (code) => keys.get(code)?.isDown === true };
}

const TOUCH_BUTTONS: readonly TouchButton[] = ['left', 'right', 'up', 'down', 'jump', 'glow', 'pause', 'enter'];

/**
 * Gabungan input keyboard + tombol virtual sentuh.
 * Field `*Pressed` adalah edge satu tick (true hanya pada update pertama saat ditekan).
 */
export class InputMap {
  left = false;
  right = false;
  up = false;
  down = false;
  jumpPressed = false;
  jumpHeld = false;
  glowHeld = false;
  pausePressed = false;
  leftPressed = false;
  rightPressed = false;
  upPressed = false;
  downPressed = false;
  enterPressed = false;

  private touch: Record<TouchButton, boolean>;
  private prev = {
    left: false, right: false, up: false, down: false,
    jump: false, glow: false, pause: false, enter: false,
  };

  constructor(private readonly keys: KeySource | null = null) {
    this.touch = { left: false, right: false, up: false, down: false, jump: false, glow: false, pause: false, enter: false };
  }

  setTouch(name: TouchButton, down: boolean): void {
    if (TOUCH_BUTTONS.includes(name)) this.touch[name] = !!down;
  }

  /** Baca state keyboard + sentuh untuk tick ini, lalu hitung edge. */
  update(): void {
    const k = this.keys;
    const keyDown = (codes: readonly number[]): boolean => (k ? codes.some((c) => k.isDown(c)) : false);

    const left = keyDown(KEY_CODES.left) || this.touch.left;
    const right = keyDown(KEY_CODES.right) || this.touch.right;
    const up = keyDown(KEY_CODES.up) || this.touch.up;
    const down = keyDown(KEY_CODES.down) || this.touch.down;
    const jump = keyDown(KEY_CODES.jump) || this.touch.jump;
    const glow = keyDown(KEY_CODES.glow) || this.touch.glow;
    const pause = keyDown(KEY_CODES.pause) || this.touch.pause;
    const enter = keyDown(KEY_CODES.enter) || this.touch.enter;

    this.left = left;
    this.right = right;
    this.up = up;
    this.down = down;
    this.jumpHeld = jump;
    this.glowHeld = glow;

    this.jumpPressed = jump && !this.prev.jump;
    this.leftPressed = left && !this.prev.left;
    this.rightPressed = right && !this.prev.right;
    this.upPressed = up && !this.prev.up;
    this.downPressed = down && !this.prev.down;
    this.pausePressed = pause && !this.prev.pause;
    this.enterPressed = enter && !this.prev.enter;

    this.prev = { left, right, up, down, jump, glow, pause, enter };
  }

  /** Kosongkan semua state (mis. saat scene shutdown / blur). */
  reset(): void {
    this.left = false;
    this.right = false;
    this.up = false;
    this.down = false;
    this.jumpPressed = false;
    this.jumpHeld = false;
    this.glowHeld = false;
    this.pausePressed = false;
    this.leftPressed = false;
    this.rightPressed = false;
    this.upPressed = false;
    this.downPressed = false;
    this.enterPressed = false;
    for (const name of TOUCH_BUTTONS) this.touch[name] = false;
    this.prev = { left: false, right: false, up: false, down: false, jump: false, glow: false, pause: false, enter: false };
  }
}
