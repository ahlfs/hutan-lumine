import Phaser from 'phaser';
import { VIEW } from '../config';
import { colorOf, PALETTE } from '../palette';
import { exposeDebug } from '../debug';
import { STORY, revealCount } from '../story';
import { InputMap, keyboardSource } from '../systems/InputMap';
import { createAudioBus, type AudioBus } from '../systems/AudioBus';
import { addShadowText, type ShadowText } from '../ui/bitmapText';
import { addFireflies, addHalo, addShade, addVignette, drawPanel, ensureFxTextures, FX } from '../ui/fx';

const LAYOUT = {
  titleY: 24,
  titleSize: 16,
  panelY: 140,
  panelW: 420,
  panelH: 124,
  lineY: 102,
  lineGap: 22,
  hintY: 170,
  hintSize: 8,
  lineSize: 8,
  typeDelayMs: 380,
  charsPerSecond: 34,
} as const;

/**
 * Kartu pembuka cerita sebelum level 1 (muncul sekali per sesi, bisa dilewati).
 * Teks tiga baris ditulis bertahap; ENTER/SPASI/klik menyelesaikan ketikan lalu
 * lanjut ke Game, ESC langsung melewati kartu.
 */
export class Intro extends Phaser.Scene {
  private inputMap!: InputMap;
  private audio!: AudioBus;
  private bgFar!: Phaser.GameObjects.TileSprite;
  private bgMid!: Phaser.GameObjects.TileSprite;
  private bgNear!: Phaser.GameObjects.TileSprite;
  private lines: ShadowText[] = [];
  private offsets: number[] = [];
  private totalChars = 0;
  private revealed = 0;
  private openedAt = 0;
  private leaving = false;
  private hintRoot!: Phaser.GameObjects.Container;

  constructor() {
    super('Intro');
  }

  create(): void {
    ensureFxTextures(this);
    this.audio = createAudioBus(this);
    const kb = this.input.keyboard;
    this.inputMap = new InputMap(kb ? keyboardSource(kb) : null);

    this.lines = [];
    this.offsets = STORY.intro.reduce<number[]>((acc, line, i) => {
      acc.push(i === 0 ? 0 : acc[i - 1] + STORY.intro[i - 1].length);
      return acc;
    }, []);
    this.totalChars = STORY.intro.reduce((n, line) => n + line.length, 0);
    this.revealed = 0;
    this.openedAt = this.time.now;
    this.leaving = false;

    this.buildBackdrop();

    const panel = this.add.graphics().setDepth(10);
    drawPanel(panel, VIEW.w / 2, LAYOUT.panelY, LAYOUT.panelW, LAYOUT.panelH, {
      fill: colorOf(PALETTE[1]),
      fillAlpha: 0.9,
      border: colorOf(PALETTE[3]),
      accent: colorOf(PALETTE[8]),
      accentAlpha: 0.6,
    });
    panel.setAlpha(0);
    this.tweens.add({ targets: panel, alpha: 1, duration: 260 });

    const title = addShadowText(this, VIEW.w / 2, LAYOUT.titleY, STORY.introTitle, LAYOUT.titleSize, {
      origin: [0.5, 0],
      dx: 2,
      dy: 2,
      color: PALETTE[10],
      shadow: PALETTE[0],
      depth: 12,
    });
    title.root.setAlpha(0);
    title.root.y -= 8;
    this.tweens.add({
      targets: title.root,
      alpha: 1,
      y: LAYOUT.titleY,
      duration: 420,
      ease: 'Back.easeOut',
    });

    // Garis aksen emas di bawah judul, lalu tiga baris cerita (masih kosong).
    const rule = this.add.graphics().setDepth(12);
    rule.fillStyle(colorOf(PALETTE[14]), 0.75);
    rule.fillRect(VIEW.w / 2 - 46, LAYOUT.titleY + LAYOUT.titleSize + 8, 92, 1);

    STORY.intro.forEach((_, i) => {
      const t = addShadowText(this, VIEW.w / 2, LAYOUT.lineY + i * LAYOUT.lineGap, '', LAYOUT.lineSize, {
        origin: [0.5, 0],
        dx: 1,
        dy: 1,
        color: i === 2 ? PALETTE[14] : PALETTE[10],
        shadow: PALETTE[0],
        depth: 12,
      });
      this.lines.push(t);
    });

    this.hintRoot = addShadowText(this, VIEW.w / 2, LAYOUT.hintY, STORY.introHint, LAYOUT.hintSize, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[9],
      shadow: PALETTE[0],
      depth: 12,
    }).root;
    this.hintRoot.setAlpha(0.6);
    this.tweens.add({
      targets: this.hintRoot,
      alpha: 1,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.input.on('pointerdown', () => this.advance());
    this.inputMap.reset();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.inputMap.reset());

    this.cameras.main.fadeIn(280, 11, 10, 20);
    this.audio.bgm('bgm_forest');

    exposeDebug(() => ({
      sceneKey: 'Intro',
      revealed: this.revealed,
      totalChars: this.totalChars,
      typing: this.revealed < this.totalChars,
      lines: STORY.intro.length,
      transitioning: this.leaving,
    }));
  }

