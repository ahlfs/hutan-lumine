import { SCORE, TUNING } from '../config';
import { addScore, type RunState } from './run';

/** Energi yang diberikan satu spora. */
export const SPORE_ENERGY = 20;

export function collectSpore(run: RunState, energy: number): { run: RunState; energy: number } {
  return {
    run: addScore(run, SCORE.spore),
    energy: Math.min(TUNING.maxEnergy, energy + SPORE_ENERGY),
  };
}

export function stompEnemy(run: RunState): RunState {
  return addScore(run, SCORE.stomp);
}

export function shadeKill(run: RunState): RunState {
  return addScore(run, SCORE.shade);
}

export function defeatBoss(run: RunState): RunState {
  return addScore(run, SCORE.boss);
}

/** Portal hanya aktif bila tidak ada boss hidup di level. */
export function portalOpen(hasBoss: boolean, bossAlive: boolean): boolean {
  return !hasBoss || !bossAlive;
}
