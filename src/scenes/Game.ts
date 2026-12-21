import Phaser from 'phaser';
import { exposeDebug } from '../debug';

/**
 * Stub sementara (Ruling 5): scene Game diisi penuh di Task 9
 * (tilemap, pemain, kamera). Untuk sekarang hanya menyimpan level yang dipilih.
 */
export class Game extends Phaser.Scene {
  private level = 1;

  constructor() {
    super('Game');
  }

  init(data: { level?: number }): void {
    this.level = typeof data?.level === 'number' ? data.level : 1;
  }

  create(): void {
    exposeDebug(() => ({ sceneKey: 'Game', level: this.level }));
  }
}
