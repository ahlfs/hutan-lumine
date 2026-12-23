import Phaser from 'phaser';
import { HERO, TILE } from '../config';
import type { EntityDef, ParsedLevel } from '../levels/schema';
import { colorOf, PALETTE } from '../palette';
import { ENEMY_BODY, setFrameBody } from './spriteBody';
import { addBitmapText } from '../ui/bitmapText';

/** Label dunia di atas checkpoint: panah menunjuk ke bawah + tulisan CHECKPOINT. */
export interface CheckpointMarker {
  root: Phaser.GameObjects.Container;
  text: Phaser.GameObjects.BitmapText;
  arrow: Phaser.GameObjects.Graphics;
  bob: Phaser.Tweens.Tween;
}

export interface SpawnedEntities {
  playerStart: { x: number; y: number };
  spores: Phaser.Physics.Arcade.Sprite[];
  hiddenSpores: Phaser.Physics.Arcade.Sprite[];
  slimes: Phaser.Physics.Arcade.Sprite[];
  moths: Phaser.Physics.Arcade.Sprite[];
  plants: Phaser.Physics.Arcade.Sprite[];
  luckyBoxes: Phaser.Physics.Arcade.Sprite[];
  boss: Phaser.Physics.Arcade.Sprite | null;
  checkpoints: Phaser.Physics.Arcade.Sprite[];
  portal: Phaser.Physics.Arcade.Sprite | null;
  movingPlatforms: Phaser.Physics.Arcade.Sprite[];
  signs: Phaser.GameObjects.BitmapText[];
  checkpointMarkers: CheckpointMarker[];
}

export interface TilemapBuild {
  solids: Phaser.Physics.Arcade.StaticGroup;
  oneway: Phaser.Physics.Arcade.StaticGroup;
  hazards: Phaser.Physics.Arcade.StaticGroup;
  reveal: Map<string, Phaser.GameObjects.Image>;
  spawned: SpawnedEntities;
}

const TILE_ORIGIN = TILE / 2;

