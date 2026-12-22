import Phaser from 'phaser';
import { VIEW } from '../config';
import { colorOf, PALETTE } from '../palette';
import { exposeDebug } from '../debug';
import { createAudioBus, type AudioBus } from '../systems/AudioBus';
import { InputMap, keyboardSource } from '../systems/InputMap';
import { addBitmapText } from '../ui/bitmapText';

const OPTIONS = ['LANJUT', 'ULANG LEVEL', 'TITLE'] as const;
const INPUT_GRACE_MS = 180;

const LAYOUT = {
  titleY: 64,
  titleSize: 24,
  optionY: 128,
  optionGap: 30,
  optionW: 140,
  optionH: 22,
  optionSize: 8,
  hintY: 236,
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
  private optionBgs: Phaser.GameObjects.Rectangle[] = [];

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
    this.audio = createAudioBus(this);
    const kb = this.input.keyboard;
    this.inputMap = new InputMap(kb ? keyboardSource(kb) : null);
    this.openedAt = this.time.now;

    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0]), 0.72).setOrigin(0, 0);
    addBitmapText(this, VIEW.w / 2, LAYOUT.titleY, 'JEDA', LAYOUT.titleSize)
      .setOrigin(0.5, 0)
      .setTint(colorOf(PALETTE[10]));

    OPTIONS.forEach((label, i) => {
      const y = LAYOUT.optionY + i * LAYOUT.optionGap;
      const bg = this.add
        .rectangle(VIEW.w / 2, y, LAYOUT.optionW, LAYOUT.optionH, colorOf(PALETTE[1]), 0.85)
        .setStrokeStyle(2, colorOf(PALETTE[3]), 0.8);
      const txt = addBitmapText(this, VIEW.w / 2, y, label, LAYOUT.optionSize)
        .setOrigin(0.5, 0.5)
        .setTint(colorOf(PALETTE[10]));
      const zone = this.add
        .zone(VIEW.w / 2, y, LAYOUT.optionW, LAYOUT.optionH)
        .setInteractive({ useHandCursor: true });
      zone.on('pointerdown', () => this.activate(i));
      this.optionBgs.push(bg);
      this.optionTexts.push(txt);
    });
    this.refresh();

    addBitmapText(this, VIEW.w / 2, LAYOUT.hintY, 'ATAS/BAWAH: PILIH  -  ENTER: KONFIRMASI  -  ESC: LANJUT', LAYOUT.hintSize)
      .setOrigin(0.5, 0)
      .setTint(colorOf(PALETTE[9]));

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.audio.stopAll();
      this.inputMap.reset();
    });

    this.setDebug();
  }

  update(_time: number, delta: number): void {
    this.audio.update(delta);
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

  private refresh(): void {
    for (let i = 0; i < OPTIONS.length; i++) {
      const sel = i === this.selected;
      this.optionBgs[i].setFillStyle(colorOf(sel ? PALETTE[2] : PALETTE[1]), sel ? 0.95 : 0.8);
      this.optionBgs[i].setStrokeStyle(2, colorOf(sel ? PALETTE[14] : PALETTE[3]), sel ? 1 : 0.8);
      this.optionTexts[i].setTint(colorOf(sel ? PALETTE[15] : PALETTE[10]));
    }
  }

  private activate(index: number): void {
    this.audio.play('ui_confirm');
    if (index === 0) this.resumeGame();
    else if (index === 1) this.restartLevel();
    else this.toTitle();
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
    exposeDebug(() => ({ sceneKey: 'Pause', selected: this.selected, level: this.level }));
  }
}
