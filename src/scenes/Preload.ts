import Phaser from 'phaser';
import { VIEW } from '../config';
import { colorOf, PALETTE } from '../palette';
import { AUDIO_FILES } from '../systems/AudioBus';
import { registerBitmapFont, type LuminaFontMeta } from '../ui/bitmapText';

export interface AtlasFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AtlasImage {
  file: string;
  frames: Record<string, AtlasFrame>;
}

export interface AtlasData {
  meta: { tile: number; hero: number; frameW: number; frameH: number };
  images: Record<string, AtlasImage>;
}

export const ATLAS_KEY = 'atlas';
export const FONT_PNG_KEY = 'lumina_font';
export const FONT_JSON_KEY = 'lumina_font_json';
const SPRITE_DIR = 'assets/sprites/';

interface AnimDef {
  key: string;
  texture: string;
  frames: string[];
  frameRate: number;
  repeat: number;
}

/** Animasi global; dibuat sekali di Preload dan dipakai semua scene. */
export const ANIM_DEFS: readonly AnimDef[] = [
  { key: 'idle', texture: 'hero', frames: ['idle_0', 'idle_1', 'idle_2', 'idle_3'], frameRate: 6, repeat: -1 },
  { key: 'run', texture: 'hero', frames: ['run_0', 'run_1', 'run_2', 'run_3', 'run_4', 'run_5'], frameRate: 12, repeat: -1 },
  { key: 'jump', texture: 'hero', frames: ['jump_0', 'jump_1'], frameRate: 8, repeat: 0 },
  { key: 'fall', texture: 'hero', frames: ['fall_0'], frameRate: 1, repeat: 0 },
  { key: 'hurt', texture: 'hero', frames: ['hurt_0'], frameRate: 1, repeat: 0 },
  { key: 'glow', texture: 'hero', frames: ['glow_0', 'glow_1'], frameRate: 8, repeat: -1 },
  { key: 'slime_walk', texture: 'slime', frames: ['walk_0', 'walk_1', 'walk_2', 'walk_3'], frameRate: 8, repeat: -1 },
  { key: 'moth_fly', texture: 'moth', frames: ['fly_0', 'fly_1', 'fly_2', 'fly_3'], frameRate: 10, repeat: -1 },
  { key: 'spore_spin', texture: 'spore', frames: ['spin_0', 'spin_1', 'spin_2', 'spin_3'], frameRate: 8, repeat: -1 },
  { key: 'boss_idle', texture: 'boss', frames: ['idle_0', 'idle_1'], frameRate: 4, repeat: -1 },
  { key: 'boss_hurt', texture: 'boss', frames: ['hurt_0', 'hurt_1'], frameRate: 6, repeat: 0 },
  { key: 'portal_loop', texture: 'portal', frames: ['loop_0', 'loop_1', 'loop_2', 'loop_3'], frameRate: 8, repeat: -1 },
  { key: 'checkpoint', texture: 'checkpoint', frames: ['on'], frameRate: 1, repeat: 0 },
  { key: 'checkpoint_off', texture: 'checkpoint', frames: ['off'], frameRate: 1, repeat: 0 },
];

const BAR = { w: 160, h: 6 };

