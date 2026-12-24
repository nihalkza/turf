import Phaser from 'phaser';

const SNAKE_SKINS = [
  { palette: [0x00d4ff, 0x6366f1, 0x38bdf8, 0xe0f2fe], accent: '#6366f1', pattern: 'rings' },
  { palette: [0xa855f7, 0xec4899, 0xfacc15, 0xf5d0fe], accent: '#ec4899', pattern: 'chevrons' },
  { palette: [0x22c55e, 0xa3e635, 0x06b6d4, 0xdcfce7], accent: '#a3e635', pattern: 'diamonds' },
  { palette: [0xf59e0b, 0xef4444, 0xfde047, 0xfef3c7], accent: '#ef4444', pattern: 'tiger' },
  { palette: [0xf43f5e, 0xf59e0b, 0x22c55e, 0x00d4ff, 0xa855f7], accent: '#22c55e', pattern: 'prism' }
];

const POWER_META = {
  SPEED: { label: '⚡ SPEED', color: 0xfacc15, duration: 5000 },
  SHIELD: { label: '🛡️ SHIELD', color: 0x38bdf8, duration: 5000 },
  TELEPORT: { label: '🌀 TELEPORT', color: 0xc084fc, duration: 1800 },
  DOUBLE_CAPTURE: { label: '2X DOUBLE', color: 0x22c55e, duration: 8000 },
  RADAR: { label: '📡 RADAR', color: 0xf43f5e, duration: 6000 },
  ZOOM_OUT: { label: '🔭 ZOOM OUT', color: 0x0ea5e9, duration: 8000 },
  AREA_BLAST: { label: '💥 6x6 BLAST', color: 0xf97316, duration: 1020 },
  MAGNET: { label: '🧲 MAGNET', color: 0xf43f5e, duration: 8000 },
  GHOST: { label: '👻 GHOST', color: 0xe2e8f0, duration: 5000 },
  ICE_FREEZE: { label: '❄️ FROZEN', color: 0x38bdf8, duration: 3000 }
};

function intToHex(c) {
  return `#${c.toString(16).padStart(6, '0')}`;
}

export class PlayerEntity {
  constructor(scene, playerState, isLocal) {
    this.scene = scene;
    this.sessionId = playerState.sessionId;
    this.playerIndex = playerState.playerIndex || 1;
    this.playerName = playerState.name || 'Player';
    this.skin =
      playerState.team === 1
        ? SNAKE_SKINS[0]
        : playerState.team === 2
          ? { palette: [0xf43f5e, 0xfb7185, 0xfda4af, 0xffe4e6], accent: '#fb7185', pattern: 'rings' }
          : SNAKE_SKINS[(this.playerIndex - 1) % SNAKE_SKINS.length];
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
    this.bodyHistory = [{ x: this.x, y: this.y }];
    this.trailDirty = false;
    this.lastTrailDrawX = -9999;
    this.lastTrailDrawY = -9999;
    this.hasActiveAura = false;
    this.activePowerRings = [];
    this.radarTracked = false;
    this.teleportBadgeUntil = 0;
    this.showingPowerLabel = '';
    this.blinkTimer = 1.5 + Math.random() * 2.5;
    this.isBlinking = false;
    this.tongueTimer = 0.8 + Math.random() * 1.4;
    this.tongueOut = 0;

    this.trailBloomGfx = scene.add.graphics().setDepth(3).setBlendMode(Phaser.BlendModes.ADD);
    this.trailGfx = scene.add.graphics().setDepth(4);
    this.auraGfx = scene.add.graphics().setDepth(7);

    this.container = scene.add.container(this.x, this.y).setDepth(8);

    this.faceGroup = scene.add.container(0, 0);
    this.tongueGfx = scene.add.graphics();
    this.headTexKey = `snake-head-${this.sessionId}-${this.playerIndex}`;
    this.ensureHeadTexture();
    this.headSprite = scene.add.image(2, 0, this.headTexKey).setDisplaySize(44, 38);

    // Expressive glowing cyber eyes
    this.leftEye = scene.add.ellipse(6, -7.2, 7.2, 4.8, 0xffffff, 1);
    this.rightEye = scene.add.ellipse(6, 7.2, 7.2, 4.8, 0xffffff, 1);
    this.leftPupil = scene.add.ellipse(7.8, -7.2, 3.4, 2.5, 0x060913, 1);
    this.rightPupil = scene.add.ellipse(7.8, 7.2, 3.4, 2.5, 0x060913, 1);

    this.faceGroup.add([this.tongueGfx, this.headSprite, this.leftEye, this.rightEye, this.leftPupil, this.rightPupil]);

    const isLight = (localStorage.getItem('tt_theme') || 'light') === 'light';
    this.label = scene.add
      .text(0, -34, playerState.name, {
        fontFamily: 'Inter, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: isLight ? '#0f172a' : '#f8fafc',
        stroke: isLight ? '#ffffff' : '#060913',
        strokeThickness: 5
      })
      .setOrigin(0.5);

    this.crownLabel = scene.add
      .text(0, -56, '👑', { fontSize: '20px' })
      .setOrigin(0.5)
      .setVisible(false);

    this.container.add([this.faceGroup, this.label, this.crownLabel]);
  }

