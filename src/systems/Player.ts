import Phaser from 'phaser';
import { HERO, TUNING } from '../config';
import type { InputMap } from './InputMap';
import { lanternPoint } from './lantern';
import { createMotion, stepMotion, type MotionState, type MotionWalls } from './playerPhysics';

const MOVE_EPS = 5;
const HERO_FRAME = HERO;
/**
 * Lebar probe tembok di depan badan. Lebih lebar dari langkah horizontal per frame
 * (runMax 110 px/s ≈ 1,8 px/frame) supaya badan tidak pernah masuk ke tile tembok.
 * Tanpa ini Arcade (gravitasi dunia 0) memisahkan sumbu Y lebih dulu saat badan
 * bersentuhan dengan sisi tembok, sehingga tembok terasa seperti plafon dan
 * lompatan menempel tembok tertahan.
 */
const WALL_PROBE_PX = 4;

const NO_INPUT = { left: false, right: false, jumpPressed: false, jumpHeld: false };

/**
 * Pemain: sprite fisika Arcade dengan gerak dari `stepMotion` (murni).
 * Body tidak memakai gravitasi engine; vy/vx dihitung stepMotion tiap frame.
 */
export class Player {
  readonly sprite: Phaser.Physics.Arcade.Sprite;
  motion: MotionState = createMotion();
  glowing = false;
  /** Sedang menjalani animasi mati; updateAnimation tidak boleh menimpa frame mayat. */
  dying = false;

  constructor(
    private readonly scene: Phaser.Scene,
    x: number,
    y: number,
  ) {
    this.sprite = scene.physics.add.sprite(x, y, 'hero', 'idle_0');
    this.sprite.setDepth(3);
    this.sprite.setCollideWorldBounds(true);

    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setSize(TUNING.hitbox.w, TUNING.hitbox.h);
    // Offset tengah horizontal; dasar badan diberi inset `bottomInset` agar sol
    // sepatu menempel di garis tanah (sebelumnya kotak melewati kaki 2 px).
    body.setOffset(
      (HERO_FRAME - TUNING.hitbox.w) / 2,
      HERO_FRAME - TUNING.hitbox.h - TUNING.hitbox.bottomInset,
    );
    this.sprite.play('idle');
  }

  get onGround(): boolean {
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    return body.blocked.down || body.touching.down;
  }

  /**
   * Posisi sprite yang akan digambar frame ini. Body sudah maju di step fisika,
   * sedangkan sprite baru disinkronkan di postUpdate; kamera memakai posisi ini agar
   * targetnya tidak tertinggal satu frame (penyebab kamera melompat saat mendarat).
   */
  renderPos(): { x: number; y: number } {
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    return {
      x: this.sprite.x + (body.position.x - body.prevFrame.x),
      y: this.sprite.y + (body.position.y - body.prevFrame.y),
    };
  }

  update(dtMs: number, input: InputMap, canMove: boolean): void {
    const grounded = this.onGround;
    // Saat gerak dikunci tetap pakai stepMotion netral agar jatuh/gesekan tetap benar.
    const src = canMove ? input : NO_INPUT;
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;

    this.motion = stepMotion(
      this.motion,
      src,
      dtMs,
      TUNING,
      grounded,
      this.probeWalls(body, src),
    );
    body.setVelocity(this.motion.vx, this.motion.vy);

    if (!this.dying) {
      if (this.motion.vx > MOVE_EPS) this.sprite.setFlipX(false);
      else if (this.motion.vx < -MOVE_EPS) this.sprite.setFlipX(true);
    }

    this.updateAnimation(grounded);
  }

  /** Mulai animasi mati: hentikan animasi jalan/lompat supaya frame die_* bertahan. */
  beginDeath(): void {
    this.dying = true;
    this.sprite.anims.stop();
  }

  respawn(x: number, y: number): void {
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    this.scene.tweens.killTweensOf(this.sprite);
    body.reset(x, y);
    // `reset` menaruh badan di pojok kiri-atas frame tanpa offset; samakan langsung
    // dengan preUpdate frame berikutnya supaya badan sudah di posisi benar saat itu juga.
    body.updateFromGameObject();
    // postUpdate Arcade menggeser sprite sebesar (position - prevFrame). Prev/prevFrame
    // dari `reset` masih tanpa offset, jadi kalau tidak ikut disamakan sprite tergeser
    // (+offset) dan badan tertanam ke tanah tanpa pernah terdeteksi menembus permukaan.
    body.prev.copy(body.position);
    body.prevFrame.copy(body.position);
    this.motion = createMotion();
    this.dying = false;
    this.sprite.setVelocity(0, 0);
    this.sprite.setFlipX(false);
    this.sprite.setAngle(0);
    this.sprite.setScale(1);
    this.sprite.setVisible(true);
    this.sprite.setAlpha(1);
    this.sprite.play('idle', true);
  }

  setGlowing(on: boolean): void {
    this.glowing = on;
  }

  /**
   * Posisi world pusat lentera (sumber cahaya glow), mengikuti arah hadap sprite.
   * Dipakai Glow untuk menaruh lubang cahaya di ujung tongkat, bukan di badan pemain.
   */
  lanternPos(): { x: number; y: number } {
    return lanternPoint(this.sprite.x, this.sprite.y, this.sprite.flipX);
  }

  /** Tembok solid di kiri/kanan badan untuk frame ini (hanya sisi yang sedang dituju). */
  private probeWalls(
    body: Phaser.Physics.Arcade.Body,
    input: { left: boolean; right: boolean },
  ): MotionWalls {
    const walls: MotionWalls = { left: false, right: false };
    const top = body.top + 1;
    const h = body.height - 2;
    if (h <= 0) return walls;
    if (input.right) walls.right = this.hasWall(body.right, top, h);
    if (input.left) walls.left = this.hasWall(body.left - WALL_PROBE_PX, top, h);
    return walls;
  }

  private hasWall(x: number, y: number, h: number): boolean {
    // Hanya body statis (tile solid, tile reveal yang menyala); platform satu arah
    // punya checkCollision kiri/kanan false sehingga tidak dihitung tembok.
    const hits = this.scene.physics.overlapRect(x, y, WALL_PROBE_PX, h, false, true);
    for (const hit of hits) {
      const c = (hit as Phaser.Physics.Arcade.StaticBody).checkCollision;
      if (c && c.up && c.down && c.left && c.right) return true;
    }
    return false;
  }

  private updateAnimation(grounded: boolean): void {
    if (this.dying) return;
    if (!grounded) {
      if (this.motion.vy < 0) this.sprite.play('jump', true);
      else this.sprite.play('fall', true);
      return;
    }
    const moving = Math.abs(this.motion.vx) > MOVE_EPS;
    if (this.glowing && !moving) this.sprite.play('glow', true);
    else if (moving) this.sprite.play('run', true);
    else this.sprite.play('idle', true);
  }
}
