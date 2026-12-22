import Phaser from 'phaser';
import { TILE, TUNING, VIEW } from '../config';
import type { DarkZone } from '../levels/schema';
import { createEnergy, stepEnergy, type EnergyState } from './energy';
import { circleIntersectsRect, stepGlowRadius } from './glowMath';

const DARK_COLOR = 0x000000;
const DARK_ALPHA = 0.92;
const MASK_DEPTH = 1000;
const REVEAL_CHECK_FRAMES = 4;
const REVEAL_LIT_FRAME = 'reveal_solid';
const REVEAL_DARK_FRAME = 'reveal_silhouette';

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
    for (const r of rects) this.rt.fill(DARK_COLOR, DARK_ALPHA, r.x, r.y, r.w, r.h);

    if (this.radius > 0) {
      const sx = this.playerX - scrollX;
      const sy = this.playerY - scrollY;
      this.brush.clear();
      this.brush.fillStyle(0xffffff, 1);
      this.brush.fillCircle(0, 0, this.radius);
      this.rt.erase(this.brush, sx, sy);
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
