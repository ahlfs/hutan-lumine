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
