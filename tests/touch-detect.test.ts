import { describe, it, expect } from 'vitest';
import { isTouchDevice, type TouchEnv } from '../src/ui/touchDetect';

describe('isTouchDevice', () => {
  it('true saat pointer coarse', () => {
    const env: TouchEnv = { matchMedia: (q) => ({ matches: q.includes('coarse') }), navigator: { maxTouchPoints: 0 } };
    expect(isTouchDevice(env)).toBe(true);
  });

  it('false di desktop (pointer halus, tanpa titik sentuh)', () => {
    const env: TouchEnv = { matchMedia: () => ({ matches: false }), navigator: { maxTouchPoints: 0 } };
    expect(isTouchDevice(env)).toBe(false);
  });

  it('true bila ada maxTouchPoints meski pointer halus', () => {
    const env: TouchEnv = { matchMedia: () => ({ matches: false }), navigator: { maxTouchPoints: 5 } };
    expect(isTouchDevice(env)).toBe(true);
  });

  it('false aman bila matchMedia tidak ada', () => {
    expect(isTouchDevice({ navigator: { maxTouchPoints: 0 } })).toBe(false);
    expect(isTouchDevice({})).toBe(false);
  });

  it('matchMedia melempar → false, bukan crash', () => {
    const env: TouchEnv = {
      matchMedia: () => {
        throw new Error('boom');
      },
      navigator: { maxTouchPoints: 0 },
    };
    expect(isTouchDevice(env)).toBe(false);
  });
});
