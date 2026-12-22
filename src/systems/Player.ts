import Phaser from 'phaser';
import { HERO, TUNING } from '../config';
import type { InputMap } from './InputMap';
import { createMotion, stepMotion, type MotionState } from './playerPhysics';

const MOVE_EPS = 5;
const HERO_FRAME = HERO;

/**
 * Pemain: sprite fisika Arcade dengan gerak dari `stepMotion` (murni).
 * Body tidak memakai gravitasi engine; vy/vx dihitung stepMotion tiap frame.
 */
export class Player {
  readonly sprite: Phaser.Physics.Arcade.Sprite;
  motion: MotionState = createMotion();
  glowing = false;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.sprite = scene.physics.add.sprite(x, y, 'hero', 'idle_0');
    this.sprite.setDepth(3);
    this.sprite.setCollideWorldBounds(true);

    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setSize(TUNING.hitbox.w, TUNING.hitbox.h);
    // Offset tengah horizontal, kaki menempel di ground line (dasar frame).
    body.setOffset((HERO_FRAME - TUNING.hitbox.w) / 2, HERO_FRAME - TUNING.hitbox.h);
    this.sprite.play('idle');
  }

  get onGround(): boolean {
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    return body.blocked.down || body.touching.down;
  }

  update(dtMs: number, input: InputMap, canMove: boolean): void {
    const grounded = this.onGround;
    // Saat gerak dikunci tetap pakai stepMotion netral agar jatuh/gesekan tetap benar.
    const src = canMove
      ? input
      : { left: false, right: false, jumpPressed: false, jumpHeld: false };

    this.motion = stepMotion(this.motion, src, dtMs, TUNING, grounded);
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(this.motion.vx, this.motion.vy);

    if (this.motion.vx > MOVE_EPS) this.sprite.setFlipX(false);
    else if (this.motion.vx < -MOVE_EPS) this.sprite.setFlipX(true);

    this.updateAnimation(grounded);
  }

  respawn(x: number, y: number): void {
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    body.reset(x, y);
    this.motion = createMotion();
    this.sprite.setVelocity(0, 0);
    this.sprite.setFlipX(false);
    this.sprite.setAlpha(1);
    this.sprite.play('idle', true);
  }

  setGlowing(on: boolean): void {
    this.glowing = on;
  }

  private updateAnimation(grounded: boolean): void {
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
