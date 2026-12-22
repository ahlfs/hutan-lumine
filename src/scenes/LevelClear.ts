import Phaser from 'phaser';
import { VIEW } from '../config';
import { exposeDebug } from '../debug';
import { LEVELS } from '../levels';
import { colorOf, PALETTE } from '../palette';
import { createAudioBus, type AudioBus } from '../systems/AudioBus';
import { unlockNext, MAX_LEVELS } from '../systems/progress';
import { saveScore } from '../systems/records';
import { InputMap, keyboardSource } from '../systems/InputMap';
import { addBitmapText } from '../ui/bitmapText';

const LAYOUT = {
  titleY: 40,
  titleSize: 24,
  lineY: 88,
  lineGap: 18,
  hintY: 176,
  buttonY: 206,
  buttonW: 112,
  buttonH: 22,
  buttonGap: 66,
} as const;

function safeStorage(): Storage | null {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export interface LevelClearData {
  level?: number;
  score?: number;
  bonus?: number;
  total?: number;
  lives?: number;
}

/** Layar level selesai: rincian skor, buka level berikutnya, simpan rekor, lanjut / title. */
export class LevelClear extends Phaser.Scene {
  private level = 1;
  private score = 0;
  private bonus = 0;
  private total = 0;
  private lives = 0;
  private unlocked = 1;
  private hasNext = false;
  private selected = 0;
  private inputMap!: InputMap;
  private audio!: AudioBus;
  private openedAt = 0;
  private optionBgs: Phaser.GameObjects.Rectangle[] = [];
  private optionTexts: Phaser.GameObjects.BitmapText[] = [];

  constructor() {
    super('LevelClear');
  }

  init(data: LevelClearData): void {
    this.level = typeof data?.level === 'number' ? data.level : 1;
    this.score = typeof data?.score === 'number' ? data.score : 0;
    this.bonus = typeof data?.bonus === 'number' ? data.bonus : 0;
    this.total = typeof data?.total === 'number' ? data.total : this.score + this.bonus;
    this.lives = typeof data?.lives === 'number' ? data.lives : 0;
    this.hasNext = this.level < MAX_LEVELS && this.level < LEVELS.length;
    this.selected = 0;
    this.optionBgs = [];
    this.optionTexts = [];
  }

  create(): void {
    this.audio = createAudioBus(this);
    const kb = this.input.keyboard;
    this.inputMap = new InputMap(kb ? keyboardSource(kb) : null);
    this.openedAt = this.time.now;

    const storage = safeStorage();
    this.unlocked = unlockNext(storage, this.level, MAX_LEVELS);
    if (storage && this.total > 0) saveScore(storage, String(this.level), 'ANON', this.total);

    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0]), 0.82).setOrigin(0, 0);
    addBitmapText(this, VIEW.w / 2, LAYOUT.titleY, 'LEVEL SELESAI', LAYOUT.titleSize)
      .setOrigin(0.5, 0)
      .setTint(colorOf(PALETTE[10]));

    const levelName = LEVELS[this.level - 1]?.name?.toUpperCase() ?? `LEVEL ${this.level}`;
    const lines = [
      `${this.level}. ${levelName}`,
      `SKOR LEVEL   ${this.score}`,
      `BONUS NYAWA  ${this.bonus}  (${this.lives} X 500)`,
      `TOTAL        ${this.total}`,
    ];
    lines.forEach((line, i) => {
      addBitmapText(this, VIEW.w / 2, LAYOUT.lineY + i * LAYOUT.lineGap, line, 8)
        .setOrigin(0.5, 0)
        .setTint(colorOf(i === 3 ? PALETTE[15] : PALETTE[10]));
    });

    if (this.hasNext) {
      this.buildButton(VIEW.w / 2 - LAYOUT.buttonGap, 0, 'LANJUT', () => this.nextLevel());
      this.buildButton(VIEW.w / 2 + LAYOUT.buttonGap, 1, 'TITLE', () => this.toTitle());
      addBitmapText(this, VIEW.w / 2, LAYOUT.hintY, 'KIRI/KANAN: PILIH  -  ENTER: KONFIRMASI', 8)
        .setOrigin(0.5, 0)
        .setTint(colorOf(PALETTE[9]));
    } else {
      addBitmapText(this, VIEW.w / 2, LAYOUT.lineY + lines.length * LAYOUT.lineGap + 8, 'SEMUA LEVEL SELESAI', 8)
        .setOrigin(0.5, 0)
        .setTint(colorOf(PALETTE[14]));
      this.buildButton(VIEW.w / 2, 0, 'TITLE', () => this.toTitle());
    }
    this.refresh();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.audio.stopAll();
      this.inputMap.reset();
    });

    exposeDebug(() => ({
      sceneKey: 'LevelClear',
      level: this.level,
      score: this.score,
      bonus: this.bonus,
      total: this.total,
      unlocked: this.unlocked,
      hasNext: this.hasNext,
    }));
  }

  update(_time: number, delta: number): void {
    this.audio.update(delta);
    this.inputMap.update();
    if (this.time.now - this.openedAt < 180) return;

    if (this.hasNext && (this.inputMap.leftPressed || this.inputMap.rightPressed)) {
      this.selected = this.selected === 0 ? 1 : 0;
      this.audio.play('ui_move');
      this.refresh();
    }
    if (this.inputMap.enterPressed || this.inputMap.jumpPressed) {
      this.audio.play('ui_confirm');
      if (this.hasNext && this.selected === 0) this.nextLevel();
      else this.toTitle();
    }
  }

  private buildButton(x: number, index: number, label: string, onClick: () => void): void {
    const bg = this.add
      .rectangle(x, LAYOUT.buttonY, LAYOUT.buttonW, LAYOUT.buttonH, colorOf(PALETTE[1]), 0.9)
      .setStrokeStyle(2, colorOf(PALETTE[3]), 0.8);
    const txt = addBitmapText(this, x, LAYOUT.buttonY, label, 8)
      .setOrigin(0.5, 0.5)
      .setTint(colorOf(PALETTE[10]));
    const zone = this.add
      .zone(x, LAYOUT.buttonY, LAYOUT.buttonW, LAYOUT.buttonH)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerdown', onClick);
    if (index === 0) {
      this.optionBgs[0] = bg;
      this.optionTexts[0] = txt;
    } else {
      this.optionBgs[1] = bg;
      this.optionTexts[1] = txt;
    }
  }

  private refresh(): void {
    for (let i = 0; i < this.optionBgs.length; i++) {
      const sel = this.hasNext ? i === this.selected : true;
      this.optionBgs[i]?.setFillStyle(colorOf(sel ? PALETTE[2] : PALETTE[1]), sel ? 0.95 : 0.8);
      this.optionBgs[i]?.setStrokeStyle(2, colorOf(sel ? PALETTE[14] : PALETTE[3]), sel ? 1 : 0.8);
      this.optionTexts[i]?.setTint(colorOf(sel ? PALETTE[15] : PALETTE[10]));
    }
  }

  private nextLevel(): void {
    this.audio.play('ui_confirm');
    this.scene.start('Game', { level: Math.min(this.level + 1, MAX_LEVELS) });
  }

  private toTitle(): void {
    this.audio.play('ui_confirm');
    this.scene.start('Title');
  }
}
