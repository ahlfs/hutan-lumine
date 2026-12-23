import type Phaser from 'phaser';
import { TUNING } from '../config';
import { ledgeAhead } from './ledge';
import { inPlantRange, PLANT } from './plantShot';

const SLIME = { speed: 40, range: 48 } as const;
const MOTH = { speed: 30, range: 64, bobAmp: 12, bobFreq: 2 } as const;
const PLATFORM_SPEED = 40;
/** Lama boss memakai frame hurt setelah diinjak (sebelum kembali ke idle). */
const BOSS_HURT_MS = 520;
/** Lama animasi mulut terbuka tanaman setelah menembak. */
const PLANT_SHOOT_MS = 380;

/**
 * Musuh darat: patroli bolak-balik pada jarak tetap dari titik spawn.
 * Cahaya lentera tidak memengaruhi musuh sama sekali — ia hanya menerangi jalan.
 * Musuh dikalahkan dengan injakan dari atas.
 * Bila `groundAt` diberikan, slime berbalik di bibir jurang alih-alih melangkah ke udara.
 */
export class Slime {
  dir = 1;
  dying = false;
  private readonly homeX: number;

  constructor(
    readonly sprite: Phaser.Physics.Arcade.Sprite,
    private readonly groundAt?: (x: number, y: number) => boolean,
  ) {
    this.homeX = sprite.x;
  }

  get alive(): boolean {
    return this.sprite.active && !this.dying;
  }

  update(dtMs: number): void {
    if (!this.alive) return;
    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    const stepPx = SLIME.speed * (Math.max(0, dtMs) / 1000) + 2;
    if (this.sprite.x >= this.homeX + SLIME.range) this.dir = -1;
    else if (this.sprite.x <= this.homeX - SLIME.range) this.dir = 1;
    else if (this.groundAt && ledgeAhead(this.dir, this.sprite.x, body.bottom, stepPx, this.groundAt)) {
      this.dir = -this.dir;
    }
    body.setVelocityX(this.dir * SLIME.speed);
    this.sprite.setFlipX(this.dir < 0);
  }
}

/** Musuh terbang: x berayun linear-bolak-balik, y berayun sinus. Body.moves = false. */
export class Moth {
  dying = false;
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

  update(dtMs: number): void {
    if (!this.alive) return;
    this.t += dtMs / 1000;
    const x = this.homeX + Math.sin(this.t * (MOTH.speed / MOTH.range)) * MOTH.range;
    const y = this.homeY + Math.sin(this.t * MOTH.bobFreq) * MOTH.bobAmp;
    this.sprite.setPosition(x, y);
    this.sprite.setFlipX(Math.cos(this.t * (MOTH.speed / MOTH.range)) < 0);
  }
}

/**
 * Tumbuhan spora: musuh diam yang menembakkan spora melengkung ke arah pemain
 * bila dalam jangkauan (horizontal ≤ PLANT.range, ketinggian ≤ PLANT.maxDy).
 * Jeda antar tembakan PLANT.cooldownMs; tembakan pertama sedikit tertunda agar
 * pemain yang baru masuk jangkauan masih punya waktu membaca ancamannya.
 * Tetap bisa dikalahkan dengan injakan dari atas seperti slime.
 */
export class SporePlant {
  dying = false;
  private cooldownMs: number = PLANT.firstDelayMs;

  constructor(readonly sprite: Phaser.Physics.Arcade.Sprite) {
    (sprite.body as Phaser.Physics.Arcade.Body).moves = false;
    sprite.play('plant_idle');
  }

  get alive(): boolean {
    return this.sprite.active && !this.dying;
  }

  /** Titik keluar spora = mulut di kepala (sprite 24x24, kepala di paruh atas). */
  muzzle(): { x: number; y: number } {
    return { x: this.sprite.x, y: this.sprite.y - 2 };
  }

  update(dtMs: number, target: { x: number; y: number } | null): { shoot: boolean } {
    if (!this.alive) return { shoot: false };
    this.cooldownMs = Math.max(0, this.cooldownMs - Math.max(0, dtMs));
    if (!target || this.cooldownMs > 0) return { shoot: false };
    if (!inPlantRange({ x: this.sprite.x, y: this.sprite.y }, target)) return { shoot: false };
    this.cooldownMs = PLANT.cooldownMs;
    this.playShoot();
    return { shoot: true };
  }

  private playShoot(): void {
    const scene = this.sprite.scene;
    this.sprite.play('plant_shoot', true);
    scene.time.delayedCall(PLANT_SHOOT_MS, () => {
      if (this.alive) this.sprite.play('plant_idle', true);
    });
  }
}

export interface BossStep {
  shot: boolean;
}

/**
 * Mini-boss: penjaga hutan.
 * - Cahaya lentera tidak memengaruhi boss sama sekali (tidak terpaku, tidak terluka).
 * - Dikalahkan dengan menginjak punggungnya `bossHits` kali; tiap injakan memberi
 *   jeda kebal `bossStompInvulnMs` supaya satu pantulan tidak dihitung dua kali.
 */
export class Boss {
  hits = 0;
  dead = false;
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
  update(dtMs: number, awake = true): BossStep {
    const step: BossStep = { shot: false };
    if (this.dead) return step;

    this.invulnMs = Math.max(0, this.invulnMs - dtMs);
    const wasHurt = this.hurtMs > 0;
    this.hurtMs = Math.max(0, this.hurtMs - dtMs);

    if (wasHurt && this.hurtMs === 0) this.sprite.play('boss_idle', true);

    if (!awake) return step;

    if (this.hurtMs > 0) return step;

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
