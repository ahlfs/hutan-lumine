import Phaser from 'phaser';
import { LEVELS } from '../levels';
import { VIEW } from '../config';
import { colorOf, PALETTE } from '../palette';
import { exposeDebug } from '../debug';
import { bestScore } from '../systems/records';
import { InputMap, keyboardSource } from '../systems/InputMap';
import { AudioBus, createAudioBus } from '../systems/AudioBus';
import { STORY, markIntroSeen, shouldShowIntro } from '../story';
import { addShadowText } from '../ui/bitmapText';
import { addFireflies, addHalo, addShade, addVignette, drawPanel, ensureFxTextures } from '../ui/fx';

export const PROGRESS_KEY = 'hutan-lumina.progress.v1';
export const MAX_LEVELS = 3;
const DEFAULT_LEVEL_NAMES = ['Hutan Tepi', 'Gua Lumut', 'Jantung Hutan'];

const LAYOUT = {
  titleY: 12,
  titleSize: 24,
  subtitleY: 44,
  subtitleSize: 8,
  synopsisY: 58,
  synopsisSize: 8,
  heroX: 412,
  heroY: 84,
  heroScale: 2,
  lanternX: 425,
  lanternY: 64,
  cardCentersX: [88, 240, 392],
  cardY: 155,
  cardW: 132,
  cardH: 60,
  nameOffsetY: -21,
  infoOffsetY: 1,
  nameSize: 8,
  infoSize: 8,
  buttonY: 206,
  buttonW: 120,
  buttonH: 24,
  buttonTextSize: 8,
  hintY: 228,
  hintSize: 8,
  creditY: 242,
  creditLineGap: 11,
  creditSize: 8,
  settingsBtnX: 420,
  settingsBtnY: 244,
  settingsBtnW: 96,
  settingsBtnH: 18,
  settingsBtnSize: 8,
  scrollFar: 0.006,
  scrollMid: 0.012,
  scrollNear: 0.022,
} as const;

interface LevelCard {
  level: number;
  root: Phaser.GameObjects.Container;
  glow: Phaser.GameObjects.Image;
  bg: Phaser.GameObjects.Graphics;
  name: Phaser.GameObjects.BitmapText;
  info: Phaser.GameObjects.BitmapText;
  arrow: Phaser.GameObjects.Graphics;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : NaN;
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Jumlah level terbuka dari localStorage. Menerima beberapa bentuk progres
 * (angka langsung atau objek `{ unlocked }` / `{ unlockedLevel }`) agar tidak
 * mengunci pemain bila format penyimpanan dirapikan di Task 12.
 */
export function readUnlocked(storage: Storage | null, maxLevel: number = MAX_LEVELS): number {
  if (!storage) return 1;
  let raw: string | null = null;
  try {
    raw = storage.getItem(PROGRESS_KEY);
  } catch {
    return 1;
  }
  if (!raw) return 1;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'number') return clampInt(parsed, 1, maxLevel, 1);
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      const value = obj.unlocked ?? obj.unlockedLevel ?? obj.level;
      return clampInt(value, 1, maxLevel, 1);
    }
    return 1;
  } catch {
    return 1;
  }
}

export class Title extends Phaser.Scene {
  private inputMap!: InputMap;
  private audio!: AudioBus;
  private cards: LevelCard[] = [];
  private best = new Map<number, number>();
  private levelNames: string[] = [...DEFAULT_LEVEL_NAMES];
  private storage: Storage | null = null;
  private unlocked = 1;
  private selected = 1;
  private starting = false;
  private entranceDoneAt = 0;
  private bgFar!: Phaser.GameObjects.TileSprite;
  private bgMid!: Phaser.GameObjects.TileSprite;
  private bgNear!: Phaser.GameObjects.TileSprite;
  private headerRoot!: Phaser.GameObjects.Container;
  private synopsisRoot!: Phaser.GameObjects.Container;
  private buttonBg!: Phaser.GameObjects.Graphics;
  private buttonRoot!: Phaser.GameObjects.Container;
  private footerRoot!: Phaser.GameObjects.Container;
  private heroRoot!: Phaser.GameObjects.Container;
  private settingsBg!: Phaser.GameObjects.Graphics;
  private resumedAt = 0;

  constructor() {
    super('Title');
  }

