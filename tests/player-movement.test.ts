import { describe, it, expect } from 'vitest';
import { createMotion, stepMotion, type MotionState } from '../src/systems/playerPhysics';
import { TUNING } from '../src/config';
import { devLevel } from '../src/levels/devLevel';
import { parseLevel } from '../src/levels/schema';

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

describe('level uji', () => {
  it('devLevel valid dan punya semua entity wajib', () => {
    const parsed = parseLevel(devLevel);
    expect(parsed.tiles[0]).toHaveLength(devLevel.width);
    expect(devLevel.rows.every((r) => r.length === devLevel.width)).toBe(true);
    const types = devLevel.entities.map((e) => e.type);
    expect(types).toContain('player_start');
    expect(types).toContain('enemy_slime');
    expect(types).toContain('spore');
    expect(types).toContain('checkpoint');
    expect(types).toContain('goal_portal');
  });
});
