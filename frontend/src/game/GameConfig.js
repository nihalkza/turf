import Phaser from 'phaser';
import { BootScene } from '../scenes/BootScene.js';
import { GameScene } from '../scenes/GameScene.js';
import { LobbyScene } from '../scenes/LobbyScene.js';
import { MenuScene } from '../scenes/MenuScene.js';
import { ResultScene } from '../scenes/ResultScene.js';

export function createPhaserGame(parentId = 'phaser-root') {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent: parentId,
    backgroundColor: '#060913',
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: window.innerWidth,
      height: window.innerHeight
    },
    render: {
      antialias: true,
      pixelArt: false
    },
    scene: [BootScene, MenuScene, LobbyScene, GameScene, ResultScene]
  });
}
