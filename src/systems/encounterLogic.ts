import { TUNING } from '../config';

/** Toleransi kaki pemain di atas garis atas musuh saat frame sebelumnya (px). */
export const STOMP_TOLERANCE_PX = 4;

/**
 * Stomp terjadi bila pemain sedang jatuh, frame sebelumnya kakinya masih di atas
 * (atau tepat di) garis atas musuh, dan sekarang kakinya sudah mencapai/menembus garis itu.
 */
export function shouldStomp(
  playerVy: number,
  prevBottom: number,
  enemyTop: number,
  playerBottom: number,
): boolean {
  if (!(playerVy > 0)) return false;
  if (prevBottom > enemyTop + STOMP_TOLERANCE_PX) return false;
  return playerBottom >= enemyTop;
}

export interface ChargeResult {
  ms: number;
  hit: boolean;
}

/**
 * Timer kumulatif: bertambah selama `inLight`, reset ke 0 saat keluar cahaya.
 * `hit` true pada tick yang melewati ambang.
 */
export function chargeTimer(ms: number, inLight: boolean, dtMs: number, thresholdMs: number): ChargeResult {
  if (!inLight) return { ms: 0, hit: false };
  const next = ms + Math.max(0, dtMs);
  return { ms: next, hit: next >= thresholdMs };
}

/** Timer "kabur" musuh shade: 0.35 s kumulatif dalam radius glow. */
export function shadeTimer(ms: number, inLight: boolean, dtMs: number): ChargeResult {
  return chargeTimer(ms, inLight, dtMs, TUNING.shadeKillMs);
}
