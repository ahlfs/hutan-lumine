import Phaser from 'phaser';
import { VIEW } from '../config';
import { exposeDebug } from '../debug';
import { colorOf, PALETTE } from '../palette';
import { createAudioBus, type AudioBus } from '../systems/AudioBus';
import { bestScore, saveScore } from '../systems/records';
import { addShadowText } from '../ui/bitmapText';
import { addDefeatIllustration } from '../ui/defeatIllustration';
import { addFireflies, addVignette, drawPanel, ensureFxTextures, FX } from '../ui/fx';

const MAX_NAME = 12;
const DEFAULT_NAME = 'ANON';

const LAYOUT = {
  groundY: 100,
  panelY: 181,
  panelW: 316,
  panelH: 152,
  titleY: 110,
  titleSize: 24,
  scoreY: 142,
  bestY: 158,
  nameY: 174,
  hintY: 192,
  buttonY: 220,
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

/** Layar kalah: ilustrasi kekalahan, skor akhir, rekor, input nama (maks 12), ulang / title. */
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
    // Lagu tema hutan yang tadinya mengiringi level diganti perlahan ke tema
    // kekalahan — tidak ada henti mendadak saat nyawa habis.
    this.audio.bgm('bgm_gameover');
    this.audio.setMusicDuck(1);

    this.buildBackdrop();
    const illustration = addDefeatIllustration(this, { groundY: LAYOUT.groundY, depth: -12 });

    addFireflies(this, {
      depth: -8,
      frequency: 520,
      scale: 0.7,
      lifespan: [2600, 4600],
      tint: [colorOf(PALETTE[8]), colorOf(PALETTE[9])],
    });
    addVignette(this, 4);

    const panel = this.add.graphics().setDepth(10);
    drawPanel(panel, VIEW.w / 2, LAYOUT.panelY, LAYOUT.panelW, LAYOUT.panelH, {
      fill: colorOf(PALETTE[1]),
      fillAlpha: 0.92,
      border: colorOf(PALETTE[11]),
      accent: colorOf(PALETTE[12]),
      accentAlpha: 0.7,
    });
    panel.setAlpha(0);
    this.tweens.add({ targets: panel, alpha: 1, duration: 220, delay: 120 });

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
      delay: 160,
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

    const hint = addShadowText(
      this,
      VIEW.w / 2,
      LAYOUT.hintY,
      'KETIK NAMA - ENTER: SIMPAN & ULANG - ESC: TITLE',
      8,
      {
        origin: [0.5, 0],
        dx: 1,
        dy: 1,
        color: PALETTE[9],
        shadow: PALETTE[0],
        depth: 12,
      },
    );

    const btnA = this.buildButton(VIEW.w / 2 - LAYOUT.buttonGap, 'ULANG LEVEL', () => this.retry());
    const btnB = this.buildButton(VIEW.w / 2 + LAYOUT.buttonGap, 'TITLE', () => this.toTitle());

    [scoreLine.root, this.bestText, nameLine.root, hint.root, btnA, btnB].forEach((obj, i) => {
      obj.setAlpha(0);
      this.tweens.add({ targets: obj, alpha: 1, duration: 260, delay: 340 + i * 70 });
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
    });

    this.refreshName();
    exposeDebug(() => ({
      sceneKey: 'GameOver',
      level: this.level,
      score: this.score,
      name: this.name,
      saved: this.saved,
      best: this.bestBefore,
      illustration: illustration.root.active,
      heroFrame: illustration.hero.frame.name,
      music: this.audio.musicDirector.playing,
      musicVolume: Math.round(this.audio.musicDirector.activeVolume * 1000) / 1000,
    }));
  }

  /** Latar hutan malam yang diredupkan supaya ilustrasi kekalahan menonjol. */
  private buildBackdrop(): void {
    const hasLayers =
      this.textures.exists('bg_far') && this.textures.exists('bg_mid') && this.textures.exists('bg_near');
    if (hasLayers) {
      const cold = 0x7a82a8;
      this.add
        .tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_far', 'bg_far_0')
        .setOrigin(0, 0)
        .setDepth(-30)
        .setAlpha(0.8)
        .setTint(cold);
      this.add
        .tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_mid', 'bg_mid_0')
        .setOrigin(0, 0)
        .setDepth(-29)
        .setAlpha(0.95)
        .setTint(cold);
      this.add
        .tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_near', 'bg_near_0')
        .setOrigin(0, 0)
        .setDepth(-27)
        .setAlpha(0.75)
        .setTint(cold);
    } else {
      this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[1])).setOrigin(0, 0).setDepth(-30);
    }
    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0]), 0.26).setOrigin(0, 0).setDepth(-25);

    // Kabut tipis yang bergulir di dasar layar.
    this.add
      .particles(0, 0, FX.dot, {
        x: { min: 0, max: VIEW.w },
        y: { min: 96, max: 150 },
        lifespan: { min: 4200, max: 6200 },
        speedX: { min: 4, max: 14 },
        speedY: { min: -3, max: 2 },
        scale: { start: 1.6, end: 3.2 },
        alpha: { start: 0.1, end: 0 },
        frequency: 420,
        quantity: 1,
        tint: colorOf(PALETTE[3]),
      })
      .setDepth(-20);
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
