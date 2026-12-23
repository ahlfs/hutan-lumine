import { describe, it, expect } from 'vitest';
import { enemyDeathPlan, playerDeathPlan } from '../src/systems/deathPlan';
import { TUNING } from '../src/config';

describe('enemyDeathPlan', () => {
  it('slime diinjak: gepeng (squash), tanpa putaran, tanpa jarak jatuh', () => {
    const p = enemyDeathPlan('slime');
    expect(p.squashY).toBeLessThan(0.3);
    expect(p.squashX).toBeGreaterThan(1);
    expect(p.spin).toBe(false);
    expect(p.dropPx).toBe(0);
    expect(p.burst.count).toBeGreaterThan(0);
  });

  it('moth diinjak: berputar dan jatuh, tidak digepeng', () => {
    const p = enemyDeathPlan('moth');
    expect(p.spin).toBe(true);
    expect(p.dropPx).toBeGreaterThan(30);
    expect(p.squashY).toBe(1);
  });

  it('tumbuhan diinjak: tumbang layu (miring + gepeng), tanpa putaran', () => {
    const p = enemyDeathPlan('plant');
    expect(p.spin).toBe(false);
    expect(p.squashY).toBeLessThan(0.4);
    expect(p.dropPx).toBe(0);
    expect(p.durationMs).toBeLessThanOrEqual(TUNING.respawnDelayMs);
    expect(p.burst.count).toBeGreaterThan(0);
  });

  it('boss: goyang lebih lama dan runtuh', () => {
    const p = enemyDeathPlan('boss');
    expect(p.shakeMs).toBeGreaterThan(0);
    expect(p.squashY).toBeLessThan(0.5);
    expect(p.durationMs).toBeGreaterThan(enemyDeathPlan('slime').durationMs);
    expect(p.burst.count).toBeGreaterThan(enemyDeathPlan('slime').burst.count);
  });
});

describe('playerDeathPlan', () => {
  it('kena musuh: terpental ke atas lalu pudar sebelum respawn', () => {
    const p = playerDeathPlan('hit');
    expect(p.knockbackVy).toBeLessThan(0);
    expect(p.knockbackVx).toBeGreaterThan(0);
    expect(p.durationMs).toBeLessThanOrEqual(TUNING.respawnDelayMs);
  });

  it('jatuh jurang: tanpa knockback, berputar', () => {
    const p = playerDeathPlan('fall');
    expect(p.knockbackVy).toBe(0);
    expect(p.knockbackVx).toBe(0);
    expect(p.spin).toBe(true);
    expect(p.durationMs).toBeLessThanOrEqual(TUNING.respawnDelayMs);
  });

  it('game over: animasi lebih panjang dan selesai sebelum layar GameOver', () => {
    const p = playerDeathPlan('gameover');
    expect(p.durationMs).toBeLessThanOrEqual(TUNING.gameOverDelayMs);
    expect(p.durationMs).toBeGreaterThan(playerDeathPlan('hit').durationMs);
    expect(p.burst.count).toBeGreaterThan(playerDeathPlan('hit').burst.count);
  });

  it('setiap rencana memakai warna palet', () => {
    for (const plan of [playerDeathPlan('hit'), playerDeathPlan('fall'), enemyDeathPlan('boss')]) {
      expect(plan.burst.colors.length).toBeGreaterThan(0);
      for (const c of plan.burst.colors) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});
