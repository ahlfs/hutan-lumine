import { LANTERN } from '../config';

/**
 * Titik world pusat lentera (sumber cahaya glow) dari posisi pusat sprite hero.
 * Saat sprite dicerminkan (flipX) offset x ikut terbalik, sumbu y tetap.
 */
export function lanternPoint(
  x: number,
  y: number,
  flipX: boolean,
  offset: { x: number; y: number } = LANTERN,
): { x: number; y: number } {
  return { x: x + (flipX ? -offset.x : offset.x), y: y + offset.y };
}
