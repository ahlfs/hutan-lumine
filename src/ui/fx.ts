import Phaser from 'phaser';
import { VIEW } from '../config';
import { colorOf, PALETTE } from '../palette';

/** Kunci tekstur efek yang dibuat sekali per game (tanpa berkas aset). */
export const FX = {
  halo: 'fx_halo',
  dot: 'fx_dot',
  pixel: 'fx_pixel',
  vignette: 'fx_vignette',
  shade: 'fx_shade',
} as const;

function radialTexture(
  scene: Phaser.Scene,
  key: string,
  size: number,
  stops: Array<[number, string]>,
): void {
  if (scene.textures.exists(key)) return;
  const canvas = scene.textures.createCanvas(key, size, size);
  if (!canvas) return;
  const ctx = canvas.getContext();
  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  for (const [offset, color] of stops) grad.addColorStop(offset, color);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  canvas.refresh();
}

/** Buat tekstur efek (halo radial, mote, piksel ledakan, vignette, gradasi gelap). */
export function ensureFxTextures(scene: Phaser.Scene): void {
  radialTexture(scene, FX.halo, 64, [
    [0, 'rgba(214,251,242,0.85)'],
    [0.3, 'rgba(143,245,224,0.45)'],
    [0.62, 'rgba(53,199,192,0.18)'],
    [1, 'rgba(53,199,192,0)'],
  ]);
  radialTexture(scene, FX.dot, 6, [
    [0, 'rgba(255,255,255,1)'],
    [0.45, 'rgba(255,255,255,0.6)'],
    [1, 'rgba(255,255,255,0)'],
  ]);

  if (!scene.textures.exists(FX.pixel)) {
    const canvas = scene.textures.createCanvas(FX.pixel, 3, 3);
    if (canvas) {
      const ctx = canvas.getContext();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 3, 3);
      canvas.refresh();
    }
  }

  if (!scene.textures.exists(FX.vignette)) {
    const canvas = scene.textures.createCanvas(FX.vignette, VIEW.w, VIEW.h);
    if (canvas) {
      const ctx = canvas.getContext();
      const cx = VIEW.w / 2;
      const cy = VIEW.h / 2;
      const grad = ctx.createRadialGradient(cx, cy, VIEW.h * 0.32, cx, cy, VIEW.w * 0.62);
      grad.addColorStop(0, 'rgba(11,10,20,0)');
      grad.addColorStop(0.7, 'rgba(11,10,20,0.32)');
      grad.addColorStop(1, 'rgba(11,10,20,0.86)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, VIEW.w, VIEW.h);
      canvas.refresh();
    }
  }

  if (!scene.textures.exists(FX.shade)) {
    const canvas = scene.textures.createCanvas(FX.shade, VIEW.w, VIEW.h);
    if (canvas) {
      const ctx = canvas.getContext();
      const grad = ctx.createLinearGradient(0, 0, 0, VIEW.h);
      grad.addColorStop(0, 'rgba(11,10,20,0.72)');
      grad.addColorStop(0.34, 'rgba(11,10,20,0.18)');
      grad.addColorStop(0.62, 'rgba(11,10,20,0.08)');
      grad.addColorStop(1, 'rgba(11,10,20,0.82)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, VIEW.w, VIEW.h);
      canvas.refresh();
    }
  }
}

export interface PanelOpts {
  fill?: number;
  fillAlpha?: number;
  border?: number;
  borderAlpha?: number;
  accent?: number;
  accentAlpha?: number;
  studs?: boolean;
}

/** Gambar panel piksel berbingkai 2 px dengan garis aksen dan stud sudut. */
export function drawPanel(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  w: number,
  h: number,
  opts: PanelOpts = {},
): void {
  const fill = opts.fill ?? colorOf(PALETTE[1]);
  const fillAlpha = opts.fillAlpha ?? 0.92;
  const border = opts.border ?? colorOf(PALETTE[3]);
  const borderAlpha = opts.borderAlpha ?? 1;
  const accent = opts.accent ?? colorOf(PALETTE[8]);
  const accentAlpha = opts.accentAlpha ?? 0.45;
  const x = Math.round(cx - w / 2);
  const y = Math.round(cy - h / 2);

  g.clear();
  g.fillStyle(0x000000, 0.35);
  g.fillRect(x, y + h, w, 3);
  g.fillStyle(fill, fillAlpha);
  g.fillRect(x, y, w, h);
  // bayangan bawah + aksen garis atas
  g.fillStyle(0x000000, 0.22);
  g.fillRect(x + 1, y + h - 4, w - 2, 3);
  g.fillStyle(accent, accentAlpha);
  g.fillRect(x + 4, y + 4, w - 8, 1);
  g.lineStyle(2, border, borderAlpha);
  g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  if (opts.studs !== false) {
    g.fillStyle(accent, 0.9);
    g.fillRect(x + 4, y + 7, 2, 2);
    g.fillRect(x + w - 6, y + 7, 2, 2);
    g.fillRect(x + 4, y + h - 9, 2, 2);
    g.fillRect(x + w - 6, y + h - 9, 2, 2);
  }
}

export function addPanel(
  scene: Phaser.Scene,
  cx: number,
  cy: number,
  w: number,
  h: number,
  opts: PanelOpts = {},
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  drawPanel(g, cx, cy, w, h, opts);
  return g;
}

/** Gradasi gelap atas-bawah supaya teks menu terbaca di atas parallax. */
export function addShade(scene: Phaser.Scene, depth = -100): Phaser.GameObjects.Image {
  ensureFxTextures(scene);
  return scene.add.image(0, 0, FX.shade).setOrigin(0, 0).setDepth(depth).setScrollFactor(0);
}

export function addVignette(scene: Phaser.Scene, depth = 900): Phaser.GameObjects.Image {
  ensureFxTextures(scene);
  return scene.add.image(0, 0, FX.vignette).setOrigin(0, 0).setDepth(depth).setScrollFactor(0);
}

export function addHalo(
  scene: Phaser.Scene,
  x: number,
  y: number,
  tint: string = PALETTE[9],
  scale = 1,
  alpha = 0.5,
  depth = 0,
): Phaser.GameObjects.Image {
  ensureFxTextures(scene);
  return scene.add
    .image(x, y, FX.halo)
    .setDepth(depth)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setTint(colorOf(tint))
    .setScale(scale)
    .setAlpha(alpha);
}

export interface FireflyOpts {
  x0?: number;
  x1?: number;
  y0?: number;
  y1?: number;
  frequency?: number;
  lifespan?: [number, number];
  speedX?: [number, number];
  speedY?: [number, number];
  scale?: number;
  depth?: number;
  tint?: number[];
}

/** Kunang-kunang: partikel titik bercahaya (blend ADD) yang melayang naik pelan. */
export function addFireflies(
  scene: Phaser.Scene,
  opts: FireflyOpts = {},
): Phaser.GameObjects.Particles.ParticleEmitter {
  ensureFxTextures(scene);
  const x0 = opts.x0 ?? 0;
  const x1 = opts.x1 ?? VIEW.w;
  const y0 = opts.y0 ?? 0;
  const y1 = opts.y1 ?? VIEW.h;
  const scale = opts.scale ?? 1;
  const sx = opts.speedX ?? [-8, 8];
  const sy = opts.speedY ?? [-16, -4];
  const life = opts.lifespan ?? [2400, 5200];
  const emitter = scene.add.particles(0, 0, FX.dot, {
    x: { min: x0, max: x1 },
    y: { min: y0, max: y1 },
    lifespan: { min: life[0], max: life[1] },
    speedX: { min: sx[0], max: sx[1] },
    speedY: { min: sy[0], max: sy[1] },
    scale: { start: scale, end: scale * 0.35 },
    alpha: { start: 0.85, end: 0 },
    frequency: opts.frequency ?? 260,
    quantity: 1,
    blendMode: 'ADD',
    tint: opts.tint ?? [colorOf(PALETTE[9]), colorOf(PALETTE[10]), colorOf(PALETTE[14])],
  });
  emitter.setDepth(opts.depth ?? -50);
  return emitter;
}

/** Ikon lentera prosedural (bingkai emas, kaca aqua) + halo berdenyut. */
export function addLanternGlyph(
  scene: Phaser.Scene,
  x: number,
  y: number,
  scale = 3,
): Phaser.GameObjects.Container {
  ensureFxTextures(scene);
  const root = scene.add.container(x, y);
  const halo = addHalo(scene, 0, 0, PALETTE[9], 1.4, 0.7);
  scene.tweens.add({
    targets: halo,
    scale: 2.1,
    alpha: 0.95,
    duration: 900,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  const g = scene.add.graphics();
  const box = (gx: number, gy: number, gw: number, gh: number, hex: string, alpha = 1): void => {
    g.fillStyle(colorOf(hex), alpha);
    g.fillRect(Math.round(-5 * scale + gx * scale), Math.round(-6 * scale + gy * scale), Math.round(gw * scale), Math.round(gh * scale));
  };
  box(3, 0, 4, 1, PALETTE[14]);
  box(1, 1, 8, 1, PALETTE[14]);
  box(0, 2, 1, 7, PALETTE[14]);
  box(9, 2, 1, 7, PALETTE[14]);
  box(1, 9, 8, 1, PALETTE[14]);
  box(1, 2, 8, 7, PALETTE[8]);
  box(4, 3, 2, 5, PALETTE[9]);
  box(4, 4, 2, 3, PALETTE[10]);
  box(2, 3, 1, 2, PALETTE[10], 0.85);

  root.add([halo, g]);
  return root;
}
