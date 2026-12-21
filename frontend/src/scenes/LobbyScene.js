import Phaser from 'phaser';

export class LobbyScene extends Phaser.Scene {
  constructor() {
    super('LobbyScene');
  }

  create() {
    const { width, height } = this.scale;
    if (this.textures.exists('arena-bg')) {
      this.bgImg = this.add.image(width * 0.5, height * 0.5, 'arena-bg').setAlpha(0.32);
      const s = Math.max(width / this.bgImg.width, height / this.bgImg.height);
      this.bgImg.setScale(s);
    }
    this.bgGfx = this.add.graphics();
    this.drawBackdrop(width, height);
    this.scale.on('resize', size => this.drawBackdrop(size.width, size.height));
  }

  drawBackdrop(w, h) {
    this.bgGfx.clear();
    const glows = [
      { x: w * 0.2, y: h * 0.25, r: 210, c: 0x00d4ff },
      { x: w * 0.8, y: h * 0.75, r: 230, c: 0xa855f7 }
    ];
    for (const g of glows) {
      for (let s = 4; s >= 1; s--) {
        this.bgGfx.fillStyle(g.c, 0.035 * (5 - s));
        this.bgGfx.fillCircle(g.x, g.y, g.r * (s / 4));
      }
    }
  }
}
