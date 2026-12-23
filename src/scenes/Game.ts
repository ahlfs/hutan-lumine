import Phaser from 'phaser';
import { TILE, TUNING, VIEW } from '../config';
import { exposeDebug } from '../debug';
import { LEVELS } from '../levels';
import { parseLevel, type LevelData, type ParsedLevel } from '../levels/schema';
import { colorOf, PALETTE } from '../palette';
import { BGM_FILES, createAudioBus, type AudioBus, type BgmName } from '../systems/AudioBus';
import { collectSpore, defeatBoss, portalOpen, stompEnemy } from '../systems/Collectibles';
import { Boss, Moth, MovingPlatform, Slime, SporePlant } from '../systems/Enemy';
import { LuckyBox } from '../systems/LuckyBox';
import type { LuckyReward } from '../systems/luckyReward';
import { planLob, PLANT, stepLob, type LobState } from '../systems/plantShot';
import { playEnemyDeath, playPlayerDeath } from '../systems/deathFx';
import type { PlayerDeathCause } from '../systems/deathPlan';
import { shouldStomp } from '../systems/encounterLogic';
import { applyRevealTile, Glow } from '../systems/Glow';
import { centerCamera, DEFAULT_DEADZONE, followCamera, VERTICAL_SETTLE_PX } from '../systems/cameraFollow';
import { InputMap, keyboardSource } from '../systems/InputMap';
import { buildTilemap, type CheckpointMarker, type TilemapBuild } from '../systems/LevelLoader';
import { Player } from '../systems/Player';
import { clearBonus, createRun, hit, type RunState } from '../systems/run';
import { addBitmapText } from '../ui/bitmapText';
import { createTouchControls, type TouchControlsHandle } from '../ui/TouchControls';
import { isTouchDevice } from '../ui/touchDetect';
import type { HudData } from './HUD';

const PARALLAX = { far: 0.2, mid: 0.5, near: 0.8 } as const;
/** Batas bawah dunia fisika: ruang jatuh di luar peta agar jurang bisa memicu nyawa hilang. */
const FALL = { marginPx: 128, killPx: 32 } as const;
const SHOT_LIFETIME_MS = 5000;
const BOSS_AWAKE_PX = 420;