export class Preload extends Phaser.Scene {
  private failed: string[] = [];
  private barFill?: Phaser.GameObjects.Rectangle;
  private loadLabel?: Phaser.GameObjects.Text;
  private loadingObjects: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super('Preload');
  }

  preload(): void {
    this.failed = [];
    this.buildLoadingUi();

    this.load.on(Phaser.Loader.Events.PROGRESS, this.onProgress, this);
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, this.onLoadError, this);

    // Tahap 1: manifest atlas, font, dan seluruh audio.
    this.load.json(ATLAS_KEY, SPRITE_DIR + 'atlas.json');
    this.load.image(FONT_PNG_KEY, 'assets/fonts/lumina_font.png');
    this.load.json(FONT_JSON_KEY, 'assets/fonts/lumina_font.json');
    for (const [key, path] of Object.entries(AUDIO_FILES)) {
      this.load.audio(key, path);
    }
  }

  create(): void {
    if (this.failed.length > 0) {
      this.showError(`GAGAL MEMUAT: ${this.failed.join(', ')}`);
      return;
    }
    const atlas = this.cache.json.get(ATLAS_KEY) as AtlasData | undefined;
    if (!atlas || !atlas.images) {
      this.showError('GAGAL MEMBACA ATLAS SPRITE');
      return;
    }

    this.registerFont();

    // Tahap 2: atlas.json bukan format atlas Phaser, jadi tiap gambar dimuat dengan
    // load.image lalu frame-nya didaftarkan manual via texture.add(name, 0, x, y, w, h).
    this.failed = [];
    for (const [key, img] of Object.entries(atlas.images)) {
      this.load.image(key, SPRITE_DIR + img.file);
    }
    this.load.once(Phaser.Loader.Events.COMPLETE, () => this.onImagesLoaded(atlas));
    this.load.start();
  }

  private onImagesLoaded(atlas: AtlasData): void {
    this.load.off(Phaser.Loader.Events.PROGRESS, this.onProgress, this);
    this.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, this.onLoadError, this);

    if (this.failed.length > 0) {
      this.showError(`GAGAL MEMUAT SPRITE: ${this.failed.join(', ')}`);
      return;
    }
    this.registerFrames(atlas);
    this.createAnimations();
    this.clearLoadingUi();
    this.scene.start('Title');
  }

  private onLoadError(file: Phaser.Loader.File): void {
    this.failed.push(file.key);
  }

  private onProgress(progress: number): void {
    if (this.barFill) this.barFill.scaleX = Phaser.Math.Clamp(progress, 0, 1);
    if (this.loadLabel) this.loadLabel.setText(`MEMUAT ${Math.round(progress * 100)}%`);
  }

  private buildLoadingUi(): void {
    const bg = this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0])).setOrigin(0, 0);
    const x = Math.round((VIEW.w - BAR.w) / 2);
    const y = Math.round(VIEW.h / 2);
    const barBg = this.add.rectangle(x, y, BAR.w, BAR.h, colorOf(PALETTE[1])).setOrigin(0, 0);
    this.barFill = this.add.rectangle(x, y, BAR.w, BAR.h, colorOf(PALETTE[8])).setOrigin(0, 0).setScale(0, 1);
    this.loadLabel = this.add
      .text(VIEW.w / 2, y - 10, 'MEMUAT 0%', { fontFamily: 'monospace', fontSize: '8px', color: PALETTE[10] })
      .setOrigin(0.5, 1);
    this.loadingObjects = [bg, barBg, this.barFill, this.loadLabel];
  }

  private clearLoadingUi(): void {
    for (const obj of this.loadingObjects) obj.destroy();
    this.loadingObjects = [];
    this.barFill = undefined;
    this.loadLabel = undefined;
  }

  private registerFont(): void {
    if (!this.textures.exists(FONT_PNG_KEY)) return;
    const meta = this.cache.json.get(FONT_JSON_KEY) as LuminaFontMeta | undefined;
    if (!meta) return;
    registerBitmapFont(this, meta);
  }

  private registerFrames(atlas: AtlasData): void {
    for (const [key, img] of Object.entries(atlas.images)) {
      if (!this.textures.exists(key)) continue;
      const texture = this.textures.get(key);
      for (const [frameName, f] of Object.entries(img.frames)) {
        if (!texture.has(frameName)) texture.add(frameName, 0, f.x, f.y, f.w, f.h);
      }
    }
  }

  private createAnimations(): void {
    for (const def of ANIM_DEFS) {
      if (this.anims.exists(def.key)) continue;
      this.anims.create({
        key: def.key,
        frames: def.frames.map((frame) => ({ key: def.texture, frame })),
        frameRate: def.frameRate,
        repeat: def.repeat,
      });
    }
  }

  private showError(message: string): void {
    this.clearLoadingUi();
    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0])).setOrigin(0, 0);
    this.add
      .text(VIEW.w / 2, VIEW.h / 2, message, {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: PALETTE[13],
        align: 'center',
        wordWrap: { width: VIEW.w - 32 },
      })
      .setOrigin(0.5);
  }
}
