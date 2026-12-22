import Phaser from 'phaser';
import { TUNING, VIEW } from '../config';
import { colorOf, PALETTE } from '../palette';
import { addShadowText } from '../ui/bitmapText';
import { addHalo, ensureFxTextures } from '../ui/fx';

export interface HudData {
  level: number;
  levelName: string;
  lives: number;
  maxLives: number;
  score: number;
  energy: number;
  glowOn: boolean;
}

const LAYOUT = {
  heartX: 10,
  heartY: 6,
  heartGap: 17,
  barX: 12,
  barY: 27,
  barW: 66,
  barH: 6,
  scoreRight: VIEW.w - 12,
  scoreY: 10,
  nameY: 22,
  edgeW: 3,
  edgeAlpha: 0.5,
} as const;

const LOW_ENERGY = 25;
const SCORE_DIGITS = 6;

/** Overlay HUD; membaca data dari registry dengan key `hud` tiap frame (diisi Game). */
export class HUD extends Phaser.Scene {
  private hearts: Phaser.GameObjects.Image[] = [];
  private barFill!: Phaser.GameObjects.Rectangle;
  private barShine!: Phaser.GameObjects.Rectangle;
  private barGlow!: Phaser.GameObjects.Image;
  private scoreText!: Phaser.GameObjects.BitmapText;
  private nameText!: Phaser.GameObjects.BitmapText;
  private edges: Phaser.GameObjects.Rectangle[] = [];
  private prevLives = -1;
  private heartSig = '';

  constructor() {
    super('HUD');
  }

  create(): void {
    ensureFxTextures(this);
    this.hearts = [];
    this.edges = [];
    this.prevLives = -1;

    for (let i = 0; i < TUNING.maxLives; i++) {
      this.hearts.push(
        this.add
          .image(LAYOUT.heartX + i * LAYOUT.heartGap, LAYOUT.heartY, 'heart', 'full')
          .setOrigin(0, 0)
          .setDepth(10),
      );
    }

    this.add
      .rectangle(LAYOUT.barX, LAYOUT.barY, LAYOUT.barW, LAYOUT.barH, colorOf(PALETTE[1]), 0.88)
      .setOrigin(0, 0)
      .setDepth(10)
      .setStrokeStyle(1, colorOf(PALETTE[3]), 1);
    this.barFill = this.add
      .rectangle(LAYOUT.barX + 1, LAYOUT.barY + 1, LAYOUT.barW - 2, LAYOUT.barH - 2, colorOf(PALETTE[8]), 1)
      .setOrigin(0, 0)
      .setDepth(11);
    this.barShine = this.add
      .rectangle(LAYOUT.barX + 1, LAYOUT.barY + 1, LAYOUT.barW - 2, 1, colorOf(PALETTE[9]), 0.6)
      .setOrigin(0, 0)
      .setDepth(12);
    this.barGlow = addHalo(this, LAYOUT.barX + 1, LAYOUT.barY + LAYOUT.barH / 2, PALETTE[9], 0.35, 0.4, 9);

    this.scoreText = addShadowText(this, LAYOUT.scoreRight, LAYOUT.scoreY, 'SKOR 000000', 8, {
      origin: [1, 0],
      depth: 10,
      color: PALETTE[15],
    }).text;
    this.nameText = addShadowText(this, VIEW.w / 2, LAYOUT.nameY, '', 8, {
      origin: [0.5, 0],
      depth: 10,
      color: PALETTE[9],
    }).text;

    this.edges = [
      this.add.rectangle(0, 0, LAYOUT.edgeW, VIEW.h, colorOf(PALETTE[8]), 0.5).setOrigin(0, 0).setDepth(9),
      this.add.rectangle(VIEW.w - LAYOUT.edgeW, 0, LAYOUT.edgeW, VIEW.h, colorOf(PALETTE[8]), 0.5).setOrigin(0, 0).setDepth(9),
      this.add.rectangle(0, 0, VIEW.w, LAYOUT.edgeW, colorOf(PALETTE[8]), 0.5).setOrigin(0, 0).setDepth(9),
      this.add.rectangle(0, VIEW.h - LAYOUT.edgeW, VIEW.w, LAYOUT.edgeW, colorOf(PALETTE[8]), 0.5).setOrigin(0, 0).setDepth(9),
    ];
    for (const e of this.edges) e.setAlpha(0);
  }

  update(): void {
    const data = this.registry.get('hud') as HudData | undefined;
    if (!data) return;

    if (this.prevLives < 0) this.prevLives = data.lives;
    for (let i = 0; i < this.hearts.length; i++) {
      const heart = this.hearts[i];
      const full = i < data.lives;
      if (full && heart.frame.name !== 'full') {
        heart.setFrame('full').setScale(1).clearTint().setAlpha(1);
      } else if (!full && heart.frame.name === 'full') {
        this.breakHeart(heart);
      }
    }
    this.prevLives = data.lives;
    const signature = this.hearts.map((h) => h.frame.name).join(',');
    if (signature !== this.heartSig) {
      this.heartSig = signature;
      this.registry.set('hudHearts', this.hearts.map((h) => h.frame.name));
    }

    const ratio = Phaser.Math.Clamp(data.energy / TUNING.maxEnergy, 0, 1);
    const low = ratio * TUNING.maxEnergy < LOW_ENERGY;
    this.barFill.setScale(ratio, 1);
    this.barFill.setFillStyle(colorOf(low ? PALETTE[13] : PALETTE[8]), 1);
    this.barShine.setScale(ratio, 1);
    this.barGlow.setPosition(LAYOUT.barX + 1 + Math.round((LAYOUT.barW - 2) * ratio), LAYOUT.barY + LAYOUT.barH / 2);
    this.barGlow.setTint(colorOf(low ? PALETTE[13] : PALETTE[9]));
    this.barGlow.setAlpha(low ? 0.28 : 0.4 + (data.glowOn ? 0.25 : 0));

    this.scoreText.setText(`SKOR ${String(Math.max(0, Math.round(data.score))).padStart(SCORE_DIGITS, '0')}`);
    this.nameText.setText(data.levelName.toUpperCase());

    for (const e of this.edges) e.setAlpha(data.glowOn ? LAYOUT.edgeAlpha : 0);
  }

  /** Hati pecah saat nyawa berkurang: kilat lalu berubah jadi hati kosong. */
  private breakHeart(heart: Phaser.GameObjects.Image): void {
    heart.setFrame('empty').setTintFill(colorOf(PALETTE[13]));
    this.tweens.add({
      targets: heart,
      scale: { from: 1.35, to: 1 },
      duration: 240,
      ease: 'Back.easeOut',
    });
    this.time.delayedCall(90, () => {
      if (heart.active) heart.clearTint();
    });
  }
}
