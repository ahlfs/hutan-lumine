import Phaser from 'phaser';
import { VIEW } from '../config';
import { exposeDebug } from '../debug';
import { colorOf, PALETTE } from '../palette';
import { createAudioBus, type AudioBus } from '../systems/AudioBus';
import { bestScore, saveScore } from '../systems/records';
import { addShadowText } from '../ui/bitmapText';
import { addFireflies, addVignette, drawPanel, ensureFxTextures } from '../ui/fx';

const MAX_NAME = 12;
const DEFAULT_NAME = 'ANON';

const LAYOUT = {
  panelY: 122,
  panelW: 300,
  panelH: 204,
  titleY: 40,
  titleSize: 24,
  scoreY: 84,
  bestY: 102,
  nameY: 130,
  hintY: 152,
  buttonY: 194,
  buttonW: 116,
  buttonH: 24,
  buttonGap: 70,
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
    ensureFxTextures(this);
    this.audio = createAudioBus(this);

    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0]), 0.86).setOrigin(0, 0);
    addFireflies(this, { depth: -5, frequency: 320, scale: 0.7, lifespan: [2400, 4200], tint: [colorOf(PALETTE[12]), colorOf(PALETTE[13])] });
    addVignette(this, 4);

    const panel = this.add.graphics().setDepth(10);
    drawPanel(panel, VIEW.w / 2, LAYOUT.panelY, LAYOUT.panelW, LAYOUT.panelH, {
      fill: colorOf(PALETTE[1]),
      fillAlpha: 0.95,
      border: colorOf(PALETTE[11]),
      accent: colorOf(PALETTE[12]),
      accentAlpha: 0.7,
    });
    panel.setAlpha(0);
    this.tweens.add({ targets: panel, alpha: 1, duration: 220 });

    const title = addShadowText(this, VIEW.w / 2, LAYOUT.titleY, 'GAME OVER', LAYOUT.titleSize, {
      origin: [0.5, 0],
      dx: 2,
      dy: 2,
      color: PALETTE[13],
      shadow: PALETTE[0],
      depth: 12,
    });
    title.root.setAlpha(0);
    title.root.y -= 12;
    this.tweens.add({
      targets: title.root,
      alpha: 1,
      y: LAYOUT.titleY,
      duration: 420,
      ease: 'Back.easeOut',
    });

    const scoreLine = addShadowText(this, VIEW.w / 2, LAYOUT.scoreY, `SKOR ${this.score}`, 8, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[15],
      shadow: PALETTE[0],
      depth: 12,
    });
    this.bestText = addShadowText(
      this,
      VIEW.w / 2,
      LAYOUT.bestY,
      `REKOR TERBAIK ${this.bestBefore}`,
      8,
      { origin: [0.5, 0], dx: 1, dy: 1, color: PALETTE[9], shadow: PALETTE[0], depth: 12 },
    ).text;
    const nameLine = addShadowText(this, VIEW.w / 2, LAYOUT.nameY, '', 8, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[10],
      shadow: PALETTE[0],
      depth: 12,
    });
    this.nameText = nameLine.text;

    const hint = addShadowText(this, VIEW.w / 2, LAYOUT.hintY, 'KETIK NAMA - ENTER: SIMPAN & ULANG - ESC: TITLE', 8, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[9],
      shadow: PALETTE[0],
      depth: 12,
    });

    const btnA = this.buildButton(VIEW.w / 2 - LAYOUT.buttonGap, 'ULANG LEVEL', () => this.retry());
    const btnB = this.buildButton(VIEW.w / 2 + LAYOUT.buttonGap, 'TITLE', () => this.toTitle());

    [scoreLine.root, this.bestText, nameLine.root, hint.root, btnA, btnB].forEach((obj, i) => {
      obj.setAlpha(0);
      this.tweens.add({ targets: obj, alpha: 1, duration: 260, delay: 180 + i * 70 });
    });

    this.tweens.add({
      targets: this.nameText,
      alpha: 0.7,
      duration: 520,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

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

  private buildButton(x: number, label: string, onClick: () => void): Phaser.GameObjects.Container {
    const root = this.add.container(x, LAYOUT.buttonY).setDepth(12);
    const bg = this.add.graphics();
    const txt = addShadowText(this, 0, 0, label, LAYOUT.buttonSize, {
      origin: [0.5, 0.5],
      dx: 1,
      dy: 1,
      color: PALETTE[10],
      shadow: PALETTE[0],
    }).text;
    const draw = (hover: boolean): void => {
      drawPanel(bg, 0, 0, LAYOUT.buttonW, LAYOUT.buttonH, {
        fill: colorOf(hover ? PALETTE[3] : PALETTE[2]),
        fillAlpha: 0.95,
        border: colorOf(hover ? PALETTE[9] : PALETTE[8]),
        accent: colorOf(hover ? PALETTE[10] : PALETTE[8]),
        accentAlpha: hover ? 0.8 : 0.5,
      });
    };
    draw(false);
    const zone = this.add
      .zone(0, 0, LAYOUT.buttonW, LAYOUT.buttonH)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => draw(true));
    zone.on('pointerout', () => draw(false));
    zone.on('pointerdown', onClick);
    root.add([bg, txt, zone]);
    return root;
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
