import Phaser from 'phaser';
import { VIEW } from '../config';
import { colorOf, PALETTE } from '../palette';
import { addHalo, ensureFxTextures, FX } from './fx';

export interface DefeatOpts {
  /** Titik tengah gambar (default tengah layar). */
  x?: number;
  /** Garis tanah ilustrasi (default 100). */
  groundY?: number;
  depth?: number;
}

export interface DefeatIllustration {
  root: Phaser.GameObjects.Container;
  /** Sprite penjelajah yang terkapar (frame `die_1`, dimiringkan). */
  hero: Phaser.GameObjects.Sprite;
  /** Hati pecah yang melayang di atasnya. */
  heart: Phaser.GameObjects.Image;
  /** Halo lentera yang hampir padam di ujung tongkat. */
  lantern: Phaser.GameObjects.Image;
}

/** Posisi anak-anak ilustrasi relatif ke (x, groundY). */
const REL = {
  moon: { x: -92, y: -70 },
  hero: { x: -46, y: -22 },
  heart: { x: 60, y: -54 },
  heartHalo: { x: 60, y: -54 },
} as const;

const HERO_SCALE = 2;
/** Sudut rebah penjelajah (derajat); negatif = miring ke kiri. */
const HERO_ANGLE = -30;

/** Posisi ujung lentera setelah sprite diputar, relatif ke titik tengah sprite. */
function lanternOffset(scale: number, angleDeg: number): { x: number; y: number } {
  // Pusat kotak lentera di frame die_1: x 20..24, y 5..10 → (22, 8) dari (16, 16).
  const dx = 6 * scale;
  const dy = -8 * scale;
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: dx * Math.cos(rad) - dy * Math.sin(rad),
    y: dx * Math.sin(rad) + dy * Math.cos(rad),
  };
}

/**
 * Ilustrasi kekalahan: penjelajah terkapar miring di gundukan tanah hutan, lentera
 * di ujung tongkatnya hampir padam (asap tipis mengepul, nyala berkedip lemah),
 * bulan redup di kiri atas, dan hati pecah melayang di atasnya. Semua digambar dari
 * sprite + efek yang sudah ada, jadi tidak menambah berkas aset.
 */