  showPowerBadge(kind) {
    if (kind === 'TELEPORT') {
      this.teleportBadgeUntil = performance.now() + 2000;
    }
  }

  /**
   * Generates a smooth, 3D-shaded organic snake head texture using bezier curves & radial gradients.
   */
  ensureHeadTexture() {
    if (this.scene.textures.exists(this.headTexKey)) return;
    const w = 112;
    const h = 96;
    const canvasTex = this.scene.textures.createCanvas(this.headTexKey, w, h);
    const ctx = canvasTex.getContext();
    ctx.clearRect(0, 0, w, h);

    const cx = w * 0.48;
    const cy = h * 0.5;

    // Smooth organic rounded cobra/viper head silhouette (zero sharp corners)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx + 46, cy);
    ctx.bezierCurveTo(cx + 46, cy - 16, cx + 24, cy - 26, cx + 6, cy - 30);
    ctx.bezierCurveTo(cx - 14, cy - 35, cx - 34, cy - 28, cx - 38, cy - 14);
    ctx.bezierCurveTo(cx - 42, cy - 5, cx - 42, cy + 5, cx - 38, cy + 14);
    ctx.bezierCurveTo(cx - 34, cy + 28, cx - 14, cy + 35, cx + 6, cy + 30);
    ctx.bezierCurveTo(cx + 24, cy + 26, cx + 46, cy + 16, cx + 46, cy);
    ctx.closePath();

    // 3D spherical radial gradient shading
    const grad = ctx.createRadialGradient(cx + 10, cy - 10, 4, cx, cy, 48);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.24, this.colorHex);
    grad.addColorStop(0.78, intToHex(this.skin.palette[1] || this.colorInt));
    grad.addColorStop(1, '#070b18');
    ctx.fillStyle = grad;
    ctx.fill();

    // Crisp rim & glossy specular highlight (visible on both light & dark arenas)
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.stroke();

