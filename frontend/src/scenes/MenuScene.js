import Phaser from 'phaser';

export class MenuScene extends Phaser.Scene {
  constructor() {
    super('MenuScene');
    this.runners = [];
    this.orbs = [];
  }

  create() {
    const { width, height } = this.scale;
    if (this.textures.exists('arena-bg')) {
      this.bgImg = this.add.image(width * 0.5, height * 0.5, 'arena-bg').setAlpha(0.35);
      const s = Math.max(width / this.bgImg.width, height / this.bgImg.height);
      this.bgImg.setScale(s);
    }
    this.orbGfx = this.add.graphics();
    this.trailGfx = this.add.graphics();

    this.orbs = [
      { x: width * 0.22, y: height * 0.24, r: 190, color: 0x00d4ff, alpha: 0.07 },
      { x: width * 0.78, y: height * 0.75, r: 220, color: 0xa855f7, alpha: 0.08 }
    ];

    this.runners = [
      { x: width * 0.2, y: height * 0.3, vx: 130, vy: 65, color: 0x00d4ff, pts: [] },
      { x: width * 0.8, y: height * 0.7, vx: -120, vy: -80, color: 0xa855f7, pts: [] }
    ];

    this.drawOrbs();
    this.scale.on('resize', gameSize => {
      this.orbs[0].x = gameSize.width * 0.22;
      this.orbs[0].y = gameSize.height * 0.24;
      this.orbs[1].x = gameSize.width * 0.78;
      this.orbs[1].y = gameSize.height * 0.75;
      this.drawOrbs();
    });
  }

  drawOrbs() {
    this.orbGfx.clear();
    for (const o of this.orbs) {
      for (let step = 4; step >= 1; step--) {
        this.orbGfx.fillStyle(o.color, o.alpha * (0.35 / step) * 4);
        this.orbGfx.fillCircle(o.x, o.y, o.r * (step / 4));
      }
    }
  }

  update(_time, delta) {
    const dt = Math.min(0.05, delta / 1000);
    const { width, height } = this.scale;

    this.trailGfx.clear();
    for (const r of this.runners) {
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      if (r.x < 24 || r.x > width - 24) r.vx *= -1;
      if (r.y < 24 || r.y > height - 24) r.vy *= -1;
      r.x = Math.max(24, Math.min(width - 24, r.x));
      r.y = Math.max(24, Math.min(height - 24, r.y));

      r.pts.push({ x: r.x, y: r.y });
      if (r.pts.length > 48) r.pts.shift();

      if (r.pts.length >= 2) {
        this.trailGfx.lineStyle(8, r.color, 0.14);
        this.trailGfx.beginPath();
        this.trailGfx.moveTo(r.pts[0].x, r.pts[0].y);
        for (let i = 1; i < r.pts.length; i++) {
          this.trailGfx.lineTo(r.pts[i].x, r.pts[i].y);
        }
        this.trailGfx.strokePath();

        this.trailGfx.lineStyle(3, r.color, 0.55);
        this.trailGfx.beginPath();
        this.trailGfx.moveTo(r.pts[0].x, r.pts[0].y);
        for (let i = 1; i < r.pts.length; i++) {
          this.trailGfx.lineTo(r.pts[i].x, r.pts[i].y);
        }
        this.trailGfx.strokePath();
      }
      this.trailGfx.fillStyle(r.color, 0.95);
      this.trailGfx.fillCircle(r.x, r.y, 6);
    }
  }
}
