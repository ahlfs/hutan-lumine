import { describe, it, expect } from 'vitest';
import { shouldStomp } from '../src/systems/encounterLogic';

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
