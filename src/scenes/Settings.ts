import Phaser from 'phaser';
import { VIEW } from '../config';
import { colorOf, PALETTE } from '../palette';
import { exposeDebug } from '../debug';
import { createAudioBus, type AudioBus } from '../systems/AudioBus';
import { InputMap, keyboardSource } from '../systems/InputMap';
import {
  browserStorage,
  clampStep,
  DEFAULT_VOLUME,
  loadVolume,
  saveVolume,
  stepVolume,
  VOLUME_STEPS,
  type VolumePrefs,
} from '../systems/settings';
import { addBitmapText, addShadowText } from '../ui/bitmapText';
import { addFireflies, addVignette, drawPanel, ensureFxTextures } from '../ui/fx';

const INPUT_GRACE_MS = 180;

const LAYOUT = {
  panelY: 138,
  panelW: 312,
  panelH: 196,
  titleY: 48,
  titleSize: 24,
  rowW: 268,
  rowH: 28,
  rowY: [104, 138] as readonly number[],
  rowLabelX: 124,
  rowLabelSize: 8,
  barX: 212,
  segW: 11,
  segH: 10,
  segGap: 2,
  valueX: 358,
  valueSize: 8,
  markerX: 96,
  hintY: 162,
  hintSize: 8,
  hintGap: 11,
  buttonY: 206,
  buttonW: 112,
  buttonH: 22,
  buttonSize: 8,
} as const;

type Row = 0 | 1;

/** Halaman pengaturan volume: MUSIK dan EFEK SUARA, masing-masing 0..10 langkah. */
export class Settings extends Phaser.Scene {
  private inputMap!: InputMap;
  private audio!: AudioBus;
  private storage: Storage | null = null;
  private prefs: VolumePrefs = { music: DEFAULT_VOLUME, sfx: DEFAULT_VOLUME };
  private selectedRow: Row = 0;
  private from = 'Title';
  private openedAt = 0;
  private rowBgs: Phaser.GameObjects.Graphics[] = [];
  private rowLabels: Phaser.GameObjects.BitmapText[] = [];
  private valueTexts: Phaser.GameObjects.BitmapText[] = [];
  private bars!: Phaser.GameObjects.Graphics;
  private marker!: Phaser.GameObjects.BitmapText;
  private buttonBg!: Phaser.GameObjects.Graphics;

  constructor() {
    super('Settings');
  }

  init(data: { from?: string }): void {
    this.from = data?.from === 'Pause' ? 'Pause' : 'Title';
    this.selectedRow = 0;
    this.rowBgs = [];
    this.rowLabels = [];
    this.valueTexts = [];
    this.storage = browserStorage();
    this.prefs = loadVolume(this.storage);
  }

