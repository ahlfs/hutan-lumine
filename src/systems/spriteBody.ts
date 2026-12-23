import type Phaser from 'phaser';

/** Kotak dalam koordinat frame sprite: piksel (x, y) pojok kiri-atas, ukuran w x h. */
export interface FrameBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Kotak fisika musuh mengikuti siluet yang benar-benar tergambar (batas kotak
 * piksel opak pada frame-frame geraknya, lihat tools/asset_pipeline/gen_programmatic.py).
 * Tanpa ini Arcade memakai seluruh frame 24x24 termasuk ruang kosong: slime terhitung
 * 8 px di atas kepalanya dan moth 6 px di bawah sayapnya, sehingga pemain kena saat
 * terlihat masih ada celah.
 *
 * Semua frame musuh berukuran 24x24.
 */
export const ENEMY_BODY: Record<'slime' | 'moth' | 'plant', FrameBox> = {
  // Siluet slime: x 3..20, y 8..22.
  slime: { x: 3, y: 8, w: 18, h: 15 },
  // Siluet moth saat sayap terkembang: x 1..22, y 1..18.
  moth: { x: 1, y: 1, w: 22, h: 18 },
  // Siluet tumbuhan: x 0..23, y 3..23.
  plant: { x: 0, y: 3, w: 24, h: 21 },
};

/** Pasang kotak fisika (ukuran + offset) pada sprite dari kotak koordinat frame. */
export function setFrameBody(sprite: Phaser.Physics.Arcade.Sprite, box: FrameBox): void {
  const body = sprite.body as Phaser.Physics.Arcade.Body;
  body.setSize(box.w, box.h, false);
  body.setOffset(box.x, box.y);
}
