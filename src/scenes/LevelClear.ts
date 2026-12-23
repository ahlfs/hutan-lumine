import Phaser from 'phaser';
import { VIEW } from '../config';
import { exposeDebug } from '../debug';
import { LEVELS } from '../levels';
import { colorOf, PALETTE } from '../palette';
import { createAudioBus, type AudioBus } from '../systems/AudioBus';
import { unlockNext, MAX_LEVELS } from '../systems/progress';
import { saveScore } from '../systems/records';
import { InputMap, keyboardSource } from '../systems/InputMap';
import { STORY } from '../story';
import { addBitmapText, addShadowText } from '../ui/bitmapText';
import { addFireflies, addHalo, addLanternGlyph, addShade, addVignette, drawPanel, ensureFxTextures, FX } from '../ui/fx';
import { addRescueIllustration } from '../ui/rescueIllustration';
import { addStatRow } from '../ui/statRow';

/** Padding dalam panel: 14 px di atas-bawah, 26 px di kiri-kanan. */
const PAD_X = 26;

const LAYOUT = {
  panelTop: 30,
  panelH: 200,
  panelW: 312,
  titleY: 48,
  titleSize: 24,
  nameY: 84,
  dividerY: 96,
  rowsY: 106,
  rowPitch: 18,
  hintY: 168,
  buttonY: 200,
  buttonW: 112,
  buttonH: 24,
  buttonGap: 74,
  markerGap: 14,
} as const;

