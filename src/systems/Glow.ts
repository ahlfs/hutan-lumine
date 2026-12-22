import Phaser from 'phaser';
import { TILE, TUNING, VIEW } from '../config';
import type { DarkZone } from '../levels/schema';
import { createEnergy, stepEnergy, type EnergyState } from './energy';
import { circleIntersectsRect, ERASE_RINGS, eraseRingAlpha, eraseRingRadius, stepGlowRadius } from './glowMath';

const DARK_COLOR = 0x000000;
const MASK_DEPTH = 1000;
const REVEAL_CHECK_FRAMES = 4;
const REVEAL_LIT_FRAME = 'reveal_solid';
const REVEAL_DARK_FRAME = 'reveal_silhouette';
const HALO_KEY = 'glow_halo';
const HALO_SIZE = 64;
const HALO_ALPHA = 0.55;
/** Halo kecil yang selalu ada di lentera walau glow tidak ditahan (lentera tetap menyala redup). */
const HALO_AMBIENT_ALPHA = 0.3;
const HALO_AMBIENT_SCALE = 0.5;
/**
 * Bayangan tepi darkZone (inset x dari kiri/kanan, alpha tumpuk source-over).
 * Mulut gua memudar perlahan ke gelap sepanjang ~88 px (bukan garis vertikal lurus),
 * lalu pekat di tengah gua. Gabungan: 0.18 -> 0.45 -> 0.68 -> 0.85 -> 0.92 (DARK_ALPHA).
 */
const ZONE_BANDS = [
  { inset: 0, alpha: 0.18 },
  { inset: 16, alpha: 0.329 },
  { inset: 36, alpha: 0.418 },
  { inset: 60, alpha: 0.531 },
  { inset: 88, alpha: 0.467 },
] as const;

/** Tile reveal yang dikelola Glow. Rect dalam koordinat world (px). */
export interface GlowRevealTile {
  x: number;
  y: number;
  w: number;
  h: number;
  apply: (lit: boolean) => void;
  /** Status cahaya terakhir (dikelola Glow). */
  lit?: boolean;
}

/** Entity yang hanya tampak & bisa disentuh saat terkena cahaya (mis. spora tersembunyi). */
export interface GlowHiddenEntity {
  x: number;
  y: number;
  visible?: boolean;
  setVisible?: (value: boolean) => unknown;
  body?: { enable: boolean } | null;
}

/**
 * Tukar frame tile reveal dan enable/disable body-nya.
 * Dipakai sebagai `apply` default saat mendaftarkan tile reveal ke Glow.
 */
export function applyRevealTile(
  image: Phaser.GameObjects.Image | Phaser.Physics.Arcade.Image,
  lit: boolean,
): void {
  if (image.texture.has(REVEAL_LIT_FRAME) && image.texture.has(REVEAL_DARK_FRAME)) {
    image.setFrame(lit ? REVEAL_LIT_FRAME : REVEAL_DARK_FRAME);
  }
  const body = image.body as Phaser.Physics.Arcade.StaticBody | Phaser.Physics.Arcade.Body | null;
  if (body) {
    body.enable = lit;
    if (lit && body instanceof Phaser.Physics.Arcade.StaticBody) body.updateFromGameObject();
  }
}

/** Tekstur halo radial (additive) untuk cahaya lentera; dibuat sekali per game. */
function ensureHaloTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(HALO_KEY)) return;
  const canvas = scene.textures.createCanvas(HALO_KEY, HALO_SIZE, HALO_SIZE);
  if (!canvas) return;
  const ctx = canvas.getContext();
  const c = HALO_SIZE / 2;
  const grad = ctx.createRadialGradient(c, c, 1, c, c, c);
  grad.addColorStop(0, 'rgba(214,251,242,0.85)');   // MIST
  grad.addColorStop(0.28, 'rgba(143,245,224,0.42)'); // AQUA
  grad.addColorStop(0.58, 'rgba(53,199,192,0.16)');  // CYAN
  grad.addColorStop(1, 'rgba(53,199,192,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, HALO_SIZE, HALO_SIZE);
  canvas.refresh();
}

/**
 * Sistem glow: energy (stepEnergy), radius yang dianimasikan, topeng kegelapan
 * (RenderTexture layar penuh, darkZone digambar lalu digerus lingkaran glow),
 * dan tile reveal yang solid selama disinari.
 */
export class Glow {
  state: EnergyState = createEnergy();
  radius = 0;
  active = false;
  revealsActive = 0;

  private readonly rt: Phaser.GameObjects.RenderTexture;
  private readonly brush: Phaser.GameObjects.Graphics;
  private readonly halo: Phaser.GameObjects.Image;
  private readonly reveals: GlowRevealTile[] = [];
  private hiddenEntities: GlowHiddenEntity[] = [];
  private zones: DarkZone[];
  private playerX = 0;
  private playerY = 0;
  private frame = 0;
  private maskVisible = false;

