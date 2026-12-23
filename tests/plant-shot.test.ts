import { describe, it, expect } from 'vitest';
import { inPlantRange, PLANT, planLob, stepLob, type LobState } from '../src/systems/plantShot';
import { TUNING } from '../src/config';
import { ledgeAhead } from '../src/systems/ledge';

const G = TUNING.gravity;

function simulate(plan: { vx: number; vy: number }, from: { x: number; y: number }, untilMs: number): LobState {
  let state: LobState = { x: from.x, y: from.y, vx: plan.vx, vy: plan.vy, ageMs: 0 };
  while (state.ageMs < untilMs) state = stepLob(state, 1000 / 60, G);
  return state;
}

describe('planLob', () => {
  it('mendarat di target horizontal setelah flightS', () => {
    const from = { x: 100, y: 100 };
    const to = { x: 190, y: 100 };
    const plan = planLob(from, to, G);
    expect(plan.flightS).toBeGreaterThanOrEqual(PLANT.minFlightS);
    expect(plan.flightS).toBeLessThanOrEqual(PLANT.maxFlightS);
    const landed = simulate(plan, from, plan.flightS * 1000);
    expect(Math.abs(landed.x - to.x)).toBeLessThan(4);
    expect(Math.abs(landed.y - to.y)).toBeLessThan(6);
    // busur: di tengah jalan spora lebih tinggi (y lebih kecil) dari garis lurus
    const mid = simulate(plan, from, (plan.flightS * 1000) / 2);
    expect(mid.y).toBeLessThan(100);
  });

  it('target lebih tinggi: lemparan lebih curam, tetap sampai', () => {
    const from = { x: 100, y: 100 };
    const to = { x: 100, y: 60 };
    const plan = planLob(from, to, G);
    const landed = simulate(plan, from, plan.flightS * 1000);
    expect(Math.abs(landed.y - to.y)).toBeLessThan(8);
    expect(plan.vy).toBeLessThan(-100);
  });

  it('jarak dekat tidak lebih lama dari maxFlightS dan tetap mengenai sasaran', () => {
    const from = { x: 50, y: 120 };
    const to = { x: 70, y: 112 };
    const plan = planLob(from, to, G);
    expect(plan.flightS).toBe(PLANT.minFlightS);
    const landed = simulate(plan, from, plan.flightS * 1000);
    expect(Math.abs(landed.x - to.x)).toBeLessThan(3);
  });
});

describe('stepLob', () => {
  it('gravitasi mempercepat vy ke bawah; dx/dt tetap', () => {
    const s0: LobState = { x: 0, y: 0, vx: 60, vy: -100, ageMs: 0 };
    const s1 = stepLob(s0, 100, G);
    expect(s1.x).toBeCloseTo(6, 5);
    expect(s1.y).toBeCloseTo(-10, 5);
    expect(s1.vy).toBeGreaterThan(s0.vy);
    expect(s1.ageMs).toBe(100);
    expect(s0.x).toBe(0); // tidak memutasi state lama
  });

  it('dt negatif/aneh tidak merusak state', () => {
    const s: LobState = { x: 5, y: 5, vx: 0, vy: 0, ageMs: 10 };
    expect(stepLob(s, -50, G)).toEqual(s);
  });
});

describe('inPlantRange', () => {
  it('hanya menembak dalam jangkauan horizontal & ketinggian', () => {
    const plant = { x: 100, y: 100 };
    expect(inPlantRange(plant, { x: 100 + PLANT.range, y: 100 })).toBe(true);
    expect(inPlantRange(plant, { x: 100 + PLANT.range + 1, y: 100 })).toBe(false);
    expect(inPlantRange(plant, { x: 120, y: 100 - PLANT.maxDy - 1 })).toBe(false);
    expect(inPlantRange(plant, { x: 100 + PLANT.minDx, y: 100 - PLANT.maxDy })).toBe(true);
  });

  it('titik kosong: tidak menembak saat pemain tepat di atas / menempel badan', () => {
    const plant = { x: 100, y: 100 };
    expect(inPlantRange(plant, { x: 100, y: 60 })).toBe(false);
    expect(inPlantRange(plant, { x: 100 + PLANT.minDx - 1, y: 100 })).toBe(false);
    expect(inPlantRange(plant, { x: 100 + PLANT.minDx, y: 100 })).toBe(true);
  });
});

describe('ledgeAhead', () => {
  const groundAt = (x: number) => x < 100;
  const groundRight = (x: number) => x > 100;

  it('berbalik saat langkah berikutnya keluar dari tanah', () => {
    expect(ledgeAhead(1, 95, 48, 6, groundAt)).toBe(true);
    expect(ledgeAhead(1, 80, 48, 6, groundAt)).toBe(false);
    expect(ledgeAhead(-1, 101, 48, 6, groundRight)).toBe(true);
    expect(ledgeAhead(-1, 108, 48, 6, groundRight)).toBe(false);
  });
});