  create(): void {
    ensureFxTextures(this);
    this.audio = createAudioBus(this);
    const kb = this.input.keyboard;
    this.inputMap = new InputMap(kb ? keyboardSource(kb) : null);
    this.openedAt = this.time.now;

    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0]), 0.78).setOrigin(0, 0).setDepth(0);
    addFireflies(this, { depth: -5, frequency: 280, scale: 0.7, lifespan: [1800, 3600] });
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

    const title = addShadowText(this, VIEW.w / 2, LAYOUT.titleY, 'PENGATURAN', LAYOUT.titleSize, {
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

    const labels = ['MUSIK', 'EFEK SUARA'];
    labels.forEach((label, i) => {
      const y = LAYOUT.rowY[i];
      const bg = this.add.graphics().setDepth(11);
      const txt = addShadowText(this, LAYOUT.rowLabelX, y, label, LAYOUT.rowLabelSize, {
        origin: [0, 0.5],
        dx: 1,
        dy: 1,
        color: PALETTE[10],
        shadow: PALETTE[0],
        depth: 12,
      }).text;
      const value = addShadowText(this, LAYOUT.valueX, y, '', LAYOUT.valueSize, {
        origin: [0.5, 0.5],
        dx: 1,
        dy: 1,
        color: PALETTE[9],
        shadow: PALETTE[0],
        depth: 12,
      }).text;
      const zone = this.add
        .zone(VIEW.w / 2, y, LAYOUT.rowW, LAYOUT.rowH)
        .setInteractive({ useHandCursor: true })
        .setDepth(14);
      zone.on('pointerdown', (pointer: Phaser.Input.Pointer) => this.pickRow(i as Row, pointer.x));
      zone.on('pointerover', () => {
        if (this.selectedRow !== i) this.setRow(i as Row);
      });
      this.rowBgs.push(bg);
      this.rowLabels.push(txt);
      this.valueTexts.push(value);
    });

    this.bars = this.add.graphics().setDepth(12);

    this.marker = addBitmapText(this, LAYOUT.markerX, LAYOUT.rowY[0], '>', 8)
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

    addShadowText(this, VIEW.w / 2, LAYOUT.hintY, 'ATAS/BAWAH: PILIH - KIRI/KANAN: ATUR', LAYOUT.hintSize, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[9],
      shadow: PALETTE[0],
      depth: 12,
    });
    addShadowText(this, VIEW.w / 2, LAYOUT.hintY + LAYOUT.hintGap, 'ESC / ENTER: KEMBALI', LAYOUT.hintSize, {
      origin: [0.5, 0],
      dx: 1,
      dy: 1,
      color: PALETTE[9],
      shadow: PALETTE[0],
      depth: 12,
    });

    this.buildBackButton();
    this.refresh();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.inputMap.reset();
    });

    this.setDebug();
  }

  update(_time: number, delta: number): void {
    void delta;
    this.inputMap.update();
    if (this.time.now - this.openedAt < INPUT_GRACE_MS) return;

    if (this.inputMap.pausePressed || this.inputMap.enterPressed) {
      this.close();
      return;
    }
    if (this.inputMap.upPressed) this.setRow((this.selectedRow - 1 + 2) % 2 as Row);
    if (this.inputMap.downPressed) this.setRow((this.selectedRow + 1) % 2 as Row);
    if (this.inputMap.leftPressed) this.nudge(-1);
    if (this.inputMap.rightPressed) this.nudge(1);
  }

  private buildBackButton(): void {
    const root = this.add.container(VIEW.w / 2, LAYOUT.buttonY).setDepth(13);
    this.buttonBg = this.add.graphics();
    const label = addShadowText(this, 0, 0, 'KEMBALI', LAYOUT.buttonSize, {
      origin: [0.5, 0.5],
      dx: 1,
      dy: 1,
      color: PALETTE[15],
      shadow: PALETTE[0],
    });
    const zone = this.add
      .zone(0, 0, LAYOUT.buttonW, LAYOUT.buttonH)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => this.drawBackButton(true));
    zone.on('pointerout', () => this.drawBackButton(false));
    zone.on('pointerdown', () => this.close());

    root.add([this.buttonBg, label.root, zone]);
    this.drawBackButton(false);
  }

  private drawBackButton(hover: boolean): void {
    drawPanel(this.buttonBg, 0, 0, LAYOUT.buttonW, LAYOUT.buttonH, {
      fill: colorOf(hover ? PALETTE[3] : PALETTE[2]),
      fillAlpha: hover ? 1 : 0.95,
      border: colorOf(hover ? PALETTE[9] : PALETTE[8]),
      accent: colorOf(hover ? PALETTE[10] : PALETTE[8]),
      accentAlpha: hover ? 0.8 : 0.5,
    });
  }

  private nudge(delta: number): void {
    const key = this.selectedRow === 0 ? 'music' : 'sfx';
    this.setStep(this.selectedRow, stepVolume(this.prefs[key], delta));
  }

  private setRow(row: Row, sound = true): void {
    if (row === this.selectedRow) return;
    this.selectedRow = row;
    if (sound) this.audio.play('ui_move');
    this.refresh();
  }

  private pickRow(row: Row, x: number): void {
    this.setRow(row);
    if (x < LAYOUT.barX - 4) return;
    const idx = Math.floor((x - LAYOUT.barX) / (LAYOUT.segW + LAYOUT.segGap));
    this.setStep(row, clampStep(idx + 1));
  }

  private setStep(row: Row, next: number): void {
    const key = row === 0 ? 'music' : 'sfx';
    const value = clampStep(next);
    if (this.prefs[key] === value) return;
    this.prefs = { ...this.prefs, [key]: value };
    saveVolume(this.storage, this.prefs);
    this.audio.applyVolume(this.prefs);
    this.refresh();
    // Umpan balik: SFX langsung terdengar di volume barunya; musik menyusul lewat fade.
    if (row === 0) this.audio.play('ui_move');
    else this.audio.play('spore');
  }

  private refresh(): void {
    const steps = [this.prefs.music, this.prefs.sfx];
    for (let i = 0; i < 2; i++) {
      const sel = i === this.selectedRow;
      const y = LAYOUT.rowY[i];
      drawPanel(this.rowBgs[i], VIEW.w / 2, y, LAYOUT.rowW, LAYOUT.rowH, {
        fill: colorOf(sel ? PALETTE[2] : PALETTE[1]),
        fillAlpha: sel ? 0.96 : 0.8,
        border: colorOf(sel ? PALETTE[8] : PALETTE[3]),
        borderAlpha: sel ? 1 : 0.8,
        accent: colorOf(sel ? PALETTE[9] : PALETTE[3]),
        accentAlpha: sel ? 0.7 : 0.25,
      });
      this.rowLabels[i].setTint(colorOf(sel ? PALETTE[15] : PALETTE[10]));
      this.valueTexts[i].setText(`${steps[i]}/${VOLUME_STEPS}`).setTint(colorOf(sel ? PALETTE[15] : PALETTE[9]));
    }

    this.bars.clear();
    for (let r = 0; r < 2; r++) {
      const y = Math.round(LAYOUT.rowY[r] - LAYOUT.segH / 2);
      for (let s = 0; s < VOLUME_STEPS; s++) {
        const x = LAYOUT.barX + s * (LAYOUT.segW + LAYOUT.segGap);
        const on = s < steps[r];
        const color = on ? (r === 0 ? PALETTE[8] : PALETTE[14]) : PALETTE[3];
        this.bars.fillStyle(colorOf(color), on ? 1 : 0.55);
        this.bars.fillRect(x, y, LAYOUT.segW, LAYOUT.segH);
      }
    }

    this.marker.setY(LAYOUT.rowY[this.selectedRow]);
  }

  private close(): void {
    const from = this.from;
    this.audio.play('ui_confirm');
    this.scene.resume(from);
    this.scene.stop();
  }

  private setDebug(): void {
    exposeDebug(() => ({
      sceneKey: 'Settings',
      from: this.from,
      selectedRow: this.selectedRow,
      prefs: { ...this.prefs },
      musicGain: Math.round(this.audio.musicDirector.gain * 1000) / 1000,
      sfxGain: Math.round(this.audio.sfxGain * 1000) / 1000,
      music: this.audio.musicDirector.playing,
      musicVolume: Math.round(this.audio.musicDirector.activeVolume * 1000) / 1000,
      musicDuck: this.audio.musicDirector.duck,
    }));
  }
}
