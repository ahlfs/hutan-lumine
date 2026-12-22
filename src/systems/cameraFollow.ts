import { VIEW } from '../config';

export interface CameraPoint {
  x: number;
  y: number;
}

export interface CameraSize {
  w: number;
  h: number;
}

/**
 * Deadzone default: 48 px horizontal (pemain bebas bergerak di sepertiga tengah layar),
 * 96 px vertikal (±48 px dari tengah layar).
 */
export const DEFAULT_DEADZONE: CameraSize = { w: 48, h: 96 };

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

function clampScroll(x: number, y: number, world: CameraSize, view: CameraSize): CameraPoint {
  const maxX = Math.max(0, world.w - view.w);
  const maxY = Math.max(0, world.h - view.h);
  return { x: clamp(x, 0, maxX), y: clamp(y, 0, maxY) };
}

/**
 * Penyesuaian vertikal saat pemain menapak digeser bertahap, maksimal sekian piksel
 * per frame. Mendarat di pijakan yang lebih tinggi tidak membuat layar melompat sekali
 * jalan: kamera menyusul pelan selama beberapa frame.
 */
export const VERTICAL_SETTLE_PX = 2;

/**
 * Geser scroll kamera (integer) seminimal mungkin agar `target` tetap di dalam deadzone.
 * Semua hitungan memakai `Math.floor` pada target — sama dengan pembulatan sprite di
 * renderer — sehingga posisi pemain di layar stabil (tanpa jitter 1 px).
 *
 * Vertikal hanya diperbarui saat `grounded` (atau saat pemain jatuh melewati tepi
 * bawah): kamera tidak pernah naik mengikuti lompatan, jadi lompatan tidak membuat
 * seluruh layar ikut bergoyang. `verticalStep` membatasi langkah vertikal saat menapak.
 */
export function followCamera(
  scroll: CameraPoint,
  target: CameraPoint,
  world: CameraSize,
  grounded = true,
  deadzone: CameraSize = DEFAULT_DEADZONE,
  view: CameraSize = { w: VIEW.w, h: VIEW.h },
  verticalStep = Number.POSITIVE_INFINITY,
): CameraPoint {
  const halfW = Math.floor(view.w / 2);
  const halfH = Math.floor(view.h / 2);
  const dzW = Math.floor(deadzone.w / 2);
  const dzH = Math.floor(deadzone.h / 2);

  const tx = Math.floor(target.x);
  const ty = Math.floor(target.y);
  let sx = Math.round(scroll.x);
  let sy = Math.round(scroll.y);

  if (tx - sx < halfW - dzW) sx = tx - (halfW - dzW);
  else if (tx - sx > halfW + dzW) sx = tx - (halfW + dzW);

  const screenY = ty - sy;
  if (!grounded) {
    if (screenY > halfH + dzH) {
      // Jatuh melewati tepi bawah: kamera ikut turun agar pemain tetap terlihat.
      sy = ty - (halfH + dzH);
    }
  } else {
    let want = sy;
    if (screenY < halfH - dzH) want = ty - (halfH - dzH);
    else if (screenY > halfH + dzH) want = ty - (halfH + dzH);
    if (want !== sy) {
      const step = Math.min(Math.abs(want - sy), Math.max(1, verticalStep));
      sy += Math.sign(want - sy) * step;
    }
  }

  return clampScroll(sx, sy, world, view);
}

/** Posisi scroll yang menengahkan target (dipakai saat level dimulai dan respawn). */
export function centerCamera(
  target: CameraPoint,
  world: CameraSize,
  view: CameraSize = { w: VIEW.w, h: VIEW.h },
): CameraPoint {
  const sx = Math.floor(target.x) - Math.floor(view.w / 2);
  const sy = Math.floor(target.y) - Math.floor(view.h / 2);
  return clampScroll(sx, sy, world, view);
}
