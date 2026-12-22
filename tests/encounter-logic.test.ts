import { describe, it, expect } from 'vitest';
import { chargeTimer, shadeTimer, shouldStomp } from '../src/systems/encounterLogic';
import { TUNING } from '../src/config';

describe('shouldStomp', () => {
  it('true saat jatuh dan kaki sebelumnya di atas musuh', () => {
    expect(shouldStomp(120, 96, 100, 104)).toBe(true);
  });
  it('true saat kaki tepat di garis atas musuh', () => {
    expect(shouldStomp(80, 100, 100, 101)).toBe(true);
  });
  it('false dari samping (kaki sudah di bawah garis atas musuh sebelumnya)', () => {
    expect(shouldStomp(80, 130, 100, 136)).toBe(false);
  });
  it('false saat naik (vy negatif)', () => {
    expect(shouldStomp(-120, 96, 100, 104)).toBe(false);
  });
  it('false saat belum menyentuh musuh', () => {
    expect(shouldStomp(80, 90, 100, 98)).toBe(false);
  });
});

describe('shadeTimer', () => {
  it('mencapai kill pada 350 ms kumulatif', () => {
    let ms = 0;
    let killed = false;
    for (let i = 0; i < 22 && !killed; i++) {
      const r = shadeTimer(ms, true, 16);
      ms = r.ms;
      killed = r.hit;
    }
    expect(killed).toBe(true);
    expect(ms).toBeGreaterThanOrEqual(TUNING.shadeKillMs);
  });
  it('reset ke 0 saat keluar radius', () => {
    const a = shadeTimer(200, true, 16);
    expect(a.ms).toBe(216);
    const b = shadeTimer(a.ms, false, 16);
    expect(b.ms).toBe(0);
    expect(b.hit).toBe(false);
  });
  it('tidak kill bila kurang dari ambang', () => {
    const r = shadeTimer(0, true, 340);
    expect(r.hit).toBe(false);
    expect(r.ms).toBe(340);
  });
});

describe('chargeTimer generik', () => {
  it('memakai ambang kustom', () => {
    expect(chargeTimer(700, true, 100, 800)).toEqual({ ms: 800, hit: true });
    expect(chargeTimer(700, true, 50, 800)).toEqual({ ms: 750, hit: false });
  });
});