    // Organic central head scale / cyber crest
    const crestGrad = ctx.createLinearGradient(cx - 24, cy, cx + 30, cy);
    crestGrad.addColorStop(0, this.skin.accent);
    crestGrad.addColorStop(1, 'rgba(255, 255, 255, 0.85)');
    ctx.fillStyle = crestGrad;
    ctx.beginPath();
    ctx.ellipse(cx - 2, cy, 20, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle glossy snout shine & nostrils
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.ellipse(cx + 24, cy - 5, 11, 4, -0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#060913';
    ctx.beginPath();
    ctx.arc(cx + 35, cy - 6, 2.2, 0, Math.PI * 2);
    ctx.arc(cx + 35, cy + 6, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    canvasTex.refresh();
  }

  syncFromState(playerState, nowServerApprox, localHasRadar, isLeader = false) {
    this.targetX = playerState.x;
    this.targetY = playerState.y;
    this.targetAngle = playerState.angle;
    this.alive = playerState.alive;
    this.container.setVisible(playerState.alive);
    this.crownLabel?.setVisible(!!(playerState.alive && isLeader));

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

    this.radarTracked = !!(playerState.alive && !this.isLocal && localHasRadar);
    this.activePowerRings = [];
    if (playerState.alive) {
      if (playerState.shieldUntil > nowServerApprox) {
        this.activePowerRings.push({ label: POWER_META.SHIELD.label, until: playerState.shieldUntil, duration: POWER_META.SHIELD.duration, color: POWER_META.SHIELD.color });
      }
      if (playerState.speedUntil > nowServerApprox) {
        this.activePowerRings.push({ label: POWER_META.SPEED.label, until: playerState.speedUntil, duration: POWER_META.SPEED.duration, color: POWER_META.SPEED.color });
      }
      if (playerState.doubleUntil > nowServerApprox) {
        this.activePowerRings.push({ label: POWER_META.DOUBLE_CAPTURE.label, until: playerState.doubleUntil, duration: POWER_META.DOUBLE_CAPTURE.duration, color: POWER_META.DOUBLE_CAPTURE.color });
      }
      if (playerState.radarUntil > nowServerApprox) {
        this.activePowerRings.push({ label: POWER_META.RADAR.label, until: playerState.radarUntil, duration: POWER_META.RADAR.duration, color: POWER_META.RADAR.color });
      }
      if (playerState.zoomOutUntil > nowServerApprox) {
        this.activePowerRings.push({ label: POWER_META.ZOOM_OUT.label, until: playerState.zoomOutUntil, duration: POWER_META.ZOOM_OUT.duration, color: POWER_META.ZOOM_OUT.color });
      }
      if (playerState.freezeUntil > nowServerApprox) {
        this.activePowerRings.push({ label: POWER_META.AREA_BLAST.label, until: playerState.freezeUntil, duration: POWER_META.AREA_BLAST.duration, color: POWER_META.AREA_BLAST.color });
      }
      if (playerState.magnetUntil > nowServerApprox) {
        this.activePowerRings.push({ label: POWER_META.MAGNET.label, until: playerState.magnetUntil, duration: POWER_META.MAGNET.duration, color: POWER_META.MAGNET.color });
      }
      if (playerState.ghostUntil > nowServerApprox) {
        this.activePowerRings.push({ label: POWER_META.GHOST.label, until: playerState.ghostUntil, duration: POWER_META.GHOST.duration, color: POWER_META.GHOST.color });
      }
      if (playerState.iceFreezeUntil > nowServerApprox) {
        this.activePowerRings.push({ label: POWER_META.ICE_FREEZE.label, until: playerState.iceFreezeUntil, duration: POWER_META.ICE_FREEZE.duration, color: POWER_META.ICE_FREEZE.color });
      }
    }
    this.isGhost = !!(playerState.alive && playerState.ghostUntil > nowServerApprox);
    this.isFrozen = !!(playerState.alive && playerState.iceFreezeUntil > nowServerApprox);
    this.container.setAlpha(this.isGhost ? 0.45 : 1);
    this.trailGfx.setAlpha(this.isGhost ? 0.45 : 1);
    this.trailBloomGfx.setAlpha(this.isGhost ? 0.4 : 1);
    if (this.isFrozen) {
      this.headSprite.setTint(0x7dd3fc);
    } else {
      this.headSprite.clearTint();
    }
  }

  updateInterpolation(dt) {
    const dist = Math.hypot(this.targetX - this.x, this.targetY - this.y);
    if (dist > 140) {
      this.x = this.targetX;
      this.y = this.targetY;
      this.bodyHistory = [{ x: this.x, y: this.y }];
    } else {
      const alpha = 1 - Math.exp(-18 * dt);
      this.x += (this.targetX - this.x) * alpha;
      this.y += (this.targetY - this.y) * alpha;
    }

    const neckX = this.x - Math.cos(this.angle) * 16;
    const neckY = this.y - Math.sin(this.angle) * 16;

    const lastBody = this.bodyHistory[this.bodyHistory.length - 1];
    if (!lastBody || Math.hypot(neckX - lastBody.x, neckY - lastBody.y) >= 5) {
      this.bodyHistory.push({ x: neckX, y: neckY });
      if (this.bodyHistory.length > 14) this.bodyHistory.shift();
      this.trailDirty = true;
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

    // Animated forked tongue flick
    this.tongueTimer -= dt;
    if (this.tongueTimer <= 0) {
      this.tongueOut = this.tongueOut > 0 ? 0 : 0.24;
      this.tongueTimer = this.tongueOut > 0 ? 0.24 : 1.1 + Math.random() * 1.6;
      this.tongueGfx.clear();
      if (this.tongueOut > 0) {
        this.tongueGfx.lineStyle(2.2, 0xf43f5e, 0.95);
        this.tongueGfx.lineBetween(18, 0, 29, 0);
        this.tongueGfx.lineBetween(29, 0, 34, -4);
        this.tongueGfx.lineBetween(29, 0, 34, 4);
      }
    }

    this.drawPowerLoaderAndLabel(performance.now());
    this.container.setPosition(this.x, this.y);
    this.faceGroup.setRotation(this.angle);

    this.drawCyberRibbonAndTrail();
  }

  /**
   * Renders shrinking circular loader arc(s) around the head & swaps name for active power icon until it ends.
   */
  drawPowerLoaderAndLabel(nowPerf) {
    const nowEpoch = Date.now();
    let activeLabel = '';
    const liveRings = [];

    for (const ring of this.activePowerRings) {
      const remaining = ring.until - nowEpoch;
      if (remaining > 0) {
        liveRings.push({ ...ring, remaining });
        if (!activeLabel) activeLabel = ring.label;
      }
    }

    if (!activeLabel && this.teleportBadgeUntil > nowPerf) {
      activeLabel = POWER_META.TELEPORT.label;
    }

    // Smoothly swap player name <-> power icon while active
    const isLight = (localStorage.getItem('tt_theme') || 'light') === 'light';
    const targetText = activeLabel || this.playerName;
    if (this.showingPowerLabel !== targetText) {
      this.showingPowerLabel = targetText;
      this.label.setText(targetText);
      this.label.setColor(activeLabel ? (isLight ? '#b45309' : '#facc15') : (isLight ? '#0f172a' : '#f8fafc'));
      this.label.setStroke(isLight ? '#ffffff' : '#060913', 5);
      this.label.setScale(activeLabel ? 1.08 : 1);
    }

    if (!this.alive || (liveRings.length === 0 && !this.radarTracked)) {
      if (this.hasActiveAura) {
        this.auraGfx.clear();
        this.hasActiveAura = false;
      }
      return;
    }

    this.auraGfx.clear();
    this.hasActiveAura = true;

    let ringRadius = 28;
    for (const ring of liveRings) {
      const frac = Math.max(0.01, Math.min(1, ring.remaining / ring.duration));
      // Smooth fade in last 400ms + gentle blink in final 1.8s
      const fadeAlpha = ring.remaining < 400 ? ring.remaining / 400 : 1;
      const blinkAlpha = ring.remaining <= 1800 ? (Math.sin(nowPerf * 0.02) > 0 ? 1.0 : 0.28) : 0.96;
      const alpha = blinkAlpha * fadeAlpha;

      // High-contrast track + crisp countdown arc for both Light and Dark mode
      this.auraGfx.lineStyle(7.5, isLight ? 0xffffff : 0x060913, alpha * (isLight ? 0.85 : 0.45));
      this.auraGfx.strokeCircle(this.x, this.y, ringRadius);

      this.auraGfx.lineStyle(5.5, isLight ? 0x0f172a : 0xffffff, alpha);
      this.auraGfx.beginPath();
      this.auraGfx.arc(this.x, this.y, ringRadius, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac, false);
      this.auraGfx.strokePath();

      ringRadius += 7.5;
    }

    if (this.radarTracked) {
      const pulse = 36 + ((nowPerf * 0.08) % 28);
      this.auraGfx.lineStyle(3, 0xf43f5e, 0.75);
      this.auraGfx.strokeCircle(this.x, this.y, pulse);
    }
  }

  /**
   * Renders Slither.io-style tightly overlapping 3D-shaded spheres + additive neon bloom.
   */
  drawCyberRibbonAndTrail() {
    if (!this.alive) {
      if (this.trailDirty) {
        this.trailBloomGfx.clear();
        this.trailGfx.clear();
        this.trailDirty = false;
      }
      return;
    }

    const activePts = this.trailPts.length > 0 ? this.trailPts : this.bodyHistory;
    if (activePts.length === 0) return;

    if (!this.trailDirty && Math.abs(this.x - this.lastTrailDrawX) < 0.35 && Math.abs(this.y - this.lastTrailDrawY) < 0.35) {
      return;
    }
    this.trailDirty = false;
    this.lastTrailDrawX = this.x;
    this.lastTrailDrawY = this.y;

    this.trailBloomGfx.clear();
    this.trailGfx.clear();

    const isExposedTrail = this.trailPts.length > 0;
    const palette = this.skin.palette;

    const neckX = this.x - Math.cos(this.angle) * 14;
    const neckY = this.y - Math.sin(this.angle) * 14;

    // Keep ALL trail points intact; only trim points right under the head at the very end
    const pts = [];
    for (let i = 0; i < activePts.length; i++) {
      const p = activePts[i];
      if (i >= activePts.length - 2) {
        const dx = p.x - this.x;
        const dy = p.y - this.y;
        if (dx * dx + dy * dy < 196) continue;
      }
      pts.push(p);
    }
    pts.push({ x: neckX, y: neckY });
    if (pts.length < 2) return;

    const totalSegs = pts.length - 1;
    const rb = (this.colorInt >> 16) & 0xff;
    const gb = (this.colorInt >> 8) & 0xff;
    const bb = this.colorInt & 0xff;

    for (let i = 0; i < totalSegs; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const t = (i + 1) / totalSegs;

      // Smooth static light-to-dark gradient of the player's own base color (zero index flicker/reload)
      const lightMix = 0.4 + 0.6 * t;
      const r = Math.round(255 * (1 - lightMix) + rb * lightMix);
      const g = Math.round(255 * (1 - lightMix) + gb * lightMix);
      const bl = Math.round(255 * (1 - lightMix) + bb * lightMix);
      const col = (r << 16) | (g << 8) | bl;

      const coreWidth = isExposedTrail ? 10 + 5 * t : 6 + 10 * t;
      const glowWidth = coreWidth + 10;
      const alpha = (isExposedTrail ? 0.62 : 0.35) + (isExposedTrail ? 0.36 : 0.6) * t;

      // Outer neon bloom
      this.trailBloomGfx.lineStyle(glowWidth, this.colorInt, 0.14 + 0.16 * t);
      this.trailBloomGfx.lineBetween(a.x, a.y, b.x, b.y);

      // Dark 3D rim + smooth solid gradient body + rounded joint
      this.trailGfx.lineStyle(coreWidth + 2.5, 0x060913, alpha * 0.7);
      this.trailGfx.lineBetween(a.x, a.y, b.x, b.y);

      this.trailGfx.lineStyle(coreWidth, col, alpha);
      this.trailGfx.lineBetween(a.x, a.y, b.x, b.y);
      this.trailGfx.fillStyle(col, alpha);
      this.trailGfx.fillCircle(b.x, b.y, coreWidth * 0.5);

      // Subtle glossy highlight along center
      this.trailGfx.lineStyle(Math.max(1.8, coreWidth * 0.25), 0xffffff, 0.25 + 0.3 * t);
      this.trailGfx.lineBetween(a.x, a.y, b.x, b.y);
    }
  }

  destroy() {
    this.trailBloomGfx.destroy();
    this.trailGfx.destroy();
    this.auraGfx.destroy();
    this.container.destroy();
  }
}