/** Kotak fisik sprite relatif pojok kiri-atas frame (untuk verifikasi siluet). */
function bodyLocal(kind: string, s: Phaser.Physics.Arcade.Sprite) {
  const b = s.body as Phaser.Physics.Arcade.Body;
  const fw = s.frame.width;
  const fh = s.frame.height;
  return {
    kind,
    frame: { w: fw, h: fh },
    local: {
      x: Math.round(b.x - (s.x - fw * 0.5)),
      y: Math.round(b.y - (s.y - fh * 0.5)),
      w: b.width,
      h: b.height,
    },
  };
}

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

  private run: RunState = createRun();
  private spawnPoint = { x: 0, y: 0 };
  private checkpointPoint: { x: number; y: number } | null = null;
  private invulnUntil = 0;
  private dead = false;
  private gameOverPending = false;
  private respawnAt = 0;
  /** Jejak kematian musuh/pemain untuk verifikasi otomatis. */
  private deathLog: string[] = [];
  private cleared = false;
  private clearAt = 0;
  private worldH = 0;
  private prevBottom = 0;
  private prevVy = 0;
  private prevOnGround = true;

  private slimes: Slime[] = [];
  private moths: Moth[] = [];
  private plants: SporePlant[] = [];
  private boxes: LuckyBox[] = [];
  private plantShots: { sprite: Phaser.GameObjects.Image; state: LobState }[] = [];
  /** Kotak yang kepalanya tertumbuk frame fisika ini; diproses di update. */
  private pendingBump: LuckyBox | null = null;
  private boxLog: string[] = [];
  private platforms: MovingPlatform[] = [];
  private boss: Boss | null = null;
  private hasBoss = false;
  private shots: Phaser.Physics.Arcade.Sprite[] = [];
  private touch: TouchControlsHandle | null = null;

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
    this.run = createRun();
    this.spawnPoint = { x: 0, y: 0 };
    this.checkpointPoint = null;
    this.invulnUntil = 0;
    this.dead = false;
    this.gameOverPending = false;
    this.respawnAt = 0;
    this.deathLog = [];
    this.cleared = false;
    this.clearAt = 0;
    this.worldH = 0;
    this.prevBottom = 0;
    this.prevVy = 0;
    this.prevOnGround = true;
    this.slimes = [];
    this.moths = [];
    this.plants = [];
    this.boxes = [];
    this.plantShots = [];
    this.pendingBump = null;
    this.boxLog = [];
    this.platforms = [];
    this.boss = null;
    this.hasBoss = false;
    this.shots = [];
  }

  create(): void {
    this.audio = createAudioBus(this);
    const kb = this.input.keyboard;
    this.inputMap = new InputMap(kb ? keyboardSource(kb) : null);
    if (isTouchDevice()) {
      this.touch = createTouchControls({
        onButton: (name, down) => this.inputMap.setTouch(name, down),
      });
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardown());

    if (LEVELS.length === 0) {
      this.showMissingLevel();
      this.publishDebug();
      return;
    }

    const data = LEVELS[Phaser.Math.Clamp(this.level - 1, 0, LEVELS.length - 1)];
    this.levelIndex = LEVELS.indexOf(data);
    this.buildParallax();
    this.buildWorld(data);
    this.scene.launch('HUD');
    this.events.on(Phaser.Scenes.Events.RESUME, () => this.publishDebug());
    this.publishHud();
    this.publishDebug();
  }

  update(_time: number, delta: number): void {
    this.inputMap.update();

    if (!this.parsed || !this.player) return;
    this.publishHud();
    const now = this.time.now;

    if (this.inputMap.pausePressed) {
      this.openPause();
      return;
    }

    if (this.dead) {
      this.player.update(delta, this.inputMap, false);
      if (now >= this.respawnAt) {
        if (this.gameOverPending) this.finishGameOver();
        else this.doRespawn();
      }
      return;
    }

    if (this.cleared) {
      this.player.update(delta, this.inputMap, false);
      if (now >= this.clearAt) this.finishLevel();
      return;
    }

    this.player.update(delta, this.inputMap, true);
    this.updateCamera();
    if (this.glow) {
      // Sumber cahaya ada di lentera ujung tongkat, mengikuti arah hadap pemain.
      const lantern = this.player.lanternPos();
      this.glow.update(delta, this.inputMap.glowHeld, lantern.x, lantern.y);
      this.player.setGlowing(this.glow.active);
    }
    this.processBoxBump();

    const motion = this.player.motion;
    const body = this.player.sprite.body as Phaser.Physics.Arcade.Body;
    if (motion.vy < -100 && this.prevVy >= -100) this.audio.play('jump');
    if (this.player.onGround && !this.prevOnGround) this.audio.play('land');
    this.prevVy = motion.vy;

    this.updatePlatforms(delta);
    this.interactEnemies(delta);
    this.updatePlantShots(delta);
    this.updateShots();
    this.updateInvuln(now);
    this.checkFall();

    this.prevOnGround = this.player.onGround;
    this.prevBottom = body.bottom;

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

  /**
   * Dinding batu gelap di belakang interior gua: parallax hutan tidak boleh terlihat
   * dari dalam gua saat lentera menyala. Depth -7 = di atas parallax (-10..-8),
   * di bawah tile (0..1).
   */
  private buildCaveBackwalls(data: LevelData): void {
    for (const z of data.darkZones) {
      this.add
        .tileSprite(z.x * TILE, z.y * TILE, z.w * TILE, z.h * TILE, 'cave_wall', 'cave_wall_0')
        .setOrigin(0, 0)
        .setDepth(-7);
    }
  }

  private buildWorld(data: LevelData): void {
    this.parsed = parseLevel(data);
    const worldW = data.width * data.tile;
    this.worldH = data.height * data.tile;

    this.physics.world.setBounds(0, 0, worldW, this.worldH + FALL.marginPx);

    this.tilemap = buildTilemap(this, this.parsed);
    const spawned = this.tilemap.spawned;
    const start = spawned.playerStart;
    this.spawnPoint = { x: start.x, y: start.y };
    this.player = new Player(this, start.x, start.y);

    this.glow = new Glow(this, this.cameras.main, data.darkZones);
    this.buildCaveBackwalls(data);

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
    this.glow.setHiddenEntities(spawned.hiddenSpores);

    this.slimes = spawned.slimes.map((s) => new Slime(s, (x, y) => this.solidAt(x, y)));
    this.moths = spawned.moths.map((s) => new Moth(s));
    this.plants = spawned.plants.map((s) => new SporePlant(s));
    this.boxes = spawned.luckyBoxes.map((s) => new LuckyBox(this, s));
    this.boss = spawned.boss ? new Boss(spawned.boss) : null;
    this.hasBoss = spawned.boss !== null;
    this.platforms = spawned.movingPlatforms.map(
      (p) => new MovingPlatform(p, Number(p.getData('dx') ?? 0), Number(p.getData('dy') ?? 0)),
    );

    this.physics.add.collider(this.player.sprite, this.tilemap.solids);
    this.physics.add.collider(this.player.sprite, this.tilemap.oneway);
    if (revealImages.length > 0) this.physics.add.collider(this.player.sprite, revealImages);
    for (const plat of this.platforms) this.physics.add.collider(this.player.sprite, plat.sprite);
    // Lucky box solid: disundul saat kepala menumbuk sisi bawahnya (blocked.up).
    for (const box of this.boxes) {
      this.physics.add.collider(this.player.sprite, box.sprite, (_p: unknown, obj: unknown) => {
        if (this.dead || this.cleared || !this.player) return;
        const pb = this.player.sprite.body as Phaser.Physics.Arcade.Body;
        if (!pb.blocked.up && !pb.touching.up) return;
        const hit = this.boxes.find((b) => b.sprite === obj);
        if (hit && !hit.used) this.pendingBump = hit;
      });
    }

    const onSpore = (_p: unknown, obj: unknown) => this.collectSporeSprite(obj as Phaser.Physics.Arcade.Sprite);
    for (const spore of spawned.spores) this.physics.add.overlap(this.player.sprite, spore, onSpore);
    for (const spore of spawned.hiddenSpores) this.physics.add.overlap(this.player.sprite, spore, onSpore);
    for (const cp of spawned.checkpoints) {
      this.physics.add.overlap(this.player.sprite, cp, () => this.activateCheckpoint(cp));
    }
    if (spawned.portal) {
      const portal = spawned.portal;
      this.physics.add.overlap(this.player.sprite, portal, () => this.tryEnterPortal());
    }
    if (this.tilemap.hazards) {
      this.physics.add.overlap(this.player.sprite, this.tilemap.hazards, () => this.takeHit());
    }

    const cam = this.cameras.main;
    cam.setZoom(1);
    cam.setBounds(0, 0, worldW, this.worldH);
    this.snapCamera();

    if (data.music && data.music in BGM_FILES) {
      this.audio.bgm(data.music as BgmName);
    }
  }

  private collectSporeSprite(spore: Phaser.Physics.Arcade.Sprite): void {
    if (!spore.active || !this.glow || !this.player) return;
    const res = collectSpore(this.run, this.glow.state.energy);
    this.run = res.run;
    this.glow.addEnergy(res.energy - this.glow.state.energy);
    spore.destroy();
    this.audio.play('spore');
  }

  private activateCheckpoint(cp: Phaser.Physics.Arcade.Sprite): void {
    if (cp.getData('active') === true) return;
    cp.setData('active', true);
    cp.play('checkpoint', true);
    this.checkpointPoint = { x: cp.x, y: cp.y };
    this.audio.play('checkpoint');
    const marker = cp.getData('marker') as CheckpointMarker | undefined;
    if (marker) this.fadeCheckpointMarker(marker);
  }

  /** Label checkpoint yang sudah aktif: berubah AQUA lalu memudar dan hilang. */
  private fadeCheckpointMarker(marker: CheckpointMarker): void {
    marker.bob.stop();
    marker.text.setTint(colorOf(PALETTE[9]));
    this.tweens.add({
      targets: marker.root,
      alpha: 0,
      duration: 900,
      delay: 250,
      onComplete: () => marker.root.destroy(),
    });
  }

  private tryEnterPortal(): void {
    if (this.cleared) return;
    if (!portalOpen(this.hasBoss, this.boss !== null && !this.boss.dead)) return;
    this.cleared = true;
    this.clearAt = this.time.now + TUNING.levelClearDelayMs;
    this.audio.play('portal');
  }

  private finishLevel(): void {
    const { bonus } = clearBonus(this.run);
    this.scene.start('LevelClear', {
      level: this.level,
      score: this.run.score,
      bonus,
      total: this.run.score + bonus,
      lives: this.run.lives,
    });
  }

  private updatePlatforms(dtMs: number): void {
    if (!this.player) return;
    const body = this.player.sprite.body as Phaser.Physics.Arcade.Body;
    for (const plat of this.platforms) {
      plat.update(dtMs);
      const pb = plat.sprite.body as Phaser.Physics.Arcade.Body;
      const riding =
        this.player.onGround &&
        Math.abs(body.bottom - pb.top) <= 3 &&
        body.right > pb.left &&
        body.left < pb.right;
      if (riding) {
        this.player.sprite.x += plat.sprite.x - plat.prevX;
        this.player.sprite.y += plat.sprite.y - plat.prevY;
      }
    }
  }

  private interactEnemies(dtMs: number): void {
    if (!this.player || !this.glow) return;
    const body = this.player.sprite.body as Phaser.Physics.Arcade.Body;

    const stomped = (sprite: Phaser.Physics.Arcade.Sprite): boolean => {
      const enemyTop = (sprite.body as Phaser.Physics.Arcade.Body).top;
      return shouldStomp(this.player!.motion.vy, this.prevBottom, enemyTop, body.bottom);
    };

    // Cahaya lentera murni penerangan jalan — tidak membunuh, tidak membekukan,
    // tidak mengkeretkan musuh. Musuh hanya kalah oleh injakan dari atas.
    for (const slime of this.slimes) {
      if (!slime.alive) continue;
      slime.update(dtMs);
      if (!this.physics.overlap(this.player.sprite, slime.sprite)) continue;
      if (stomped(slime.sprite)) {
        slime.dying = true;
        this.onEnemyStomped('slime', slime.sprite);
      } else {
        this.takeHit('hit');
      }
    }

    for (const moth of this.moths) {
      if (!moth.alive) continue;
      moth.update(dtMs);
      if (!this.physics.overlap(this.player.sprite, moth.sprite)) continue;
      if (stomped(moth.sprite)) {
        moth.dying = true;
        this.onEnemyStomped('moth', moth.sprite);
      } else {
        this.takeHit('hit');
      }
    }

    for (const plant of this.plants) {
      if (!plant.alive) continue;
      const step = plant.update(dtMs, this.dead ? null : { x: this.player.sprite.x, y: this.player.sprite.y });
      if (step.shoot) this.firePlantShot(plant);
      if (!this.physics.overlap(this.player.sprite, plant.sprite)) continue;
      if (stomped(plant.sprite)) {
        plant.dying = true;
        this.onEnemyStomped('plant', plant.sprite);
      } else {
        this.takeHit('hit');
      }
    }

    if (this.boss && !this.boss.dead) {
      const b = this.boss.sprite;
      const awake = Math.abs(b.x - this.player.sprite.x) < BOSS_AWAKE_PX;
      const step = this.boss.update(dtMs, awake);
      if (step.shot) this.fireBossShot(b);
      if (this.physics.overlap(this.player.sprite, b)) {
        if (this.boss.vulnerable && stomped(b)) {
          const res = this.boss.stomp();
          if (res.hit) {
            this.player.motion = { ...this.player.motion, vy: -TUNING.stompBounce };
            this.audio.play('boss_hit');
            if (res.died) this.onBossStomped();
          }
        } else if (this.boss.vulnerable) {
          this.takeHit('hit');
        }
      }
    }
  }

  /** Musuh diinjak: skor, pantulan, dan animasi mati sesuai jenisnya. */
  private onEnemyStomped(kind: 'slime' | 'moth' | 'plant', sprite: Phaser.Physics.Arcade.Sprite): void {
    if (!this.player) return;
    playEnemyDeath(this, kind, sprite);
    this.deathLog.push(kind);
    this.player.motion = { ...this.player.motion, vy: -TUNING.stompBounce };
    this.run = stompEnemy(this.run);
    this.audio.play('stomp');
  }

  /** Boss diinjak untuk terakhir kali: skor, peluru hilang, animasi runtuh. */
  private onBossStomped(): void {
    if (!this.boss) return;
    playEnemyDeath(this, 'boss', this.boss.sprite);
    this.deathLog.push('boss');
    this.run = defeatBoss(this.run);
    for (const shot of this.shots) if (shot.active) shot.destroy();
    this.shots = [];
  }

  private fireBossShot(from: Phaser.Physics.Arcade.Sprite): void {
    if (!this.player) return;
    const shot = this.physics.add.sprite(from.x, from.y, 'spore', 'spin_0');
    shot.setDepth(2).setTint(colorOf(PALETTE[11])).setScale(0.75);
    (shot.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
    const body = shot.body as Phaser.Physics.Arcade.Body;
    body.setSize(8, 8, true);
    const angle = Math.atan2(this.player.sprite.y - from.y, this.player.sprite.x - from.x);
    body.setVelocity(Math.cos(angle) * TUNING.bossShotSpeed, Math.sin(angle) * TUNING.bossShotSpeed);
    shot.setData('expireAt', this.time.now + SHOT_LIFETIME_MS);
    this.shots.push(shot);
  }

  private updateShots(): void {
    if (!this.player) return;
    const now = this.time.now;
    const alive: Phaser.Physics.Arcade.Sprite[] = [];
    for (const shot of this.shots) {
      if (!shot.active) continue;
      if (now >= Number(shot.getData('expireAt') ?? 0)) {
        shot.destroy();
        continue;
      }
      if (this.physics.overlap(this.player.sprite, shot)) {
        shot.destroy();
        this.takeHit();
        continue;
      }
      alive.push(shot);
    }
    this.shots = alive;
  }

  /** Piksel ini punya pijakan (solid/oneway)? Dipakai slime agar berbalik di bibir jurang. */
  private solidAt(x: number, y: number): boolean {
    if (!this.parsed) return true;
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    const kind = this.parsed.tiles[ty]?.[tx];
    return kind === 'solid' || kind === 'oneway';
  }

  /** Sundulan lucky box: terapkan hadiah, catat, dan tampilkan pop-up. */
  private processBoxBump(): void {
    const box = this.pendingBump;
    this.pendingBump = null;
    if (!box || box.used || !this.player || this.dead || this.cleared) return;
    const res = box.bump(Math.random, this.run, this.glow ? this.glow.state.energy : 0);
    if (!res) return;
    this.run = res.run;
    if (this.glow) this.glow.addEnergy(res.energy - this.glow.state.energy);
    this.boxLog.push(res.reward);
    this.deathLog.push(`box:${res.reward}`);
    this.showBoxReward(box, res.reward, res.label);
  }

  /** Pop-up hadiah: ikon naik dari kotak + teks melayang, keduanya memudar. */
  private showBoxReward(box: LuckyBox, reward: LuckyReward, label: string): void {
    const x = box.sprite.x;
    const y = box.sprite.y - 10;
    const icon =
      reward === 'heart'
        ? this.add.image(x, y, 'heart', 'full').setDepth(3)
        : this.add.image(x, y, 'spore', 'spin_0').setDepth(3).setScale(0.8);
    if (reward === 'energy') icon.setTint(colorOf(PALETTE[9]));
    this.tweens.add({
      targets: icon,
      y: y - 18,
      alpha: 0,
      duration: 620,
      ease: 'Quad.easeOut',
      onComplete: () => icon.destroy(),
    });
    const text = addBitmapText(this, x, y - 8, label, 8)
      .setOrigin(0.5, 1)
      .setDepth(4)
      .setTint(colorOf(PALETTE[15]));
    this.tweens.add({
      targets: text,
      y: y - 26,
      alpha: 0,
      duration: 760,
      ease: 'Quad.easeOut',
      onComplete: () => text.destroy(),
    });
    this.audio.play(reward === 'heart' ? 'checkpoint' : reward === 'energy' ? 'glow_on' : 'spore');
  }

  /** Tumbuhan menembak: busur balistik menuju pemain (lihat plantShot.ts). */
  private firePlantShot(plant: SporePlant): void {
    if (!this.player) return;
    const from = plant.muzzle();
    const to = { x: this.player.sprite.x, y: this.player.sprite.y - 6 };
    const plan = planLob(from, to, TUNING.gravity);
    const sprite = this.add
      .image(from.x, from.y, 'spore', 'spin_0')
      .setDepth(2)
      .setScale(PLANT.shotScale)
      .setTint(colorOf(PALETTE[12]));
    this.plantShots.push({ sprite, state: { x: from.x, y: from.y, vx: plan.vx, vy: plan.vy, ageMs: 0 } });
  }

  /** Gerakkan spora tanaman; hilang saat kena tile solid, kedaluwarsa, atau mengenai pemain. */
  private updatePlantShots(dtMs: number): void {
    if (this.plantShots.length === 0) return;
    const next: { sprite: Phaser.GameObjects.Image; state: LobState }[] = [];
    const pbody = this.player ? (this.player.sprite.body as Phaser.Physics.Arcade.Body) : null;
    for (const shot of this.plantShots) {
      const s = stepLob(shot.state, dtMs, TUNING.gravity);
      const tx = Math.floor(s.x / TILE);
      const ty = Math.floor(s.y / TILE);
      const kind = this.parsed?.tiles[ty]?.[tx];
      if (kind === 'solid' || s.ageMs > SHOT_LIFETIME_MS) {
        shot.sprite.destroy();
        continue;
      }
      shot.sprite.setPosition(s.x, s.y);
      const hitPlayer =
        !!pbody &&
        !this.dead &&
        s.x + 6 >= pbody.left &&
        s.x - 6 <= pbody.right &&
        s.y + 6 >= pbody.top &&
        s.y - 6 <= pbody.bottom;
      if (hitPlayer) {
        shot.sprite.destroy();
        this.takeHit('hit');
        continue;
      }
      next.push({ sprite: shot.sprite, state: s });
    }
    this.plantShots = next;
  }

  private updateInvuln(now: number): void {
    if (!this.player) return;
    if (now < this.invulnUntil) {
      this.player.sprite.setAlpha(Math.floor(now / 100) % 2 === 0 ? 0.4 : 1);
    } else if (this.player.sprite.alpha !== 1) {
      this.player.sprite.setAlpha(1);
    }
  }

  private checkFall(): void {
    if (!this.player) return;
    if (this.player.sprite.y > this.worldH + FALL.killPx) this.takeHit('fall', true);
  }

  private cameraWorld(): { w: number; h: number } {
    const data = this.parsed!.data;
    return { w: data.width * data.tile, h: data.height * data.tile };
  }

  /** Tengahkan kamera ke pemain; dipakai saat level dimulai dan setelah respawn. */
  private snapCamera(): void {
    if (!this.player || !this.parsed) return;
    const cam = this.cameras.main;
    const next = centerCamera(
      { x: this.player.sprite.x, y: this.player.sprite.y },
      this.cameraWorld(),
    );
    cam.scrollX = next.x;
    cam.scrollY = next.y;
  }

  /**
   * Ikuti pemain dengan deadzone integer. Scroll dihitung sendiri (bukan startFollow
   * ber-lerp) karena lerp + pembulatan piksel membuat pemain goyang 1 px di layar.
   *
   * Target memakai posisi render frame ini (`renderPos`) dan status menapak dari
   * `motion.onGround` (bukan `blocked.down` yang masih basi di frame lompat/mendarat),
   * lalu penyesuaian vertikal digeser bertahap supaya mendarat tidak melompatkan kamera.
   */
  private updateCamera(): void {
    if (!this.player || !this.parsed) return;
    const cam = this.cameras.main;
    const next = followCamera(
      { x: cam.scrollX, y: cam.scrollY },
      this.player.renderPos(),
      this.cameraWorld(),
      this.player.motion.onGround,
      DEFAULT_DEADZONE,
      { w: VIEW.w, h: VIEW.h },
      VERTICAL_SETTLE_PX,
    );
    cam.scrollX = next.x;
    cam.scrollY = next.y;
  }

  private takeHit(cause: PlayerDeathCause = 'hit', force = false): void {
    if (this.dead || this.cleared || !this.player) return;
    const now = this.time.now;
    if (!force && now < this.invulnUntil) return;

    const res = hit(this.run);
    this.run = res.state;
    this.cameras.main.shake(cause === 'fall' ? 120 : 80, 0.006);

    if (res.gameOver) {
      this.dead = true;
      this.gameOverPending = true;
      this.respawnAt = now + TUNING.gameOverDelayMs;
      this.audio.play('death');
      this.startPlayerDeath('gameover');
      return;
    }

    this.audio.play('hurt');
    this.dead = true;
    this.respawnAt = now + TUNING.respawnDelayMs;
    this.startPlayerDeath(cause);
  }

  /** Pasang animasi mati pemain lalu terapkan knockback sesuai penyebabnya. */
  private startPlayerDeath(cause: PlayerDeathCause): void {
    if (!this.player) return;
    this.deathLog.push(`p:${cause}`);
    this.player.beginDeath();
    const plan = playPlayerDeath(this, this.player.sprite, cause);
    const dir = this.player.sprite.flipX ? 1 : -1;
    this.player.motion = {
      ...this.player.motion,
      vx: cause === 'fall' ? this.player.motion.vx : dir * plan.knockbackVx,
      vy: cause === 'fall' ? this.player.motion.vy : plan.knockbackVy,
    };
  }

  private finishGameOver(): void {
    this.scene.start('GameOver', { level: this.level, score: this.run.score });
  }

  private doRespawn(): void {
    if (!this.player) return;
    const p = this.checkpointPoint ?? this.spawnPoint;
    this.player.respawn(p.x, p.y);
    this.snapCamera();
    this.dead = false;
    this.gameOverPending = false;
    this.run = { ...this.run, dead: false };
    this.invulnUntil = this.time.now + TUNING.invulnMs;
    this.player.sprite.setAlpha(1);
  }

  private openPause(): void {
    this.scene.launch('Pause', { level: this.level });
    this.scene.pause();
  }

  private publishHud(): void {
    const data: HudData = {
      level: this.level,
      levelName: this.parsed?.data.name ?? `LEVEL ${this.level}`,
      lives: this.run.lives,
      maxLives: TUNING.maxLives,
      score: this.run.score,
      energy: this.glow ? this.glow.state.energy : 0,
      glowOn: this.glow ? this.glow.active : false,
    };
    this.registry.set('hud', data);
  }

  private teardown(): void {
    this.scene.stop('HUD');
    this.touch?.destroy();
    this.touch = null;
    this.inputMap?.reset();
    for (const shot of this.shots) shot.destroy();
    this.shots = [];
    for (const shot of this.plantShots) shot.sprite.destroy();
    this.plantShots = [];
    this.glow?.destroy();
    this.glow = null;
    this.player = null;
    this.parsed = null;
    this.tilemap = null;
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
              lantern: this.player.lanternPos(),
            }
          : null,
        onGround: this.player ? this.player.onGround : false,
        lives: this.run.lives,
        score: this.run.score,
        dead: this.dead,
        cleared: this.cleared,
        hasCheckpoint: this.checkpointPoint !== null,
        enemies:
          this.slimes.filter((s) => s.alive).length +
          this.moths.filter((m) => m.alive).length +
          this.plants.filter((p) => p.alive).length,
        dying:
          this.slimes.filter((s) => s.sprite.active && s.dying).length +
          this.moths.filter((m) => m.sprite.active && m.dying).length +
          this.plants.filter((p) => p.sprite.active && p.dying).length,
        boxes: this.boxes.map((b) => ({
          x: Math.round(b.sprite.x),
          y: Math.round(b.sprite.y),
          used: b.used,
        })),
        boxRewards: [...this.boxLog],
        plantShots: this.plantShots.map((s) => ({ x: Math.round(s.state.x), y: Math.round(s.state.y) })),
        deaths: [...this.deathLog],
        bossHits: this.boss ? this.boss.hits : null,
        bossAlive: this.hasBoss ? !!this.boss && !this.boss.dead : null,
        shots: this.shots.filter((s) => s.active).map((s) => ({ x: s.x, y: s.y })),
        energy: this.glow ? Math.round(this.glow.state.energy * 100) / 100 : null,
        glowOn: this.glow ? this.glow.active : false,
        glowLocked: this.glow ? this.glow.state.locked : false,
        glowRadius: this.glow ? Math.round(this.glow.radius) : 0,
        revealsActive: this.glow ? this.glow.revealsActive : 0,
        camera: {
          scrollX: this.cameras.main.scrollX,
          scrollY: this.cameras.main.scrollY,
        },
        music: this.audio.musicDirector.playing,
        musicVolume: Math.round(this.audio.musicDirector.activeVolume * 1000) / 1000,
        musicGain: Math.round(this.audio.musicDirector.gain * 1000) / 1000,
        sfxGain: Math.round(this.audio.sfxGain * 1000) / 1000,
        missing: LEVELS.length === 0,
      }),
      {
        scene: this,
        player: this.player,
        teleport: (x: number, y: number) => this.player?.respawn(x, y),
        checkpointLabels: () =>
          (this.tilemap?.spawned.checkpointMarkers ?? []).map((m) => ({
            text: m.text.text,
            x: Math.round(m.root.x),
            y: Math.round(m.root.y),
            alpha: Math.round(m.root.alpha * 100) / 100,
            visible: m.root.active && m.root.visible,
          })),
        enemyPos: () =>
          [
            ...this.slimes.filter((s) => s.alive).map((s) => ({ kind: 'slime', x: s.sprite.x, y: s.sprite.y })),
            ...this.moths.filter((m) => m.alive).map((m) => ({ kind: 'moth', x: m.sprite.x, y: m.sprite.y })),
            ...this.plants.filter((p) => p.alive).map((p) => ({ kind: 'plant', x: p.sprite.x, y: p.sprite.y })),
          ],
        enemyBody: () =>
          [
            ...this.slimes.filter((s) => s.alive).map((s) => bodyLocal('slime', s.sprite)),
            ...this.moths.filter((m) => m.alive).map((m) => bodyLocal('moth', m.sprite)),
            ...this.plants.filter((p) => p.alive).map((p) => bodyLocal('plant', p.sprite)),
          ],
        enemyOverlap: (kind: 'slime' | 'moth' | 'plant') => {
          if (!this.player) return false;
          const list = kind === 'slime' ? this.slimes : kind === 'moth' ? this.moths : this.plants;
          return list.some((e) => e.alive && this.physics.overlap(this.player!.sprite, e.sprite));
        },
        boxPos: () => this.boxes.map((b) => ({ x: b.sprite.x, y: b.sprite.y, used: b.used })),
        sporePos: () =>
          (this.tilemap?.spawned.spores ?? [])
            .filter((s) => s.active)
            .map((s) => ({ x: s.x, y: s.y })),
        startLevel: (level: number) => this.scene.restart({ level }),
        probe: () => {
          if (!this.player || !this.parsed) return null;
          const b = this.player.sprite.body as Phaser.Physics.Arcade.Body;
          const tx = Math.floor(this.player.sprite.x / TILE);
          const ty = Math.floor(this.player.sprite.y / TILE);
          const around: string[] = [];
          for (let dy = -2; dy <= 3; dy++) {
            let row = '';
            for (let dx = -2; dx <= 2; dx++) row += this.parsed.tiles[ty + dy]?.[tx + dx]?.[0] ?? '?';
            around.push(row);
          }
          return {
            sprite: { x: this.player.sprite.x, y: this.player.sprite.y },
            body: {
              x: b.x, y: b.y, w: b.width, h: b.height, bottom: b.bottom, right: b.right,
              blocked: { ...b.blocked }, touching: { ...b.touching }, velocity: { x: b.velocity.x, y: b.velocity.y },
            },
            cell: { tx, ty },
            around,
          };
        },
        bossPos: () =>
          this.boss && !this.boss.dead ? { x: this.boss.sprite.x, y: this.boss.sprite.y } : null,
        terrain: () => {
          if (!this.parsed) return null;
          const { tiles, data } = this.parsed;
          // Permukaan tanah tiap kolom: puncak massa solid terbawah. Di kolom gua
          // baris solid pertama dari atas adalah atap batu, jadi pindai dari bawah.
          const top: (number | null)[] = [];
          for (let x = 0; x < data.width; x++) {
            let y = data.height - 1;
            while (y >= 0 && tiles[y][x] === 'solid') y--;
            if (y === data.height - 1) top.push(null);
            else top.push(y < 0 ? 0 : y + 1);
          }
          return { width: data.width, height: data.height, top };
        },
      },
    );
  }
}