function noGravity(sprite: Phaser.Physics.Arcade.Sprite): void {
  (sprite.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
}

function centerX(tx: number): number {
  return tx * TILE + TILE_ORIGIN;
}

function centerY(ty: number): number {
  return ty * TILE + TILE_ORIGIN;
}

/** Turunkan posisi agar kaki sprite (tinggi `spriteH`) tepat di dasar tile `ty`. */
function bottomAlignedY(ty: number, spriteH: number): number {
  return (ty + 1) * TILE - spriteH / 2;
}

/**
 * Bangun visual tile + body fisika dari level yang sudah diparse.
 * - `#` → solids (body solid penuh)
 * - `=` → oneway (hanya bertabrakan dari atas)
 * - `^` → hazards (overlap, damage diurus pertarungan)
 * - `R` → gambar siluet tanpa body; dicatat di `reveal` (Glow, Task 10)
 */
export function buildTilemap(scene: Phaser.Scene, parsed: ParsedLevel): TilemapBuild {
  const solids = scene.physics.add.staticGroup();
  const oneway = scene.physics.add.staticGroup();
  const hazards = scene.physics.add.staticGroup();
  const reveal = new Map<string, Phaser.GameObjects.Image>();

  const { tiles, data } = parsed;
  for (let y = 0; y < data.height; y++) {
    for (let x = 0; x < data.width; x++) {
      const kind = tiles[y][x];
      const cx = centerX(x);
      const cy = centerY(y);
      if (kind === 'solid') {
        const covered = y > 0 && tiles[y - 1][x] === 'solid';
        const belowAir = y + 1 < data.height && tiles[y + 1][x] !== 'solid';
        const frame = covered ? 'ground_mid' : 'ground_top';
        const tile = solids.create(cx, cy, 'tiles', frame) as Phaser.Physics.Arcade.Sprite;
        tile.setDepth(0);
        // Sisi bawah bebatuan yang menggantung (atap gua, bibir mulut gua) memakai
        // tepi berlumut yang dicerminkan -> mulut gua terbaca dari luar.
        if (covered && belowAir) {
          tile.setFrame('ground_top');
          tile.setFlipY(true);
        }
      } else if (kind === 'oneway') {
        const tile = oneway.create(cx, cy, 'tiles', 'oneway') as Phaser.Physics.Arcade.Sprite;
        tile.setDepth(1);
        const body = tile.body as Phaser.Physics.Arcade.StaticBody;
        // Hanya sisi atas yang bertabrakan: pemain bisa melompat menembus dari bawah.
        body.checkCollision.down = false;
        body.checkCollision.left = false;
        body.checkCollision.right = false;
      } else if (kind === 'thorn') {
        const tile = hazards.create(cx, cy, 'tiles', 'thorn') as Phaser.Physics.Arcade.Sprite;
        tile.setDepth(1);
      } else if (kind === 'reveal') {
        const img = scene.add.image(cx, cy, 'tiles', 'reveal_silhouette').setDepth(0);
        reveal.set(`${x},${y}`, img);
      }
    }
  }

  const spawned = spawnEntities(scene, data.entities, hazards, parsed);
  return { solids, oneway, hazards, reveal, spawned };
}

function addSign(scene: Phaser.Scene, e: EntityDef, cx: number, cy: number): Phaser.GameObjects.BitmapText {
  scene.add.image(cx, cy, 'tiles', 'deco_2').setDepth(1);
  const label = addBitmapText(scene, cx, cy - 8, (e.text ?? 'TANDA').toUpperCase(), 8)
    .setOrigin(0.5, 1)
    .setDepth(2);
  return label;
}

/**
 * Label "CHECKPOINT" + panah bawah di atas sprite checkpoint supaya pemain tidak
 * mengira itu musuh. Container melayang 2 px naik-turun; diaktifkan → teks jadi AQUA
 * lalu memudar (lihat Game.activateCheckpoint).
 */
export function addCheckpointMarker(scene: Phaser.Scene, cp: Phaser.Physics.Arcade.Sprite): CheckpointMarker {
  // Sprite checkpoint 16x32 ber-origin tengah: puncak visualnya cp.y - 16.
  const root = scene.add.container(cp.x, cp.y - 16 - 2).setDepth(2);
  const arrow = scene.add.graphics();
  arrow.fillStyle(colorOf(PALETTE[14]), 1);
  // Panah 7x4 px, ujung bawah di (0, 0) lokal.
  arrow.fillRect(-3, -3, 7, 1);
  arrow.fillRect(-2, -2, 5, 1);
  arrow.fillRect(-1, -1, 3, 1);
  arrow.fillRect(0, 0, 1, 1);
  const text = addBitmapText(scene, 0, -5, 'CHECKPOINT', 8)
    .setOrigin(0.5, 1)
    .setTint(colorOf(PALETTE[15]));
  root.add([arrow, text]);
  const bob = scene.tweens.add({
    targets: root,
    y: root.y + 2,
    duration: 620,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
  return { root, text, arrow, bob };
}

/** Buat semua entity gameplay dari definisi level. Koordinat entity = koordinat tile. */
export function spawnEntities(
  scene: Phaser.Scene,
  entities: EntityDef[],
  hazards?: Phaser.Physics.Arcade.StaticGroup,
  parsed?: ParsedLevel,
): SpawnedEntities {
  const spawned: SpawnedEntities = {
    playerStart: { x: centerX(parsed?.spawn.x ?? 1), y: bottomAlignedY((parsed?.spawn.y ?? 1), HERO) },
    spores: [],
    hiddenSpores: [],
    slimes: [],
    moths: [],
    plants: [],
    luckyBoxes: [],
    boss: null,
    checkpoints: [],
    portal: null,
    movingPlatforms: [],
    signs: [],
    checkpointMarkers: [],
  };

  for (const e of entities) {
    const cx = centerX(e.x);
    const cy = centerY(e.y);

    switch (e.type) {
      case 'player_start': {
        spawned.playerStart = { x: cx, y: bottomAlignedY(e.y, HERO) };
        break;
      }
      case 'spore': {
        const spore = scene.physics.add.sprite(cx, cy, 'spore', 'spin_0');
        spore.setDepth(2).setImmovable(true);
        noGravity(spore);
        spore.play('spore_spin');
        spawned.spores.push(spore);
        break;
      }
      case 'spore_hidden': {
        const spore = scene.physics.add.sprite(cx, cy, 'spore', 'spin_0');
        spore.setDepth(2).setImmovable(true);
        noGravity(spore);
        spore.play('spore_spin');
        spore.setVisible(false);
        const body = spore.body as Phaser.Physics.Arcade.Body;
        body.enable = false;
        spawned.hiddenSpores.push(spore);
        break;
      }
      case 'enemy_slime': {
        const slime = scene.physics.add.sprite(cx, bottomAlignedY(e.y, 24), 'slime', 'walk_0');
        slime.setDepth(2);
        noGravity(slime);
        setFrameBody(slime, ENEMY_BODY.slime);
        slime.play('slime_walk');
        spawned.slimes.push(slime);
        break;
      }
      case 'enemy_moth': {
        const moth = scene.physics.add.sprite(cx, cy, 'moth', 'fly_0');
        moth.setDepth(2);
        noGravity(moth);
        setFrameBody(moth, ENEMY_BODY.moth);
        moth.play('moth_fly');
        spawned.moths.push(moth);
        break;
      }
      case 'enemy_plant': {
        // 24x24, berdiri di tanah; body immovable — tidak bergerak, hanya menembak.
        const plant = scene.physics.add.sprite(cx, bottomAlignedY(e.y, 24), 'plant', 'idle_0');
        plant.setDepth(2).setImmovable(true);
        noGravity(plant);
        setFrameBody(plant, ENEMY_BODY.plant);
        plant.play('plant_idle');
        spawned.plants.push(plant);
        break;
      }
      case 'lucky_box': {
        // Kotak 16x16 di tengah tile; solid dan tidak jatuh (body.moves = false di LuckyBox).
        const box = scene.physics.add.sprite(cx, cy, 'luckybox', 'idle_0');
        box.setDepth(2).setImmovable(true);
        noGravity(box);
        spawned.luckyBoxes.push(box);
        break;
      }
      case 'boss': {
        const boss = scene.physics.add.sprite(cx, bottomAlignedY(e.y, 48), 'boss', 'idle_0');
        boss.setDepth(2).setImmovable(true);
        noGravity(boss);
        // Hitbox badan (punggung berlumut) 40x30 di bagian bawah sprite: tanduk di atas
        // dekoratif, dan garis atas badan (32 px di atas tanah) terjangkau loncatan pemain.
        const body = boss.body as Phaser.Physics.Arcade.Body;
        body.setSize(40, 30, false);
        body.setOffset(4, 16);
        boss.play('boss_idle');
        spawned.boss = boss;
        break;
      }
      case 'checkpoint': {
        const cp = scene.physics.add.sprite(cx, bottomAlignedY(e.y, 32), 'checkpoint', 'off');
        cp.setDepth(1).setImmovable(true);
        noGravity(cp);
        cp.play('checkpoint_off');
        const marker = addCheckpointMarker(scene, cp);
        cp.setData('marker', marker);
        spawned.checkpoints.push(cp);
        spawned.checkpointMarkers.push(marker);
        break;
      }
      case 'goal_portal': {
        const portal = scene.physics.add.sprite(cx, bottomAlignedY(e.y, 48), 'portal', 'loop_0');
        portal.setDepth(1).setImmovable(true);
        noGravity(portal);
        portal.play('portal_loop');
        spawned.portal = portal;
        break;
      }
      case 'platform_move': {
        const plat = scene.physics.add.sprite(cx, cy, 'tiles', 'brick');
        plat.setDepth(1).setImmovable(true);
        noGravity(plat);
        plat.setData('dx', (e.dx ?? 0) * TILE);
        plat.setData('dy', (e.dy ?? 0) * TILE);
        spawned.movingPlatforms.push(plat);
        break;
      }
      case 'hazard_thorn': {
        const thorn = hazards
          ? (hazards.create(cx, cy, 'tiles', 'thorn') as Phaser.Physics.Arcade.Sprite)
          : scene.add.image(cx, cy, 'tiles', 'thorn');
        thorn.setDepth(1);
        break;
      }
      case 'sign': {
        spawned.signs.push(addSign(scene, e, cx, cy));
        break;
      }
    }
  }

  return spawned;
}
