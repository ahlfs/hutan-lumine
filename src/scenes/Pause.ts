import Phaser from 'phaser';
import { VIEW } from '../config';
import { colorOf, PALETTE } from '../palette';
import { exposeDebug } from '../debug';
import { createAudioBus, type AudioBus } from '../systems/AudioBus';
import { InputMap, keyboardSource } from '../systems/InputMap';
import { addBitmapText, addShadowText } from '../ui/bitmapText';
import { addFireflies, addVignette, drawPanel, ensureFxTextures } from '../ui/fx';

const OPTIONS = ['LANJUT', 'SETELAN', 'ULANG LEVEL', 'TITLE'] as const;
const INPUT_GRACE_MS = 180;

const LAYOUT = {
  panelY: 136,
  panelW: 272,
  panelH: 198,
  titleY: 55,
  titleSize: 24,
  optionY: 106,
  optionGap: 26,
  optionW: 172,
  optionH: 22,
  optionSize: 8,
  hintY: 209,
  hintSize: 8,
} as const;

/** Overlay jeda; mem-pause scene Game (dipanggil Game saat ESC ditekan). */
export class Pause extends Phaser.Scene {
  private inputMap!: InputMap;
  private audio!: AudioBus;
  private selected = 0;
  private level = 1;
  private openedAt = 0;
  private optionTexts: Phaser.GameObjects.BitmapText[] = [];
  private optionBgs: Phaser.GameObjects.Graphics[] = [];
  private marker!: Phaser.GameObjects.BitmapText;

  constructor() {
    super('Pause');
  }

  init(data: { level?: number }): void {
    this.level = typeof data?.level === 'number' ? data.level : 1;
    this.selected = 0;
    this.optionTexts = [];
    this.optionBgs = [];
  }

