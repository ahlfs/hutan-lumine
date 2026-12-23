/**
 * Matematika lemparan spora dari SporePlant (murni, tanpa Phaser).
 * Spora terbang dalam busur balistik ke posisi pemain saat tanaman menembak.
 */

/** Jangkauan tembak tanaman (px, horizontal) dan jarak vertikal maksimum. */
export const PLANT = {
  range: 110,
  /** Di bawah jarak horizontal ini tanaman tidak menembak (titik kosong / tepat di atasnya). */
  minDx: 24,
  maxDy: 96,
  cooldownMs: 1800,
  firstDelayMs: 450,
  /** Acuan lama terbang: jarak horizontal 90 px ditempuh ~1 detik. */
  flightRefPx: 90,
  minFlightS: 0.55,
  maxFlightS: 1.05,
  shotScale: 0.85,
} as const;

export interface LobState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ageMs: number;
}

export interface LobPlan {
  vx: number;
  vy: number;
  flightS: number;
}

/**
 * Kecepatan awal agar spora dari `from` mendarat di `to` setelah `flightS` detik
 * dengan gravitasi `gravity` (y(t) = y0 + vy·t + ½g·t²).
 * Lama terbang dipilih dari jarak horizontal supaya lemparan dekat cepat dan
 * lemparan jauh melengkung tinggi, tanpa pernah lebih lama dari maxFlightS.
 */
export function planLob(from: { x: number; y: number }, to: { x: number; y: number }, gravity: number): LobPlan {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const flightS = Math.min(
    PLANT.maxFlightS,
    Math.max(PLANT.minFlightS, Math.abs(dx) / PLANT.flightRefPx),
  );
  const vx = dx / flightS;
  const vy = (dy - 0.5 * gravity * flightS * flightS) / flightS;
  return { vx, vy, flightS };
}

/** Majukan satu langkah busur (semi-implisit Euler: posisi dulu, lalu gravitasi). */
export function stepLob(state: LobState, dtMs: number, gravity: number): LobState {
  const dt = Math.max(0, dtMs) / 1000;
  return {
    x: state.x + state.vx * dt,
    y: state.y + state.vy * dt,
    vx: state.vx,
    vy: state.vy + gravity * dt,
    ageMs: state.ageMs + Math.max(0, dtMs),
  };
}

/** Apakah pemain berada dalam jangkauan tembak (horizontal + ketinggian)? */
export function inPlantRange(
  plant: { x: number; y: number },
  target: { x: number; y: number },
): boolean {
  const dx = Math.abs(target.x - plant.x);
  return dx >= PLANT.minDx && dx <= PLANT.range && Math.abs(target.y - plant.y) <= PLANT.maxDy;
}
