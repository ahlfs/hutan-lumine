import { TUNING } from '../config';

/** Opasitas topeng kegelapan sebelum lubang cahaya digerus. */
export const DARK_ALPHA = 0.92;
/**
 * Kegelapan digerus bertingkat: ERASE_RINGS lingkaran konsentris, radius makin kecil
 * ke dalam, masing-masing mengurangi alpha sebesar RING_ALPHA. Karena ERASE = dst*(1-srcAlpha),
 * pusat lubang hampir bersih sedangkan tepinya tetap gelap -> cahaya lentera lembut,
 * bukan piringan terang bertepi tajam.
 */
export const ERASE_RINGS = 12;
export const RING_POWER = 0.85;
/** Alpha cincin terluar kecil supaya batas cahaya tidak tampak bertepi. */
export const RING_ALPHA_EDGE = 0.08;
/** Tambahan alpha cincin terkuat (paling dalam) di atas RING_ALPHA_EDGE. */
export const RING_ALPHA_CENTRE = 0.42;

/** Radius (px) cincin erase ke-k (1 = terdalam .. ERASE_RINGS = terluar) untuk radius glow R. */
export function eraseRingRadius(radius: number, k: number): number {
  return radius * Math.pow(k / ERASE_RINGS, RING_POWER);
}

/** Alpha erase cincin ke-k: paling kuat di dalam, melemah kuadratik ke tepi. */
export function eraseRingAlpha(k: number): number {
  const x = k / ERASE_RINGS;
  const t = 1 - x;
  return RING_ALPHA_EDGE + RING_ALPHA_CENTRE * t * t;
}

/**
 * Sisa alpha kegelapan pada jarak `distance` dari pusat cahaya ber-radius `radius`.
 * Model multiplikatif ERASE: tiap cincin yang mencakup jarak itu menggandakan
 * alpha dengan (1 - eraseRingAlpha(k)).
 */
export function darknessRemainingAt(distance: number, radius: number, baseAlpha = DARK_ALPHA): number {
  if (!(radius > 0)) return baseAlpha;
  if (distance >= radius) return baseAlpha;
  let rem = baseAlpha;
  for (let k = 1; k <= ERASE_RINGS; k++) {
    if (eraseRingRadius(radius, k) >= distance) rem *= 1 - eraseRingAlpha(k);
  }
  return rem;
}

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
