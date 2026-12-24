import Phaser from 'phaser';
import { PlayerEntity } from '../entities/Player.js';
import { PowerUpEntity } from '../entities/PowerUp.js';
import { Territory } from '../entities/Territory.js';
import { roomManager } from '../multiplayer/RoomManager.js';
import { CameraController } from '../systems/CameraController.js';
import { InputController } from '../systems/InputController.js';
import { soundManager } from '../systems/SoundManager.js';

export class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
    this.territory = null;
    this.cameraCtrl = null;
    this.inputCtrl = null;
    this.playerEntities = new Map();
    this.powerUpEntities = new Map();
    this.unsubs = [];
    this.lastNearEmojiAt = new Map();
    this.dramaticCam = null;
    this.snapEffects = [];
    this.localZoomOutUntil = 0;
    this.isFogMode = false;
    this.fogOverlay = null;
    this.localHasRadar = false;
  }

  create() {
    const isLight = (localStorage.getItem('tt_theme') || 'light') === 'light';
    this.cameras.main.setBackgroundColor(isLight ? '#eef3fa' : '#060913');
    const bgKeys = ['arena-bg-1', 'arena-bg-2', 'arena-bg-3'].filter(k => this.textures.exists(k));
    if (bgKeys.length > 0) {
      const chosenBg = bgKeys[Math.floor(Math.random() * bgKeys.length)];
      this.bgImage = this.add.image(1400, 1400, chosenBg).setDepth(0);
      const scale = Math.max(3000 / this.bgImage.width, 3000 / this.bgImage.height);
      this.bgImage.setScale(scale).setAlpha(isLight ? 0.72 : 0.75);
    }

    this.onThemeChange = e => {
      const light = (e?.detail || localStorage.getItem('tt_theme') || 'light') === 'light';
      this.cameras.main.setBackgroundColor(light ? '#eef3fa' : '#060913');
      if (this.bgImage) this.bgImage.setAlpha(light ? 0.72 : 0.75);
      if (this.territory) {
        const shape = this.territory.arenaShape;
        const params = this.territory.arenaParams;
        this.territory.arenaShapeKey = '';
        this.territory.setArenaShape(shape, params);
      }
    };
    window.addEventListener('tt-theme-change', this.onThemeChange);

    this.territory = new Territory(this);
    this.cameraCtrl = new CameraController(this, 2800);
    this.cameraCtrl.fitArena();

    this.inputCtrl = new InputController(
      this.game.canvas,
      (dx, dy) => roomManager.sendInput(dx, dy),
      () => roomManager.sendTeleport()
    );

    if (roomManager.latestTerritoryRle) {
      this.territory.applyRle(roomManager.latestTerritoryRle);
    } else {
      roomManager.room?.send('requestSync');
    }

    this.onResize = () => {
      this.cameraCtrl?.fitArena();
    };
    this.scale.on('resize', this.onResize);

    this.myKillCount = 0;
    this.unsubs.push(
      roomManager.on('territorySync', msg => {
        this.territory?.applyRle(msg.rle);
      }),
      roomManager.on('territoryDelta', msg => {
        this.territory?.applyDelta(msg.ownerIndex, msg.cells, msg.clearedCells);
        const myId = roomManager.room?.sessionId;
        const myPlayer = myId ? roomManager.room?.state?.players?.get(myId) : null;
        if (myPlayer && msg.ownerIndex === myPlayer.playerIndex && msg.cells?.length > 0) {
          soundManager.playCapture();
          if (msg.cells.length >= 6) {
            const pctGain = ((msg.cells.length / 14800) * 100).toFixed(1);
            const popTxt = msg.doubleActive ? `+${pctGain}% 2X!` : `+${pctGain}%`;
            const pop = this.add
              .text(myPlayer.x, myPlayer.y - 44, popTxt, {
                fontFamily: 'Orbitron, sans-serif',
                fontSize: '18px',
                fontStyle: 'bold',
                color: msg.doubleActive ? '#16a34a' : '#0284c7',
                stroke: '#ffffff',
                strokeThickness: 4
              })
              .setOrigin(0.5)
              .setDepth(16);
            this.tweens.add({
              targets: pop,
              y: myPlayer.y - 96,
              alpha: 0,
              duration: 900,
              ease: 'Cubic.easeOut',
              onComplete: () => pop.destroy()
            });
          }
        }
      }),
      roomManager.on('powerUpPickup', msg => {
        if (msg.sessionId === roomManager.room?.sessionId) {
          soundManager.playPowerUp(msg.kind);
        }
        this.playerEntities.get(msg.sessionId)?.showPowerBadge(msg.kind);
        this.spawnBurst(msg.x, msg.y, 0xfacc15, 16);
      }),
      roomManager.on('shieldDeflect', msg => {
        if (msg.sessionId === roomManager.room?.sessionId) {
          soundManager.playShieldBlock();
        }
        this.spawnBurst(msg.x, msg.y, 0x38bdf8, 18);
        this.spawnEmojiReaction(msg.x, msg.y, '🛡️');
      }),
      roomManager.on('teleportFx', msg => {
        if (msg.sessionId === roomManager.room?.sessionId) {
          soundManager.playTeleport();
        }
        const col = parseInt((msg.color || '#00d4ff').replace('#', ''), 16);
        this.spawnBurst(msg.fromX, msg.fromY, col, 14);
        this.spawnBurst(msg.toX, msg.toY, col, 22);
      }),
      roomManager.on('areaBlastFx', msg => {
        if (msg.sessionId === roomManager.room?.sessionId) {
          soundManager.playAreaBlast();
        }
        const col = parseInt((msg.color || '#f97316').replace('#', ''), 16);
        this.spawnAreaBlastFx(msg.x, msg.y, col, msg.maxRadius || 240, msg.durationMs || 1000, msg.sessionId, msg.team || 0);
      }),
      roomManager.on('freezeFx', msg => {
        if (msg.sessionId === roomManager.room?.sessionId) {
          soundManager.playPowerUp('FREEZE');
        }
        this.spawnBurst(msg.x, msg.y, 0x38bdf8, 28);
        const ring = this.add.circle(msg.x, msg.y, 30, 0x38bdf8, 0.25).setDepth(12);
        ring.setStrokeStyle(5, 0xbae6fd, 0.95);
        this.tweens.add({
          targets: ring,
          radius: 420,
          alpha: 0,
          duration: 650,
          ease: 'Cubic.easeOut',
          onComplete: () => ring.destroy()
        });
        this.playerEntities.forEach((entity, sid) => {
          if (sid !== msg.sessionId && entity.alive) {
            this.spawnEmojiReaction(entity.x, entity.y, '🥶');
          }
        });
      }),
      roomManager.on('playerEliminated', msg => {
        const myId = roomManager.room?.sessionId;
        if (msg.winnerSessionId && msg.winnerSessionId === myId && msg.loserSessionId !== myId) {
          soundManager.playCutHappy();
          this.myKillCount = (this.myKillCount || 0) + 1;
          this.cameras.main.shake(260, 0.012);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('tt:killStreak', { detail: { kills: this.myKillCount } }));
          }
        } else if (msg.loserSessionId === myId) {
          soundManager.playCutSad();
        }
        const col = parseInt((msg.color || '#ef4444').replace('#', ''), 16);
        const cx = typeof msg.cutX === 'number' ? msg.cutX : msg.x;
        const cy = typeof msg.cutY === 'number' ? msg.cutY : msg.y;

        this.spawnBurst(msg.x, msg.y, col, 34);
        this.spawnBurst(cx, cy, 0xfacc15, 22);
        this.spawnEmojiReaction(cx, cy, '✂️');
        const victimEmojis = ['😱', '💀', '😵'];
        this.spawnEmojiReaction(msg.x, msg.y, victimEmojis[Math.floor(Math.random() * victimEmojis.length)]);

        const victimEntity = this.playerEntities.get(msg.loserSessionId);
        const snapPath = this.buildSnapPath(victimEntity?.trailPts, msg.x, msg.y, cx, cy);
        this.startThanosTrailSnap(snapPath, col);

        // Smoothly trace camera backward along the disintegrating trail to the exact cut spot
        if (msg.loserSessionId === roomManager.room?.sessionId) {
          this.dramaticCam = {
            path: snapPath,
            startAt: performance.now(),
            snapDuration: 620,
            until: performance.now() + 2150,
            endX: cx,
            endY: cy
          };
        }

        // Powerful laughing emote on the killer
        if (msg.winnerSessionId) {
          const attacker = this.playerEntities.get(msg.winnerSessionId);
          const ax = attacker ? attacker.x : cx;
          const ay = attacker ? attacker.y : cy;
          this.spawnPowerfulKillerEmote(ax, ay);
        }
      }),
      roomManager.on('playerRespawned', msg => {
        const col = parseInt((msg.color || '#00d4ff').replace('#', ''), 16);
        this.spawnBurst(msg.x, msg.y, col, 24);
        if (msg.sessionId === roomManager.room?.sessionId) {
          soundManager.playPowerUp();
          this.cameraCtrl?.follow(msg.x, msg.y, 1);
        }
      }),
      roomManager.on('countdownStep', msg => {
        soundManager.playCountdown(msg.value);
      }),
      roomManager.on('stateChange', state => {
        this.syncFromRoomState(state);
      })
    );

    if (roomManager.room?.state) {
      this.syncFromRoomState(roomManager.room.state);
    }

    this.events.once('shutdown', () => this.cleanupScene());
    this.events.once('destroy', () => this.cleanupScene());
  }

  syncFromRoomState(state) {
    if (!state) return;
    const myId = roomManager.room?.sessionId;
    const nowApprox = Date.now();

    if (state.arenaShape) {
      this.territory?.setArenaShape(state.arenaShape, state.arenaParams);
    }
    this.territory?.setOwnerColors(state.players);
    this.isFogMode = state.gameMode === 'fog';
    if (this.isFogMode && !this.fogOverlay) {
      this.ensureFogOverlay();
    }
    if (this.fogOverlay) {
      this.fogOverlay.setVisible(this.isFogMode);
    }

    const localPlayer = myId ? state.players.get(myId) : null;
    const localHasRadar = !!(localPlayer && localPlayer.radarUntil > nowApprox);
    this.localHasRadar = localHasRadar;
    this.localZoomOutUntil = localPlayer?.zoomOutUntil || 0;

    this.inputCtrl?.setEnabled(state.phase === 'playing' && !!(localPlayer && localPlayer.alive));

    // Sync players & track #1 leader for Paper.io crown
    let leaderId = '';
    let leaderPct = -1;
    state.players.forEach((ps, sid) => {
      if (ps.alive && ps.territoryPct > leaderPct) {
        leaderPct = ps.territoryPct;
        leaderId = sid;
      }
    });

    const seenPlayers = new Set();
    state.players.forEach((ps, sid) => {
      seenPlayers.add(sid);
      let entity = this.playerEntities.get(sid);
      if (!entity) {
        entity = new PlayerEntity(this, ps, sid === myId);
        this.playerEntities.set(sid, entity);
      }
      entity.syncFromState(ps, nowApprox, localHasRadar, sid === leaderId && leaderPct > 0);
    });

    for (const [sid, entity] of this.playerEntities.entries()) {
      if (!seenPlayers.has(sid)) {
        entity.destroy();
        this.playerEntities.delete(sid);
      }
    }

    // Sync power-ups (update position too for Magnet pull)
    const seenPu = new Set();
    if (state.powerUps) {
      for (let i = 0; i < state.powerUps.length; i++) {
        const pu = state.powerUps[i];
        if (!pu) continue;
        seenPu.add(pu.id);
        let entity = this.powerUpEntities.get(pu.id);
        if (!entity) {
          entity = new PowerUpEntity(this, pu);
          this.powerUpEntities.set(pu.id, entity);
        } else {
          entity.container.setPosition(pu.x, pu.y);
        }
      }
    }
    for (const [id, entity] of this.powerUpEntities.entries()) {
      if (!seenPu.has(id)) {
        entity.destroy();
        this.powerUpEntities.delete(id);
      }
    }
  }

  spawnAreaBlastFx(x, y, colorInt, maxRadius = 240, durationMs = 1000, ownerSessionId = '', ownerTeam = 0) {
    const myId = roomManager.room?.sessionId;
    const myPlayer = myId ? roomManager.room?.state?.players?.get(myId) : null;
    const myTeam = myPlayer?.team || 0;
    const isEnemyBlast = ownerSessionId && ownerSessionId !== myId && !(myTeam > 0 && myTeam === ownerTeam);

    const fillCol = isEnemyBlast ? 0xef4444 : colorInt;
    const strokeCol = isEnemyBlast ? 0xdc2626 : 0xffffff;
    const circle = this.add.circle(x, y, maxRadius * 0.25, fillCol, isEnemyBlast ? 0.22 : 0.28).setDepth(11);
    circle.setStrokeStyle(isEnemyBlast ? 6 : 4, strokeCol, 0.96);

    this.tweens.add({
      targets: circle,
      radius: maxRadius,
      alpha: { from: isEnemyBlast ? 0.42 : 0.34, to: 0.1 },
      duration: durationMs,
      ease: 'Sine.easeOut',
      onComplete: () => circle.destroy()
    });

    // 4 smooth milestone rings for 0.5 -> 1 -> 1.5 -> 2
    const stages = [
      { delay: 80, mult: 0.25, label: '0.5x' },
      { delay: 280, mult: 0.5, label: '1x' },
      { delay: 490, mult: 0.75, label: '1.5x' },
      { delay: 700, mult: 1.0, label: '2x' }
    ];
    stages.forEach(st => {
      this.time.delayedCall(st.delay, () => {
        if (!this.scene?.isActive()) return;
        const r = maxRadius * st.mult;
        const ring = this.add.circle(x, y, r, fillCol, 0).setDepth(12);
        ring.setStrokeStyle(isEnemyBlast ? 5 : 4, isEnemyBlast ? 0xef4444 : 0xfacc15, 0.96);
        this.tweens.add({
          targets: ring,
          scale: { from: 0.92, to: 1.15 },
          alpha: 0,
          duration: 320,
          ease: 'Cubic.easeOut',
          onComplete: () => ring.destroy()
        });
        this.spawnBurst(x, y, fillCol, 8);
      });
    });
  }

  spawnBurst(x, y, colorInt, count = 18) {
    const emitter = this.add.particles(x, y, 'spark', {
      speed: { min: 60, max: 260 },
      scale: { start: 0.9, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: 480,
      tint: colorInt,
      quantity: count,
      emitting: false
    });
    emitter.setDepth(12);
    emitter.explode(count);
    this.time.delayedCall(600, () => emitter.destroy());
  }

  spawnEmojiReaction(x, y, emoji) {
    const txt = this.add
      .text(x, y - 28, emoji, {
        fontSize: '40px'
      })
      .setOrigin(0.5)
      .setDepth(15)
      .setScale(0.4);

    this.tweens.add({
      targets: txt,
      y: y - 92,
      scale: 1.25,
      alpha: { from: 1, to: 0 },
      duration: 1100,
      ease: 'Back.easeOut',
      onComplete: () => txt.destroy()
    });
  }

  spawnPowerfulKillerEmote(x, y) {
    const ring = this.add.circle(x, y, 22, 0xfacc15, 0.45).setDepth(14);
    ring.setStrokeStyle(4, 0xffffff, 0.9);
    this.tweens.add({
      targets: ring,
      scale: 4.2,
      alpha: 0,
      duration: 750,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy()
    });

    const laughList = ['🤣', '😂', '😈'];
    const emote = laughList[Math.floor(Math.random() * laughList.length)];
    const bigEmoji = this.add
      .text(x, y - 34, emote, { fontSize: '58px' })
      .setOrigin(0.5)
      .setDepth(16)
      .setScale(0.3);

    this.tweens.add({
      targets: bigEmoji,
      y: y - 108,
      scale: 1.35,
      duration: 450,
      ease: 'Back.easeOut',
      yoyo: false,
      onComplete: () => {
        this.tweens.add({
          targets: bigEmoji,
          y: y - 138,
          alpha: 0,
          duration: 1300,
          ease: 'Quad.easeIn',
          onComplete: () => bigEmoji.destroy()
        });
      }
    });

    const tag = this.add
      .text(x, y + 32, 'HAHA! SLICED! 😂', {
        fontFamily: 'Orbitron, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#facc15',
        stroke: '#060913',
        strokeThickness: 5
      })
      .setOrigin(0.5)
      .setDepth(16);

    this.tweens.add({
      targets: tag,
      y: y + 10,
      alpha: { from: 1, to: 0 },
      duration: 1750,
      ease: 'Quad.easeOut',
      onComplete: () => tag.destroy()
    });
  }

  checkNearOpponentEmotions(myEntity) {
    const state = roomManager.room?.state;
    if (!state || state.phase !== 'playing') return;
    const myState = state.players.get(myEntity.sessionId);
    if (!myState || !myState.alive) return;

    const now = performance.now();
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];

    this.playerEntities.forEach((oppEntity, sid) => {
      if (sid === myEntity.sessionId || !oppEntity.alive) return;
      const dist = Math.hypot(oppEntity.x - myEntity.x, oppEntity.y - myEntity.y);
      if (dist > 175) return;

      const lastAt = this.lastNearEmojiAt.get(sid) || 0;
      if (now - lastAt < 2800) return;
      this.lastNearEmojiAt.set(sid, now);

      const oppState = state.players.get(sid);
      if (!oppState) return;

      const iHaveTrail = myEntity.trailPts.length > 0;
      const oppHasTrail = oppEntity.trailPts.length > 0;
      const pctDiff = (myState.territoryPct || 0) - (oppState.territoryPct || 0);

      let myEmoji = pick(['👀', '⚡', '😜']);
      let oppEmoji = pick(['👀', '🔥', '😏']);

      if (iHaveTrail && !oppHasTrail) {
        // Fear / panic when exposed on trail near opponent
        myEmoji = pick(['😰', '🫣', '😱', '💨']);
        oppEmoji = pick(['😈', '🔪', '😏']);
      } else if (oppHasTrail && !iHaveTrail) {
        // Hunting excitement when opponent is exposed
        myEmoji = pick(['😈', '👀', '🔥']);
        oppEmoji = pick(['😱', '😰', '💨']);
      } else if (pctDiff >= 12) {
        // Dominating / flexing
        myEmoji = pick(['😎', '👑', '😜']);
        oppEmoji = pick(['😤', '🥺', '😡']);
      } else if (pctDiff <= -12) {
        // Underdog / rivalry
        myEmoji = pick(['😤', '🔥', '😡']);
        oppEmoji = pick(['😎', '😏', '👑']);
      }

      this.spawnEmojiReaction(myEntity.x, myEntity.y, myEmoji);
      this.spawnEmojiReaction(oppEntity.x, oppEntity.y, oppEmoji);
    });
  }

  buildSnapPath(trailPts, startX, startY, cutX, cutY) {
    const path = [{ x: startX, y: startY }];
    if (Array.isArray(trailPts) && trailPts.length > 0) {
      let cutIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < trailPts.length; i++) {
        const dx = trailPts[i].x - cutX;
        const dy = trailPts[i].y - cutY;
        const d = dx * dx + dy * dy;
        if (d < bestDist) {
          bestDist = d;
          cutIdx = i;
        }
      }
      for (let i = trailPts.length - 1; i >= cutIdx; i--) {
        path.push({ x: trailPts[i].x, y: trailPts[i].y });
      }
    }
    path.push({ x: cutX, y: cutY });
    return path;
  }

  samplePathAt(path, t) {
    if (!path || path.length === 0) return { x: 1000, y: 1000, segIdx: 0 };
    if (t <= 0 || path.length === 1) return { x: path[0].x, y: path[0].y, segIdx: 0 };
    if (t >= 1) return { x: path[path.length - 1].x, y: path[path.length - 1].y, segIdx: path.length - 1 };

    const exact = t * (path.length - 1);
    const idx = Math.floor(exact);
    const frac = exact - idx;
    const a = path[idx];
    const b = path[Math.min(path.length - 1, idx + 1)];
    return {
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
      segIdx: idx
    };
  }

  startThanosTrailSnap(path, colorInt) {
    if (!path || path.length < 2) return;
    const gfx = this.add.graphics().setDepth(6);
    const emitter = this.add.particles(0, 0, 'spark', {
      speed: { min: 45, max: 170 },
      angle: { min: 0, max: 360 },
      scale: { start: 0.72, end: 0 },
      alpha: { start: 0.95, end: 0 },
      lifespan: { min: 280, max: 480 },
      tint: [colorInt, 0xffffff, 0xfacc15],
      emitting: false
    });
    emitter.setDepth(13);

    this.snapEffects.push({
      path,
      colorInt,
      startAt: performance.now(),
      duration: 620,
      lastProgress: 0,
      gfx,
      emitter
    });
  }

  updateSnapEffects(nowPerf) {
    for (let i = this.snapEffects.length - 1; i >= 0; i--) {
      const fx = this.snapEffects[i];
      const t = Math.min(1, (nowPerf - fx.startAt) / fx.duration);
      const startPt = this.samplePathAt(fx.path, t);

      // Draw remaining un-snapped trail shrinking toward the cut spot
      fx.gfx.clear();
      if (t < 1) {
        fx.gfx.lineStyle(12, fx.colorInt, 0.85 * (1 - t * 0.25));
        fx.gfx.beginPath();
        fx.gfx.moveTo(startPt.x, startPt.y);
        for (let j = startPt.segIdx + 1; j < fx.path.length; j++) {
          fx.gfx.lineTo(fx.path[j].x, fx.path[j].y);
        }
        fx.gfx.strokePath();
      }

      // Emit Thanos-snap dust bursts along the newly disintegrated segment
      const steps = 6;
      if (t > fx.lastProgress) {
        for (let s = 1; s <= steps; s++) {
          const st = fx.lastProgress + ((t - fx.lastProgress) * s) / steps;
          const pt = this.samplePathAt(fx.path, st);
          fx.emitter.explode(4, pt.x + (Math.random() - 0.5) * 14, pt.y + (Math.random() - 0.5) * 14);
        }
        fx.lastProgress = t;
      }

      if (t >= 1) {
        fx.gfx.destroy();
        const em = fx.emitter;
        this.time.delayedCall(520, () => em.destroy());
        this.snapEffects.splice(i, 1);
      }
    }
  }

  update(_time, delta) {
    const dt = Math.min(0.05, delta / 1000);
    this.playerEntities.forEach(entity => entity.updateInterpolation(dt));

    const myId = roomManager.room?.sessionId;
    const myEntity = myId ? this.playerEntities.get(myId) : null;
    const nowPerf = performance.now();
    this.updateSnapEffects(nowPerf);

    if (this.dramaticCam && nowPerf < this.dramaticCam.until) {
      const rawT = Math.min(1, Math.max(0, (nowPerf - this.dramaticCam.startAt) / this.dramaticCam.snapDuration));
      // Superfast ease-out glide along the disintegrating trail back to the cut spot
      const ease = 1 - Math.pow(1 - rawT, 2.2);
      const camPt = this.samplePathAt(this.dramaticCam.path, ease);
      this.cameraCtrl?.setDramaZoom(true);
      this.cameraCtrl?.follow(camPt.x, camPt.y, dt * 1.65);
      return;
    }
    this.dramaticCam = null;
    this.cameraCtrl?.setDramaZoom(false);
    this.cameraCtrl?.setZoomOut(Date.now() < this.localZoomOutUntil);

    if (myEntity && myEntity.alive) {
      this.cameraCtrl?.follow(myEntity.x, myEntity.y, dt);
      this.checkNearOpponentEmotions(myEntity);
      if (this.fogOverlay && this.isFogMode) {
        this.fogOverlay.setPosition(myEntity.x, myEntity.y);
        const fogScale = this.localHasRadar || Date.now() < this.localZoomOutUntil ? 1.38 : 1.0;
        this.fogOverlay.setScale(fogScale);
      }
    } else if (roomManager.spectateTargetId) {
      const specEntity = this.playerEntities.get(roomManager.spectateTargetId);
      if (specEntity && specEntity.alive) {
        this.cameraCtrl?.follow(specEntity.x, specEntity.y, dt);
        if (this.fogOverlay && this.isFogMode) {
          this.fogOverlay.setPosition(specEntity.x, specEntity.y);
        }
      }
    }
  }

  ensureFogOverlay() {
    if (this.fogOverlay) return;
    const key = 'fog-torch-overlay';
    if (!this.textures.exists(key)) {
      const size = 1024;
      const canvasTex = this.textures.createCanvas(key, size, size);
      const ctx = canvasTex.getContext();
      const half = size * 0.5;
      const grad = ctx.createRadialGradient(half, half, 42, half, half, 130);
      grad.addColorStop(0, 'rgba(4, 6, 16, 0)');
      grad.addColorStop(0.55, 'rgba(4, 6, 16, 0.35)');
      grad.addColorStop(0.85, 'rgba(4, 6, 16, 0.92)');
      grad.addColorStop(1, 'rgba(4, 6, 16, 0.98)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      canvasTex.refresh();
    }
    this.fogOverlay = this.add.image(1000, 1000, key).setDepth(25).setDisplaySize(5200, 5200);
  }

  cleanupScene() {
    if (this.onThemeChange) {
      window.removeEventListener('tt-theme-change', this.onThemeChange);
      this.onThemeChange = null;
    }
    if (this.onResize) {
      this.scale.off('resize', this.onResize);
      this.onResize = null;
    }
    this.cameraCtrl = null;
    this.dramaticCam = null;
    this.snapEffects.forEach(fx => {
      fx.gfx?.destroy();
      fx.emitter?.destroy();
    });
    this.snapEffects = [];
    this.unsubs.forEach(u => u?.());
    this.unsubs = [];
    this.inputCtrl?.destroy();
    this.inputCtrl = null;
    this.playerEntities.forEach(e => e.destroy());
    this.playerEntities.clear();
    this.powerUpEntities.forEach(e => e.destroy());
    this.powerUpEntities.clear();
    this.territory?.destroy();
    this.territory = null;
    this.fogOverlay?.destroy();
    this.fogOverlay = null;
  }
}