  update(_time: number, delta: number): void {
    if (this.bgFar) {
      this.bgFar.tilePositionX += delta * 0.006;
      this.bgMid.tilePositionX += delta * 0.012;
      this.bgNear.tilePositionX += delta * 0.022;
      const drift = Math.sin(this.time.now / 2800);
      this.bgFar.tilePositionY = Math.round(drift * 2);
      this.bgMid.tilePositionY = Math.round(drift * 1);
    }
    this.inputMap.update();
    if (this.leaving) return;

    const elapsed = this.time.now - this.openedAt;
    if (elapsed > 200) {
      if (this.inputMap.pausePressed) {
        this.skip();
        return;
      }
      if (this.inputMap.enterPressed || this.inputMap.jumpPressed) {
        this.advance();
        return;
      }
    }
    if (this.revealed < this.totalChars && elapsed > LAYOUT.typeDelayMs) {
      const next = revealCount(elapsed - LAYOUT.typeDelayMs, this.totalChars, LAYOUT.charsPerSecond);
      if (next !== this.revealed) {
        this.revealed = next;
        this.render();
      }
    }
  }

  private render(): void {
    this.lines.forEach((t, i) => {
      const start = this.offsets[i] ?? 0;
      const shown = Phaser.Math.Clamp(this.revealed - start, 0, STORY.intro[i].length);
      const part = STORY.intro[i].slice(0, shown);
      t.text.setText(part);
      t.shadow.setText(part);
    });
  }

  /** ENTER/SPASI/klik: selesaikan ketikan dulu, lalu lanjut ke Game. */
  private advance(): void {
    if (this.leaving) return;
    if (this.revealed < this.totalChars) {
      this.revealed = this.totalChars;
      this.render();
      this.audio.play('ui_move');
      return;
    }
    this.audio.play('ui_confirm');
    this.startGame();
  }

  /** ESC: lewati kartu tanpa menunggu ketikan selesai. */
  private skip(): void {
    if (this.leaving) return;
    this.audio.play('ui_confirm');
    this.startGame();
  }

  private startGame(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.cameras.main.fadeOut(170, 11, 10, 20);
    this.time.delayedCall(180, () => this.scene.start('Game', { level: 1 }));
  }

  private buildBackdrop(): void {
    const hasLayers =
      this.textures.exists('bg_far') && this.textures.exists('bg_mid') && this.textures.exists('bg_near');
    if (hasLayers) {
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
    } else {
      this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[1])).setOrigin(0, 0).setDepth(-30);
    }

    // Berkas cahaya yang memanggil dari atas, di belakang panel.
    const beam = addHalo(this, VIEW.w / 2, -24, PALETTE[8], 6.8, 0.2, -26);
    beam.setScale(6.8, 3.9);
    this.tweens.add({
      targets: beam,
      alpha: 0.34,
      duration: 2200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0]), 0.42).setOrigin(0, 0).setDepth(-25);
    addVignette(this, -24);

    addFireflies(this, { depth: -23, frequency: 280, scale: 0.85, lifespan: [2600, 5200] });

    // Spora cyan yang tertarik naik ke arah cahaya di puncak panel.
    this.add
      .particles(0, 0, FX.pixel, {
        x: { min: 96, max: VIEW.w - 96 },
        y: { min: 218, max: 262 },
        lifespan: { min: 2200, max: 3600 },
        speedY: { min: -30, max: -12 },
        speedX: { min: -8, max: 8 },
        scale: 1,
        alpha: { start: 0.8, end: 0 },
        frequency: 420,
        quantity: 1,
        tint: colorOf(PALETTE[9]),
        blendMode: 'ADD',
      })
      .setDepth(-22);
  }
}
