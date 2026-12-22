import { describe, it, expect } from 'vitest';
import { circleIntersectsRect, stepGlowRadius } from '../src/systems/glowMath';
import { createEnergy, stepEnergy } from '../src/systems/energy';
import { TUNING } from '../src/config';

describe('glowMath.circleIntersectsRect', () => {
  it('titik di dalam radius true', () => {
    expect(circleIntersectsRect(100, 100, 50, 100, 100, 0, 0)).toBe(true);
    expect(circleIntersectsRect(100, 100, 50, 140, 100, 0, 0)).toBe(true);
    expect(circleIntersectsRect(100, 100, 50, 60, 100, 0, 0)).toBe(true);
  });

  it('tepi persis radius dihitung true', () => {
    expect(circleIntersectsRect(100, 100, 50, 150, 100, 0, 0)).toBe(true);
    expect(circleIntersectsRect(100, 100, 50, 100, 150, 0, 0)).toBe(true);
    // diagonal: (30,30) + (40,40) = dist 50
    expect(circleIntersectsRect(0, 0, 50, 30, 40, 0, 0)).toBe(true);
  });

  it('di luar radius false', () => {
    expect(circleIntersectsRect(100, 100, 50, 150.01, 100, 0, 0)).toBe(false);
    expect(circleIntersectsRect(100, 100, 50, 100, 160, 0, 0)).toBe(false);
    expect(circleIntersectsRect(0, 0, 50, 30, 41, 0, 0)).toBe(false);
  });

  it('rect yang beririsan dengan lingkaran', () => {
    expect(circleIntersectsRect(100, 100, 50, 130, 60, 16, 16)).toBe(true);
    expect(circleIntersectsRect(100, 100, 50, 120, 20, 16, 16)).toBe(false);
  });

  it('rect yang memuat lingkaran', () => {
    expect(circleIntersectsRect(20, 20, 5, 0, 0, 100, 100)).toBe(true);
  });

  it('radius 0 tidak pernah beririsan', () => {
    expect(circleIntersectsRect(100, 100, 0, 100, 100, 0, 0)).toBe(false);
  });
});

describe('glowMath.stepGlowRadius', () => {
  it('naik 0 → 96 dalam 200 ms', () => {
    expect(stepGlowRadius(0, true, 0)).toBe(0);
    expect(stepGlowRadius(0, true, 100)).toBeCloseTo(TUNING.glowRadius / 2, 5);
    expect(stepGlowRadius(TUNING.glowRadius / 2, true, 100)).toBe(TUNING.glowRadius);
  });

  it('turun 96 → 0 dalam 150 ms', () => {
    expect(stepGlowRadius(TUNING.glowRadius, false, 75)).toBeCloseTo(TUNING.glowRadius / 2, 5);
    expect(stepGlowRadius(TUNING.glowRadius / 2, false, 75)).toBe(0);
  });

  it('clamp di batas dan tahan dt besar', () => {
    expect(stepGlowRadius(96, true, 9999)).toBe(96);
    expect(stepGlowRadius(0, false, 9999)).toBe(0);
    expect(stepGlowRadius(90, false, 9999)).toBe(0);
  });
});

describe('glow terintegrasi dengan stepEnergy', () => {
  it('tahan glow 500 ms menurunkan energy ~12 dan glowOn true', () => {
    let s = createEnergy();
    let radius = 0;
    for (let i = 0; i < 32; i++) {
      s = stepEnergy(s, 16, true);
      radius = stepGlowRadius(radius, s.on, 16);
    }
    expect(s.on).toBe(true);
    expect(s.energy).toBeGreaterThan(86);
    expect(s.energy).toBeLessThan(89.5);
    expect(radius).toBe(TUNING.glowRadius);
  });

  it('lepas glow → regen dan radius memudar', () => {
    let s = createEnergy();
    for (let i = 0; i < 32; i++) s = stepEnergy(s, 16, true);
    const held = s.energy;
    let radius: number = TUNING.glowRadius;
    for (let i = 0; i < 10; i++) {
      s = stepEnergy(s, 16, false);
      radius = stepGlowRadius(radius, s.on, 16);
    }
    expect(s.on).toBe(false);
    expect(s.energy).toBeGreaterThan(held);
    expect(radius).toBe(0);
  });

  it('energy habis → glow mati paksa dan tidak menyinari', () => {
    let s = createEnergy();
    for (let i = 0; i < 1000 && !s.locked; i++) s = stepEnergy(s, 16, true);
    expect(s.energy).toBe(0);
    expect(s.locked).toBe(true);
    expect(s.on).toBe(false);
    const radius = stepGlowRadius(96, s.on, 16);
    expect(radius).toBeLessThan(96);
    // lingkaran radius sisa tidak boleh dianggap menyinari saat glow mati
    expect(circleIntersectsRect(100, 100, s.on ? radius : 0, 100, 100, 0, 0)).toBe(false);
  });
});
