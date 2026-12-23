import { describe, it, expect } from 'vitest';
import {
  applyLuckyReward,
  LUCKY_ENERGY,
  LUCKY_WEIGHTS,
  pickLuckyReward,
  type LuckyReward,
} from '../src/systems/luckyReward';
import { createRun } from '../src/systems/run';
import { SCORE, TUNING } from '../src/config';

describe('pickLuckyReward', () => {
  it('bobot: spora paling sering, hati paling langka, total 100', () => {
    const weight = (r: LuckyReward) => LUCKY_WEIGHTS.find((w) => w.reward === r)!.weight;
    expect(weight('spore')).toBeGreaterThan(weight('energy'));
    expect(weight('energy')).toBeGreaterThan(weight('heart'));
    expect(LUCKY_WEIGHTS.reduce((s, w) => s + w.weight, 0)).toBe(100);
  });

  it('memetakan roll ke hadiah sesuai ambang kumulatif', () => {
    expect(pickLuckyReward(() => 0.0)).toBe('spore');
    expect(pickLuckyReward(() => 0.54)).toBe('spore');
    expect(pickLuckyReward(() => 0.55)).toBe('energy');
    expect(pickLuckyReward(() => 0.849)).toBe('energy');
    expect(pickLuckyReward(() => 0.85)).toBe('heart');
  });

  it('roll 1 atau negatif tetap mengembalikan hadiah valid', () => {
    expect(pickLuckyReward(() => 1)).toBe('heart');
    expect(pickLuckyReward(() => -5)).toBe('spore');
  });

  it('sebaran 10000 undian mendekati bobot', () => {
    let seed = 12345;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const counts: Record<LuckyReward, number> = { spore: 0, energy: 0, heart: 0 };
    for (let i = 0; i < 10000; i++) counts[pickLuckyReward(rand)]++;
    expect(counts.spore / 10000).toBeGreaterThan(0.52);
    expect(counts.spore / 10000).toBeLessThan(0.58);
    expect(counts.energy / 10000).toBeGreaterThan(0.27);
    expect(counts.energy / 10000).toBeLessThan(0.33);
    expect(counts.heart / 10000).toBeGreaterThan(0.12);
    expect(counts.heart / 10000).toBeLessThan(0.18);
  });
});

describe('applyLuckyReward', () => {
  it('spora: skor +100', () => {
    const run = createRun();
    const res = applyLuckyReward('spore', run, 40);
    expect(res.run.score).toBe(SCORE.spore);
    expect(res.energy).toBe(40);
    expect(run.score).toBe(0); // state lama tidak dimutasi
  });

  it('energi: +30 dan dibatasi maxEnergy', () => {
    const run = createRun();
    const mid = applyLuckyReward('energy', run, 10);
    expect(mid.energy).toBe(10 + LUCKY_ENERGY);
    expect(mid.label).toBe('+30 CAHAYA');
    const near = applyLuckyReward('energy', run, TUNING.maxEnergy - 5);
    expect(near.energy).toBe(TUNING.maxEnergy);
    expect(near.label).toBe('+5 CAHAYA');
  });

  it('energi saat meter penuh: jadi skor 100, bukan +0 yang terbuang', () => {
    const run = createRun();
    const res = applyLuckyReward('energy', run, TUNING.maxEnergy);
    expect(res.energy).toBe(TUNING.maxEnergy);
    expect(res.run.score).toBe(SCORE.spore);
    expect(res.label).toBe(`+${SCORE.spore}`);
  });

  it('hati: menambah satu nyawa bila belum penuh', () => {
    const run = { ...createRun(), lives: 2 };
    const res = applyLuckyReward('heart', run, 0);
    expect(res.run.lives).toBe(3);
    expect(res.label).toBe('+1 NYAWA');
  });

  it('hati saat nyawa penuh: jadi skor 300, bukan terbuang', () => {
    const run = createRun(); // lives = 3 = maxLives
    const res = applyLuckyReward('heart', run, 0);
    expect(res.run.lives).toBe(TUNING.maxLives);
    expect(res.run.score).toBe(SCORE.heartFull);
    expect(res.label).toBe(`+${SCORE.heartFull}`);
  });
});
