import { CELL_SIZE } from './Territory.js';

export class PlayerEntity {
  constructor(scene, playerState, isLocal) {
    this.scene = scene;
    this.sessionId = playerState.sessionId;
    this.isLocal = isLocal;
    this.colorHex = playerState.color || '#00d4ff';
    this.colorInt = parseInt(this.colorHex.replace('#', ''), 16);

    this.x = playerState.x;
    this.y = playerState.y;
    this.targetX = playerState.x;
    this.targetY = playerState.y;
    this.angle = playerState.angle || 0;
    this.targetAngle = this.angle;

    this.trailGfx = scene.add.graphics().setDepth(4);
    this.auraGfx = scene.add.graphics().setDepth(7);

    this.container = scene.add.container(this.x, this.y).setDepth(8);
    this.glowCircle = scene.add.circle(0, 0, 20, this.colorInt, 0.28);
    this.bodyDisc = scene.add.circle(0, 0, 12, this.colorInt, 1);
    this.bodyDisc.setStrokeStyle(2.5, 0xffffff, 0.9);
    this.nose = scene.add.triangle(10, 0, 0, -5, 10, 0, 0, 5, 0xffffff, 0.95);
    this.label = scene.add
      .text(0, -24, playerState.name, {
        fontFamily: 'Inter, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#f8fafc',
        stroke: '#060913',
        strokeThickness: 4
      })
      .setOrigin(0.5);

    this.container.add([this.glowCircle, this.bodyDisc, this.nose, this.label]);
  }

  syncFromState(playerState, nowServerApprox, localHasRadar) {
    this.targetX = playerState.x;
    this.targetY = playerState.y;
    this.targetAngle = playerState.angle;
    this.container.setVisible(playerState.alive);

    // Draw trail
    this.trailGfx.clear();
    if (playerState.alive && playerState.trail && playerState.trail.length > 0) {
      const pts = [];
      for (let i = 0; i < playerState.trail.length; i++) {
        const tp = playerState.trail[i];
        pts.push({
          x: tp.gx * CELL_SIZE + CELL_SIZE * 0.5,
          y: tp.gy * CELL_SIZE + CELL_SIZE * 0.5
        });
      }
      pts.push({ x: this.x, y: this.y });

      // Outer neon glow
      this.trailGfx.lineStyle(16, this.colorInt, 0.28);
      this.trailGfx.beginPath();
      this.trailGfx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) this.trailGfx.lineTo(pts[i].x, pts[i].y);
      this.trailGfx.strokePath();

      // Inner bright core
      this.trailGfx.lineStyle(8, this.colorInt, 0.85);
      this.trailGfx.beginPath();
      this.trailGfx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) this.trailGfx.lineTo(pts[i].x, pts[i].y);
      this.trailGfx.strokePath();
    }

    // Power-up visual rings
    this.auraGfx.clear();
    if (playerState.alive) {
      if (playerState.shieldUntil > nowServerApprox) {
        this.auraGfx.lineStyle(3, 0x38bdf8, 0.95);
        this.auraGfx.strokeCircle(this.x, this.y, 24);
      }
      if (playerState.speedUntil > nowServerApprox) {
        this.auraGfx.lineStyle(2.5, 0xfacc15, 0.85);
        this.auraGfx.strokeCircle(this.x, this.y, 29);
      }
      if (playerState.doubleUntil > nowServerApprox) {
        this.auraGfx.lineStyle(2.5, 0x22c55e, 0.85);
        this.auraGfx.strokeCircle(this.x, this.y, 34);
      }
      if (!this.isLocal && localHasRadar) {
        const pulse = 36 + ((performance.now() * 0.08) % 28);
        this.auraGfx.lineStyle(3, 0xf43f5e, 0.75);
        this.auraGfx.strokeCircle(this.x, this.y, pulse);
      }
    }
  }

  updateInterpolation(dt) {
    const dist = Math.hypot(this.targetX - this.x, this.targetY - this.y);
    if (dist > 140) {
      this.x = this.targetX;
      this.y = this.targetY;
    } else {
      const alpha = Math.min(1, dt * 16);
      this.x += (this.targetX - this.x) * alpha;
      this.y += (this.targetY - this.y) * alpha;
    }

    let diff = this.targetAngle - this.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.angle += diff * Math.min(1, dt * 16);

    this.container.setPosition(this.x, this.y);
    this.bodyDisc.setRotation(this.angle);
    this.nose.setPosition(Math.cos(this.angle) * 12, Math.sin(this.angle) * 12);
    this.nose.setRotation(this.angle);
  }

  destroy() {
    this.trailGfx.destroy();
    this.auraGfx.destroy();
    this.container.destroy();
  }
}
