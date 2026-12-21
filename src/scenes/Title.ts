import Phaser from 'phaser';
import { LEVELS } from '../levels';
import { VIEW } from '../config';
import { colorOf, PALETTE } from '../palette';
import { exposeDebug } from '../debug';
import { bestScore } from '../systems/records';
import { InputMap, keyboardSource } from '../systems/InputMap';
import { AudioBus, createAudioBus } from '../systems/AudioBus';
import { addBitmapText } from '../ui/bitmapText';

export const PROGRESS_KEY = 'hutan-lumina.progress.v1';
export const MAX_LEVELS = 3;
const DEFAULT_LEVEL_NAMES = ['Hutan Tepi', 'Gua Lumut', 'Jantung Hutan'];

const LAYOUT = {
  titleY: 20,
  titleSize: 24,
  subtitleY: 56,
  subtitleSize: 8,
  heroX: 416,
  heroY: 62,
  heroScale: 2,
  glowRadius: 30,
  cardCentersX: [88, 240, 392],
  cardY: 132,
  cardW: 136,
  cardH: 60,
  nameOffsetY: -18,
  infoOffsetY: 2,
  nameSize: 8,
  infoSize: 8,
  buttonY: 190,
  buttonW: 108,
  buttonH: 22,
  buttonTextSize: 8,
  hintY: 212,
  hintSize: 8,
  creditY: 240,
  creditLineGap: 12,
  creditSize: 8,
  scrollFar: 0.004,
  scrollMid: 0.008,
  scrollNear: 0.014,
} as const;

interface LevelCard {
  level: number;
  bg: Phaser.GameObjects.Rectangle;
  name: Phaser.GameObjects.BitmapText;
  info: Phaser.GameObjects.BitmapText;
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
  private startBg!: Phaser.GameObjects.Rectangle;
  private bgFar!: Phaser.GameObjects.TileSprite;
  private bgMid!: Phaser.GameObjects.TileSprite;
  private bgNear!: Phaser.GameObjects.TileSprite;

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

    this.audio = createAudioBus(this);
    const kb = this.input.keyboard;
    this.inputMap = new InputMap(kb ? keyboardSource(kb) : null);

