import Phaser from 'phaser';

export class LobbyScene extends Phaser.Scene {
  constructor() {
    super('LobbyScene');
  }

  create() {
    const { width, height } = this.scale;
    this.bgGfx = this.add.graphics();
    this.drawBackdrop(width, height);
    this.scale.on('resize', size => this.drawBackdrop(size.width, size.height));
  }

  drawBackdrop(w, h) {
    this.bgGfx.clear();
    this.bgGfx.lineStyle(1, 0x00d4ff, 0.08);
    const step = 48;
    for (let x = 0; x <= w; x += step) this.bgGfx.lineBetween(x, 0, x, h);
    for (let y = 0; y <= h; y += step) this.bgGfx.lineBetween(0, y, w, y);
  }
}
