import Phaser from 'phaser';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload() {
    this.load.image('arena-bg-1', './bg.avif');
    this.load.image('arena-bg-2', './bg2.jpg');
    this.load.image('arena-bg-3', './bg3.jpg');
  }

  create() {
    // Generate crisp glowing spark texture for particle bursts without external image assets
    const gfx = this.make.graphics({ x: 0, y: 0, add: false });
    gfx.fillStyle(0xffffff, 1);
    gfx.fillCircle(8, 8, 8);
    gfx.generateTexture('spark', 16, 16);
    gfx.destroy();

    this.scene.start('MenuScene');
  }
}