  create(): void {
    this.storage = this.safeStorage();
    this.levelNames = this.resolveLevelNames();
    this.unlocked = readUnlocked(this.storage, MAX_LEVELS);
    this.selected = 1;
    this.cards = [];
    this.best = new Map();
    this.starting = false;
    this.entranceDoneAt = 0;
    this.resumedAt = 0;

    ensureFxTextures(this);
    this.audio = createAudioBus(this);
    const kb = this.input.keyboard;
    this.inputMap = new InputMap(kb ? keyboardSource(kb) : null);

    this.buildBackground();
    this.buildHero();
    this.buildHeader();
    this.buildCards();
    this.buildStartButton();
    this.buildFooter();
    this.refresh();
    this.playEntrance();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.inputMap.reset();
    });
    // Kembali dari halaman SETELAN: beri jeda singkat sebelum menerima input lagi.
    this.events.off(Phaser.Scenes.Events.RESUME, this.handleResume, this);
    this.events.on(Phaser.Scenes.Events.RESUME, this.handleResume, this);
    kb?.on('keydown-S', () => this.openSettings());

    // BGM milik game: kalau sudah pernah ada interaksi, lagu langsung jalan; kalau
    // belum (autoplay policy), gestur pertama yang membunyikannya.
    const startMusic = (): void => this.audio.bgm('bgm_forest');
    startMusic();
    this.input.once('pointerdown', startMusic);
    kb?.once('keydown', startMusic);

    this.cameras.main.fadeIn(280, 11, 10, 20);

    this.setDebug();
  }

  private setDebug(): void {
    exposeDebug(() => ({
      sceneKey: 'Title',
      selected: this.selected,
      unlocked: this.unlocked,
      levels: this.levelNames.length,
      transitioning: this.starting,
      music: this.audio.musicDirector.playing,
      musicVolume: Math.round(this.audio.musicDirector.activeVolume * 1000) / 1000,
      musicGain: Math.round(this.audio.musicDirector.gain * 1000) / 1000,
      sfxGain: Math.round(this.audio.sfxGain * 1000) / 1000,
    }));
  }

  private handleResume(): void {
    this.resumedAt = this.time.now;
    // Scene ini aktif lagi setelah halaman SETELAN ditutup: pasang ulang getState
    // supaya status debug menunjuk ke Title, bukan snapshot halaman pengaturan.
    this.setDebug();
  }

  private openSettings(): void {
    if (this.starting || !this.scene.isActive()) return;
    this.audio.play('ui_confirm');
    this.scene.launch('Settings', { from: 'Title' });
    this.scene.pause();
  }

  update(_time: number, delta: number): void {
    this.bgFar.tilePositionX += delta * LAYOUT.scrollFar;
    this.bgMid.tilePositionX += delta * LAYOUT.scrollMid;
    this.bgNear.tilePositionX += delta * LAYOUT.scrollNear;
    const drift = Math.sin(this.time.now / 2600);
    this.bgFar.tilePositionY = Math.round(drift * 3);
    this.bgMid.tilePositionY = Math.round(drift * 2);

    if (this.starting) return;
    this.inputMap.update();
    if (this.time.now - this.resumedAt < 220) return;
    if (this.inputMap.leftPressed) this.moveSelection(-1);
    if (this.inputMap.rightPressed) this.moveSelection(1);
    if (this.inputMap.enterPressed || this.inputMap.jumpPressed) this.startSelected();
  }

  private safeStorage(): Storage | null {
    try {
      return window.localStorage ?? null;
    } catch {
      return null;
    }
  }

  private resolveLevelNames(): string[] {
    if (LEVELS.length >= MAX_LEVELS) {
      return LEVELS.slice(0, MAX_LEVELS).map((l) => l.name.toUpperCase());
    }
    return DEFAULT_LEVEL_NAMES.map((name) => name.toUpperCase());
  }

  private bestFor(level: number): number {
    const cached = this.best.get(level);
    if (cached !== undefined) return cached;
    const value = this.storage ? bestScore(this.storage, String(level)) : 0;
    this.best.set(level, value);
    return value;
  }

  private buildBackground(): void {
    this.bgFar = this.add
      .tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_far', 'bg_far_0')
      .setOrigin(0, 0)
      .setDepth(-30)
      .setAlpha(0.72);
    this.bgMid = this.add
      .tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_mid', 'bg_mid_0')
      .setOrigin(0, 0)
      .setDepth(-29)
      .setAlpha(0.9);
    addShade(this, -28);
    this.bgNear = this.add
      .tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_near', 'bg_near_0')
      .setOrigin(0, 0)
      .setDepth(-27)
      .setAlpha(0.75);

    addHalo(this, 240, 132, PALETTE[8], 6.5, 0.16, -26);
    addFireflies(this, { depth: -25, frequency: 300, scale: 0.8, lifespan: [3200, 6400] });
    addFireflies(this, { depth: -22, frequency: 620, scale: 0.6, x0: 0, x1: VIEW.w, y0: 110, y1: 260 });
    addVignette(this, -21);
  }

  private buildHero(): void {
    this.heroRoot = this.add.container(LAYOUT.heroX, LAYOUT.heroY).setDepth(-10);

    const halo = addHalo(this, 6.5 * LAYOUT.heroScale, -10 * LAYOUT.heroScale, PALETTE[8], 1.9, 0.5, 0);
    this.tweens.add({
      targets: halo,
      scale: 2.4,
      alpha: 0.85,
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    const mound = this.add.graphics();
    mound.fillStyle(colorOf(PALETTE[4]), 1);
    mound.fillEllipse(0, 34, 62, 16);
    mound.fillStyle(colorOf(PALETTE[5]), 1);
    mound.fillEllipse(0, 31, 54, 12);
    mound.fillStyle(colorOf(PALETTE[6]), 0.85);
    mound.fillRect(-22, 27, 5, 1);
    mound.fillRect(12, 28, 4, 1);
    mound.fillRect(-4, 26, 3, 1);

    const hero = this.add.sprite(0, 0, 'hero', 'idle_0').setScale(LAYOUT.heroScale).play('idle');
    const haloFront = addHalo(this, 6.5 * LAYOUT.heroScale, -10 * LAYOUT.heroScale, PALETTE[9], 0.9, 0.55, 0);
    this.tweens.add({
      targets: haloFront,
      alpha: 0.3,
      scale: 0.7,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.heroRoot.add([halo, mound, hero, haloFront]);

    const spark = addFireflies(this, {
      x0: LAYOUT.heroX - 16,
      x1: LAYOUT.heroX + 22,
      y0: LAYOUT.heroY - 44,
      y1: LAYOUT.heroY + 10,
      frequency: 520,
      scale: 0.7,
      lifespan: [1400, 2800],
      speedY: [-12, -2],
      depth: -9,
    });
    spark.setDepth(-9);
  }

  private buildHeader(): void {
    const glow = addHalo(this, VIEW.w / 2, 28, PALETTE[8], 5.4, 0.2, 14);
    glow.setScale(5.4, 1.9);
    this.tweens.add({
      targets: glow,
      alpha: 0.34,
      duration: 1600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    const title = addShadowText(this, VIEW.w / 2, LAYOUT.titleY, 'HUTAN LUMINA', LAYOUT.titleSize, {
      origin: [0.5, 0],
      dx: 2,
      dy: 2,
      color: PALETTE[10],
      shadow: PALETTE[0],
      depth: 20,
    });
    this.headerRoot = title.root;
    this.tweens.add({
      targets: title.text,
      alpha: 0.9,
      duration: 1700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    addShadowText(this, VIEW.w / 2, LAYOUT.subtitleY, '- PILIH LEVEL -', LAYOUT.subtitleSize, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[9],
      shadow: PALETTE[0],
      depth: 20,
    });

    // Tagline cerita: satu baris emas di bawah judul, memudar masuk setelah header.
    this.synopsisRoot = addShadowText(this, VIEW.w / 2, LAYOUT.synopsisY, STORY.synopsis, LAYOUT.synopsisSize, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[14],
      shadow: PALETTE[0],
      depth: 20,
    }).root;
  }

  private buildCards(): void {
    for (let i = 0; i < MAX_LEVELS; i++) {
      const level = i + 1;
      const x = LAYOUT.cardCentersX[i];
      const root = this.add.container(x, LAYOUT.cardY).setDepth(18);

      const glow = addHalo(this, 0, 0, PALETTE[8], 1, 0.16, 0);
      glow.setScale(2.7, 1.9);
      this.tweens.add({
        targets: glow,
        alpha: 0.3,
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      const bg = this.add.graphics();
      const arrow = this.add.graphics();
      arrow.fillStyle(colorOf(PALETTE[14]), 1);
      arrow.fillRect(-3, -3, 7, 1);
      arrow.fillRect(-2, -2, 5, 1);
      arrow.fillRect(-1, -1, 3, 1);
      arrow.fillRect(0, 0, 1, 1);
      arrow.setPosition(0, -LAYOUT.cardH / 2 - 6);
      arrow.setVisible(false);
      this.tweens.add({
        targets: arrow,
        y: -LAYOUT.cardH / 2 - 3,
        duration: 520,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      const name = addShadowText(this, 0, LAYOUT.nameOffsetY, `${level}. ${this.levelNames[i]}`, LAYOUT.nameSize, {
        origin: [0.5, 0],
        dx: 1,
        dy: 1,
        color: PALETTE[10],
        shadow: PALETTE[0],
      });
      const info = addShadowText(this, 0, LAYOUT.infoOffsetY, '', LAYOUT.infoSize, {
        origin: [0.5, 0],
        dx: 1,
        dy: 1,
        color: PALETTE[9],
        shadow: PALETTE[0],
      });

      const zone = this.add
        .zone(0, 0, LAYOUT.cardW, LAYOUT.cardH)
        .setInteractive({ useHandCursor: true });
      zone.on('pointerdown', () => this.select(level));
      zone.on('pointerover', () => this.select(level));

      root.add([glow, bg, arrow, name.root, info.root, zone]);
      this.cards.push({ level, root, glow, bg, name: name.text, info: info.text, arrow });
    }
  }

  private buildStartButton(): void {
    this.buttonRoot = this.add.container(VIEW.w / 2, LAYOUT.buttonY).setDepth(22);

    const glow = addHalo(this, 0, 0, PALETTE[8], 1, 0.28, 0);
    glow.setScale(2.4, 0.75);
    this.tweens.add({
      targets: glow,
      alpha: 0.55,
      scaleX: 2.8,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.buttonBg = this.add.graphics();
    const label = addShadowText(this, 0, 0, 'MULAI', LAYOUT.buttonTextSize, {
      origin: [0.5, 0.5],
      dx: 1,
      dy: 1,
      color: PALETTE[15],
      shadow: PALETTE[0],
    });
    const zone = this.add
      .zone(0, 0, LAYOUT.buttonW, LAYOUT.buttonH)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => this.drawButton(true));
    zone.on('pointerout', () => this.drawButton(false));
    zone.on('pointerdown', () => this.startSelected());

    this.buttonRoot.add([glow, this.buttonBg, label.root, zone]);
    this.drawButton(false);

    addShadowText(this, VIEW.w / 2, LAYOUT.hintY, 'ENTER / SPASI: MULAI  -  KIRI/KANAN: PILIH', LAYOUT.hintSize, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[9],
      shadow: PALETTE[0],
      depth: 20,
    });
  }

  private drawButton(hover: boolean): void {
    drawPanel(this.buttonBg, 0, 0, LAYOUT.buttonW, LAYOUT.buttonH, {
      fill: colorOf(hover ? PALETTE[3] : PALETTE[2]),
      fillAlpha: hover ? 1 : 0.95,
      border: colorOf(hover ? PALETTE[9] : PALETTE[8]),
      accent: colorOf(hover ? PALETTE[10] : PALETTE[8]),
      accentAlpha: hover ? 0.8 : 0.5,
    });
  }

  private buildFooter(): void {
    const lines = [
      'VISUAL: PROGRAMATIK + GOOGLE FLOW',
      'AUDIO: SINTESIS LOKAL',
    ];
    this.footerRoot = this.add.container(0, 0).setDepth(19);
    lines.forEach((line, i) => {
      const t = addShadowText(this, VIEW.w / 2, LAYOUT.creditY + i * LAYOUT.creditLineGap, line, LAYOUT.creditSize, {
        origin: [0.5, 0],
        dx: 1,
        dy: 1,
        color: PALETTE[6],
        shadow: PALETTE[0],
      });
      this.footerRoot.add(t.root);
    });

    // Tombol pengaturan: sudut kanan bawah, bisa diklik/disentuh atau tombol S.
    this.settingsBg = this.add.graphics();
    const settingsLabel = addShadowText(this, LAYOUT.settingsBtnX, LAYOUT.settingsBtnY, 'SETELAN [S]', LAYOUT.settingsBtnSize, {
      origin: [0.5, 0.5],
      dx: 1,
      dy: 1,
      color: PALETTE[10],
      shadow: PALETTE[0],
    });
    const settingsZone = this.add
      .zone(LAYOUT.settingsBtnX, LAYOUT.settingsBtnY, LAYOUT.settingsBtnW, LAYOUT.settingsBtnH)
      .setInteractive({ useHandCursor: true });
    settingsZone.on('pointerover', () => this.drawSettingsButton(true));
    settingsZone.on('pointerout', () => this.drawSettingsButton(false));
    settingsZone.on('pointerdown', () => this.openSettings());
    this.drawSettingsButton(false);
    this.footerRoot.add([this.settingsBg, settingsLabel.root, settingsZone]);
  }

  private drawSettingsButton(hover: boolean): void {
    drawPanel(this.settingsBg, LAYOUT.settingsBtnX, LAYOUT.settingsBtnY, LAYOUT.settingsBtnW, LAYOUT.settingsBtnH, {
      fill: colorOf(hover ? PALETTE[3] : PALETTE[1]),
      fillAlpha: hover ? 1 : 0.9,
      border: colorOf(hover ? PALETTE[9] : PALETTE[3]),
      accent: colorOf(hover ? PALETTE[10] : PALETTE[8]),
      accentAlpha: hover ? 0.8 : 0.4,
    });
  }

  private playEntrance(): void {
    this.headerRoot.setAlpha(0);
    this.headerRoot.y -= 8;
    this.tweens.add({
      targets: this.headerRoot,
      alpha: 1,
      y: LAYOUT.titleY,
      duration: 520,
      ease: 'Back.easeOut',
    });

    this.synopsisRoot.setAlpha(0);
    this.tweens.add({ targets: this.synopsisRoot, alpha: 1, duration: 460, delay: 380 });

    this.heroRoot.setAlpha(0);
    this.tweens.add({ targets: this.heroRoot, alpha: 1, duration: 600, delay: 160 });

    this.cards.forEach((card, i) => {
      const ty = card.root.y;
      card.root.setAlpha(0);
      card.root.y = ty + 16;
      this.tweens.add({
        targets: card.root,
        alpha: 1,
        y: ty,
        duration: 400,
        delay: 220 + i * 90,
        ease: 'Quad.easeOut',
      });
    });

    this.buttonRoot.setAlpha(0);
    this.tweens.add({ targets: this.buttonRoot, alpha: 1, duration: 360, delay: 560 });
    this.footerRoot.setAlpha(0);
    this.tweens.add({ targets: this.footerRoot, alpha: 1, duration: 420, delay: 660 });

    this.entranceDoneAt = this.time.now + 900;
  }

  private refresh(): void {
    for (const card of this.cards) {
      const locked = card.level > this.unlocked;
      const selected = card.level === this.selected;
      drawPanel(card.bg, 0, 0, LAYOUT.cardW, LAYOUT.cardH, {
        fill: colorOf(selected ? PALETTE[2] : PALETTE[1]),
        fillAlpha: selected ? 0.96 : 0.84,
        border: colorOf(selected ? PALETTE[8] : locked ? PALETTE[2] : PALETTE[3]),
        borderAlpha: selected ? 1 : 0.9,
        accent: colorOf(selected ? PALETTE[9] : PALETTE[3]),
        accentAlpha: selected ? 0.75 : 0.3,
      });
      card.glow.setVisible(selected);
      card.arrow.setVisible(selected);
      card.name.setTint(colorOf(locked ? PALETTE[3] : selected ? PALETTE[15] : PALETTE[10]));

      if (locked) {
        card.info.setText('TERKUNCI').setTint(colorOf(PALETTE[3]));
      } else {
        const best = this.bestFor(card.level);
        card.info.setText(best > 0 ? `REKOR ${best}` : 'REKOR -').setTint(colorOf(PALETTE[9]));
      }
    }
  }

  private select(level: number): void {
    if (level < 1 || level > this.unlocked) return;
    if (level === this.selected) return;
    this.selected = level;
    this.audio.play('ui_move');
    this.refresh();
    if (this.time.now > this.entranceDoneAt) {
      const card = this.cards.find((c) => c.level === level);
      if (card) {
        this.tweens.add({
          targets: card.arrow,
          scale: { from: 1.4, to: 1 },
          duration: 180,
          ease: 'Quad.easeOut',
        });
      }
    }
  }

  private moveSelection(delta: number): void {
    const next = this.selected + delta;
    if (next < 1 || next > this.unlocked) return;
    this.select(next);
  }

  private startSelected(): void {
    if (this.starting) return;
    this.starting = true;
    this.audio.play('ui_confirm');
    this.tweens.add({ targets: this.buttonRoot, scale: 1.06, duration: 90, yoyo: true });
    this.cameras.main.flash(110, 214, 251, 242);
    this.time.delayedCall(120, () => {
      this.cameras.main.fadeOut(180, 11, 10, 20);
      this.time.delayedCall(190, () => {
        // Level 1 pertama kali di sesi ini: tampilkan kartu pembuka cerita dulu.
        if (shouldShowIntro(this.selected)) {
          markIntroSeen();
          this.scene.start('Intro', { level: 1 });
          return;
        }
        this.scene.start('Game', { level: this.selected });
      });
    });
  }
}
