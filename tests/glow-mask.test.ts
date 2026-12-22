import { describe, it, expect } from 'vitest';
import {
  darknessRemainingAt,
  DARK_ALPHA,
  ERASE_RINGS,
  eraseRingAlpha,
  eraseRingRadius,
} from '../src/systems/glowMath';
import { lanternPoint } from '../src/systems/lantern';
import { LANTERN, TUNING } from '../src/config';

describe('topeng kegelapan bertingkat (cahaya lentera lembut)', () => {
  const R = TUNING.glowRadius;

  it('pusat cahaya hampir bersih, tepi tetap gelap', () => {
    const center = darknessRemainingAt(0, R);
    const edge = darknessRemainingAt(R - 0.01, R);
    expect(center).toBeLessThan(0.08);
    expect(edge).toBeGreaterThan(0.8);
    expect(edge).toBeLessThanOrEqual(DARK_ALPHA);
  });

  it('gradasi lembut: makin jauh dari lentera makin gelap, tanpa lompatan', () => {
    let prev = darknessRemainingAt(0, R);
    for (let d = 1; d <= R; d += 1) {
      const cur = darknessRemainingAt(d, R);
      expect(cur).toBeGreaterThanOrEqual(prev - 1e-9);
      // tidak ada langkah alpha kegelapan yang lebih dari 20% sekaligus
      expect(cur - prev).toBeLessThan(0.2 * DARK_ALPHA);
      prev = cur;
    }
  });

  it('di luar radius dan saat radius 0 tidak ada cahaya', () => {
    expect(darknessRemainingAt(R, R)).toBe(DARK_ALPHA);
    expect(darknessRemainingAt(R * 2, R)).toBe(DARK_ALPHA);
    expect(darknessRemainingAt(0, 0)).toBe(DARK_ALPHA);
  });

  it('tidak seperti piringan terang: di 0.6 R sudah gelap setengah', () => {
    expect(darknessRemainingAt(R * 0.6, R)).toBeGreaterThan(DARK_ALPHA * 0.45);
  });

  it('cincin terluar lemah (batas tidak bertepi), terdalam kuat', () => {
    expect(eraseRingRadius(R, ERASE_RINGS)).toBeCloseTo(R, 6);
    expect(eraseRingRadius(R, 1)).toBeLessThan(eraseRingRadius(R, 2));
    expect(eraseRingAlpha(ERASE_RINGS)).toBeLessThan(0.1);
    expect(eraseRingAlpha(1)).toBeGreaterThan(eraseRingAlpha(ERASE_RINGS) * 3);
  });

  it('model cocok dengan erasing multiplikatif tiap cincin', () => {
    let expected = DARK_ALPHA;
    for (let k = 1; k <= ERASE_RINGS; k++) expected *= 1 - eraseRingAlpha(k);
    expect(darknessRemainingAt(0, R)).toBeCloseTo(expected, 12);
  });
});

describe('lanternPoint: sumber cahaya di ujung tongkat', () => {
  it('menghadap kanan: offset positif x, y di atas pusat sprite', () => {
    const p = lanternPoint(100, 50, false);
    expect(p).toEqual({ x: 100 + LANTERN.x, y: 50 + LANTERN.y });
    expect(p.x).toBeGreaterThan(100);
    expect(p.y).toBeLessThan(50);
  });

  it('menghadap kiri (flipX): offset x dicerminkan, y tetap', () => {
    const p = lanternPoint(100, 50, true);
    expect(p).toEqual({ x: 100 - LANTERN.x, y: 50 + LANTERN.y });
  });

  it('offset lentera berada di dalam frame hero 32x32', () => {
    const cx = 16 + LANTERN.x;
    const cy = 16 + LANTERN.y;
    expect(cx).toBeGreaterThanOrEqual(0);
    expect(cx).toBeLessThanOrEqual(32);
    expect(cy).toBeGreaterThanOrEqual(0);
    expect(cy).toBeLessThanOrEqual(32);
  });
});
