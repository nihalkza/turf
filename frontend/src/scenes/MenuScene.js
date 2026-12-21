import Phaser from 'phaser';

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('MenuScene');
    this.runners = [];
  }

  create() {
    const { width, height } = this.scale;
    this.gridGfx = this.add.graphics();
    this.trailGfx = this.add.graphics();

    this.runners = [
      { x: width * 0.2, y: height * 0.3, vx: 130, vy: 65, color: 0x00d4ff, pts: [] },
      { x: width * 0.8, y: height * 0.7, vx: -120, vy: -80, color: 0xa855f7, pts: [] }
    ];

    this.drawGrid(width, height);
    this.scale.on('resize', gameSize => {
      this.drawGrid(gameSize.width, gameSize.height);
    });
  }

  drawGrid(w, h) {
    this.gridGfx.clear();
    this.gridGfx.lineStyle(1, 0x1e293b, 0.55);
    const step = 44;
    for (let x = 0; x <= w; x += step) {
      this.gridGfx.lineBetween(x, 0, x, h);
    }
    for (let y = 0; y <= h; y += step) {
      this.gridGfx.lineBetween(0, y, w, y);
    }
  }

  update(_time, delta) {
    const dt = Math.min(0.05, delta / 1000);
    const { width, height } = this.scale;

    this.trailGfx.clear();
    for (const r of this.runners) {
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      if (r.x < 20 || r.x > width - 20) r.vx *= -1;
      if (r.y < 20 || r.y > height - 20) r.vy *= -1;
      r.x = Math.max(20, Math.min(width - 20, r.x));
      r.y = Math.max(20, Math.min(height - 20, r.y));

      r.pts.push({ x: r.x, y: r.y });
      if (r.pts.length > 42) r.pts.shift();

      if (r.pts.length >= 2) {
        this.trailGfx.lineStyle(4, r.color, 0.35);
        this.trailGfx.beginPath();
        this.trailGfx.moveTo(r.pts[0].x, r.pts[0].y);
        for (let i = 1; i < r.pts.length; i++) {
          this.trailGfx.lineTo(r.pts[i].x, r.pts[i].y);
        }
        this.trailGfx.strokePath();
      }
      this.trailGfx.fillStyle(r.color, 0.9);
      this.trailGfx.fillCircle(r.x, r.y, 6);
    }
  }
}
