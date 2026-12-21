import { TUNING, SCORE } from '../config';

export interface RunState {
  lives: number;
  score: number;
  checkpoint: { x: number; y: number } | null;
  dead: boolean;
}

export function createRun(lives: number = TUNING.maxLives): RunState {
  return { lives, score: 0, checkpoint: null, dead: false };
}

export function hit(st: RunState): { state: RunState; gameOver: boolean } {
  const lives = Math.max(0, st.lives - 1);
  return { state: { ...st, lives, dead: true }, gameOver: lives === 0 };
}

export function respawn(st: RunState, x: number, y: number): RunState {
  return { ...st, dead: false, checkpoint: { x, y } };
}

export function addScore(st: RunState, points: number): RunState {
  return { ...st, score: st.score + points };
}

export function clearBonus(st: RunState): { state: RunState; bonus: number } {
  return { state: st, bonus: st.lives * SCORE.lifeBonus };
}
