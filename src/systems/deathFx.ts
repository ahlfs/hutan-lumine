import Phaser from 'phaser';
import { colorOf } from '../palette';
import { ensureFxTextures, FX } from '../ui/fx';
import {
  enemyDeathPlan,
  playerDeathPlan,
  type BurstSpec,
  type EnemyKind,
  type PlayerDeathCause,
  type PlayerDeathPlan,
} from './deathPlan';

const BURST_DEPTH = 4;

/** Ledakan piksel palet: satu emitter per warna (tint tunggal, aman di semua versi Phaser). */
function burst(scene: Phaser.Scene, x: number, y: number, spec: BurstSpec): void {
  ensureFxTextures(scene);
  const perColor = Math.max(1, Math.round(spec.count / spec.colors.length));
  for (const hex of spec.colors) {
    const emitter = scene.add.particles(x, y, FX.pixel, {
      emitting: false,
      speed: { min: spec.speed * 0.35, max: spec.speed },
      angle: { min: 0, max: 360 },
      gravityY: spec.gravityY,
      lifespan: { min: Math.round(spec.lifespanMs * 0.6), max: spec.lifespanMs },
      scale: { start: 3, end: 1.6 },
      alpha: { start: 1, end: 0.5 },
      tint: colorOf(hex),
      blendMode: 'NORMAL',
    });
    emitter.setDepth(BURST_DEPTH);
    emitter.explode(perColor, x, y);
    scene.time.delayedCall(spec.lifespanMs + 120, () => emitter.destroy());
  }
}

/**
 * Animasi mati musuh sesuai jenisnya:
 * - slime: diinjak → gepeng lalu pudar
 * - moth: diinjak → berputar dan melayang jatuh
 * - boss: diinjak tiga kali → goyang, kilat putih, runtuh
 */
export function playEnemyDeath(scene: Phaser.Scene, kind: EnemyKind, sprite: Phaser.Physics.Arcade.Sprite): void {
  const plan = enemyDeathPlan(kind);
  const body = sprite.body as Phaser.Physics.Arcade.Body | null;
  if (body) body.enable = false;
  sprite.anims?.pause();

  const x = sprite.x;
  const y = sprite.y;
  burst(scene, x, y, plan.burst);

  // Kilat putih singkat di titik benturan (bos punya kilat sendiri yang lebih lama).
  if (kind !== 'boss') {
    sprite.setTintFill(0xffffff);
    scene.time.delayedCall(70, () => {
      if (sprite.active) sprite.clearTint();
    });
  }

  if (kind === 'slime') {
    scene.tweens.add({
      targets: sprite,
      scaleX: plan.squashX,
      scaleY: plan.squashY,
      duration: 110,
      ease: 'Quad.easeOut',
    });
    scene.tweens.add({
      targets: sprite,
      alpha: 0,
      delay: plan.durationMs - 240,
      duration: 240,
      ease: 'Quad.easeIn',
      onComplete: () => sprite.destroy(),
    });
    return;
  }

  if (kind === 'plant') {
    // Tumbuhan: kepala terpuntir ke samping lalu tumbang layu ke tanah.
    const dir = sprite.flipX ? -1 : 1;
    scene.tweens.add({
      targets: sprite,
      angle: dir * 72,
      scaleY: plan.squashY,
      scaleX: plan.squashX,
      duration: plan.durationMs - 200,
      ease: 'Quad.easeIn',
    });
    scene.tweens.add({
      targets: sprite,
      alpha: 0,
      delay: plan.durationMs - 240,
      duration: 240,
      ease: 'Quad.easeIn',
      onComplete: () => sprite.destroy(),
    });
    return;
  }

  if (kind === 'moth') {
    const dir = sprite.flipX ? -1 : 1;
    scene.tweens.add({
      targets: sprite,
      x: x + dir * 26,
      y: y + plan.dropPx,
      angle: dir * 220,
      alpha: 0,
      duration: plan.durationMs,
      ease: 'Quad.easeIn',
      onComplete: () => sprite.destroy(),
    });
    return;
  }

  // boss
  scene.cameras.main.shake(plan.shakeMs, 0.012);
  sprite.setTintFill(0xffffff);
  scene.time.delayedCall(90, () => {
    if (sprite.active) sprite.clearTint();
  });
  scene.tweens.add({
    targets: sprite,
    x: x + 3,
    duration: 60,
    yoyo: true,
    repeat: 1,
  });
  scene.tweens.add({
    targets: sprite,
    scaleX: plan.squashX,
    scaleY: plan.squashY,
    delay: plan.shakeMs,
    duration: 480,
    ease: 'Quad.easeIn',
  });
  scene.tweens.add({
    targets: sprite,
    alpha: 0,
    delay: plan.shakeMs + 200,
    duration: plan.durationMs - plan.shakeMs - 200,
    onComplete: () => sprite.destroy(),
  });
}

/**
 * Animasi mati pemain sesuai penyebabnya ('hit' | 'fall' | 'gameover').
 * Mengembalikan rencana agar pemanggil bisa menerapkan knockback ke `Player.motion`.
 */
export function playPlayerDeath(
  scene: Phaser.Scene,
  sprite: Phaser.Physics.Arcade.Sprite,
  cause: PlayerDeathCause,
): PlayerDeathPlan {
  const plan = playerDeathPlan(cause);
  sprite.anims.stop();
  sprite.setFrame(cause === 'fall' ? 'die_1' : 'die_0');
  burst(scene, sprite.x, sprite.y, plan.burst);

  if (plan.flashMs > 0) {
    // Kilat putih-pink singkat menandai benturan, lalu frame lunglai.
    sprite.setTintFill(0xff7ad9);
    scene.time.delayedCall(plan.flashMs, () => {
      if (!sprite.active) return;
      sprite.clearTint();
      sprite.setFrame('die_1');
    });
  }

  if (cause === 'fall') {
    scene.tweens.add({
      targets: sprite,
      alpha: 0,
      angle: sprite.flipX ? -90 : 90,
      duration: plan.durationMs,
      ease: 'Quad.easeIn',
    });
  } else if (cause === 'gameover') {
    scene.tweens.add({
      targets: sprite,
      angle: sprite.flipX ? -100 : 100,
      scaleY: 0.3,
      alpha: 0,
      delay: 140,
      duration: plan.durationMs - 140,
      ease: 'Quad.easeIn',
    });
  } else {
    scene.tweens.add({
      targets: sprite,
      alpha: 0,
      delay: plan.durationMs - 220,
      duration: 220,
      ease: 'Quad.easeIn',
    });
  }
  return plan;
}

