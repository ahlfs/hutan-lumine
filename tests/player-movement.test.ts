import { describe, it, expect } from 'vitest';
import { createMotion, stepMotion, type MotionState } from '../src/systems/playerPhysics';
import { TUNING } from '../src/config';

const inp = (
  o: Partial<{ left: boolean; right: boolean; jumpPressed: boolean; jumpHeld: boolean }> = {},
) => ({ left: false, right: false, jumpPressed: false, jumpHeld: false, ...o });

describe('gerak pemain (murni)', () => {
  it('akselerasi sampai runMax lalu drag berhenti', () => {
    let s = createMotion();
    for (let i = 0; i < 60; i++) s = stepMotion(s, inp({ right: true }), 16, TUNING, false);
    expect(s.vx).toBeCloseTo(TUNING.runMax, 0);
    for (let i = 0; i < 60; i++) s = stepMotion(s, inp(), 16, TUNING, false);
    expect(Math.abs(s.vx)).toBeLessThan(1);
  });

  it('kiri menghasilkan kecepatan negatif dan drag menghentikannya', () => {
    let s = createMotion();
    for (let i = 0; i < 30; i++) s = stepMotion(s, inp({ left: true }), 16, TUNING, false);
    expect(s.vx).toBeCloseTo(-TUNING.runMax, 0);
    for (let i = 0; i < 30; i++) s = stepMotion(s, inp(), 16, TUNING, false);
    expect(s.vx).toBe(0);
  });

  it('loncat hanya saat onGround', () => {
    let s = createMotion();
    s = stepMotion(s, inp({ jumpPressed: true, jumpHeld: true }), 16, TUNING, true);
    expect(s.vy).toBeLessThan(-TUNING.jump + 10);
    s = stepMotion(s, inp({ jumpPressed: true, jumpHeld: true }), 50, TUNING, false);
    expect(s.vy).toBeGreaterThan(-TUNING.jump + 10);
  });

  it('coyote time 100ms', () => {
    let s: MotionState = { ...createMotion(), onGround: false, coyoteMs: 0 };
    s = stepMotion(s, inp({ jumpPressed: true, jumpHeld: true }), 16, TUNING, true);
    expect(s.vy).toBeLessThan(0);
  });

  it('coyote kedaluwarsa setelah 100ms di udara', () => {
    let s: MotionState = { ...createMotion(), coyoteMs: TUNING.coyoteMs };
    s = stepMotion(s, inp(), 60, TUNING, false);
    s = stepMotion(s, inp(), 60, TUNING, false);
    expect(s.coyoteMs).toBe(0);
    s = stepMotion(s, inp({ jumpPressed: true, jumpHeld: true }), 16, TUNING, false);
    expect(s.vy).toBeGreaterThan(0);
  });

  it('jump cut memotong rise saat tombol dilepas', () => {
    let s = createMotion();
    s = stepMotion(s, inp({ jumpPressed: true, jumpHeld: true }), 16, TUNING, true);
    expect(s.vy).toBeLessThan(-TUNING.jump + 10);
    s = stepMotion(s, inp(), 16, TUNING, false);
    expect(s.vy).toBeCloseTo(-TUNING.jump * TUNING.jumpCut, 0);
  });

  it('jump buffer menyimpan tekanan singkat sebelum mendarat', () => {
    let s = createMotion();
    s = stepMotion(s, inp({ jumpPressed: true, jumpHeld: true }), 16, TUNING, false);
    expect(s.vy).toBeGreaterThan(0);
    s = stepMotion(s, inp({ jumpHeld: true }), 16, TUNING, true);
    expect(s.vy).toBeLessThan(0);
  });
});

describe('gerak pemain menempel tembok (murni)', () => {
  const walls = (o: Partial<{ left: boolean; right: boolean }>) => ({ left: false, right: false, ...o });

  it('menekan arah tembok menghentikan vx dan tidak menambah kecepatan', () => {
    let s: MotionState = { ...createMotion(), vx: TUNING.runMax };
    for (let i = 0; i < 10; i++) {
      s = stepMotion(s, inp({ right: true }), 16, TUNING, true, walls({ right: true }));
    }
    expect(s.vx).toBe(0);
  });

  it('tembok di kanan tidak menghalangi gerak ke kiri', () => {
    let s = createMotion();
    for (let i = 0; i < 20; i++) {
      s = stepMotion(s, inp({ left: true }), 16, TUNING, true, walls({ right: true }));
    }
    expect(s.vx).toBeLessThan(-TUNING.runMax + 1);
  });

  it('tembok di kiri menghentikan gerak ke kiri saja', () => {
    let s: MotionState = { ...createMotion(), vx: -TUNING.runMax };
    s = stepMotion(s, inp({ left: true }), 16, TUNING, true, walls({ left: true }));
    expect(s.vx).toBe(0);
    s = stepMotion(s, inp({ right: true }), 16, TUNING, true, walls({ left: true }));
    expect(s.vx).toBeGreaterThan(0);
  });

  it('menempel tembok tidak membatalkan lompatan', () => {
    let s = createMotion();
    s = stepMotion(s, inp({ right: true, jumpPressed: true, jumpHeld: true }), 16, TUNING, true, walls({ right: true }));
    expect(s.vx).toBe(0);
    expect(s.vy).toBeLessThan(-TUNING.jump + 10);
    expect(s.jumping).toBe(true);
  });
});