export function addDefeatIllustration(scene: Phaser.Scene, opts: DefeatOpts = {}): DefeatIllustration {
  ensureFxTextures(scene);
  const cx = opts.x ?? VIEW.w / 2;
  const gy = opts.groundY ?? 100;
  const depth = opts.depth ?? -12;
  const root = scene.add.container(cx, gy).setDepth(depth);

  // Bulan sabit redup di kiri atas: sumber cahaya malam, sengaja samar.
  const moonHalo = addHalo(scene, REL.moon.x, REL.moon.y, PALETTE[8], 3.4, 0.16);
  scene.tweens.add({
    targets: moonHalo,
    alpha: 0.26,
    duration: 2800,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
  const moon = scene.add.graphics();
  moon.fillStyle(colorOf(PALETTE[10]), 0.55);
  moon.fillCircle(REL.moon.x, REL.moon.y, 10);
  moon.fillStyle(colorOf(PALETTE[0]), 1);
  moon.fillCircle(REL.moon.x + 5, REL.moon.y - 3, 9);
  moon.fillStyle(colorOf(PALETTE[9]), 0.5);
  moon.fillCircle(REL.moon.x - 5, REL.moon.y + 4, 1.6);

  // Gundukan tanah dua lapis, bercak lumut, dan rumput di tepinya.
  const ground = scene.add.graphics();
  ground.fillStyle(colorOf(PALETTE[0]), 0.45);
  ground.fillEllipse(0, 5, 200, 24);
  ground.fillStyle(colorOf(PALETTE[4]), 1);
  ground.fillEllipse(0, 0, 196, 26);
  ground.fillStyle(colorOf(PALETTE[5]), 1);
  ground.fillEllipse(0, -3, 172, 18);
  ground.fillStyle(colorOf(PALETTE[6]), 0.65);
  for (const [dx, dy, w] of [
    [-72, -8, 6],
    [-54, -10, 4],
    [-32, -9, 5],
    [12, -8, 7],
    [40, -11, 4],
    [64, -7, 6],
    [82, -6, 3],
  ]) {
    ground.fillRect(dx, dy, w, 1);
  }
  ground.fillStyle(colorOf(PALETTE[5]), 1);
  for (const [dx, h] of [
    [-82, 4],
    [-72, 6],
    [-60, 3],
    [-46, 5],
    [-36, 4],
    [18, 5],
    [32, 3],
    [50, 6],
    [66, 4],
    [78, 5],
  ]) {
    ground.fillRect(dx, -10 - h, 1, h);
  }

  // Bayangan badan (memanjang karena tubuh rebah).
  const shadow = scene.add.graphics();
  shadow.fillStyle(colorOf(PALETTE[0]), 0.42);
  shadow.fillEllipse(REL.hero.x - 4, -1, 104, 11);

  // Batu besar di kiri: penjelajah bersandar padanya, jadi miringnya masuk akal.
  const rock = scene.add.graphics();
  rock.fillStyle(colorOf(PALETTE[2]), 1);
  rock.fillEllipse(-88, -14, 58, 44);
  rock.fillStyle(colorOf(PALETTE[3]), 1);
  rock.fillEllipse(-92, -22, 44, 26);
  rock.fillStyle(colorOf(PALETTE[3]), 0.8);
  rock.fillRect(-108, -10, 10, 2);
  rock.fillRect(-84, -30, 7, 2);
  rock.fillStyle(colorOf(PALETTE[0]), 0.4);
  rock.fillEllipse(-88, 0, 64, 12);
  // Debu/bekas benturan di sisi kanan batu.
  rock.fillStyle(colorOf(PALETTE[3]), 0.55);
  rock.fillRect(-62, -6, 5, 2);
  rock.fillRect(-56, -12, 3, 2);
  rock.fillRect(-58, 0, 8, 2);

  // Penjelajah terkapar: mata tertutup, badan miring, tongkat masih tergenggam.
  const hero = scene.add
    .sprite(REL.hero.x, REL.hero.y, 'hero', 'die_1')
    .setScale(HERO_SCALE)
    .setAngle(HERO_ANGLE)
    .setTint(0xa8b0d2);
  scene.tweens.add({
    targets: hero,
    y: REL.hero.y - 1,
    duration: 1900,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  // Nyala lentera yang hampir habis: redup, berkedip cepat, lalu menjauh.
  const lx = REL.hero.x + lanternOffset(HERO_SCALE, HERO_ANGLE).x;
  const ly = REL.hero.y + lanternOffset(HERO_SCALE, HERO_ANGLE).y;
  const lantern = addHalo(scene, lx, ly, PALETTE[14], 1.5, 0.3);
  scene.tweens.add({
    targets: lantern,
    alpha: 0.06,
    duration: 220,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
  scene.tweens.add({
    targets: lantern,
    scale: 1.15,
    duration: 1500,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  // Asap tipis naik dari lentera.
  const smoke = scene.add.particles(cx + lx, gy + ly, FX.dot, {
    lifespan: { min: 1800, max: 3000 },
    speedX: { min: -6, max: 8 },
    speedY: { min: -28, max: -14 },
    scale: { start: 0.5, end: 2.2 },
    alpha: { start: 0.38, end: 0 },
    frequency: 300,
    quantity: 1,
    tint: [colorOf(PALETTE[9]), colorOf(PALETTE[3])],
  });
  smoke.setDepth(depth);

  // Percikan sisa cahaya yang jatuh pelan di sekitar tubuh.
  const embers = scene.add.particles(cx, gy - 56, FX.pixel, {
    x: { min: -64, max: 76 },
    y: { min: -10, max: 10 },
    lifespan: { min: 1600, max: 2800 },
    speedY: { min: 10, max: 26 },
    speedX: { min: -8, max: 8 },
    scale: 1,
    alpha: { start: 0.75, end: 0 },
    frequency: 560,
    quantity: 1,
    tint: [colorOf(PALETTE[14]), colorOf(PALETTE[8])],
    blendMode: 'ADD',
  });
  embers.setDepth(depth + 1);

  // Hati pecah: ikon nyawa yang habis, dengan garis retak.
  const heartHalo = addHalo(scene, REL.heartHalo.x, REL.heartHalo.y, PALETTE[12], 1.3, 0.2);
  scene.tweens.add({
    targets: heartHalo,
    alpha: 0.38,
    duration: 900,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
  const heart = scene.add
    .image(REL.heart.x, REL.heart.y, 'heart', 'full')
    .setScale(2)
    .setTint(colorOf(PALETTE[12]));
  const crack = scene.add.graphics();
  crack.lineStyle(2, colorOf(PALETTE[0]), 1);
  crack.beginPath();
  crack.moveTo(REL.heart.x + 1, REL.heart.y - 15);
  crack.lineTo(REL.heart.x - 4, REL.heart.y - 5);
  crack.lineTo(REL.heart.x + 4, REL.heart.y - 1);
  crack.lineTo(REL.heart.x - 3, REL.heart.y + 9);
  crack.strokePath();
  const heartGroup = scene.add.container(0, 0, [heart, crack]);
  scene.tweens.add({
    targets: heartGroup,
    y: -5,
    duration: 1600,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  root.add([moonHalo, moon, ground, rock, shadow, hero, lantern, heartHalo, heartGroup]);
  return { root, hero, heart, lantern };
}
