import { describe, it, expect } from 'vitest';
import { HERO, TUNING } from '../src/config';
import { ENEMY_BODY } from '../src/systems/spriteBody';

describe('kotak fisika mengikuti siluet sprite', () => {
  it('hero: kotak lebih kecil dari frame dan simetris horizontal', () => {
    const { w, h, bottomInset } = TUNING.hitbox;
    expect(w).toBeLessThan(HERO);
    expect(h).toBeLessThan(HERO);
    // Offset x = (HERO - w) / 2 harus bulat supaya kotak simetris saat flipX.
    expect((HERO - w) % 2).toBe(0);
    expect(HERO - h - bottomInset).toBeGreaterThan(0);
  });

  it('hero: batas bawah kotak jatuh di garis sol sepatu, bukan di dasar frame', () => {
    const { h, bottomInset } = TUNING.hitbox;
    const top = HERO - h - bottomInset;
    const bottom = top + h;
    // Baris piksel sol hero (frame 32x32) adalah 30 → batas bawah kotak 31,
    // satu baris di atas dasar frame yang kosong.
    expect(top).toBe(7);
    expect(bottom).toBe(31);
  });

  it('musuh: kotak muat di dalam frame 24x24 dan lebih kecil dari frame', () => {
    for (const [name, b] of Object.entries(ENEMY_BODY)) {
      expect(b.x, `${name} x`).toBeGreaterThanOrEqual(0);
      expect(b.y, `${name} y`).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w, `${name} kanan`).toBeLessThanOrEqual(24);
      expect(b.y + b.h, `${name} bawah`).toBeLessThanOrEqual(24);
      expect(b.w * b.h, `${name} luas`).toBeLessThan(24 * 24);
    }
  });
});
