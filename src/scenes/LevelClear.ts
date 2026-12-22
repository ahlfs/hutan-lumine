import Phaser from 'phaser';
import { VIEW } from '../config';
import { exposeDebug } from '../debug';
import { LEVELS } from '../levels';
import { colorOf, PALETTE } from '../palette';
import { createAudioBus, type AudioBus } from '../systems/AudioBus';
import { unlockNext, MAX_LEVELS } from '../systems/progress';
import { saveScore } from '../systems/records';
import { InputMap, keyboardSource } from '../systems/InputMap';
import { addBitmapText, addShadowText } from '../ui/bitmapText';
import { addFireflies, addVignette, drawPanel, ensureFxTextures, FX } from '../ui/fx';

const LAYOUT = {
  panelY: 132,
  panelW: 300,
  panelH: 200,
  titleY: 44,
  titleSize: 24,
  lineY: 86,
  lineGap: 18,
  hintY: 176,
  buttonY: 204,
  buttonW: 120,
  buttonH: 24,
  buttonGap: 70,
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
  private optionBgs: Phaser.GameObjects.Graphics[] = [];
  private optionTexts: Phaser.GameObjects.BitmapText[] = [];
  private marker!: Phaser.GameObjects.BitmapText;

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
    ensureFxTextures(this);
    this.audio = createAudioBus(this);
    const kb = this.input.keyboard;
    this.inputMap = new InputMap(kb ? keyboardSource(kb) : null);
    this.openedAt = this.time.now;

    const storage = safeStorage();
    this.unlocked = unlockNext(storage, this.level, MAX_LEVELS);
    if (storage && this.total > 0) saveScore(storage, String(this.level), 'ANON', this.total);

    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0]), 0.84).setOrigin(0, 0);
    addFireflies(this, { depth: -5, frequency: 240, scale: 0.8, lifespan: [2200, 4200] });
    addVignette(this, 4);

    // Spora emas berjatuhan sebagai konfeti.
    for (const hex of [PALETTE[14], PALETTE[9], PALETTE[10]]) {
      this.add
        .particles(0, 0, FX.pixel, {
          x: { min: 12, max: VIEW.w - 12 },
          y: -4,
          lifespan: { min: 2400, max: 3600 },
          speedY: { min: 28, max: 64 },
          speedX: { min: -12, max: 12 },
          gravityY: 24,
          scale: 1,
          alpha: { start: 0.95, end: 0 },
          frequency: 260,
          quantity: 1,
          tint: colorOf(hex),
          blendMode: 'NORMAL',
        })
        .setDepth(6);
    }

    const panel = this.add.graphics().setDepth(10);
    drawPanel(panel, VIEW.w / 2, LAYOUT.panelY, LAYOUT.panelW, LAYOUT.panelH, {
      fill: colorOf(PALETTE[1]),
      fillAlpha: 0.95,
      border: colorOf(PALETTE[3]),
      accent: colorOf(PALETTE[8]),
      accentAlpha: 0.65,
    });
    panel.setAlpha(0);
    this.tweens.add({ targets: panel, alpha: 1, duration: 220 });

    const title = addShadowText(this, VIEW.w / 2, LAYOUT.titleY, 'LEVEL SELESAI', LAYOUT.titleSize, {
      origin: [0.5, 0],
      dx: 2,
      dy: 2,
      color: PALETTE[10],
      shadow: PALETTE[0],
      depth: 12,
    });
    title.root.setAlpha(0);
    title.root.y -= 10;
    this.tweens.add({
      targets: title.root,
      alpha: 1,
      y: LAYOUT.titleY,
      duration: 420,
      ease: 'Back.easeOut',
    });

    const levelName = LEVELS[this.level - 1]?.name?.toUpperCase() ?? `LEVEL ${this.level}`;
    const lines = [
      `${this.level}. ${levelName}`,
      `SKOR LEVEL   ${this.score}`,
      `BONUS NYAWA  ${this.bonus}  (${this.lives} X 500)`,
      `TOTAL        ${this.total}`,
    ];
    lines.forEach((line, i) => {
      const t = addShadowText(this, VIEW.w / 2, LAYOUT.lineY + i * LAYOUT.lineGap, line, 8, {
        origin: [0.5, 0],
        dx: 1,
        dy: 1,
        color: i === 3 ? PALETTE[15] : PALETTE[10],
        shadow: PALETTE[0],
        depth: 12,
      });
      t.root.setAlpha(0);
      this.tweens.add({ targets: t.root, alpha: 1, duration: 260, delay: 180 + i * 80 });
    });

    const fadeIn: Phaser.GameObjects.Container[] = [];
    if (this.hasNext) {
      fadeIn.push(this.buildButton(VIEW.w / 2 - LAYOUT.buttonGap, 0, 'LANJUT', () => this.nextLevel()));
      fadeIn.push(this.buildButton(VIEW.w / 2 + LAYOUT.buttonGap, 1, 'TITLE', () => this.toTitle()));
      const hint = addShadowText(this, VIEW.w / 2, LAYOUT.hintY, 'KIRI/KANAN: PILIH  -  ENTER: KONFIRMASI', 8, {
        origin: [0.5, 0],
        dx: 1,
        dy: 1,
        color: PALETTE[9],
        shadow: PALETTE[0],
        depth: 12,
      });
      fadeIn.push(hint.root);
    } else {
      const note = addShadowText(this, VIEW.w / 2, LAYOUT.lineY + lines.length * LAYOUT.lineGap + 6, 'SEMUA LEVEL SELESAI', 8, {
        origin: [0.5, 0],
        dx: 1,
        dy: 1,
        color: PALETTE[14],
        shadow: PALETTE[0],
        depth: 12,
      });
      fadeIn.push(note.root);
      fadeIn.push(this.buildButton(VIEW.w / 2, 0, 'TITLE', () => this.toTitle()));
    }

    this.marker = addBitmapText(this, VIEW.w / 2 - LAYOUT.buttonW / 2 - 14, LAYOUT.buttonY, '>', 8)
      .setOrigin(0.5, 0.5)
      .setTint(colorOf(PALETTE[14]))
      .setDepth(12);
    this.tweens.add({
      targets: this.marker,
      x: this.marker.x + 2,
      duration: 480,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    for (const obj of fadeIn) {
      obj.setAlpha(0);
      this.tweens.add({ targets: obj, alpha: 1, duration: 280, delay: 420 });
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

  private buildButton(x: number, index: number, label: string, onClick: () => void): Phaser.GameObjects.Container {
    const root = this.add.container(x, LAYOUT.buttonY).setDepth(12);
    const bg = this.add.graphics();
    const txt = addShadowText(this, 0, 0, label, 8, {
      origin: [0.5, 0.5],
      dx: 1,
      dy: 1,
      color: PALETTE[10],
      shadow: PALETTE[0],
    }).text;
    const zone = this.add
      .zone(0, 0, LAYOUT.buttonW, LAYOUT.buttonH)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerdown', onClick);
    zone.on('pointerover', () => {
      if (this.hasNext) {
        this.selected = index;
        this.refresh();
      }
    });
    root.add([bg, txt, zone]);
    this.optionBgs[index] = bg;
    this.optionTexts[index] = txt;
    return root;
  }

  private refresh(): void {
    for (let i = 0; i < this.optionBgs.length; i++) {
      const sel = this.hasNext ? i === this.selected : true;
      drawPanel(this.optionBgs[i], 0, 0, LAYOUT.buttonW, LAYOUT.buttonH, {
        fill: colorOf(sel ? PALETTE[2] : PALETTE[1]),
        fillAlpha: sel ? 0.96 : 0.82,
        border: colorOf(sel ? PALETTE[8] : PALETTE[3]),
        borderAlpha: sel ? 1 : 0.8,
        accent: colorOf(sel ? PALETTE[9] : PALETTE[3]),
        accentAlpha: sel ? 0.7 : 0.25,
      });
      this.optionTexts[i]?.setTint(colorOf(sel ? PALETTE[15] : PALETTE[10]));
    }
    const markerOffset = this.hasNext && this.selected === 1 ? LAYOUT.buttonGap : -LAYOUT.buttonGap;
    this.marker.setX(
      this.hasNext
        ? VIEW.w / 2 + markerOffset - LAYOUT.buttonW / 2 - 14
        : VIEW.w / 2 - LAYOUT.buttonW / 2 - 14,
    );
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