    this.buildBackground();
    this.buildText();
    this.buildCards();
    this.buildStartButton();
    this.buildCredits();
    this.refresh();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.audio.stopAll();
      this.inputMap.reset();
    });

    const startMusic = (): void => this.audio.music('bgm_forest');
    this.input.once('pointerdown', startMusic);
    kb?.once('keydown', startMusic);

    exposeDebug(() => ({
      sceneKey: 'Title',
      selected: this.selected,
      unlocked: this.unlocked,
      levels: this.levelNames.length,
    }));
  }

  update(_time: number, delta: number): void {
    this.inputMap.update();
    if (this.inputMap.leftPressed) this.moveSelection(-1);
    if (this.inputMap.rightPressed) this.moveSelection(1);
    if (this.inputMap.enterPressed || this.inputMap.jumpPressed) this.startSelected();

    this.bgFar.tilePositionX += delta * LAYOUT.scrollFar;
    this.bgMid.tilePositionX += delta * LAYOUT.scrollMid;
    this.bgNear.tilePositionX += delta * LAYOUT.scrollNear;
    this.audio.update(delta);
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
    this.bgFar = this.add.tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_far', 'bg_far_0').setOrigin(0, 0).setAlpha(0.7);
    this.bgMid = this.add.tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_mid', 'bg_mid_0').setOrigin(0, 0).setAlpha(0.85);
    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0]), 0.35).setOrigin(0, 0);
    this.bgNear = this.add.tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_near', 'bg_near_0').setOrigin(0, 0).setAlpha(0.7);

    this.add.circle(LAYOUT.heroX, LAYOUT.heroY, LAYOUT.glowRadius, colorOf(PALETTE[8]), 0.16);
    this.add.circle(LAYOUT.heroX, LAYOUT.heroY, LAYOUT.glowRadius * 0.55, colorOf(PALETTE[9]), 0.12);
    this.add
      .sprite(LAYOUT.heroX, LAYOUT.heroY, 'hero', 'idle_0')
      .setScale(LAYOUT.heroScale)
      .play('idle');
  }

  private buildText(): void {
    addBitmapText(this, VIEW.w / 2, LAYOUT.titleY, 'HUTAN LUMINA', LAYOUT.titleSize)
      .setOrigin(0.5, 0)
      .setTint(colorOf(PALETTE[10]));
    addBitmapText(this, VIEW.w / 2, LAYOUT.subtitleY, 'PILIH LEVEL', LAYOUT.subtitleSize)
      .setOrigin(0.5, 0)
      .setTint(colorOf(PALETTE[9]));
  }

  private buildCards(): void {
    for (let i = 0; i < MAX_LEVELS; i++) {
      const level = i + 1;
      const x = LAYOUT.cardCentersX[i];
      const bg = this.add
        .rectangle(x, LAYOUT.cardY, LAYOUT.cardW, LAYOUT.cardH, colorOf(PALETTE[1]), 0.8)
        .setStrokeStyle(2, colorOf(PALETTE[3]), 0.8);
      const name = addBitmapText(
        this,
        x,
        LAYOUT.cardY + LAYOUT.nameOffsetY,
        `${level}. ${this.levelNames[i]}`,
        LAYOUT.nameSize,
      ).setOrigin(0.5, 0);
      const info = addBitmapText(this, x, LAYOUT.cardY + LAYOUT.infoOffsetY, '', LAYOUT.infoSize).setOrigin(0.5, 0);

      const zone = this.add
        .zone(x, LAYOUT.cardY, LAYOUT.cardW, LAYOUT.cardH)
        .setInteractive({ useHandCursor: true });
      zone.on('pointerdown', () => this.select(level));

      this.cards.push({ level, bg, name, info });
    }
  }

  private buildStartButton(): void {
    this.startBg = this.add
      .rectangle(VIEW.w / 2, LAYOUT.buttonY, LAYOUT.buttonW, LAYOUT.buttonH, colorOf(PALETTE[1]), 0.9)
      .setStrokeStyle(2, colorOf(PALETTE[8]), 1);
    addBitmapText(this, VIEW.w / 2, LAYOUT.buttonY, 'MULAI', LAYOUT.buttonTextSize)
      .setOrigin(0.5, 0.5)
      .setTint(colorOf(PALETTE[10]));

    const zone = this.add
      .zone(VIEW.w / 2, LAYOUT.buttonY, LAYOUT.buttonW, LAYOUT.buttonH)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => this.startBg.setFillStyle(colorOf(PALETTE[2]), 0.95));
    zone.on('pointerout', () => this.startBg.setFillStyle(colorOf(PALETTE[1]), 0.9));
    zone.on('pointerdown', () => this.startSelected());

    addBitmapText(this, VIEW.w / 2, LAYOUT.hintY, 'ENTER / SPASI: MULAI  -  KIRI/KANAN: PILIH', LAYOUT.hintSize)
      .setOrigin(0.5, 0)
      .setTint(colorOf(PALETTE[9]));
  }

  private buildCredits(): void {
    const y1 = LAYOUT.creditY;
    const y2 = LAYOUT.creditY + LAYOUT.creditLineGap;
    addBitmapText(this, VIEW.w / 2, y1, 'VISUAL: PROGRAMATIK + GOOGLE FLOW', LAYOUT.creditSize)
      .setOrigin(0.5, 0)
      .setTint(colorOf(PALETTE[6]));
    addBitmapText(this, VIEW.w / 2, y2, 'AUDIO: SINTESIS LOKAL', LAYOUT.creditSize)
      .setOrigin(0.5, 0)
      .setTint(colorOf(PALETTE[6]));
  }

  private refresh(): void {
    for (const card of this.cards) {
      const locked = card.level > this.unlocked;
      const selected = card.level === this.selected;
      card.bg.setFillStyle(colorOf(selected ? PALETTE[2] : PALETTE[1]), selected ? 0.95 : 0.75);
      card.bg.setStrokeStyle(2, colorOf(selected ? PALETTE[14] : PALETTE[3]), selected ? 1 : 0.8);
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
  }

  private moveSelection(delta: number): void {
    const next = this.selected + delta;
    if (next < 1 || next > this.unlocked) return;
    this.select(next);
  }

  private startSelected(): void {
    this.audio.play('ui_confirm');
    this.scene.start('Game', { level: this.selected });
  }
}
