import type Phaser from 'phaser';
import { TUNING } from '../config';

const SLIME = { speed: 40, range: 48 } as const;
const MOTH = { speed: 30, range: 64, bobAmp: 12, bobFreq: 2 } as const;
const PLATFORM_SPEED = 40;
/** Lama boss memakai frame hurt setelah diinjak (sebelum kembali ke idle). */
const BOSS_HURT_MS = 520;

/**
 * Musuh darat: patroli bolak-balik pada jarak tetap dari titik spawn.
 * Saat terkena cahaya ia mengkeret ketakutan (berhenti, mata terpejam) — cahaya
 * tidak membunuhnya; itu tugas injakan dari atas.
 */
export class Slime {
  dir = 1;
  dying = false;
  private cowering = false;
  private readonly homeX: number;

  constructor(readonly sprite: Phaser.Physics.Arcade.Sprite) {
    this.homeX = sprite.x;
  }

  get alive(): boolean {
    return this.sprite.active && !this.dying;
  }

  update(dtMs: number, inLight = false): void {
    if (!this.alive) return;
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    if (inLight) {
      body.setVelocityX(0);
      if (!this.cowering) {
        this.cowering = true;
        this.sprite.play('slime_cower', true);
      }
      return;
    }
    if (this.cowering) {
      this.cowering = false;
      this.sprite.play('slime_walk', true);
    }
    if (this.sprite.x >= this.homeX + SLIME.range) this.dir = -1;
    else if (this.sprite.x <= this.homeX - SLIME.range) this.dir = 1;
    body.setVelocityX(this.dir * SLIME.speed);
    this.sprite.setFlipX(this.dir < 0);
    void dtMs;
  }
}

/** Musuh terbang: x berayun linear-bolak-balik, y berayun sinus. Body.moves = false. */
export class Moth {
  dying = false;
  private cowering = false;
  private t = 0;
  private readonly homeX: number;
  private readonly homeY: number;

  constructor(readonly sprite: Phaser.Physics.Arcade.Sprite) {
    this.homeX = sprite.x;
    this.homeY = sprite.y;
    (sprite.body as Phaser.Physics.Arcade.Body).moves = false;
  }

  get alive(): boolean {
    return this.sprite.active && !this.dying;
  }

  update(dtMs: number, inLight = false): void {
    if (!this.alive) return;
    if (inLight) {
      // Silau cahaya: berhenti mengepak di tempat (membeku), tidak bisa mengejar.
      if (!this.cowering) {
        this.cowering = true;
        this.sprite.anims.pause();
      }
      return;
    }
    if (this.cowering) {
      this.cowering = false;
      this.sprite.anims.resume();
    }
    this.t += dtMs / 1000;
    const x = this.homeX + Math.sin(this.t * (MOTH.speed / MOTH.range)) * MOTH.range;
    const y = this.homeY + Math.sin(this.t * MOTH.bobFreq) * MOTH.bobAmp;
    this.sprite.setPosition(x, y);
    this.sprite.setFlipX(Math.cos(this.t * (MOTH.speed / MOTH.range)) < 0);
  }
}

export interface BossStep {
  shot: boolean;
  stunned: boolean;
}

/**
 * Mini-boss: penjaga hutan.
 * - Terkena cahaya lentera → terpaku (tidak menembak, frame mata-X). Cahaya tidak
 *   melukainya.
 * - Dikalahkan dengan menginjak punggungnya `bossHits` kali; tiap injakan memberi
 *   jeda kebal `bossStompInvulnMs` supaya satu pantulan tidak dihitung dua kali.
 */
export class Boss {
  hits = 0;
  dead = false;
  stunned = false;
  private cooldownMs: number = TUNING.bossShotCooldownMs;
  private invulnMs = 0;
  private hurtMs = 0;

  constructor(readonly sprite: Phaser.Physics.Arcade.Sprite) {
    (sprite.body as Phaser.Physics.Arcade.Body).moves = false;
    sprite.play('boss_idle');
  }

  /** Boleh diinjak sekarang? */
  get vulnerable(): boolean {
    return !this.dead && this.invulnMs <= 0;
  }

  /** `awake`: pemain sudah masuk jangkauan arena; sebelum itu boss diam (tidak menembak). */
  update(dtMs: number, inLight: boolean, awake = true): BossStep {
    const step: BossStep = { shot: false, stunned: false };
    if (this.dead) return step;

    this.invulnMs = Math.max(0, this.invulnMs - dtMs);
    this.hurtMs = Math.max(0, this.hurtMs - dtMs);
    const lit = awake && inLight;
    const wasStunned = this.stunned;
    this.stunned = lit;
    step.stunned = lit;

    if (!awake) return step;

    if (lit) {
      if (!wasStunned) this.sprite.play('boss_hurt', true);
      return step;
    }

    if (this.hurtMs > 0) return step;
    if (wasStunned && this.sprite.anims.getName() !== 'boss_idle') {
      this.sprite.play('boss_idle', true);
    }

    this.cooldownMs -= dtMs;
    if (this.cooldownMs <= 0) {
      this.cooldownMs = TUNING.bossShotCooldownMs;
      step.shot = true;
    }
    return step;
  }

  /** Dipanggil saat pemain menginjak punggung boss. */
  stomp(): { hit: boolean; died: boolean } {
    if (!this.vulnerable) return { hit: false, died: false };
    this.hits++;
    this.invulnMs = TUNING.bossStompInvulnMs;
    if (this.hits >= TUNING.bossHits) {
      this.dead = true;
      return { hit: true, died: true };
    }
    this.hurtMs = BOSS_HURT_MS;
    this.cooldownMs = Math.max(this.cooldownMs, 900);
    this.sprite.play('boss_hurt', true);
    return { hit: true, died: false };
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