  constructor(
    scene: Phaser.Scene,
    private readonly camera: Phaser.Cameras.Scene2D.Camera,
    darkZones: DarkZone[] = [],
  ) {
    this.zones = darkZones;
    // RT layar penuh di atas dunia; zoom kamera di spec = 1 sehingga koordinat
    // layar = world - scroll.
    this.rt = scene.add
      .renderTexture(0, 0, VIEW.w, VIEW.h)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(MASK_DEPTH)
      .setBlendMode(Phaser.BlendModes.NORMAL);
    this.rt.setVisible(false);
    // Kuas lingkaran untuk erase; tidak masuk display list.
    this.brush = scene.make.graphics({ x: 0, y: 0 }, false);
    // Halo aditif di atas topeng: cahaya lentera "bocor" ke kegelapan di sekitarnya.
    ensureHaloTexture(scene);
    this.halo = scene.add
      .image(0, 0, HALO_KEY)
      .setDepth(MASK_DEPTH + 2)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);
  }

  setDarkZones(zones: DarkZone[]): void {
    this.zones = zones;
  }

  /** Tambah energi (mis. dari spora) tanpa melewati batas maksimum. */
  addEnergy(amount: number): void {
    this.state = { ...this.state, energy: Math.min(TUNING.maxEnergy, this.state.energy + amount) };
  }

  registerReveal(tile: GlowRevealTile): void {
    this.reveals.push(tile);
  }

  /** Daftarkan entity yang visible/overlap-nya mengikuti cahaya (spora tersembunyi). */
  setHiddenEntities(entities: GlowHiddenEntity[]): void {
    this.hiddenEntities = entities;
  }

  update(dtMs: number, wantGlow: boolean, playerX: number, playerY: number): void {
    const wasActive = this.active;
    this.state = stepEnergy(this.state, dtMs, wantGlow);
    this.active = this.state.on;
    this.playerX = playerX;
    this.playerY = playerY;
    this.radius = stepGlowRadius(this.radius, this.active, dtMs);

    this.renderMask();
    this.updateHalo();

    this.frame++;
    if (this.frame % REVEAL_CHECK_FRAMES === 0 || this.active !== wasActive) this.updateReveals();
    this.updateHiddenEntities();
  }

  /** Apakah rect world (x, y, w, h) beririsan dengan lingkaran glow yang sedang aktif. */
  lightIntersects(x: number, y: number, w: number, h: number): boolean {
    if (!this.active || this.radius <= 0) return false;
    return circleIntersectsRect(this.playerX, this.playerY, this.radius, x, y, w, h);
  }

  /** Apakah titik entity (x, y) berada dalam cahaya glow aktif. */
  lightsEntity(e: { x: number; y: number }): boolean {
    return this.lightIntersects(e.x, e.y, 0, 0);
  }

  destroy(): void {
    this.brush.destroy();
    this.rt.destroy();
    this.halo.destroy();
  }

  private updateHalo(): void {
    const t = TUNING.glowRadius > 0 ? Math.min(1, this.radius / TUNING.glowRadius) : 0;
    // Lentera tetap berpijar redup saat glow tidak ditahan; menyala penuh saat ditahan.
    this.halo
      .setVisible(true)
      .setPosition(this.playerX, this.playerY)
      .setScale(HALO_AMBIENT_SCALE + t * (1.5 - HALO_AMBIENT_SCALE))
      .setAlpha(Math.max(HALO_AMBIENT_ALPHA, HALO_ALPHA * t));
  }

  private renderMask(): void {
    const scrollX = this.camera.scrollX;
    const scrollY = this.camera.scrollY;
    const rects: Array<{ x: number; y: number; w: number; h: number }> = [];
    for (const z of this.zones) {
      const wx = z.x * TILE;
      const wy = z.y * TILE;
      const ww = z.w * TILE;
      const wh = z.h * TILE;
      if (wx + ww < scrollX || wx > scrollX + VIEW.w || wy + wh < scrollY || wy > scrollY + VIEW.h) {
        continue;
      }
      rects.push({ x: wx - scrollX, y: wy - scrollY, w: ww, h: wh });
    }

    if (rects.length === 0) {
      if (this.maskVisible) {
        this.rt.clear();
        this.rt.setVisible(false);
        this.maskVisible = false;
      }
      return;
    }

    if (!this.maskVisible) {
      this.rt.setVisible(true);
      this.maskVisible = true;
    }
    this.rt.clear();
    for (const r of rects) this.fillFeathered(r);

    if (this.radius > 0) {
      const sx = this.playerX - scrollX;
      const sy = this.playerY - scrollY;
      // Cincin dari luar ke dalam: pusat kena semua cincin (hampir terang),
      // tepi hanya kena cincin terluar (tetap gelap) -> gradasi cahaya lembut.
      for (let k = ERASE_RINGS; k >= 1; k--) {
        const r = eraseRingRadius(this.radius, k);
        if (r < 1) continue;
        this.brush.clear();
        this.brush.fillStyle(0xffffff, eraseRingAlpha(k));
        this.brush.fillCircle(0, 0, r);
        this.rt.erase(this.brush, sx, sy);
      }
    }
  }

  /**
   * Isi rect kegelapan dengan tepi kiri/kanan berbayang (feather) supaya mulut gua tidak
   * terbaca sebagai kotak hitam bertepi lurus: beberapa lapis rect konsentris, alpha
   * menumpuk source-over hingga mendekati DARK_ALPHA di bagian tengah gua.
   */
  private fillFeathered(r: { x: number; y: number; w: number; h: number }): void {
    for (const band of ZONE_BANDS) {
      const inset = Math.min(band.inset, Math.floor(r.w / 2));
      const w = r.w - inset * 2;
      if (w <= 0) continue;
      this.rt.fill(DARK_COLOR, band.alpha, r.x + inset, r.y, w, r.h);
    }
  }

  private updateReveals(): void {
    let litCount = 0;
    for (const tile of this.reveals) {
      const lit = this.lightIntersects(tile.x, tile.y, tile.w, tile.h);
      if (lit) litCount++;
      if (lit !== tile.lit) {
        tile.lit = lit;
        tile.apply(lit);
      }
    }
    this.revealsActive = litCount;
  }

  private updateHiddenEntities(): void {
    for (const e of this.hiddenEntities) {
      const lit = this.lightsEntity(e);
      if (e.visible !== lit) {
        if (e.setVisible) e.setVisible(lit);
        else e.visible = lit;
      }
      if (e.body) e.body.enable = lit;
    }
  }
}
