import Phaser from 'phaser';
import { VIEW } from '../config';
import { colorOf, PALETTE } from '../palette';
import { AUDIO_FILES } from '../systems/AudioBus';
import { assetUrl } from '../assets';
import { exposeDebug } from '../debug';
import { registerBitmapFont, addShadowText, type LuminaFontMeta } from '../ui/bitmapText';
import { addFireflies, addHalo, addLanternGlyph, addPanel, addShade, addVignette, ensureFxTextures } from '../ui/fx';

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
  { key: 'slime_cower', texture: 'slime', frames: ['cower_0', 'cower_1'], frameRate: 5, repeat: -1 },
  { key: 'moth_fly', texture: 'moth', frames: ['fly_0', 'fly_1', 'fly_2', 'fly_3'], frameRate: 10, repeat: -1 },
  { key: 'plant_idle', texture: 'plant', frames: ['idle_0', 'idle_1'], frameRate: 3, repeat: -1 },
  { key: 'plant_shoot', texture: 'plant', frames: ['shoot_0', 'shoot_1'], frameRate: 6, repeat: 0 },
  { key: 'luckybox_idle', texture: 'luckybox', frames: ['idle_0', 'idle_1'], frameRate: 3, repeat: -1 },
  { key: 'spore_spin', texture: 'spore', frames: ['spin_0', 'spin_1', 'spin_2', 'spin_3'], frameRate: 8, repeat: -1 },
  { key: 'boss_idle', texture: 'boss', frames: ['idle_0', 'idle_1'], frameRate: 4, repeat: -1 },
  { key: 'boss_hurt', texture: 'boss', frames: ['hurt_0', 'hurt_1'], frameRate: 6, repeat: 0 },
  { key: 'portal_loop', texture: 'portal', frames: ['loop_0', 'loop_1', 'loop_2', 'loop_3'], frameRate: 8, repeat: -1 },
  { key: 'checkpoint', texture: 'checkpoint', frames: ['on'], frameRate: 1, repeat: 0 },
  { key: 'checkpoint_off', texture: 'checkpoint', frames: ['off'], frameRate: 1, repeat: 0 },
  { key: 'child_wave', texture: 'child', frames: ['idle_0', 'idle_1'], frameRate: 2, repeat: -1 },
];

const BAR = { x: 154, y: 182, w: 172, h: 8 } as const;
const TIPS = [
  'TAHAN X UNTUK MENYALAKAN LENTERA',
  'LONCATI MUSUH DARI ATAS UNTUK MENGALAHKANNYA',
  'CAHAYA MEMBUKA JALAN TERSEMBUNYI, BUKAN MELUKAI MUSUH',
  'SUNDUL KOTAK EMAS DARI BAWAH UNTUK HADIAH',
  'SPORA MEMULIHKAN ENERGI LENTERAMU',
  'CHECKPOINT MENYIMPAN POSISIMU',
];

export class Preload extends Phaser.Scene {
  private failed: string[] = [];
  private phase: 1 | 2 = 1;
  private ui: Phaser.GameObjects.GameObject[] = [];
  private barGroup?: Phaser.GameObjects.Container;
  private barShine?: Phaser.GameObjects.Rectangle;
  private barGlow?: Phaser.GameObjects.Image;
  private pctText?: Phaser.GameObjects.BitmapText;
  private phaseOneFill?: Phaser.GameObjects.Rectangle;
  private progress = 0;

  constructor() {
    super('Preload');
  }

  preload(): void {
    this.failed = [];
    this.phase = 1;
    this.progress = 0;
    this.ui = [];
    ensureFxTextures(this);
    this.buildBackdrop();
    this.buildPhaseOneUi();
    exposeDebug(() => ({ sceneKey: 'Preload', phase: this.phase, progress: Math.round(this.progress * 100) }));

    this.load.on(Phaser.Loader.Events.PROGRESS, this.onProgress, this);
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, this.onLoadError, this);

