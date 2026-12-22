const SNAKE_SKINS = [
  { palette: [0x00d4ff, 0x6366f1, 0x38bdf8, 0xe0f2fe], accent: 0x6366f1, pattern: 'rings' },
  { palette: [0xa855f7, 0xec4899, 0xfacc15, 0xf5d0fe], accent: 0xec4899, pattern: 'chevrons' },
  { palette: [0x22c55e, 0xa3e635, 0x06b6d4, 0xdcfce7], accent: 0xa3e635, pattern: 'diamonds' },
  { palette: [0xf59e0b, 0xef4444, 0xfde047, 0xfef3c7], accent: 0xef4444, pattern: 'tiger' },
  { palette: [0xf43f5e, 0xf59e0b, 0x22c55e, 0x00d4ff, 0xa855f7], accent: 0x22c55e, pattern: 'prism' }
];

export class PlayerEntity {
  constructor(scene, playerState, isLocal) {
    this.scene = scene;
    this.sessionId = playerState.sessionId;
    this.playerIndex = playerState.playerIndex || 1;
    this.skin = SNAKE_SKINS[(this.playerIndex - 1) % SNAKE_SKINS.length];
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
    this.headPrint = scene.add.circle(-4, 0, 9.5, this.skin.accent, 0.72);
    this.headScale = scene.add.circle(-8, 0, 5.5, 0xffffff, 0.35);
    this.leftEye = scene.add.circle(6, -5.5, 4.2, 0xffffff, 1);
    this.rightEye = scene.add.circle(6, 5.5, 4.2, 0xffffff, 1);
    this.leftPupil = scene.add.circle(7.6, -5.5, 2.1, 0x0f172a, 1);
    this.rightPupil = scene.add.circle(7.6, 5.5, 2.1, 0x0f172a, 1);
    this.faceGroup.add([this.headPrint, this.headScale, this.leftEye, this.rightEye, this.leftPupil, this.rightPupil]);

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

    // Helper: blend multicolor snake skin segment toward light pastel near tail start (t=0) and vivid near head (t=1)
    const palette = this.skin.palette;
    const segColorAt = (segIdx, t) => {
      const baseHex = palette[Math.floor(segIdx / 2) % palette.length];
      const rb = (baseHex >> 16) & 0xff;
      const gb = (baseHex >> 8) & 0xff;
      const bb = baseHex & 0xff;
      const mix = 0.45 + 0.55 * t;
      const r = Math.round(255 * (1 - mix) + rb * mix);
      const g = Math.round(255 * (1 - mix) + gb * mix);
      const b = Math.round(255 * (1 - mix) + bb * mix);
      return (r << 16) | (g << 8) | b;
    };

    for (let i = 0; i < totalSegs; i++) {
      const ax = pts[i].x;
      const ay = pts[i].y;
      const bx = i === totalSegs - 1 ? this.x : pts[i + 1].x;
      const by = i === totalSegs - 1 ? this.y : pts[i + 1].y;
      const t = (i + 1) / totalSegs;

      const col = segColorAt(i, t);
      const coreAlpha = 0.42 + 0.55 * t;
      const glowAlpha = 0.12 + 0.24 * t;
      const coreWidth = 8.5 + 4.5 * t;
      const glowWidth = 16 + 8 * t;

      this.trailGfx.lineStyle(glowWidth, palette[i % palette.length], glowAlpha);
      this.trailGfx.lineBetween(ax, ay, bx, by);

      this.trailGfx.lineStyle(coreWidth, col, coreAlpha);
      this.trailGfx.lineBetween(ax, ay, bx, by);

      // Unique printed snake scale / multicolor pattern per player
      if (i % 2 === 0) {
        const mx = (ax + bx) * 0.5;
        const my = (ay + by) * 0.5;
        const ang = Math.atan2(by - ay, bx - ax);
        const px = -Math.sin(ang);
        const py = Math.cos(ang);
        const skinAlpha = 0.5 + 0.45 * t;
        const pat = this.skin.pattern;

        if (pat === 'rings') {
          this.trailGfx.fillStyle(0xffffff, skinAlpha * 0.9);
          this.trailGfx.fillCircle(mx, my, 2.8);
          this.trailGfx.lineStyle(1.8, this.skin.accent, skinAlpha);
          this.trailGfx.strokeCircle(mx, my, 5.2);
        } else if (pat === 'chevrons') {
          this.trailGfx.lineStyle(2.6, 0xfacc15, skinAlpha);
          this.trailGfx.lineBetween(mx - px * 5, my - py * 5, mx + Math.cos(ang) * 3, my + Math.sin(ang) * 3);
          this.trailGfx.lineBetween(mx + px * 5, my + py * 5, mx + Math.cos(ang) * 3, my + Math.sin(ang) * 3);
        } else if (pat === 'diamonds') {
          this.trailGfx.fillStyle(0xffffff, skinAlpha * 0.85);
          this.trailGfx.fillTriangle(mx, my - 4.2, mx + 3.6, my, mx - 3.6, my);
          this.trailGfx.fillTriangle(mx, my + 4.2, mx + 3.6, my, mx - 3.6, my);
        } else if (pat === 'tiger') {
          this.trailGfx.lineStyle(3.0, 0x0f172a, skinAlpha * 0.65);
          this.trailGfx.lineBetween(mx - px * 5.2, my - py * 5.2, mx + px * 5.2, my + py * 5.2);
          this.trailGfx.fillStyle(0xfde047, skinAlpha);
          this.trailGfx.fillCircle(mx, my, 2.0);
        } else {
          // Prism rainbow snake scales + star sparks
          const sparkCol = palette[(i + 2) % palette.length];
          this.trailGfx.lineStyle(2.2, 0xffffff, skinAlpha);
          this.trailGfx.lineBetween(mx - 3.8, my - 3.8, mx + 3.8, my + 3.8);
          this.trailGfx.lineBetween(mx - 3.8, my + 3.8, mx + 3.8, my - 3.8);
          this.trailGfx.fillStyle(sparkCol, skinAlpha);
          this.trailGfx.fillCircle(mx, my, 2.2);
        }
      }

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
