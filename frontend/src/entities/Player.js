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
    this.alive = playerState.alive;
    this.trailPts = [];
    this.trailDirty = false;
    this.lastTrailDrawX = -9999;
    this.lastTrailDrawY = -9999;
    this.hasActiveAura = false;
    this.blinkTimer = 1.5 + Math.random() * 2.5;
    this.isBlinking = false;

    this.trailGfx = scene.add.graphics().setDepth(4);
    this.auraGfx = scene.add.graphics().setDepth(7);

    this.container = scene.add.container(this.x, this.y).setDepth(8);
    this.glowCircle = scene.add.circle(0, 0, 26, this.colorInt, 0.34);
    this.bodyDisc = scene.add.circle(0, 0, 16, this.colorInt, 1);
    this.bodyDisc.setStrokeStyle(3, 0xffffff, 0.95);

    // Directional face group rotates cleanly toward movement angle
    this.faceGroup = scene.add.container(0, 0);
    this.leftEye = scene.add.circle(6, -5.5, 4.2, 0xffffff, 1);
    this.rightEye = scene.add.circle(6, 5.5, 4.2, 0xffffff, 1);
    this.leftPupil = scene.add.circle(7.6, -5.5, 2.1, 0x0f172a, 1);
    this.rightPupil = scene.add.circle(7.6, 5.5, 2.1, 0x0f172a, 1);
    this.faceGroup.add([this.leftEye, this.rightEye, this.leftPupil, this.rightPupil]);

    this.label = scene.add
      .text(0, -32, playerState.name, {
        fontFamily: 'Inter, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#f8fafc',
        stroke: '#060913',
        strokeThickness: 5
      })
      .setOrigin(0.5);

    this.container.add([this.glowCircle, this.bodyDisc, this.faceGroup, this.label]);
  }

  syncFromState(playerState, nowServerApprox, localHasRadar) {
    this.targetX = playerState.x;
    this.targetY = playerState.y;
    this.targetAngle = playerState.angle;
    this.alive = playerState.alive;
    this.container.setVisible(playerState.alive);

    const prevLen = this.trailPts.length;
    this.trailPts.length = 0;
    if (playerState.alive && playerState.trail && playerState.trail.length > 0) {
      for (let i = 0; i < playerState.trail.length; i++) {
        const tp = playerState.trail[i];
        if (tp) this.trailPts.push({ x: tp.x, y: tp.y });
      }
    }
    if (this.trailPts.length !== prevLen || !playerState.alive) {
      this.trailDirty = true;
    }

    // Power-up visual rings (only clear/redraw when active to save GPU calls)
    const needsAura =
      playerState.alive &&
      (playerState.shieldUntil > nowServerApprox ||
        playerState.speedUntil > nowServerApprox ||
        playerState.doubleUntil > nowServerApprox ||
        (!this.isLocal && localHasRadar));

    if (needsAura || this.hasActiveAura) {
      this.auraGfx.clear();
      this.hasActiveAura = needsAura;
      if (needsAura) {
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
  }

  updateInterpolation(dt) {
    const dist = Math.hypot(this.targetX - this.x, this.targetY - this.y);
    if (dist > 140) {
      this.x = this.targetX;
      this.y = this.targetY;
    } else {
      // Frame-rate independent 120Hz exponential interpolation
      const alpha = 1 - Math.exp(-18 * dt);
      this.x += (this.targetX - this.x) * alpha;
      this.y += (this.targetY - this.y) * alpha;
    }

    let diff = this.targetAngle - this.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.angle += diff * (1 - Math.exp(-18 * dt));

    // Periodic animated eye blink
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.isBlinking = !this.isBlinking;
      this.blinkTimer = this.isBlinking ? 0.12 : 2.2 + Math.random() * 2.5;
      const sy = this.isBlinking ? 0.15 : 1;
      this.leftEye.setScale(1, sy);
      this.rightEye.setScale(1, sy);
      this.leftPupil.setScale(1, sy);
      this.rightPupil.setScale(1, sy);
    }

    this.container.setPosition(this.x, this.y);
    this.faceGroup.setRotation(this.angle);

    this.drawSmoothTrail();
  }

  drawSmoothTrail() {
    if (!this.alive || this.trailPts.length === 0) {
      if (this.trailDirty) {
        this.trailGfx.clear();
        this.trailDirty = false;
      }
      return;
    }
    if (!this.trailDirty && Math.abs(this.x - this.lastTrailDrawX) < 0.35 && Math.abs(this.y - this.lastTrailDrawY) < 0.35) {
      return;
    }
    this.trailDirty = false;
    this.lastTrailDrawX = this.x;
    this.lastTrailDrawY = this.y;

    this.trailGfx.clear();
    const pts = this.trailPts;
    const totalSegs = pts.length; // pts[0..n-1] -> (this.x, this.y)

    const rBase = (this.colorInt >> 16) & 0xff;
    const gBase = (this.colorInt >> 8) & 0xff;
    const bBase = this.colorInt & 0xff;

    // Helper: blend toward light pastel near tail start (t=0) and full rich color near face (t=1)
    const segColorAt = t => {
      const mix = 0.42 + 0.58 * t;
      const r = Math.round(255 * (1 - mix) + rBase * mix);
      const g = Math.round(255 * (1 - mix) + gBase * mix);
      const b = Math.round(255 * (1 - mix) + bBase * mix);
      return (r << 16) | (g << 8) | b;
    };

    for (let i = 0; i < totalSegs; i++) {
      const ax = pts[i].x;
      const ay = pts[i].y;
      const bx = i === totalSegs - 1 ? this.x : pts[i + 1].x;
      const by = i === totalSegs - 1 ? this.y : pts[i + 1].y;
      const t = (i + 1) / totalSegs;

      const col = segColorAt(t);
      const coreAlpha = 0.38 + 0.57 * t;
      const glowAlpha = 0.1 + 0.22 * t;
      const coreWidth = 7.5 + 4 * t;
      const glowWidth = 14 + 7 * t;

      this.trailGfx.lineStyle(glowWidth, this.colorInt, glowAlpha);
      this.trailGfx.lineBetween(ax, ay, bx, by);

      this.trailGfx.lineStyle(coreWidth, col, coreAlpha);
      this.trailGfx.lineBetween(ax, ay, bx, by);

      this.trailGfx.fillStyle(col, coreAlpha);
      this.trailGfx.fillCircle(bx, by, coreWidth * 0.5);
    }

    // Soft cap at the very start of the tail
    const startCol = segColorAt(0);
    this.trailGfx.fillStyle(startCol, 0.38);
    this.trailGfx.fillCircle(pts[0].x, pts[0].y, 3.75);
  }

  destroy() {
    this.trailGfx.destroy();
    this.auraGfx.destroy();
    this.container.destroy();
  }
}
