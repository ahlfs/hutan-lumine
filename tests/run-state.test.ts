import { describe, it, expect } from 'vitest';
import { createRun, hit, respawn, addScore, clearBonus } from '../src/systems/run';
import { TUNING } from '../src/config';

describe('run state', () => {
  it('nyawa berkurang lalu game over', () => {
    let { state, gameOver } = hit(createRun()); expect(state.lives).toBe(2); expect(gameOver).toBe(false);
    ({ state } = hit(state)); ({ state, gameOver } = hit(state)); expect(state.lives).toBe(0); expect(gameOver).toBe(true);
  });
  it('respawn memakai checkpoint', () => {
    const s = respawn({ ...createRun(), dead: true, checkpoint: { x: 5, y: 6 } }, 5, 6);
    expect(s.dead).toBe(false); expect(s.checkpoint).toEqual({ x: 5, y: 6 });
  });
  it('skor dan bonus clear', () => {
    const s = addScore(createRun(), 250); expect(s.score).toBe(250);
    const { bonus } = clearBonus(s); expect(bonus).toBe(1500);
  });
  it('createRun default memakai maxLives', () => {
    expect(createRun()).toEqual({ lives: TUNING.maxLives, score: 0, checkpoint: null, dead: false });
    expect(createRun(1).lives).toBe(1);
  });
  it('hit tidak menurunkan nyawa di bawah 0', () => {
    let { state } = hit(createRun(1));
    expect(state.lives).toBe(0);
    const again = hit(state);
    expect(again.state.lives).toBe(0);
    expect(again.gameOver).toBe(true);
  });
  it('fungsi murni tidak memutasi state', () => {
    const s = createRun();
    hit(s);
    addScore(s, 100);
    respawn(s, 1, 2);
    clearBonus(s);
    expect(s).toEqual({ lives: 3, score: 0, checkpoint: null, dead: false });
  });
});
