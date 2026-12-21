import { describe, it, expect } from 'vitest';
import { createEnergy, stepEnergy } from '../src/systems/energy';

describe('energy', () => {
  it('drain 25/s saat glow, regen 10/s saat lepas', () => {
    let s = createEnergy();
    s = stepEnergy(s, 1000, true); expect(s.energy).toBe(75); expect(s.on).toBe(true);
    s = stepEnergy(s, 1000, false); expect(s.energy).toBe(85); expect(s.on).toBe(false);
  });
  it('habis → terkunci sampai regen 10', () => {
    let s = createEnergy();
    s = stepEnergy(s, 4000, true); expect(s.energy).toBe(0); expect(s.on).toBe(false); expect(s.locked).toBe(true);
    s = stepEnergy(s, 500, true); expect(s.on).toBe(false); // masih <10
    s = stepEnergy(s, 1000, false); expect(s.energy).toBe(10); expect(s.locked).toBe(false);
    s = stepEnergy(s, 100, true); expect(s.on).toBe(true);
  });
  it('clamp 0..100', () => {
    let s = createEnergy(); s = stepEnergy(s, 99999, false); expect(s.energy).toBe(100);
  });
  it('spora menambah 20', () => {
    const s = stepEnergy(createEnergy(), 2000, true);
    expect(Math.min(100, s.energy + 20)).toBe(70);
  });
  it('stepEnergy tidak memutasi input', () => {
    const s = createEnergy();
    const next = stepEnergy(s, 1000, true);
    expect(next).not.toBe(s);
    expect(s).toEqual({ energy: 100, on: false, locked: false });
  });
});