  create(): void {
    ensureFxTextures(this);
    this.audio = createAudioBus(this);
    const kb = this.input.keyboard;
    this.inputMap = new InputMap(kb ? keyboardSource(kb) : null);
    this.openedAt = this.time.now;

    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0]), 0.74).setOrigin(0, 0).setDepth(0);
    addFireflies(this, { depth: -5, frequency: 260, scale: 0.7, lifespan: [1800, 3600] });
    addVignette(this, 5);

    const panel = this.add.graphics().setDepth(10);
    drawPanel(panel, VIEW.w / 2, LAYOUT.panelY, LAYOUT.panelW, LAYOUT.panelH, {
      fill: colorOf(PALETTE[1]),
      fillAlpha: 0.96,
      border: colorOf(PALETTE[3]),
      accent: colorOf(PALETTE[8]),
      accentAlpha: 0.55,
    });
    panel.setAlpha(0);
    this.tweens.add({ targets: panel, alpha: 1, duration: 180 });

    const title = addShadowText(this, VIEW.w / 2, LAYOUT.titleY, 'JEDA', LAYOUT.titleSize, {
      origin: [0.5, 0],
      dx: 2,
      dy: 2,
      color: PALETTE[10],
      shadow: PALETTE[0],
      depth: 12,
    });
    title.root.setAlpha(0);
    title.root.y -= 6;
    this.tweens.add({
      targets: title.root,
      alpha: 1,
      y: LAYOUT.titleY,
      duration: 300,
      delay: 60,
      ease: 'Back.easeOut',
    });

    OPTIONS.forEach((label, i) => {
      const y = LAYOUT.optionY + i * LAYOUT.optionGap;
      const bg = this.add.graphics().setDepth(11);
      const txt = addShadowText(this, VIEW.w / 2, y, label, LAYOUT.optionSize, {
        origin: [0.5, 0.5],
        dx: 1,
        dy: 1,
        color: PALETTE[10],
        shadow: PALETTE[0],
        depth: 12,
      }).text;
      const zone = this.add
        .zone(VIEW.w / 2, y, LAYOUT.optionW, LAYOUT.optionH)
        .setInteractive({ useHandCursor: true })
        .setDepth(13);
      zone.on('pointerdown', () => this.activate(i));
      zone.on('pointerover', () => this.select(i));
      this.optionBgs.push(bg);
      this.optionTexts.push(txt);
      bg.setAlpha(0);
      txt.setAlpha(0);
      this.tweens.add({ targets: [bg, txt], alpha: 1, duration: 200, delay: 100 + i * 50 });
    });

    this.marker = addBitmapText(this, VIEW.w / 2 - LAYOUT.optionW / 2 - 14, LAYOUT.optionY, '>', 8)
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

    this.refresh();

    addShadowText(this, VIEW.w / 2, LAYOUT.hintY, 'ATAS/BAWAH: PILIH  -  ENTER: KONFIRMASI', LAYOUT.hintSize, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[9],
      shadow: PALETTE[0],
      depth: 12,
    });
    addShadowText(this, VIEW.w / 2, LAYOUT.hintY + 11, 'ESC: LANJUT MAIN', LAYOUT.hintSize, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[9],
      shadow: PALETTE[0],
      depth: 12,
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.audio.setMusicDuck(1);
      this.inputMap.reset();
    });

    // Kembali dari halaman SETELAN: beri jeda singkat agar tombol yang menutup
    // halaman pengaturan tidak langsung memilih opsi di menu jeda.
    this.events.off(Phaser.Scenes.Events.RESUME, this.handleResume, this);
    this.events.on(Phaser.Scenes.Events.RESUME, this.handleResume, this);

    // Musik direndam saat jeda, lalu kembali normal begitu permainan lanjut.
    this.audio.setMusicDuck(0.35);

    this.setDebug();
  }

  update(_time: number, delta: number): void {
    this.inputMap.update();
    if (this.time.now - this.openedAt < INPUT_GRACE_MS) return;

    if (this.inputMap.pausePressed) {
      this.resumeGame();
      return;
    }
    if (this.inputMap.upPressed) this.move(-1);
    if (this.inputMap.downPressed) this.move(1);
    if (this.inputMap.enterPressed || this.inputMap.jumpPressed) this.activate(this.selected);
  }

  private move(delta: number): void {
    const next = Phaser.Math.Clamp(this.selected + delta, 0, OPTIONS.length - 1);
    if (next === this.selected) return;
    this.selected = next;
    this.audio.play('ui_move');
    this.refresh();
  }

  private select(index: number): void {
    if (index === this.selected) return;
    this.selected = Phaser.Math.Clamp(index, 0, OPTIONS.length - 1);
    this.refresh();
  }

  private refresh(): void {
    for (let i = 0; i < OPTIONS.length; i++) {
      const sel = i === this.selected;
      const y = LAYOUT.optionY + i * LAYOUT.optionGap;
      drawPanel(this.optionBgs[i], VIEW.w / 2, y, LAYOUT.optionW, LAYOUT.optionH, {
        fill: colorOf(sel ? PALETTE[2] : PALETTE[1]),
        fillAlpha: sel ? 0.96 : 0.8,
        border: colorOf(sel ? PALETTE[8] : PALETTE[3]),
        borderAlpha: sel ? 1 : 0.8,
        accent: colorOf(sel ? PALETTE[9] : PALETTE[3]),
        accentAlpha: sel ? 0.7 : 0.25,
      });
      this.optionTexts[i].setTint(colorOf(sel ? PALETTE[15] : PALETTE[10]));
    }
    this.marker.setY(LAYOUT.optionY + this.selected * LAYOUT.optionGap);
  }

  private activate(index: number): void {
    this.audio.play('ui_confirm');
    if (index === 0) this.resumeGame();
    else if (index === 1) this.openSettings();
    else if (index === 2) this.restartLevel();
    else this.toTitle();
  }

  private openSettings(): void {
    this.scene.launch('Settings', { from: 'Pause' });
    this.scene.pause();
  }

  private handleResume(): void {
    this.openedAt = this.time.now;
    this.setDebug();
  }

  private resumeGame(): void {
    const game = this.scene.get('Game');
    this.scene.stop();
    game.scene.resume();
  }

  private restartLevel(): void {
    const game = this.scene.get('Game');
    this.scene.stop('HUD');
    this.scene.stop();
    game.scene.restart({ level: this.level });
  }

  private toTitle(): void {
    this.scene.stop('HUD');
    this.scene.stop('Game');
    this.scene.start('Title');
  }

  private setDebug(): void {
    exposeDebug(() => ({
      sceneKey: 'Pause',
      selected: this.selected,
      level: this.level,
      music: this.audio.musicDirector.playing,
      musicVolume: Math.round(this.audio.musicDirector.activeVolume * 1000) / 1000,
      musicDuck: this.audio.musicDirector.duck,
      musicGain: Math.round(this.audio.musicDirector.gain * 1000) / 1000,
      sfxGain: Math.round(this.audio.sfxGain * 1000) / 1000,
    }));
  }
}
