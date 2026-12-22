import { TUNING } from '../config';

/**
 * True bila lingkaran (cx, cy, radius) menyentuh atau memotong rect (x, y, w, h).
 * Titik kontak pada tepi dihitung beririsan; radius 0 dianggap tidak menyinari apa pun.
 */
export function circleIntersectsRect(
  cx: number,
  cy: number,
  radius: number,
  x: number,
  y: number,
  w: number,
  h: number,
): boolean {
  if (!(radius > 0)) return false;
  const nearestX = Math.max(x, Math.min(cx, x + w));
  const nearestY = Math.max(y, Math.min(cy, y + h));
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy <= radius * radius;
}

/**
 * Animasi radius glow linear: 0 → glowRadius dalam glowOnMs, glowRadius → 0 dalam glowOffMs.
 * `on` adalah apakah glow sedang memancar (dari stepEnergy).
 */
export function stepGlowRadius(current: number, on: boolean, dtMs: number): number {
  const target = on ? TUNING.glowRadius : 0;
  if (current === target) return target;
  const dt = Math.max(0, dtMs);
  const spanMs = on ? TUNING.glowOnMs : TUNING.glowOffMs;
  const rate = TUNING.glowRadius / spanMs; // px per ms
  const delta = rate * dt;
  if (current < target) return Math.min(target, current + delta);
  return Math.max(target, current - delta);
}
