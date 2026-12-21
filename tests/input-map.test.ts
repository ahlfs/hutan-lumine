import { describe, it, expect } from 'vitest';
import { InputMap, KEY_CODES, type KeySource } from '../src/systems/InputMap';

class FakeKeys implements KeySource {
  private down = new Set<number>();
  press(code: number): void {
    this.down.add(code);
  }
  release(code: number): void {
    this.down.delete(code);
  }
  isDown(code: number): boolean {
    return this.down.has(code);
  }
}

const LEFT = KEY_CODES.left[0];
const RIGHT = KEY_CODES.right[0];
const JUMP = KEY_CODES.jump[0];
const GLOW = KEY_CODES.glow[0];
const PAUSE = KEY_CODES.pause[0];
const ENTER = KEY_CODES.enter[0];

describe('InputMap', () => {
  it('tanpa tombol ditekan semua state false', () => {
    const input = new InputMap(new FakeKeys());
    input.update();
    expect(input.left).toBe(false);
    expect(input.right).toBe(false);
    expect(input.jumpPressed).toBe(false);
    expect(input.jumpHeld).toBe(false);
    expect(input.glowHeld).toBe(false);
    expect(input.pausePressed).toBe(false);
  });

  it('kiri/kanan dari panah dan WASD', () => {
    const keys = new FakeKeys();
    const input = new InputMap(keys);
    keys.press(RIGHT);
    input.update();
    expect(input.right).toBe(true);
    expect(input.left).toBe(false);
    expect(input.rightPressed).toBe(true);

    keys.release(RIGHT);
    keys.press(LEFT);
    keys.press(65); // A
    input.update();
    expect(input.right).toBe(false);
    expect(input.left).toBe(true);
    expect(input.leftPressed).toBe(true);
    expect(input.rightPressed).toBe(false);
  });

  it('lompat: jumpPressed hanya tick pertama, jumpHeld bertahan selama ditahan', () => {
    const keys = new FakeKeys();
    const input = new InputMap(keys);

    keys.press(JUMP); // Space
    input.update();
    expect(input.jumpPressed).toBe(true);
    expect(input.jumpHeld).toBe(true);

    input.update();
    expect(input.jumpPressed).toBe(false);
    expect(input.jumpHeld).toBe(true);

    keys.release(JUMP);
    input.update();
    expect(input.jumpPressed).toBe(false);
    expect(input.jumpHeld).toBe(false);

    keys.press(90); // Z
    input.update();
    expect(input.jumpPressed).toBe(true);
  });

  it('glow dari X atau Shift', () => {
    const keys = new FakeKeys();
    const input = new InputMap(keys);
    keys.press(GLOW); // X
    input.update();
    expect(input.glowHeld).toBe(true);
    keys.release(GLOW);
    keys.press(16); // Shift
    input.update();
    expect(input.glowHeld).toBe(true);
    keys.release(16);
    input.update();
    expect(input.glowHeld).toBe(false);
  });

  it('pause dan enter berupa edge satu tick', () => {
    const keys = new FakeKeys();
    const input = new InputMap(keys);
    keys.press(PAUSE);
    keys.press(ENTER);
    input.update();
    expect(input.pausePressed).toBe(true);
    expect(input.enterPressed).toBe(true);
    input.update();
    expect(input.pausePressed).toBe(false);
    expect(input.enterPressed).toBe(false);
  });

  it('tombol virtual menyatu dengan keyboard', () => {
    const keys = new FakeKeys();
    const input = new InputMap(keys);
    input.setTouch('right', true);
    input.update();
    expect(input.right).toBe(true);
    expect(input.rightPressed).toBe(true);

    input.setTouch('jump', true);
    input.update();
    expect(input.jumpPressed).toBe(true);
    expect(input.jumpHeld).toBe(true);
    input.update();
    expect(input.jumpPressed).toBe(false);

    input.setTouch('right', false);
    input.update();
    expect(input.right).toBe(false);

    input.setTouch('glow', true);
    input.update();
    expect(input.glowHeld).toBe(true);
  });

  it('keyboard dan sentuh digabung (OR)', () => {
    const keys = new FakeKeys();
    const input = new InputMap(keys);
    keys.press(LEFT);
    input.setTouch('right', true);
    input.update();
    expect(input.left).toBe(true);
    expect(input.right).toBe(true);
  });

  it('reset mengosongkan semua state', () => {
    const keys = new FakeKeys();
    const input = new InputMap(keys);
    keys.press(RIGHT);
    keys.press(JUMP);
    input.setTouch('glow', true);
    input.update();
    keys.release(RIGHT);
    keys.release(JUMP);
    input.reset();
    expect(input.right).toBe(false);
    expect(input.jumpHeld).toBe(false);
    expect(input.glowHeld).toBe(false);
    expect(input.rightPressed).toBe(false);
    input.update();
    expect(input.right).toBe(false);
    expect(input.jumpPressed).toBe(false);
    expect(input.glowHeld).toBe(false);
  });

  it('tanpa KeySource tetap bekerja dengan tombol virtual', () => {
    const input = new InputMap(null);
    input.update();
    expect(input.left).toBe(false);
    input.setTouch('left', true);
    input.update();
    expect(input.left).toBe(true);
  });
});
