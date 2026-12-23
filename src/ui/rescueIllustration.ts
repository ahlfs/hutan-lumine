import Phaser from 'phaser';
import { colorOf, PALETTE } from '../palette';
import { addHalo, ensureFxTextures, FX } from './fx';

export interface RescueOpts {
  /** Titik tengah pangkal pohon (default tengah layar). */
  x?: number;
  /** Garis tanah ilustrasi (default 152). */
  groundY?: number;
  depth?: number;
}

export interface RescueIllustration {
  root: Phaser.GameObjects.Container;
  /** Anak desa yang berdiri di dalam bukaan akar (animasi `child_wave`). */
  child: Phaser.GameObjects.Sprite;
  /** Penjelajah yang menyinari akar dengan lentera (animasi `glow`). */
  hero: Phaser.GameObjects.Sprite;
  /** Halo lentera di ujung tongkat penjelajah. */
  lantern: Phaser.GameObjects.Image;
}

/** Jarak relatif terhadap titik (x, groundY). */
const REL = {
  heroX: -110,
  heroY: -32,
  lanternDx: 12,
  lanternDy: -16,
  childX: 0,
  childY: -34,
} as const;

const HERO_SCALE = 2;
const CHILD_SCALE = 2;

type Pt = { x: number; y: number };

/** Setengah lebar batang per tinggi (y negatif = ke atas): pangkal melebar lalu menyempit. */
const TRUNK_WIDTHS: ReadonlyArray<[number, number]> = [
  [0, 42],
  [-10, 35],
  [-24, 29],
  [-44, 24],
  [-68, 20],
  [-90, 17],
  [-106, 21],
];

function trunkOutline(scale: number): Pt[] {
  const left = TRUNK_WIDTHS.map(([y, w]) => ({ x: -w * scale, y }));
  const right = TRUNK_WIDTHS.slice().reverse().map(([y, w]) => ({ x: w * scale, y }));
  return [...left, ...right];
}

/** Band vertikal di sisi kiri batang (kena cahaya lentera). */
function trunkBand(inner: number, outer: number): Pt[] {
  const left = TRUNK_WIDTHS.map(([y, w]) => ({ x: -w * outer, y }));
  const right = TRUNK_WIDTHS.slice().reverse().map(([y, w]) => ({ x: -w * inner, y }));
  return [...left, ...right];
}

/** Deretan lingkaran sepanjang kurva akar; `shade` menggeser sorot ke atas-kiri. */
function rootCurve(
  g: Phaser.GameObjects.Graphics,
  pts: Array<[number, number, number]>,
  color: number,
  shade = false,
): void {
  g.fillStyle(color, 1);
  for (const [x, y, r] of pts) {
    const rr = shade ? Math.max(1, r - 2.5) : r;
    g.fillCircle(shade ? x - 2 : x, shade ? y - 2.5 : y, rr);
  }
}

/**
 * Ilustrasi penyelamatan di layar penutup: Jantung Hutan dengan bukaan akar
 * yang terbuka, anak desa berdiri di dalamnya, penjelajah di kiri menyinari
 * bukaan itu dengan lentera. Pohon digambar dari bentuk grafis sederhana
 * (warna palet terkunci); anak dan penjelajah memakai sprite atlas.
 */
