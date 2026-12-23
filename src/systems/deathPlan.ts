import { PALETTE } from '../palette';

/**
 * Rencana animasi kematian (murni, tanpa Phaser) supaya durasi dan bentuk
 * efek bisa diuji tanpa browser. Dipakai `deathFx.ts` untuk menjalankannya.
 */

export type EnemyKind = 'slime' | 'moth' | 'plant' | 'boss';
export type PlayerDeathCause = 'hit' | 'fall' | 'gameover';

export interface BurstSpec {
  count: number;
  colors: readonly string[];
  speed: number;
  lifespanMs: number;
  gravityY: number;
}

export interface EnemyDeathPlan {
  durationMs: number;
  squashX: number;
  squashY: number;
  spin: boolean;
  dropPx: number;
  shakeMs: number;
  burst: BurstSpec;
}

export interface PlayerDeathPlan {
  durationMs: number;
  /** Besar lemparan horizontal (px/s); arah ditentukan oleh arah hadap sprite. */
  knockbackVx: number;
  knockbackVy: number;
  flashMs: number;
  spin: boolean;
  burst: BurstSpec;
}

export function enemyDeathPlan(kind: EnemyKind): EnemyDeathPlan {
  switch (kind) {
    case 'slime':
      // Diinjak: gepeng lalu lenyap.
      return {
        durationMs: 430,
        squashX: 1.45,
        squashY: 0.18,
        spin: false,
        dropPx: 0,
        shakeMs: 0,
        burst: { count: 16, colors: [PALETTE[11], PALETTE[12], PALETTE[13], PALETTE[10]], speed: 120, lifespanMs: 460, gravityY: 190 },
      };
    case 'moth':
      // Diinjak: berputar dan melayang jatuh.
      return {
        durationMs: 640,
        squashX: 1,
        squashY: 1,
        spin: true,
        dropPx: 52,
        shakeMs: 0,
        burst: { count: 16, colors: [PALETTE[8], PALETTE[9], PALETTE[10], PALETTE[15]], speed: 95, lifespanMs: 540, gravityY: 40 },
      };
    case 'plant':
      // Diinjak: kepala terpuntir lalu tumbang layu (miring ke bawah, memudar).
      return {
        durationMs: 520,
        squashX: 1.2,
        squashY: 0.35,
        spin: false,
        dropPx: 0,
        shakeMs: 0,
        burst: { count: 18, colors: [PALETTE[12], PALETTE[13], PALETTE[8], PALETTE[0]], speed: 110, lifespanMs: 500, gravityY: 170 },
      };
    case 'boss':
      // Tiga injakan: goyang, berkedip putih, runtuh.
      return {
        durationMs: 1150,
        squashX: 1.18,
        squashY: 0.3,
        spin: false,
        dropPx: 0,
        shakeMs: 300,
        burst: { count: 36, colors: [PALETTE[12], PALETTE[13], PALETTE[10], PALETTE[14]], speed: 150, lifespanMs: 720, gravityY: 160 },
      };
  }
}

export function playerDeathPlan(cause: PlayerDeathCause): PlayerDeathPlan {
  switch (cause) {
    case 'hit':
      // Kena musuh/proyektil: terpental kecil ke belakang lalu pudar.
      return {
        durationMs: 520,
        knockbackVx: 70,
        knockbackVy: -150,
        flashMs: 90,
        spin: false,
        burst: { count: 14, colors: [PALETTE[7], PALETTE[13], PALETTE[10], PALETTE[15]], speed: 110, lifespanMs: 460, gravityY: 140 },
      };
    case 'fall':
      // Jatuh ke jurang: berputar sambil terus jatuh lalu pudar.
      return {
        durationMs: 460,
        knockbackVx: 0,
        knockbackVy: 0,
        flashMs: 0,
        spin: true,
        burst: { count: 12, colors: [PALETTE[8], PALETTE[9], PALETTE[15]], speed: 75, lifespanMs: 460, gravityY: 30 },
      };
    case 'gameover':
      // Nyawa habis: terpental, lalu rebah dan padam lebih lama.
      return {
        durationMs: 900,
        knockbackVx: 60,
        knockbackVy: -170,
        flashMs: 110,
        spin: true,
        burst: { count: 28, colors: [PALETTE[7], PALETTE[13], PALETTE[10], PALETTE[15]], speed: 140, lifespanMs: 660, gravityY: 160 },
      };
  }
}
