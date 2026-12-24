import Phaser from 'phaser';
import { BootScene } from '../scenes/BootScene.js';
import { GameScene } from '../scenes/GameScene.js';
import { LobbyScene } from '../scenes/LobbyScene.js';
import { MenuScene } from '../scenes/MenuScene.js';
import { ResultScene } from '../scenes/ResultScene.js';

export function createPhaserGame(parentId = 'phaser-root') {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const isLight = (localStorage.getItem('tt_theme') || 'light') === 'light';

  return new Phaser.Game({
    type: Phaser.AUTO,
    parent: parentId,
    backgroundColor: isLight ? '#eef3fa' : '#060913',
    fps: {
      target: 120,
      smoothStep: true
    },
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: window.innerWidth,
      height: window.innerHeight,
      zoom: 1
    },
    render: {
      antialias: true,
      pixelArt: false,
      powerPreference: 'default',
      roundPixels: false,
      batchSize: 2048
    },
    resolution: dpr,
    scene: [BootScene, MenuScene, LobbyScene, GameScene, ResultScene]
  });
}