export function addRescueIllustration(scene: Phaser.Scene, opts: RescueOpts = {}): RescueIllustration {
  ensureFxTextures(scene);
  const cx = opts.x ?? 240;
  const gy = opts.groundY ?? 152;
  const depth = opts.depth ?? -12;
  const root = scene.add.container(cx, gy).setDepth(depth);

  // ---------------------------------------------------------------- kanopi belakang
  const canopyBack = scene.add.graphics();
  canopyBack.fillStyle(colorOf(PALETTE[4]), 1);
  canopyBack.fillEllipse(0, -98, 108, 42);
  canopyBack.fillEllipse(-40, -92, 82, 40);
  canopyBack.fillEllipse(40, -94, 86, 40);
  for (const [dx, dy, r] of [
    [-72, -90, 13], [-52, -108, 12], [-24, -112, 11],
    [0, -114, 13], [24, -111, 11], [50, -110, 12], [72, -92, 14],
  ]) {
    canopyBack.fillCircle(dx, dy, r);
  }
  canopyBack.fillStyle(colorOf(PALETTE[5]), 1);
  canopyBack.fillEllipse(-32, -96, 58, 26);
  canopyBack.fillEllipse(32, -98, 62, 26);
  canopyBack.fillEllipse(0, -106, 64, 20);
  for (const [dx, dy, r] of [[-52, -101, 8], [46, -103, 9], [0, -110, 9]]) {
    canopyBack.fillCircle(dx, dy, r);
  }
  canopyBack.fillStyle(colorOf(PALETTE[6]), 0.8);
  canopyBack.fillEllipse(-24, -102, 28, 10);
  canopyBack.fillEllipse(26, -104, 30, 10);
  canopyBack.fillStyle(colorOf(PALETTE[7]), 0.85);
  for (const [dx, dy] of [
    [-60, -104], [-42, -112], [-14, -118], [10, -117], [34, -112], [56, -102],
    [-28, -94], [28, -94], [0, -104], [-6, -110], [16, -108],
  ]) {
    canopyBack.fillRect(dx, dy, 2, 2);
  }

  // ---------------------------------------------------------------- akar yang menjalar di tanah
  const roots = scene.add.graphics();
  for (const sign of [-1, 1]) {
    const shadeCol = sign < 0 ? colorOf(PALETTE[3]) : colorOf(PALETTE[1]);
    const baseCol = colorOf(PALETTE[2]);
    const pts: Array<[number, number, number]> = [
      [sign * 26, -10, 13], [sign * 38, -7, 11], [sign * 50, -4, 9],
      [sign * 61, -2, 7], [sign * 70, 0, 5], [sign * 78, 1, 3],
    ];
    rootCurve(roots, pts, shadeCol, true);
    rootCurve(roots, pts, baseCol);
  }
  // akar yang membingkai bukaan (dari lengkung atas turun ke tanah)
  for (const sign of [-1, 1]) {
    const shadeCol = sign < 0 ? colorOf(PALETTE[3]) : colorOf(PALETTE[1]);
    const pts: Array<[number, number, number]> = [
      [sign * 16, -68, 7], [sign * 22, -56, 8], [sign * 25, -42, 8],
      [sign * 24, -28, 8], [sign * 20, -14, 8], [sign * 14, -4, 8],
    ];
    rootCurve(roots, pts, shadeCol, true);
    rootCurve(roots, pts, colorOf(PALETTE[2]));
  }

  // ---------------------------------------------------------------- batang
  const trunk = scene.add.graphics();
  trunk.fillStyle(colorOf(PALETTE[0]), 0.5);
  trunk.fillEllipse(0, 3, 150, 24);
  trunk.fillStyle(colorOf(PALETTE[2]), 1);
  trunk.fillPoints(trunkOutline(1), true);
  // sisi kiri kena cahaya lentera
  trunk.fillStyle(colorOf(PALETTE[3]), 1);
  trunk.fillPoints(trunkBand(0.52, 1), true);
  // sisi kanan gelap
  trunk.fillStyle(colorOf(PALETTE[1]), 0.92);
  trunk.fillPoints(trunkBand(-1, -0.55), true);
  // serat kulit kayu melengkung mengikuti batang
  trunk.fillStyle(colorOf(PALETTE[1]), 0.72);
  for (const [x, y, h] of [
    [-18, -98, 16], [-10, -92, 20], [2, -100, 14], [10, -82, 22],
    [-20, -66, 18], [5, -58, 18], [-12, -52, 14], [16, -46, 14],
    [-24, -30, 16], [11, -26, 12], [-1, -36, 10], [-28, -14, 10],
  ]) {
    trunk.fillRect(x, y, 2, h);
  }
  trunk.fillStyle(colorOf(PALETTE[3]), 0.85);
  for (const [x, y, h] of [[-22, -88, 12], [-24, -60, 14], [-26, -40, 12], [-30, -22, 10]]) {
    trunk.fillRect(x, y, 1, h);
  }
  // lumut di pangkal batang
  trunk.fillStyle(colorOf(PALETTE[5]), 1);
  trunk.fillEllipse(-30, -8, 30, 14);
  trunk.fillEllipse(32, -10, 28, 12);
  trunk.fillStyle(colorOf(PALETTE[6]), 0.9);
  trunk.fillEllipse(-32, -11, 16, 6);
  trunk.fillEllipse(30, -13, 14, 5);

  // ---------------------------------------------------------------- bukaan akar
  const arch = scene.add.graphics();
  // bibir akar (bingkai)
  arch.fillStyle(colorOf(PALETTE[2]), 1);
  arch.fillEllipse(0, -48, 68, 66);
  arch.fillRect(-34, -48, 68, 48);
  arch.fillStyle(colorOf(PALETTE[3]), 1);
  arch.fillEllipse(0, -48, 60, 58);
  arch.fillRect(-30, -48, 60, 48);
  // dinding dalam bukaan: makin ke dalam makin gelap
  arch.fillStyle(colorOf(PALETTE[1]), 1);
  arch.fillEllipse(0, -48, 52, 52);
  arch.fillRect(-26, -48, 52, 48);
  arch.fillStyle(colorOf(PALETTE[0]), 1);
  arch.fillEllipse(0, -44, 40, 42);
  arch.fillRect(-20, -44, 40, 44);
  // pantulan cahaya lentera di dinding kiri bukaan
  arch.fillStyle(colorOf(PALETTE[8]), 0.4);
  arch.fillRect(-26, -46, 2, 38);
  arch.fillStyle(colorOf(PALETTE[9]), 0.35);
  arch.fillRect(-24, -44, 1, 26);
  // tanah kecil di dalam bukaan (anak berdiri di atasnya)
  arch.fillStyle(colorOf(PALETTE[4]), 1);
  arch.fillEllipse(0, -1, 54, 12);
  arch.fillStyle(colorOf(PALETTE[5]), 1);
  arch.fillEllipse(0, -3, 44, 8);

  // helai akar tipis yang masih menggantung di lengkung atas
  const threads = scene.add.graphics();
  for (const [x, len] of [[-13, 9], [-8, 15], [-3, 7], [2, 13], [7, 18], [11, 8], [15, 6]]) {
    threads.fillStyle(colorOf(PALETTE[3]), 0.95);
    threads.fillRect(x, -68, 1, len);
    threads.fillStyle(colorOf(PALETTE[4]), 1);
    threads.fillRect(x, -68 + len - 2, 1, 2);
  }

  // ---------------------------------------------------------------- kanopi depan (menutup ujung batang)
  const canopyFront = scene.add.graphics();
  canopyFront.fillStyle(colorOf(PALETTE[4]), 1);
  canopyFront.fillEllipse(-28, -96, 44, 20);
  canopyFront.fillEllipse(28, -98, 48, 20);
  canopyFront.fillEllipse(0, -104, 54, 18);
  canopyFront.fillStyle(colorOf(PALETTE[5]), 1);
  canopyFront.fillEllipse(-24, -99, 30, 12);
  canopyFront.fillEllipse(26, -101, 32, 12);
  canopyFront.fillStyle(colorOf(PALETTE[6]), 0.8);
  canopyFront.fillEllipse(-20, -101, 16, 6);
  canopyFront.fillEllipse(22, -103, 18, 6);
  canopyFront.fillStyle(colorOf(PALETTE[7]), 0.85);
  for (const [dx, dy] of [[-38, -100], [-12, -106], [16, -107], [40, -101], [2, -112]]) {
    canopyFront.fillRect(dx, dy, 2, 2);
  }

  // ---------------------------------------------------------------- anak desa + cahaya bukaan
  const childHalo = addHalo(scene, 0, -36, PALETTE[8], 2.4, 0.32);
  scene.tweens.add({
    targets: childHalo,
    alpha: 0.46,
    scale: 2.9,
    duration: 2100,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  const child = scene.add
    .sprite(REL.childX, REL.childY, 'child', 'idle_0')
    .setScale(CHILD_SCALE)
    .play('child_wave');
  scene.tweens.add({
    targets: child,
    y: REL.childY - 2,
    duration: 1600,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  // ---------------------------------------------------------------- tanah
  const ground = scene.add.graphics();
  ground.fillStyle(colorOf(PALETTE[0]), 0.45);
  ground.fillEllipse(0, 6, 260, 26);
  ground.fillStyle(colorOf(PALETTE[4]), 1);
  ground.fillEllipse(0, 2, 252, 24);
  ground.fillStyle(colorOf(PALETTE[5]), 1);
  ground.fillEllipse(0, -1, 224, 16);
  ground.fillStyle(colorOf(PALETTE[6]), 0.6);
  for (const [dx, dy, w] of [
    [-96, -6, 6], [-74, -8, 4], [-52, -7, 5], [-30, -6, 5], [22, -7, 5],
    [50, -8, 4], [78, -6, 6], [100, -5, 3],
  ]) {
    ground.fillRect(dx, dy, w, 1);
  }
  ground.fillStyle(colorOf(PALETTE[5]), 1);
  for (const [dx, h] of [
    [-108, 5], [-98, 8], [-88, 4], [-70, 6], [-58, 4], [-40, 4],
    [36, 5], [48, 7], [62, 4], [88, 6], [102, 5], [114, 4],
  ]) {
    ground.fillRect(dx, -8 - h, 1, h);
  }

  // jamur berpendar di kanan (hutan yang sudah pulih)
  const shrooms = scene.add.graphics();
  for (const [mx, my, r] of [[88, -8, 5], [102, -5, 4], [76, -4, 3]]) {
    shrooms.fillStyle(colorOf(PALETTE[9]), 0.9);
    shrooms.fillRect(mx, my - 4, 1, 4);
    shrooms.fillStyle(colorOf(PALETTE[8]), 1);
    shrooms.fillEllipse(mx + 1, my - 5, r * 2, r * 1.4);
    shrooms.fillStyle(colorOf(PALETTE[10]), 0.8);
    shrooms.fillRect(mx - 1, my - 6, 1, 1);
  }
  const shroomHalo = addHalo(scene, 92, -10, PALETTE[8], 1.8, 0.22);
  scene.tweens.add({
    targets: shroomHalo,
    alpha: 0.36,
    duration: 2400,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  // ---------------------------------------------------------------- penjelajah + lentera
  const hero = scene.add
    .sprite(REL.heroX, REL.heroY, 'hero', 'glow_0')
    .setScale(HERO_SCALE)
    .play('glow');
  scene.tweens.add({
    targets: hero,
    y: REL.heroY - 1,
    duration: 1400,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  const lx = REL.heroX + REL.lanternDx;
  const ly = REL.heroY + REL.lanternDy;
  // sorot cahaya dari lentera ke bukaan (negatif: digambar sebelum lentera)
  const beam = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
  beam.fillStyle(colorOf(PALETTE[8]), 0.1);
  beam.fillPoints([{ x: lx, y: ly }, { x: -6, y: -68 }, { x: -6, y: -6 }], true);
  beam.fillStyle(colorOf(PALETTE[9]), 0.07);
  beam.fillPoints([{ x: lx, y: ly }, { x: -14, y: -56 }, { x: -14, y: -20 }], true);
  scene.tweens.add({ targets: beam, alpha: 0.75, duration: 1500, yoyo: true, repeat: -1 });

  const lantern = addHalo(scene, lx, ly, PALETTE[9], 2.2, 0.55);
  scene.tweens.add({
    targets: lantern,
    alpha: 0.8,
    scale: 2.7,
    duration: 1100,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  // spora cahaya naik pelan dari bukaan akar
  const motes = scene.add.particles(cx, gy - 30, FX.dot, {
    x: { min: -22, max: 22 },
    y: { min: -8, max: 24 },
    lifespan: { min: 1600, max: 3000 },
    speedY: { min: -26, max: -8 },
    speedX: { min: -6, max: 6 },
    scale: { start: 0.7, end: 0.2 },
    alpha: { start: 0.85, end: 0 },
    frequency: 220,
    quantity: 1,
    tint: [colorOf(PALETTE[9]), colorOf(PALETTE[10]), colorOf(PALETTE[14])],
    blendMode: 'ADD',
  });
  motes.setDepth(depth + 1);

  root.add([
    canopyBack,
    roots,
    trunk,
    ground,
    arch,
    threads,
    beam,
    childHalo,
    child,
    canopyFront,
    shrooms,
    shroomHalo,
    hero,
    lantern,
  ]);
  return { root, child, hero, lantern };
}