const FINALE = {
  titleY: 4,
  titleSize: 24,
  groundY: 152,
  panelTop: 158,
  panelH: 102,
  panelW: 420,
  lineY: 172,
  lineGap: 12,
  scoreY: 212,
  buttonY: 236,
  buttonW: 112,
  buttonH: 24,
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
  private finale = false;
  private selected = 0;
  private inputMap!: InputMap;
  private audio!: AudioBus;
  private openedAt = 0;
  private optionBgs: Phaser.GameObjects.Graphics[] = [];
  private optionTexts: Phaser.GameObjects.BitmapText[] = [];
  private marker!: Phaser.GameObjects.BitmapText;
  private bgFar!: Phaser.GameObjects.TileSprite;
  private bgMid!: Phaser.GameObjects.TileSprite;
  private bgNear!: Phaser.GameObjects.TileSprite;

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
    this.finale = !this.hasNext && this.level >= LEVELS.length;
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

    this.buildBackdrop();

    // Spora emas berjatuhan sebagai konfeti, di depan panel agar terasa hidup.
    for (const hex of [PALETTE[14], PALETTE[9], PALETTE[10]]) {
      this.add
        .particles(0, 0, FX.pixel, {
          x: { min: 12, max: VIEW.w - 12 },
          y: -4,
          lifespan: { min: 2600, max: 3800 },
          speedY: { min: 26, max: 62 },
          speedX: { min: -12, max: 12 },
          gravityY: 22,
          scale: 1,
          alpha: { start: 0.9, end: 0 },
          frequency: 300,
          quantity: 1,
          tint: colorOf(hex),
          blendMode: 'ADD',
        })
        .setDepth(14);
    }

    if (this.finale) this.buildFinale();
    else this.buildClearPanel();

    this.refresh();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.inputMap.reset();
    });
    // Lagu tetap mengalun masuk ke layar hasil; tema hutan jadi latar yang lembut.
    this.audio.bgm('bgm_forest');

    exposeDebug(() => ({
      sceneKey: 'LevelClear',
      level: this.level,
      score: this.score,
      bonus: this.bonus,
      total: this.total,
      unlocked: this.unlocked,
      hasNext: this.hasNext,
      finale: this.finale,
      endingLines: this.finale ? STORY.ending.length : 0,
      music: this.audio.musicDirector.playing,
      musicVolume: Math.round(this.audio.musicDirector.activeVolume * 1000) / 1000,
    }));
  }

  /** Layar level selesai biasa (level 1 & 2): rincian skor + tombol lanjut. */
  private buildClearPanel(): void {
    const cy = LAYOUT.panelTop + LAYOUT.panelH / 2;
    const panel = this.add.graphics().setDepth(10);
    drawPanel(panel, VIEW.w / 2, cy, LAYOUT.panelW, LAYOUT.panelH, {
      fill: colorOf(PALETTE[1]),
      fillAlpha: 0.88,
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
    const name = addShadowText(this, VIEW.w / 2, LAYOUT.nameY, `${this.level}. ${levelName}`, 8, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[9],
      shadow: PALETTE[0],
      depth: 12,
    });
    name.root.setAlpha(0);
    this.tweens.add({ targets: name.root, alpha: 1, duration: 260, delay: 160 });

    const half = LAYOUT.panelW / 2 - PAD_X;
    const rule = this.add.graphics().setDepth(11);
    rule.fillStyle(colorOf(PALETTE[3]), 0.75);
    rule.fillRect(VIEW.w / 2 - half, LAYOUT.dividerY, half * 2, 1);
    rule.setAlpha(0);
    this.tweens.add({ targets: rule, alpha: 1, duration: 260, delay: 200 });

    const rows: Array<[string, string, string]> = [
      ['SKOR LEVEL', `${this.score}`, PALETTE[10]],
      [`BONUS NYAWA (${this.lives} X 500)`, `${this.bonus}`, PALETTE[10]],
      ['TOTAL', `${this.total}`, PALETTE[15]],
    ];
    rows.forEach(([label, value, color], i) => {
      const row = addStatRow(this, {
        centerX: VIEW.w / 2,
        halfWidth: half,
        y: LAYOUT.rowsY + i * LAYOUT.rowPitch,
        label,
        value,
        valueColor: color,
      });
      for (const obj of [row.label, row.value]) {
        obj.setAlpha(0);
        this.tweens.add({ targets: obj, alpha: 1, duration: 240, delay: 240 + i * 70 });
      }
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
      const note = addShadowText(this, VIEW.w / 2, LAYOUT.hintY, 'SEMUA LEVEL SELESAI', 8, {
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

    this.buildMarker(LAYOUT.buttonY);

    for (const obj of fadeIn) {
      obj.setAlpha(0);
      this.tweens.add({ targets: obj, alpha: 1, duration: 280, delay: 460 });
    }
  }

  /**
   * Layar penutup level 3: ilustrasi penyelamatan (bukaan akar Jantung Hutan,
   * anak desa di dalamnya, penjelajah menyinari dengan lentera) dan epilog
   * cerita, lalu total skor dan tombol kembali ke judul.
   */
  private buildFinale(): void {
    addRescueIllustration(this, { x: VIEW.w / 2, groundY: FINALE.groundY });

    const cy = FINALE.panelTop + FINALE.panelH / 2;
    const panel = this.add.graphics().setDepth(10);
    drawPanel(panel, VIEW.w / 2, cy, FINALE.panelW, FINALE.panelH, {
      fill: colorOf(PALETTE[1]),
      fillAlpha: 0.9,
      border: colorOf(PALETTE[3]),
      accent: colorOf(PALETTE[14]),
      accentAlpha: 0.7,
    });
    panel.setAlpha(0);
    this.tweens.add({ targets: panel, alpha: 1, duration: 320, delay: 120 });

    const title = addShadowText(this, VIEW.w / 2, FINALE.titleY, STORY.endingTitle, FINALE.titleSize, {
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
      y: FINALE.titleY,
      duration: 480,
      ease: 'Back.easeOut',
    });

    STORY.ending.forEach((line, i) => {
      const t = addShadowText(this, VIEW.w / 2, FINALE.lineY + i * FINALE.lineGap, line, 8, {
        origin: [0.5, 0],
        dx: 1,
        dy: 1,
        color: PALETTE[10],
        shadow: PALETTE[0],
        depth: 12,
      });
      t.root.setAlpha(0);
      this.tweens.add({ targets: t.root, alpha: 1, duration: 320, delay: 520 + i * 260 });
    });

    const scoreLine = addShadowText(this, VIEW.w / 2, FINALE.scoreY, `TOTAL SKOR  ${this.total}`, 8, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[15],
      shadow: PALETTE[0],
      depth: 12,
    });
    scoreLine.root.setAlpha(0);
    this.tweens.add({ targets: scoreLine.root, alpha: 1, duration: 320, delay: 1320 });

    const button = this.buildButton(VIEW.w / 2, 0, 'TITLE', () => this.toTitle(), FINALE.buttonY);
    button.setAlpha(0);
    this.tweens.add({ targets: button, alpha: 1, duration: 280, delay: 1500 });

    this.buildMarker(FINALE.buttonY);
  }

  private buildMarker(y: number): void {
    this.marker = addBitmapText(this, VIEW.w / 2, y, '>', 8)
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
  }

  update(_time: number, delta: number): void {
    if (this.bgFar) {
      this.bgFar.tilePositionX += delta * 0.007;
      this.bgMid.tilePositionX += delta * 0.014;
      this.bgNear.tilePositionX += delta * 0.026;
      const drift = Math.sin(this.time.now / 2800);
      this.bgFar.tilePositionY = Math.round(drift * 2);
      this.bgMid.tilePositionY = Math.round(drift * 1);
    }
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

  private buildBackdrop(): void {
    const hasLayers =
      this.textures.exists('bg_far') && this.textures.exists('bg_mid') && this.textures.exists('bg_near');
    if (hasLayers) {
      this.bgFar = this.add
        .tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_far', 'bg_far_0')
        .setOrigin(0, 0)
        .setDepth(-30)
        .setAlpha(0.78);
      this.bgMid = this.add
        .tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_mid', 'bg_mid_0')
        .setOrigin(0, 0)
        .setDepth(-29)
        .setAlpha(0.92);
      addShade(this, -28);
      this.bgNear = this.add
        .tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_near', 'bg_near_0')
        .setOrigin(0, 0)
        .setDepth(-27)
        .setAlpha(0.8);
    } else {
      this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[1])).setOrigin(0, 0).setDepth(-30);
    }

    // Berkas cahaya dari atas, di belakang panel.
    const beam = addHalo(this, VIEW.w / 2, -20, PALETTE[8], 6.4, 0.2, -26);
    beam.setScale(6.4, 3.6);
    this.tweens.add({
      targets: beam,
      alpha: 0.34,
      duration: 1900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // Kerudung gelap tipis supaya panel terbaca tanpa menutup hutan.
    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0]), 0.36).setOrigin(0, 0).setDepth(-25);
    addVignette(this, -24);

    // Dua lentera menggantung di sisi kiri dan kanan panel.
    const rope = this.add.graphics().setDepth(-23);
    rope.lineStyle(1, colorOf(PALETTE[14]), 0.7);
    for (const lx of [42, VIEW.w - 42]) {
      rope.lineBetween(lx, 0, lx, 118);
      const lantern = addLanternGlyph(this, lx, 128, 2).setDepth(-21);
      this.tweens.add({
        targets: lantern,
        y: 131,
        duration: 1500,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }

    addFireflies(this, { depth: -23, frequency: 260, scale: 0.85, lifespan: [2600, 5200] });
    addFireflies(this, {
      depth: -20,
      frequency: 460,
      scale: 0.65,
      lifespan: [2000, 4200],
      y0: 70,
      y1: 250,
    });
  }

  private buildButton(
    x: number,
    index: number,
    label: string,
    onClick: () => void,
    y: number = LAYOUT.buttonY,
  ): Phaser.GameObjects.Container {
    const root = this.add.container(x, y).setDepth(12);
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
    const buttonW = this.finale ? FINALE.buttonW : LAYOUT.buttonW;
    const buttonH = this.finale ? FINALE.buttonH : LAYOUT.buttonH;
    for (let i = 0; i < this.optionBgs.length; i++) {
      const sel = this.hasNext ? i === this.selected : true;
      drawPanel(this.optionBgs[i], 0, 0, buttonW, buttonH, {
        fill: colorOf(sel ? PALETTE[2] : PALETTE[1]),
        fillAlpha: sel ? 0.96 : 0.82,
        border: colorOf(sel ? PALETTE[8] : PALETTE[3]),
        borderAlpha: sel ? 1 : 0.8,
        accent: colorOf(sel ? PALETTE[9] : PALETTE[3]),
        accentAlpha: sel ? 0.7 : 0.25,
      });
      this.optionTexts[i]?.setTint(colorOf(sel ? PALETTE[15] : PALETTE[10]));
    }
    const markerOffset = this.hasNext && this.selected === 1 ? LAYOUT.buttonGap : 0;
    const markerY = this.finale ? FINALE.buttonY : LAYOUT.buttonY;
    this.marker.setPosition(VIEW.w / 2 + markerOffset - buttonW / 2 - LAYOUT.markerGap, markerY);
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
