import Phaser from 'phaser';
import { VIEW } from '../config';
import { exposeDebug } from '../debug';
import { colorOf, PALETTE } from '../palette';
import { createAudioBus, type AudioBus } from '../systems/AudioBus';
import { bestScore, saveScore } from '../systems/records';
import { addBitmapText } from '../ui/bitmapText';

const MAX_NAME = 12;
const DEFAULT_NAME = 'ANON';

const LAYOUT = {
  titleY: 44,
  titleSize: 24,
  scoreY: 86,
  bestY: 104,
  nameY: 132,
  hintY: 154,
  buttonY: 196,
  buttonW: 112,
  buttonH: 22,
  buttonGap: 66,
  buttonSize: 8,
} as const;

function safeStorage(): Storage | null {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Layar kalah: skor akhir, rekor, input nama (maks 12), simpan ke records, ulang / title. */
export class GameOver extends Phaser.Scene {
  private level = 1;
  private score = 0;
  private name = DEFAULT_NAME;
  private saved = false;
  private storage: Storage | null = null;
  private audio!: AudioBus;
  private nameText!: Phaser.GameObjects.BitmapText;
  private bestText!: Phaser.GameObjects.BitmapText;
  private bestBefore = 0;

  constructor() {
    super('GameOver');
  }

  init(data: { level?: number; score?: number }): void {
    this.level = typeof data?.level === 'number' ? data.level : 1;
    this.score = typeof data?.score === 'number' ? data.score : 0;
    this.name = DEFAULT_NAME;
    this.saved = false;
    this.storage = safeStorage();
    this.bestBefore = this.storage ? bestScore(this.storage, String(this.level)) : 0;
  }

  create(): void {
    this.audio = createAudioBus(this);

    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0]), 0.82).setOrigin(0, 0);
    addBitmapText(this, VIEW.w / 2, LAYOUT.titleY, 'GAME OVER', LAYOUT.titleSize)
      .setOrigin(0.5, 0)
      .setTint(colorOf(PALETTE[13]));
    addBitmapText(this, VIEW.w / 2, LAYOUT.scoreY, `SKOR ${this.score}`, 8)
      .setOrigin(0.5, 0)
      .setTint(colorOf(PALETTE[15]));
    this.bestText = addBitmapText(
      this,
      VIEW.w / 2,
      LAYOUT.bestY,
      `REKOR TERBAIK ${this.bestBefore}`,
      8,
    )
      .setOrigin(0.5, 0)
      .setTint(colorOf(PALETTE[9]));
    this.nameText = addBitmapText(this, VIEW.w / 2, LAYOUT.nameY, '', 8)
      .setOrigin(0.5, 0)
      .setTint(colorOf(PALETTE[10]));

    addBitmapText(this, VIEW.w / 2, LAYOUT.hintY, 'KETIK NAMA - ENTER: SIMPAN & ULANG - ESC: TITLE', 8)
      .setOrigin(0.5, 0)
      .setTint(colorOf(PALETTE[9]));

    this.buildButton(VIEW.w / 2 - LAYOUT.buttonGap, 'ULANG LEVEL', () => this.retry());
    this.buildButton(VIEW.w / 2 + LAYOUT.buttonGap, 'TITLE', () => this.toTitle());

    this.input.keyboard?.on('keydown', this.onKeydown, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.off('keydown', this.onKeydown, this);
      this.audio.stopAll();
    });

    this.refreshName();
    exposeDebug(() => ({
      sceneKey: 'GameOver',
      level: this.level,
      score: this.score,
      name: this.name,
      saved: this.saved,
      best: this.bestBefore,
    }));
  }

  private onKeydown(event: KeyboardEvent): void {
    const key = event.key;
    if (key === 'Enter') {
      event.preventDefault();
      this.retry();
      return;
    }
    if (key === 'Escape') {
      this.toTitle();
      return;
    }
    if (key === 'Backspace') {
      this.name = this.name === DEFAULT_NAME ? '' : this.name.slice(0, -1);
      this.refreshName();
      return;
    }
    if (/^[a-zA-Z0-9]$/.test(key)) {
      const base = this.name === DEFAULT_NAME ? '' : this.name;
      if (base.length >= MAX_NAME) return;
      this.name = base + key.toUpperCase();
      this.audio.play('ui_move');
      this.refreshName();
    }
  }

  private refreshName(): void {
    const shown = this.name.length > 0 ? this.name : DEFAULT_NAME;
    this.nameText.setText(`NAMA: ${shown}${this.name.length > 0 && this.name.length < MAX_NAME ? '_' : ''}`);
  }

  private buildButton(x: number, label: string, onClick: () => void): void {
    const bg = this.add
      .rectangle(x, LAYOUT.buttonY, LAYOUT.buttonW, LAYOUT.buttonH, colorOf(PALETTE[1]), 0.9)
      .setStrokeStyle(2, colorOf(PALETTE[8]), 1);
    addBitmapText(this, x, LAYOUT.buttonY, label, LAYOUT.buttonSize)
      .setOrigin(0.5, 0.5)
      .setTint(colorOf(PALETTE[10]));
    const zone = this.add
      .zone(x, LAYOUT.buttonY, LAYOUT.buttonW, LAYOUT.buttonH)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => bg.setFillStyle(colorOf(PALETTE[2]), 0.95));
    zone.on('pointerout', () => bg.setFillStyle(colorOf(PALETTE[1]), 0.9));
    zone.on('pointerdown', onClick);
  }

  private ensureSaved(): void {
    if (this.saved) return;
    this.saved = true;
    if (!this.storage || this.score <= 0) return;
    saveScore(this.storage, String(this.level), this.name || DEFAULT_NAME, this.score);
    const best = bestScore(this.storage, String(this.level));
    this.bestText.setText(`REKOR TERBAIK ${best}`);
  }

  private retry(): void {
    this.audio.play('ui_confirm');
    this.ensureSaved();
    this.scene.start('Game', { level: this.level });
  }

  private toTitle(): void {
    this.audio.play('ui_confirm');
    this.ensureSaved();
    this.scene.start('Title');
  }
}
