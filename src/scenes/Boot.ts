import Phaser from 'phaser';
import { PALETTE } from '../palette';

export class Boot extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    this.cameras.main.setBackgroundColor(PALETTE[0]);
    this.scene.start('Preload');
  }
}
