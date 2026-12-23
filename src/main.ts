import Phaser from 'phaser';
import { VIEW } from './config';
import { PALETTE } from './palette';
import { Boot } from './scenes/Boot';
import { Preload } from './scenes/Preload';
import { Title } from './scenes/Title';
import { Game } from './scenes/Game';
import { HUD } from './scenes/HUD';
import { Pause } from './scenes/Pause';
import { GameOver } from './scenes/GameOver';
import { LevelClear } from './scenes/LevelClear';
import { Intro } from './scenes/Intro';
import { Settings } from './scenes/Settings';

export const GAME_CONFIG: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: PALETTE[0],
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: VIEW.w,
    height: VIEW.h,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
      // Satu langkah fisika per frame render (bukan 60 Hz tetap) supaya gerak
      // tetap mulus di layar 120/144 Hz dan saat delta frame tidak rata.
      fixedStep: false,
    },
  },
  input: { activePointers: 3 },
  scene: [Boot, Preload, Title, Settings, Intro, Game, HUD, Pause, GameOver, LevelClear],
};

export const game = new Phaser.Game(GAME_CONFIG);

export default game;
