import Phaser from 'phaser';
import { TUNING, VIEW } from '../config';
import { colorOf, PALETTE } from '../palette';
import { addBitmapText } from '../ui/bitmapText';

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
  lifeX: 12,
  lifeY: 12,
  lifeGap: 16,
  lifeScale: 12 / 32,
  barX: 12,
  barY: 26,
  barW: 60,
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
  private lives: Phaser.GameObjects.Image[] = [];
  private barFill!: Phaser.GameObjects.Rectangle;
  private scoreText!: Phaser.GameObjects.BitmapText;
  private nameText!: Phaser.GameObjects.BitmapText;
  private edges: Phaser.GameObjects.Rectangle[] = [];

  constructor() {
    super('HUD');
  }

  create(): void {
    this.lives = [];
    this.edges = [];

    for (let i = 0; i < TUNING.maxLives; i++) {
      this.add
        .image(LAYOUT.lifeX + i * LAYOUT.lifeGap, LAYOUT.lifeY, 'hero', 'idle_0')
        .setScale(LAYOUT.lifeScale)
        .setDepth(10);
      this.lives.push(this.children.list[this.children.list.length - 1] as Phaser.GameObjects.Image);
    }

    this.add
      .rectangle(LAYOUT.barX, LAYOUT.barY, LAYOUT.barW, LAYOUT.barH, colorOf(PALETTE[1]), 0.85)
      .setOrigin(0, 0)
      .setDepth(10)
      .setStrokeStyle(1, colorOf(PALETTE[3]), 1);
    this.barFill = this.add
      .rectangle(LAYOUT.barX + 1, LAYOUT.barY + 1, LAYOUT.barW - 2, LAYOUT.barH - 2, colorOf(PALETTE[8]), 1)
      .setOrigin(0, 0)
      .setDepth(11);

    this.scoreText = addBitmapText(this, LAYOUT.scoreRight, LAYOUT.scoreY, 'SKOR 000000', 8)
      .setOrigin(1, 0)
      .setDepth(10)
      .setTint(colorOf(PALETTE[15]));
    this.nameText = addBitmapText(this, VIEW.w / 2, LAYOUT.nameY, '', 8)
      .setOrigin(0.5, 0)
      .setDepth(10)
      .setTint(colorOf(PALETTE[9]));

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

    for (let i = 0; i < this.lives.length; i++) {
      this.lives[i].setVisible(i < data.lives);
    }

    const ratio = Phaser.Math.Clamp(data.energy / TUNING.maxEnergy, 0, 1);
    this.barFill.setScale(ratio, 1);
    this.barFill.setFillStyle(colorOf(ratio * TUNING.maxEnergy < LOW_ENERGY ? PALETTE[13] : PALETTE[8]), 1);

    this.scoreText.setText(`SKOR ${String(Math.max(0, Math.round(data.score))).padStart(SCORE_DIGITS, '0')}`);
    this.nameText.setText(data.levelName.toUpperCase());

    for (const e of this.edges) e.setAlpha(data.glowOn ? LAYOUT.edgeAlpha : 0);
  }
}
