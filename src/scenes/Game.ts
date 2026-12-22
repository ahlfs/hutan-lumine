import Phaser from 'phaser';
import { TILE, VIEW } from '../config';
import { exposeDebug } from '../debug';
import { LEVELS } from '../levels';
import { parseLevel, type LevelData, type ParsedLevel } from '../levels/schema';
import { colorOf, PALETTE } from '../palette';
import { BGM_FILES, createAudioBus, type AudioBus, type BgmName } from '../systems/AudioBus';
import { InputMap, keyboardSource } from '../systems/InputMap';
import { applyRevealTile, Glow } from '../systems/Glow';
import { buildTilemap, type TilemapBuild } from '../systems/LevelLoader';
import { Player } from '../systems/Player';
import { addBitmapText } from '../ui/bitmapText';

const PARALLAX = { far: 0.2, mid: 0.5, near: 0.8 } as const;
const CAMERA = { followLerp: 0.15, deadzoneW: 48, deadzoneH: 32 } as const;

export class Game extends Phaser.Scene {
  private level = 1;
  private levelIndex = 0;
  private parsed: ParsedLevel | null = null;
  private player: Player | null = null;
  private tilemap: TilemapBuild | null = null;
  private glow: Glow | null = null;
  private inputMap!: InputMap;
  private audio!: AudioBus;
  private bgFar!: Phaser.GameObjects.TileSprite;
  private bgMid!: Phaser.GameObjects.TileSprite;
  private bgNear!: Phaser.GameObjects.TileSprite;

  constructor() {
    super('Game');
  }

  init(data: { level?: number }): void {
    this.level = typeof data?.level === 'number' ? data.level : 1;
    this.levelIndex = 0;
    this.parsed = null;
    this.player = null;
    this.tilemap = null;
    this.glow = null;
  }

  create(): void {
    this.audio = createAudioBus(this);
    const kb = this.input.keyboard;
    this.inputMap = new InputMap(kb ? keyboardSource(kb) : null);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.audio.stopAll();
      this.inputMap.reset();
      this.glow?.destroy();
      this.glow = null;
      this.player = null;
      this.parsed = null;
      this.tilemap = null;
    });

    if (LEVELS.length === 0) {
      this.showMissingLevel();
      this.publishDebug();
      return;
    }

    const data = LEVELS[Phaser.Math.Clamp(this.level - 1, 0, LEVELS.length - 1)];
    this.levelIndex = LEVELS.indexOf(data);
    this.buildParallax();
    this.buildWorld(data);
    this.publishDebug();
  }

  update(_time: number, delta: number): void {
    this.inputMap.update();
    this.audio.update(delta);

    if (!this.parsed || !this.player) return;

    this.player.update(delta, this.inputMap, true);
    if (this.glow) {
      this.glow.update(delta, this.inputMap.glowHeld, this.player.sprite.x, this.player.sprite.y);
      this.player.setGlowing(this.glow.active);
    }

    const cam = this.cameras.main;
    this.bgFar.tilePositionX = cam.scrollX * PARALLAX.far;
    this.bgMid.tilePositionX = cam.scrollX * PARALLAX.mid;
    this.bgNear.tilePositionX = cam.scrollX * PARALLAX.near;
  }

  private buildParallax(): void {
    this.bgFar = this.add
      .tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_far', 'bg_far_0')
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(-10)
      .setAlpha(0.7);
    this.bgMid = this.add
      .tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_mid', 'bg_mid_0')
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(-9)
      .setAlpha(0.85);
    this.bgNear = this.add
      .tileSprite(0, 0, VIEW.w, VIEW.h, 'bg_near', 'bg_near_0')
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(-8)
      .setAlpha(0.7);
  }

  private buildWorld(data: LevelData): void {
    this.parsed = parseLevel(data);
    const worldW = data.width * data.tile;
    const worldH = data.height * data.tile;

    this.physics.world.setBounds(0, 0, worldW, worldH);

    this.tilemap = buildTilemap(this, this.parsed);
    const start = this.tilemap.spawned.playerStart;
    this.player = new Player(this, start.x, start.y);

    this.glow = new Glow(this, this.cameras.main, data.darkZones);

    const revealImages: Phaser.GameObjects.Image[] = [];
    for (const [key, img] of this.tilemap.reveal) {
      const [tx, ty] = key.split(',').map(Number);
      this.physics.add.existing(img, true);
      const body = img.body as Phaser.Physics.Arcade.StaticBody;
      body.enable = false;
      this.glow.registerReveal({
        x: tx * TILE,
        y: ty * TILE,
        w: TILE,
        h: TILE,
        apply: (lit) => applyRevealTile(img, lit),
      });
      revealImages.push(img);
    }
    this.glow.setHiddenEntities(this.tilemap.spawned.hiddenSpores);

    this.physics.add.collider(this.player.sprite, this.tilemap.solids);
    this.physics.add.collider(this.player.sprite, this.tilemap.oneway);
    if (revealImages.length > 0) {
      this.physics.add.collider(this.player.sprite, revealImages);
    }

    const cam = this.cameras.main;
    cam.setZoom(1);
    cam.setBounds(0, 0, worldW, worldH);
    cam.setDeadzone(CAMERA.deadzoneW, CAMERA.deadzoneH);
    cam.startFollow(this.player.sprite, true, CAMERA.followLerp, CAMERA.followLerp);

    if (data.music && data.music in BGM_FILES) {
      this.audio.music(data.music as BgmName);
    }
  }

  private showMissingLevel(): void {
    this.add.rectangle(0, 0, VIEW.w, VIEW.h, colorOf(PALETTE[0])).setOrigin(0, 0);
    addBitmapText(this, VIEW.w / 2, VIEW.h / 2, 'TIDAK ADA LEVEL TERSEDIA', 8)
      .setOrigin(0.5, 0.5)
      .setTint(colorOf(PALETTE[15]));
  }

  private publishDebug(): void {
    exposeDebug(
      () => ({
        sceneKey: 'Game',
        level: this.level,
        levelIndex: this.levelIndex,
        levelName: this.parsed?.data.name ?? null,
        player: this.player
          ? {
              x: this.player.sprite.x,
              y: this.player.sprite.y,
              vx: this.player.motion.vx,
              vy: this.player.motion.vy,
            }
          : null,
        onGround: this.player ? this.player.onGround : false,
        energy: this.glow ? Math.round(this.glow.state.energy * 100) / 100 : null,
        glowOn: this.glow ? this.glow.active : false,
        glowLocked: this.glow ? this.glow.state.locked : false,
        glowRadius: this.glow ? Math.round(this.glow.radius) : 0,
        revealsActive: this.glow ? this.glow.revealsActive : 0,
        camera: {
          scrollX: this.cameras.main.scrollX,
          scrollY: this.cameras.main.scrollY,
        },
        missing: LEVELS.length === 0,
      }),
      { scene: this, player: this.player },
    );
  }
}
