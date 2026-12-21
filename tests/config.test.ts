import { describe, it, expect } from 'vitest';
import { VIEW, TILE, HERO, TUNING, SCORE } from '../src/config';
import { PALETTE } from '../src/palette';

describe('config', () => {
  it('dimensi sesuai spec', () => {
    expect(VIEW).toEqual({ w: 480, h: 270 });
    expect(TILE).toBe(16);
    expect(HERO).toBe(32);
  });
  it('tuning inti', () => {
    expect(TUNING.glowDrain).toBe(25);
    expect(TUNING.glowRegen).toBe(10);
    expect(TUNING.glowRadius).toBe(96);
    expect(TUNING.maxLives).toBe(3);
    expect(SCORE.spore).toBe(100);
    expect(SCORE.boss).toBe(1000);
  });
  it('palet 16 warna unik', () => {
    expect(PALETTE).toHaveLength(16);
    expect(new Set(PALETTE).size).toBe(16);
  });
});