    // Tahap 1: manifest atlas, font, dan seluruh audio.
    this.load.json(ATLAS_KEY, assetUrl(SPRITE_DIR + 'atlas.json'));
    this.load.image(FONT_PNG_KEY, assetUrl('assets/fonts/lumina_font.png'));
    this.load.json(FONT_JSON_KEY, assetUrl('assets/fonts/lumina_font.json'));
    for (const [key, path] of Object.entries(AUDIO_FILES)) {
      this.load.audio(key, assetUrl(path));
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
    this.clearUi();
    this.buildPhaseTwoUi();

    // Tahap 2: atlas.json bukan format atlas Phaser, jadi tiap gambar dimuat dengan
    // load.image lalu frame-nya didaftarkan manual via texture.add(name, 0, x, y, w, h).
    this.phase = 2;
    this.failed = [];
    for (const [key, img] of Object.entries(atlas.images)) {
      this.load.image(key, assetUrl(SPRITE_DIR + img.file));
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
    this.cameras.main.fadeOut(240, 11, 10, 20);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start('Title');
    });
  }

  private onLoadError(file: Phaser.Loader.File): void {
    this.failed.push(file.key);
  }

  private onProgress(progress: number): void {
    const p = this.phase === 1 ? progress * 0.25 : 0.25 + progress * 0.75;
    this.setProgress(p);
  }

  private setProgress(p: number): void {
    const clamped = Phaser.Math.Clamp(p, 0, 1);
    this.progress = clamped;
    if (this.barGroup) this.barGroup.scaleX = clamped;
    if (this.barGlow) this.barGlow.setX(BAR.x + 1 + Math.round((BAR.w - 2) * clamped));
    if (this.pctText) this.pctText.setText(`${Math.round(clamped * 100)}%`);
    if (this.phaseOneFill) this.phaseOneFill.scaleX = Phaser.Math.Clamp(clamped / 0.25, 0, 1);
  }

  private buildBackdrop(): void {
    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0])).setOrigin(0, 0).setDepth(-100);
    addShade(this, -90);
    const halo = addHalo(this, VIEW.w / 2, 96, PALETTE[9], 3.4, 0.3, -80);
    this.tweens.add({
      targets: halo,
      scale: 4.2,
      alpha: 0.55,
      duration: 1500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    addLanternGlyph(this, VIEW.w / 2, 96, 3);
    addFireflies(this, { depth: -70, frequency: 200, scale: 0.9, y0: 120, y1: 262 });
    addFireflies(this, { depth: -68, frequency: 420, scale: 0.6, y0: 20, y1: 200 });
    addVignette(this, -60);
  }

  /**
   * Tahap 1 memakai teks monospace karena bitmap font belum dimuat: judul + bar tipis.
   * Tahap 2 (create) menggantinya dengan UI bitmap font penuh.
   */
  private buildPhaseOneUi(): void {
    const title = this.add
      .text(VIEW.w / 2, 124, 'HUTAN LUMINA', {
        fontFamily: 'monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: PALETTE[10],
      })
      .setOrigin(0.5, 0)
      .setDepth(10);
    const barBg = this.add
      .rectangle(BAR.x, BAR.y, BAR.w, BAR.h, colorOf(PALETTE[1]), 0.95)
      .setOrigin(0, 0)
      .setDepth(9)
      .setStrokeStyle(1, colorOf(PALETTE[3]), 1);
    this.phaseOneFill = this.add
      .rectangle(BAR.x + 1, BAR.y + 1, BAR.w - 2, BAR.h - 2, colorOf(PALETTE[8]))
      .setOrigin(0, 0)
      .setDepth(10)
      .setScale(0, 1);
    const label = this.add
      .text(VIEW.w / 2, 210, 'MENYALAKKAN LENTERA...', {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: PALETTE[9],
      })
      .setOrigin(0.5, 0.5)
      .setDepth(10);
    this.ui.push(title, barBg, this.phaseOneFill, label);
  }

  private buildPhaseTwoUi(): void {
    const title = addShadowText(this, VIEW.w / 2, 126, 'HUTAN LUMINA', 16, {
      origin: [0.5, 0],
      dx: 2,
      dy: 2,
      color: PALETTE[10],
      shadow: PALETTE[0],
      depth: 10,
    });
    this.ui.push(title.root);

    const sub = addShadowText(this, VIEW.w / 2, 150, 'MENYALAKAN LENTERA HUTAN', 8, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[9],
      shadow: PALETTE[0],
      depth: 10,
    });
    this.ui.push(sub.root);

    const frame = addPanel(this, VIEW.w / 2, BAR.y + BAR.h / 2, BAR.w + 8, BAR.h + 8, {
      fill: colorOf(PALETTE[1]),
      fillAlpha: 0.95,
      border: colorOf(PALETTE[3]),
      accent: colorOf(PALETTE[8]),
      accentAlpha: 0.7,
    }).setDepth(9);
    this.ui.push(frame);

    this.add.rectangle(BAR.x, BAR.y, BAR.w, BAR.h, colorOf(PALETTE[0]), 0.9).setOrigin(0, 0).setDepth(10);

    const fillW = BAR.w - 2;
    const fillH = BAR.h - 2;
    const fill = this.add.rectangle(0, 0, fillW, fillH, colorOf(PALETTE[8])).setOrigin(0, 0);
    this.barShine = this.add
      .rectangle(0, 0, fillW, 1, colorOf(PALETTE[9]), 0.55)
      .setOrigin(0, 0)
      .setScale(1, 1);
    this.barGroup = this.add.container(BAR.x + 1, BAR.y + 1, [fill, this.barShine]).setDepth(10).setScale(0, 1);
    this.ui.push(this.barGroup);

    this.tweens.add({
      targets: this.barShine,
      alpha: 0.25,
      duration: 420,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.barGlow = addHalo(this, BAR.x + 1, BAR.y + BAR.h / 2, PALETTE[10], 0.55, 0.8, 11);
    this.ui.push(this.barGlow);

    this.pctText = addShadowText(this, BAR.x + BAR.w, BAR.y - 8, '0%', 8, {
      origin: [1, 1],
      dx: 1,
      dy: 1,
      color: PALETTE[10],
      shadow: PALETTE[0],
      depth: 10,
    }).text;
    this.ui.push(this.pctText);

    const tip = TIPS[Math.floor(Math.random() * TIPS.length)];
    const tipText = addShadowText(this, VIEW.w / 2, 214, tip, 8, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[9],
      shadow: PALETTE[0],
      depth: 10,
    });
    this.ui.push(tipText.root);

    this.setProgress(0.25);
  }

  private clearUi(): void {
    for (const obj of this.ui) obj.destroy();
    this.ui = [];
    this.barGroup = undefined;
    this.barShine = undefined;
    this.barGlow = undefined;
    this.pctText = undefined;
    this.phaseOneFill = undefined;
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
    this.clearUi();
    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0])).setOrigin(0, 0).setDepth(-100);
    addPanel(this, VIEW.w / 2, VIEW.h / 2, VIEW.w - 64, 76, {
      fill: colorOf(PALETTE[1]),
      border: colorOf(PALETTE[12]),
      accent: colorOf(PALETTE[13]),
    });
    if (this.cache.bitmapFont.exists('lumina_font')) {
      addShadowText(this, VIEW.w / 2, VIEW.h / 2, message, 8, {
        origin: [0.5, 0.5],
        dx: 1,
        dy: 1,
        color: PALETTE[13],
        shadow: PALETTE[0],
        depth: 10,
      });
    } else {
      this.add
        .text(VIEW.w / 2, VIEW.h / 2, message, {
          fontFamily: 'monospace',
          fontSize: '8px',
          color: PALETTE[13],
          align: 'center',
          wordWrap: { width: VIEW.w - 96 },
        })
        .setOrigin(0.5)
        .setDepth(10);
    }
  }
}
