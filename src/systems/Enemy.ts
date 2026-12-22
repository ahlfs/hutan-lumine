import Phaser from 'phaser';
import { TUNING } from '../config';
import { chargeTimer } from './encounterLogic';

const SLIME = { speed: 40, range: 48 } as const;
const MOTH = { speed: 30, range: 64, bobAmp: 12, bobFreq: 2 } as const;
const PLATFORM_SPEED = 40;

/** Musuh darat: patroli bolak-balik pada jarak tetap dari titik spawn. */
export class Slime {
  dir = 1;
  shadeMs = 0;
  private readonly homeX: number;

  constructor(readonly sprite: Phaser.Physics.Arcade.Sprite) {
    this.homeX = sprite.x;
  }

  get alive(): boolean {
    return this.sprite.active;
  }

  update(dtMs: number): void {
    if (!this.sprite.active) return;
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    if (this.sprite.x >= this.homeX + SLIME.range) this.dir = -1;
    else if (this.sprite.x <= this.homeX - SLIME.range) this.dir = 1;
    body.setVelocityX(this.dir * SLIME.speed);
    this.sprite.setFlipX(this.dir < 0);
    void dtMs;
  }
}

/** Musuh terbang: x berayun linear-bolak-balik, y berayun sinus. Body.moves = false. */
export class Moth {
  shadeMs = 0;
  private t = 0;
  private readonly homeX: number;
  private readonly homeY: number;

  constructor(readonly sprite: Phaser.Physics.Arcade.Sprite) {
    this.homeX = sprite.x;
    this.homeY = sprite.y;
    (sprite.body as Phaser.Physics.Arcade.Body).moves = false;
  }

  get alive(): boolean {
    return this.sprite.active;
  }

  update(dtMs: number): void {
    if (!this.sprite.active) return;
    this.t += dtMs / 1000;
    const x = this.homeX + Math.sin(this.t * (MOTH.speed / MOTH.range)) * MOTH.range;
    const y = this.homeY + Math.sin(this.t * MOTH.bobFreq) * MOTH.bobAmp;
    this.sprite.setPosition(x, y);
    this.sprite.setFlipX(Math.cos(this.t * (MOTH.speed / MOTH.range)) < 0);
  }
}

export interface BossStep {
  hit: boolean;
  shot: boolean;
  died: boolean;
}

/** Mini-boss: butuh `bossHits` hit glow (masing-masing `bossHitMs` kumulatif dalam cahaya). */
export class Boss {
  hits = 0;
  dead = false;
  private chargeMs = 0;
  private cooldownMs = TUNING.bossShotCooldownMs;

  constructor(readonly sprite: Phaser.Physics.Arcade.Sprite) {
    (sprite.body as Phaser.Physics.Arcade.Body).moves = false;
  }

  /** `awake`: pemain sudah masuk jangkauan arena; sebelum itu boss diam (tidak menembak). */
  update(dtMs: number, inLight: boolean, awake = true): BossStep {
    const step: BossStep = { hit: false, shot: false, died: false };
    if (this.dead || !awake) return step;

    this.cooldownMs -= dtMs;
    if (this.cooldownMs <= 0) {
      this.cooldownMs = TUNING.bossShotCooldownMs;
      step.shot = true;
    }

    if (inLight) {
      const r = chargeTimer(this.chargeMs, true, dtMs, TUNING.bossHitMs);
      this.chargeMs = r.ms;
      if (r.hit) {
        this.chargeMs = 0;
        this.hits++;
        step.hit = true;
        if (this.hits >= TUNING.bossHits) {
          this.dead = true;
          step.died = true;
        } else {
          this.sprite.play('boss_hurt', true);
        }
      }
    }
    return step;
  }
}

/** Platform bergerak ping-pong linear antara titik spawn dan (spawn + dx, dy). */
export class MovingPlatform {
  private t = 0;
  private readonly ox: number;
  private readonly oy: number;
  private readonly length: number;
  prevX: number;
  prevY: number;

  constructor(
    readonly sprite: Phaser.Physics.Arcade.Sprite,
    private readonly dx: number,
    private readonly dy: number,
  ) {
    this.ox = sprite.x;
    this.oy = sprite.y;
    this.prevX = sprite.x;
    this.prevY = sprite.y;
    this.length = Math.hypot(dx, dy);
    (sprite.body as Phaser.Physics.Arcade.Body).moves = false;
  }

  update(dtMs: number): void {
    if (this.length < 1) return;
    this.prevX = this.sprite.x;
    this.prevY = this.sprite.y;
    this.t += (dtMs / 1000) * (PLATFORM_SPEED / this.length);
    const u = triangle(this.t);
    this.sprite.setPosition(this.ox + this.dx * u, this.oy + this.dy * u);
  }
}

/** Gelombang segitiga 0→1→0 dengan periode 2 (u(0)=0). */
function triangle(t: number): number {
  const m = ((t % 2) + 2) % 2;
  return m <= 1 ? m : 2 - m;
}
