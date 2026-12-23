import type Phaser from 'phaser';
import type { RunState } from './run';
import { applyLuckyReward, pickLuckyReward, type LuckyResult } from './luckyReward';

const BUMP_PX = 5;
const BUMP_MS = 80;

/**
 * Lucky box: kotak emas solid yang disundul dari bawah (kepala menumbuk sisi
 * bawahnya saat melompat). Sekali pakai — setelah memberi hadiah frame berubah
 * jadi 'used' dan kotak tetap solid sebagai pijakan.
 *
 * Visual tinggal di sini; keputusan hadiah murni di `luckyBox.ts`.
 */
export class LuckyBox {
  used = false;

  constructor(
    private readonly scene: Phaser.Scene,
    readonly sprite: Phaser.Physics.Arcade.Sprite,
  ) {
    (sprite.body as Phaser.Physics.Arcade.Body).moves = false;
    sprite.play('luckybox_idle');
  }

  /** Sundulan dari bawah. Mengembalikan null kalau kotak sudah bekas. */
  bump(rand: () => number, run: RunState, energy: number): LuckyResult | null {
    if (this.used) return null;
    this.used = true;
    const res = applyLuckyReward(pickLuckyReward(rand), run, energy);
    this.playBump();
    return res;
  }

  private playBump(): void {
    this.sprite.anims.stop();
    const y0 = this.sprite.y;
    this.scene.tweens.add({
      targets: this.sprite,
      y: y0 - BUMP_PX,
      duration: BUMP_MS,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => {
        if (!this.sprite.active) return;
        this.sprite.setY(y0);
        this.sprite.setFrame('used');
      },
    });
  }
}
