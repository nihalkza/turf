import {
  getArenaRadiusAtAngle,
  isGridCellInArena,
  parseArenaParams,
  pickRandomArenaShape
} from '../game/ArenaShape.js';

const GRID_SIZE = 140;
const CELL_SIZE = 20;
const ARENA_PIXELS = GRID_SIZE * CELL_SIZE;
const TOTAL_CELLS = GRID_SIZE * GRID_SIZE;
const BASE_SPEED = 265;
const SPEED_BOOST_MULT = 1.45;
const BOUNDARY_SPEED_MULT = 1.24;
const TURN_SPEED = 11.5;

const PLAYER_COLORS = ['#00d4ff', '#a855f7', '#22c55e', '#f59e0b', '#f43f5e', '#38bdf8'];
const TEAM_COLORS = {
  1: ['#00d4ff'],
  2: ['#f43f5e']
};
const BOT_PERSONALITIES = ['hunter', 'thief', 'builder', 'hunter'];

const INDIAN_BOT_NAMES = [
  'Aarav Sharma',
  'Priya Patel',
  'Rohan Verma',
  'Ananya Singh',
  'Kabir Mehta',
  'Diya Nair',
  'Vikram Joshi',
  'Ishaan Gupta',
  'Sneha Reddy',
  'Arjun Malhotra',
  'Kavya Iyer',
  'Siddharth Rao'
];

const POWERUP_TYPES = [
  'SPEED',
  'SHIELD',
  'TELEPORT',
  'DOUBLE_CAPTURE',
  'ZOOM_OUT',
  'AREA_BLAST',
  'MAGNET',
  'GHOST',
  'FREEZE'
];

const SPAWN_CENTERS = [
  { gx: 30, gy: 70, angle: 0 },
  { gx: 110, gy: 70, angle: Math.PI },
  { gx: 70, gy: 30, angle: Math.PI * 0.5 },
  { gx: 70, gy: 110, angle: -Math.PI * 0.5 },
  { gx: 42, gy: 42, angle: Math.PI * 0.25 },
  { gx: 98, gy: 98, angle: -Math.PI * 0.75 }
];

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function pointToSegmentDistSq(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return (px - cx) * (px - cx) + (py - cy) * (py - cy);
}

/**
 * Self-contained offline 5-player match engine (1 human + 4 smart Level 6-7/10 bots)
 * implementing the exact same state & message interface as TerritoryRoom.
 */
export class OfflineMatchEngine {
  constructor(playerName = 'CyberThief', gameMode = 'win', options = {}) {
    this.isOffline = true;
    this.demoBotsOnly = !!options.demoBotsOnly;
    this.demoBotCount = Math.max(2, Math.min(4, Number(options.botCount) || 3));
    this.sessionId = 'local_player';
    this.reconnectionToken = null;
    this.playerName = (playerName || 'CyberThief').trim().slice(0, 16) || 'CyberThief';
    const validModes = ['win', 'endless', 'fun', 'team', 'fog'];
    this.gameMode = validModes.includes(gameMode) ? gameMode : 'win';

    this.stateListeners = [];
    this.messageListeners = new Map();
    this.leaveListeners = [];

    this.grid = new Uint8Array(TOTAL_CELLS);
    this.validMask = new Uint8Array(TOTAL_CELLS);
    this.validCellCount = 0;
    this.arenaShape = 'circle';
    this.arenaParams = parseArenaParams('circle');
    this.rebuildArenaMask('circle', '');

    this.trailCells = new Map();
    this.targetAngles = new Map();
    this.prevPositions = new Map();
    this.boundaryAutopilot = new Map();
    this.botBrains = new Map();
    this.pendingBlasts = [];
    this.pendingFinish = null;
    this.tickTimer = null;
    this.puCounter = 0;
    this.nextPuAt = 0;
    this.nextAreaBlastAt = 0;
    this.countdownAccum = 0;
    this.lastTickAt = Date.now();
    this.paused = false;
    this.pausedAt = 0;

    this.state = {
      roomCode: 'OFFLINE',
      hostSessionId: this.sessionId,
      phase: 'countdown',
      gameMode: this.gameMode,
      countdown: 3,
      timeLeft: this.gameMode === 'win' ? 180 : 0,
      matchDuration: 0,
      winnerSessionId: '',
      winnerName: '',
      winnerColor: '',
      winnerReason: '',
      isDraw: false,
      gridWidth: GRID_SIZE,
      gridHeight: GRID_SIZE,
      cellSize: CELL_SIZE,
      territoryVersion: 1,
      arenaShape: 'circle',
      arenaParams: '',
      winningTeam: 0,
      players: new Map(),
      powerUps: []
    };
  }

  rebuildArenaMask(shape, paramsJson) {
    this.arenaShape = shape || 'circle';
    this.arenaParams = parseArenaParams(this.arenaShape, paramsJson);
    this.validMask.fill(0);
    let valid = 0;
    for (let gy = 0; gy < GRID_SIZE; gy++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        if (isGridCellInArena(gx, gy, GRID_SIZE, this.arenaShape, this.arenaParams)) {
          this.validMask[gy * GRID_SIZE + gx] = 1;
          valid++;
        }
      }
    }
    this.validCellCount = valid;
  }

  onStateChange(fn) {
    this.stateListeners.push(fn);
  }

  onMessage(type, fn) {
    if (!this.messageListeners.has(type)) this.messageListeners.set(type, []);
    this.messageListeners.get(type).push(fn);
  }

  onLeave(fn) {
    this.leaveListeners.push(fn);
  }

  emitState() {
    for (const fn of this.stateListeners) fn(this.state);
  }

  emitMsg(type, payload) {
    const list = this.messageListeners.get(type);
    if (list) {
      for (const fn of list) fn(payload);
    }
  }

  send(type, payload = {}) {
    if (type === 'input' && typeof payload.dx === 'number' && typeof payload.dy === 'number') {
      if (Math.hypot(payload.dx, payload.dy) > 0.05) {
        this.boundaryAutopilot.delete(this.sessionId);
        this.targetAngles.set(this.sessionId, Math.atan2(payload.dy, payload.dx));
      }
    } else if (type === 'useTeleport') {
      const p = this.state.players.get(this.sessionId);
      if (p) this.tryTeleportPlayer(p, Date.now());
    } else if (type === 'requestSync') {
      this.emitMsg('territorySync', {
        rle: this.encodeRle(),
        version: this.state.territoryVersion
      });
    } else if (type === 'rematch') {
      this.resetMatch();
    }
  }

  async leave() {
    this.stop();
    for (const fn of this.leaveListeners) fn(1000);
  }

  start() {
    this.resetMatch();
    this.tickTimer = setInterval(() => this.tick(), 1000 / 30);
  }

  stop() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  pause() {
    if (this.paused) return;
    this.paused = true;
    this.pausedAt = Date.now();
  }

  resume() {
    if (!this.paused) return;
    const now = Date.now();
    const delta = Math.max(0, now - this.pausedAt);
    this.paused = false;
    this.lastTickAt = now;
    this.nextPuAt += delta;
    this.nextAreaBlastAt += delta;
    if (this.pendingFinish) this.pendingFinish.at += delta;
    for (const blast of this.pendingBlasts) {
      for (const st of blast.stages) st.at += delta;
    }
    this.state.players.forEach(p => {
      if (p.speedUntil > 0) p.speedUntil += delta;
      if (p.shieldUntil > 0) p.shieldUntil += delta;
      if (p.doubleUntil > 0) p.doubleUntil += delta;
      if (p.radarUntil > 0) p.radarUntil += delta;
      if (p.zoomOutUntil > 0) p.zoomOutUntil += delta;
      if (p.freezeUntil > 0) p.freezeUntil += delta;
      if (p.magnetUntil > 0) p.magnetUntil += delta;
      if (p.ghostUntil > 0) p.ghostUntil += delta;
      if (p.iceFreezeUntil > 0) p.iceFreezeUntil += delta;
      if (p.teleportCooldownUntil > 0) p.teleportCooldownUntil += delta;
      if (p.respawnAt > 0) p.respawnAt += delta;
    });
  }

  resetMatch() {
    const { shape, params } = pickRandomArenaShape();
    this.state.arenaShape = shape;
    this.state.arenaParams = params;
    this.state.winningTeam = 0;
    this.rebuildArenaMask(shape, params);

    this.grid.fill(0);
    this.trailCells.clear();
    this.targetAngles.clear();
    this.prevPositions.clear();
    this.boundaryAutopilot.clear();
    this.botBrains.clear();
    this.pendingBlasts = [];
    this.pendingFinish = null;
    this.puCounter = 0;

    const now = Date.now();
    this.nextPuAt = now + 4000;
    this.nextAreaBlastAt = now + 5000;
    this.countdownAccum = 0;
    this.lastTickAt = now;

    this.state.phase = this.demoBotsOnly ? 'playing' : 'countdown';
    this.state.countdown = this.demoBotsOnly ? 0 : 3;
    this.state.timeLeft = this.gameMode === 'endless' ? 0 : 180;
    this.state.matchDuration = 0;
    this.state.winnerSessionId = '';
    this.state.winnerName = '';
    this.state.winnerColor = '';
    this.state.winnerReason = '';
    this.state.isDraw = false;
    this.state.powerUps = [];
    this.state.players.clear();

    // Pick random Indian names that don't collide with playerName
    const pool = INDIAN_BOT_NAMES.filter(n => n.toLowerCase() !== this.playerName.toLowerCase());
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const roster = this.demoBotsOnly
      ? Array.from({ length: this.demoBotCount }, (_, i) => ({
          sid: `bot_${i + 1}`,
          name: pool[i] || `Bot ${i + 1}`,
          isBot: true,
          team: 0
        }))
      : this.gameMode === 'endless'
        ? [
            { sid: this.sessionId, name: this.playerName, isBot: false, team: 0 },
            { sid: 'bot_1', name: pool[0], isBot: true, team: 0 }
          ]
        : this.gameMode === 'team'
        ? [
            { sid: this.sessionId, name: this.playerName, isBot: false, team: 1 },
            { sid: 'bot_1', name: pool[0], isBot: true, team: 1 },
            { sid: 'bot_2', name: pool[1], isBot: true, team: 1 },
            { sid: 'bot_3', name: pool[2], isBot: true, team: 2 },
            { sid: 'bot_4', name: pool[3], isBot: true, team: 2 },
            { sid: 'bot_5', name: pool[4], isBot: true, team: 2 }
          ]
        : [
            { sid: this.sessionId, name: this.playerName, isBot: false, team: 0 },
            { sid: 'bot_1', name: pool[0], isBot: true, team: 0 },
            { sid: 'bot_2', name: pool[1], isBot: true, team: 0 },
            { sid: 'bot_3', name: pool[2], isBot: true, team: 0 },
            { sid: 'bot_4', name: pool[3], isBot: true, team: 0 }
          ];

    const placed = [];
    const teamColorIdx = { 1: 0, 2: 0 };
    let botCount = 0;
    roster.forEach((entry, idx) => {
      const pIdx = idx + 1;
      const randSpawn = this.findRandomEmptyStart(placed);
      const sp = randSpawn || SPAWN_CENTERS[idx % SPAWN_CENTERS.length];
      placed.push({ gx: sp.gx, gy: sp.gy });
      const wx = sp.gx * CELL_SIZE + CELL_SIZE * 0.5;
      const wy = sp.gy * CELL_SIZE + CELL_SIZE * 0.5;

      let pColor = PLAYER_COLORS[idx % PLAYER_COLORS.length];
      if (entry.team > 0) {
        const tc = TEAM_COLORS[entry.team];
        const ci = teamColorIdx[entry.team] || 0;
        teamColorIdx[entry.team] = ci + 1;
        pColor = tc[ci % tc.length];
      }

      const player = {
        sessionId: entry.sid,
        playerIndex: pIdx,
        team: entry.team,
        name: entry.name,
        color: pColor,
        isBot: entry.isBot,
        x: wx,
        y: wy,
        dirX: Math.cos(sp.angle),
        dirY: Math.sin(sp.angle),
        angle: sp.angle,
        alive: true,
        ready: true,
        connected: true,
        score: 0,
        territoryPct: 0,
        kills: 0,
        trail: [],
        speedUntil: 0,
        shieldUntil: 0,
        doubleUntil: 0,
        radarUntil: 0,
        zoomOutUntil: 0,
        freezeUntil: 0,
        magnetUntil: 0,
        ghostUntil: 0,
        iceFreezeUntil: 0,
        hasTeleport: false,
        teleportCooldownUntil: 0,
        respawnAt: 0
      };

      this.stampBase(pIdx, sp.gx, sp.gy, 3);
      this.state.players.set(entry.sid, player);
      this.targetAngles.set(entry.sid, sp.angle);
      this.prevPositions.set(entry.sid, { x: wx, y: wy });

      if (entry.isBot) {
        const personality = BOT_PERSONALITIES[botCount % BOT_PERSONALITIES.length];
        botCount++;
        this.botBrains.set(entry.sid, {
          level: this.gameMode === 'endless' ? 8 : 7,
          personality,
          nextThinkAt: 0,
          mode: 'expand',
          turnAt: now + 900 + Math.random() * 900,
          returnAt: now + 2200 + Math.random() * 1400,
          desiredAngle: sp.angle
        });
      }
    });

    this.updateScores();
    this.state.territoryVersion++;
    this.emitMsg('territorySync', { rle: this.encodeRle(), version: this.state.territoryVersion });
    this.emitMsg('countdownStep', { value: 3 });
    this.emitState();
  }

  stampBase(ownerIndex, cx, cy, radius = 3) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > radius * radius + 1) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx >= 0 && nx < GRID_SIZE && ny >= 0 && ny < GRID_SIZE) {
          const idx = ny * GRID_SIZE + nx;
          if (this.validMask[idx]) this.grid[idx] = ownerIndex;
        }
      }
    }
  }

  encodeRle() {
    const rle = [];
    let cur = this.grid[0];
    let run = 1;
    for (let i = 1; i < TOTAL_CELLS; i++) {
      if (this.grid[i] === cur) {
        run++;
      } else {
        rle.push(cur, run);
        cur = this.grid[i];
        run = 1;
      }
    }
    rle.push(cur, run);
    return rle;
  }

  tick() {
    if (this.paused) return;
    const now = Date.now();
    const dt = Math.min(0.05, (now - this.lastTickAt) / 1000);
    this.lastTickAt = now;

    if (this.state.phase === 'countdown') {
      this.countdownAccum += dt;
      if (this.countdownAccum >= 1) {
        this.countdownAccum -= 1;
        this.state.countdown = Math.max(0, this.state.countdown - 1);
        this.emitMsg('countdownStep', { value: this.state.countdown });
        if (this.state.countdown === 0) {
          this.state.phase = 'playing';
        }
        this.emitState();
      }
      return;
    }

    if (this.state.phase !== 'playing') return;

    if (this.pendingFinish) {
      if (now >= this.pendingFinish.at) {
        const pf = this.pendingFinish;
        this.pendingFinish = null;
        this.finishMatch(pf.winnerSessionId, pf.reason, pf.isDraw);
      }
      return;
    }

    this.state.matchDuration += dt;
    if (this.state.gameMode !== 'endless') {
      this.state.timeLeft = Math.max(0, this.state.timeLeft - dt);
    }

    const playerList = Array.from(this.state.players.values());

    // Endless, Fun & Team respawn check: require empty space; otherwise permanently eliminate
    if (this.state.gameMode === 'endless' || this.state.gameMode === 'fun' || this.state.gameMode === 'team') {
      const aliveNow = playerList.filter(p => p.alive);
      for (const pl of playerList) {
        if (!pl.alive && pl.respawnAt > 0 && now >= pl.respawnAt) {
          pl.respawnAt = 0;
          this.trailCells.delete(pl.sessionId);
          pl.trail = [];
          const sp = this.spawnAtEmptyArea(pl.playerIndex, aliveNow);
          if (!sp.canSpawn) {
            pl.alive = false;
            continue;
          }
          pl.x = sp.x;
          pl.y = sp.y;
          pl.angle = sp.angle;
          pl.dirX = Math.cos(sp.angle);
          pl.dirY = Math.sin(sp.angle);
          pl.speedUntil = 0;
          pl.shieldUntil = 0;
          pl.doubleUntil = 0;
          pl.radarUntil = 0;
          pl.zoomOutUntil = 0;
          pl.freezeUntil = 0;
          pl.magnetUntil = 0;
          pl.ghostUntil = 0;
          pl.iceFreezeUntil = 0;
          pl.hasTeleport = false;
          pl.alive = true;
          aliveNow.push(pl);
          this.targetAngles.set(pl.sessionId, sp.angle);
          this.prevPositions.set(pl.sessionId, { x: sp.x, y: sp.y });
          this.state.territoryVersion++;
          this.updateScores();
          this.emitMsg('territoryDelta', {
            ownerIndex: pl.playerIndex,
            cells: sp.cells,
            clearedCells: [],
            version: this.state.territoryVersion,
            doubleActive: false
          });
          this.emitMsg('playerRespawned', { sessionId: pl.sessionId, x: sp.x, y: sp.y, color: pl.color });
        }
      }

      const survivors = playerList.filter(p => p.alive);
      const pendingRespawns = playerList.some(p => !p.alive && p.respawnAt > 0);
      if (this.state.gameMode === 'team') {
        const activeTeams = new Set(
          playerList.filter(p => p.alive || p.respawnAt > 0).map(p => p.team)
        );
        if (activeTeams.size === 1) {
          const winTeam = Array.from(activeTeams)[0] || 1;
          this.updateScores();
          this.finishTeamMatch(winTeam, `Team ${winTeam === 1 ? 'Alpha 🔵' : 'Bravo 🔴'} eliminated all rivals!`);
          return;
        }
      } else if (survivors.length === 1 && !pendingRespawns) {
        const winner = survivors[0];
        this.updateScores();
        this.finishMatch(winner.sessionId, `${winner.name} dominated the arena — no empty space left for rivals!`, false);
        return;
      }
    }

    // 1. Smart Bot AI decisions + Movement
    for (const pl of playerList) {
      if (!pl.alive) continue;
      if (pl.isBot) this.thinkBot(pl, playerList, now);
      this.stepPlayer(pl, dt, now);
    }

    // 2. Staged Area Blasts & Territory captures
    let territoryChanged = false;
    let lastCapturer = null;

    for (let i = this.pendingBlasts.length - 1; i >= 0; i--) {
      const blast = this.pendingBlasts[i];
      const ownerPlayer = this.state.players.get(blast.sessionId);
      if (!ownerPlayer || !ownerPlayer.alive) {
        this.pendingBlasts.splice(i, 1);
        continue;
      }
      while (blast.stages.length > 0 && now >= blast.stages[0].at) {
        const st = blast.stages.shift();
        const captured = this.claimCircle(blast.ownerIndex, blast.x, blast.y, st.rCells);
        if (captured.length > 0) {
          territoryChanged = true;
          lastCapturer = ownerPlayer;
          this.state.territoryVersion++;
          ownerPlayer.score += captured.length * (ownerPlayer.doubleUntil > now ? 20 : 10);
          this.emitMsg('territoryDelta', {
            ownerIndex: blast.ownerIndex,
            cells: captured,
            clearedCells: [],
            version: this.state.territoryVersion,
            doubleActive: ownerPlayer.doubleUntil > now
          });
        }

        // 6x6 Blast Kill Zone: eliminate opponents caught inside the expanding blast area
        const blastRadiusPx = st.rCells * CELL_SIZE;
        for (const opp of playerList) {
          if (!opp.alive || opp.sessionId === blast.sessionId) continue;
          if (ownerPlayer.team > 0 && opp.team === ownerPlayer.team) continue;
          if (opp.ghostUntil > now) continue;
          if (Math.hypot(opp.x - blast.x, opp.y - blast.y) <= blastRadiusPx) {
            if (opp.shieldUntil > now) {
              opp.shieldUntil = 0;
              this.emitMsg('shieldDeflect', { sessionId: opp.sessionId, x: opp.x, y: opp.y });
              continue;
            }
            opp.alive = false;
            if (this.state.gameMode === 'endless' || this.state.gameMode === 'fun' || this.state.gameMode === 'team') {
              opp.respawnAt = now + 3000;
            }
            this.clearPlayerTrail(opp);
            if (this.state.gameMode === 'team') {
              const aliveMate = playerList.find(p => p.alive && p.team === opp.team && p.sessionId !== opp.sessionId);
              if (aliveMate) {
                const transferred = this.transferPlayerTerritory(opp.playerIndex, aliveMate.playerIndex);
                if (transferred.length > 0) {
                  this.state.territoryVersion++;
                  this.emitMsg('territoryDelta', {
                    ownerIndex: aliveMate.playerIndex,
                    cells: transferred,
                    clearedCells: [],
                    version: this.state.territoryVersion,
                    doubleActive: false
                  });
                }
              } else {
                const cleared = this.clearPlayerTerritory(opp.playerIndex);
                if (cleared.length > 0) {
                  this.state.territoryVersion++;
                  this.emitMsg('territoryDelta', { ownerIndex: 0, cells: [], clearedCells: cleared, version: this.state.territoryVersion, doubleActive: false });
                }
              }
            } else {
              const cleared = this.clearPlayerTerritory(opp.playerIndex);
              if (cleared.length > 0) {
                this.state.territoryVersion++;
                this.emitMsg('territoryDelta', { ownerIndex: 0, cells: [], clearedCells: cleared, version: this.state.territoryVersion, doubleActive: false });
              }
            }
            ownerPlayer.kills += 1;
            this.updateScores();
            this.emitMsg('playerEliminated', {
              loserSessionId: opp.sessionId,
              winnerSessionId: ownerPlayer.sessionId,
              winnerName: ownerPlayer.name,
              x: opp.x,
              y: opp.y,
              cutX: blast.x,
              cutY: blast.y,
              color: opp.color
            });
          }
        }
      }
      if (blast.stages.length === 0) this.pendingBlasts.splice(i, 1);
    }

    for (const pl of playerList) {
      if (!pl.alive) continue;
      let gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(pl.x / CELL_SIZE)));
      let gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(pl.y / CELL_SIZE)));
      if (!this.validMask[gy * GRID_SIZE + gx]) {
        const c = (GRID_SIZE - 1) * 0.5;
        const dx = gx - c;
        const dy = gy - c;
        const d = Math.hypot(dx, dy);
        if (d > 0) {
          for (let step = 1; step <= 4; step++) {
            const sx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(c + (dx / d) * Math.max(0, d - step))));
            const sy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(c + (dy / d) * Math.max(0, d - step))));
            if (this.validMask[sy * GRID_SIZE + sx]) {
              gx = sx;
              gy = sy;
              break;
            }
          }
        }
      }
      const capture = this.processPlayerStep(pl, playerList, gx, gy);
      if (capture && capture.capturedCells.length > 0) {
        territoryChanged = true;
        lastCapturer = pl;
        this.state.territoryVersion++;
        pl.score += capture.capturedCells.length * (pl.doubleUntil > now ? 20 : 10);
        this.emitMsg('territoryDelta', {
          ownerIndex: pl.playerIndex,
          cells: capture.capturedCells,
          clearedCells: capture.clearedOpponentCells,
          version: this.state.territoryVersion,
          doubleActive: pl.doubleUntil > now
        });
      }
    }

    if (territoryChanged) {
      this.updateScores();
      for (const pl of playerList) {
        if (pl.alive && pl.territoryPct >= 99.5) {
          this.finishMatch(pl.sessionId, `${pl.name} conquered 100% of the arena!`, false);
          return;
        }
      }

      for (const opp of playerList) {
        if (opp.alive && this.countCells(opp.playerIndex) === 0) {
          opp.alive = false;
          this.clearPlayerTrail(opp);
          if (lastCapturer && lastCapturer !== opp) lastCapturer.kills += 1;
          if (this.state.gameMode === 'endless' || this.state.gameMode === 'fun' || this.state.gameMode === 'team') opp.respawnAt = now + 3000;
          this.emitMsg('playerEliminated', {
            loserSessionId: opp.sessionId,
            winnerSessionId: lastCapturer && lastCapturer !== opp ? lastCapturer.sessionId : '',
            winnerName: lastCapturer && lastCapturer !== opp ? lastCapturer.name : '',
            x: opp.x,
            y: opp.y,
            cutX: lastCapturer ? lastCapturer.x : opp.x,
            cutY: lastCapturer ? lastCapturer.y : opp.y,
            color: opp.color
          });
        }
      }

      if (this.state.gameMode === 'win' || this.state.gameMode === 'fog') {
        const survivors = playerList.filter(p => p.alive);
        if (survivors.length === 1) {
          const winner = survivors[0];
          this.pendingFinish = {
            at: now + 2200,
            winnerSessionId: winner.sessionId,
            reason: `${winner.name} conquered the last rival's base!`,
            isDraw: false
          };
          this.emitState();
          return;
        }
      }
    }

    // 3. Trail Collision Detection
    const collision = this.checkCollisions(playerList, now);
    if (collision) {
      if (collision.shieldBlockedSessionId) {
        const shielded = this.state.players.get(collision.shieldBlockedSessionId);
        if (shielded) {
          shielded.shieldUntil = 0;
          this.emitMsg('shieldDeflect', { sessionId: shielded.sessionId, x: shielded.x, y: shielded.y });
        }
      } else {
        const loser = this.state.players.get(collision.loserSessionId);
        const winner = this.state.players.get(collision.winnerSessionId);
        if (loser) {
          loser.alive = false;
          if (this.state.gameMode === 'endless' || this.state.gameMode === 'fun' || this.state.gameMode === 'team') loser.respawnAt = now + 3000;
          if (this.state.gameMode === 'fun' && winner && winner !== loser) {
            const transferred = this.transferPlayerTerritory(
              loser.playerIndex,
              winner.playerIndex,
              loser,
              winner.x,
              winner.y
            );
            this.clearPlayerTrail(loser);
            if (transferred.length > 0) {
              this.state.territoryVersion++;
              winner.score += transferred.length * (winner.doubleUntil > now ? 20 : 10);
              this.emitMsg('territoryDelta', {
                ownerIndex: winner.playerIndex,
                cells: transferred,
                clearedCells: [],
                version: this.state.territoryVersion,
                doubleActive: winner.doubleUntil > now
              });
            }
          } else if (this.state.gameMode === 'team') {
            this.clearPlayerTrail(loser);
            const aliveTeammate = playerList.find(
              p => p.alive && p.team === loser.team && p.sessionId !== loser.sessionId
            );
            if (aliveTeammate) {
              const transferred = this.transferPlayerTerritory(loser.playerIndex, aliveTeammate.playerIndex);
              if (transferred.length > 0) {
                this.state.territoryVersion++;
                this.emitMsg('territoryDelta', {
                  ownerIndex: aliveTeammate.playerIndex,
                  cells: transferred,
                  clearedCells: [],
                  version: this.state.territoryVersion,
                  doubleActive: false
                });
              }
            } else {
              const cleared = this.clearPlayerTerritory(loser.playerIndex);
              if (cleared.length > 0) {
                this.state.territoryVersion++;
                this.emitMsg('territoryDelta', {
                  ownerIndex: 0,
                  cells: [],
                  clearedCells: cleared,
                  version: this.state.territoryVersion,
                  doubleActive: false
                });
              }
            }
          } else {
            this.clearPlayerTrail(loser);
            const cleared = this.clearPlayerTerritory(loser.playerIndex);
            if (cleared.length > 0) {
              this.state.territoryVersion++;
              this.emitMsg('territoryDelta', {
                ownerIndex: 0,
                cells: [],
                clearedCells: cleared,
                version: this.state.territoryVersion,
                doubleActive: false
              });
            }
          }
        }
        if (winner) winner.kills += 1;
        this.updateScores();
        this.emitMsg('playerEliminated', {
          loserSessionId: collision.loserSessionId,
          winnerSessionId: collision.winnerSessionId,
          winnerName: winner ? winner.name : '',
          x: loser ? loser.x : 0,
          y: loser ? loser.y : 0,
          cutX: winner ? winner.x : loser ? loser.x : 0,
          cutY: winner ? winner.y : loser ? loser.y : 0,
          color: loser ? loser.color : '#ffffff'
        });

        if (this.state.gameMode === 'win' || this.state.gameMode === 'fog') {
          const survivors = playerList.filter(p => p.alive);
          if (survivors.length === 1) {
            this.pendingFinish = {
              at: now + 2200,
              winnerSessionId: survivors[0].sessionId,
              reason: `${survivors[0].name} eliminated ${loser?.name || 'the last rival'}!`,
              isDraw: false
            };
            this.emitState();
            return;
          }
        }
      }
    }

    // 4. Power-ups
    this.updatePowerUps(playerList, now);

    // 5. Timer end
    if (this.state.gameMode !== 'endless' && this.state.timeLeft <= 0) {
      this.updateScores();
      if (this.state.gameMode === 'team') {
        let t1 = 0;
        let t2 = 0;
        for (const p of playerList) {
          if (p.team === 1) t1 += p.territoryPct;
          else if (p.team === 2) t2 += p.territoryPct;
        }
        if (Math.abs(t1 - t2) < 0.01) {
          this.finishMatch('', `Time's up! Alpha (${t1.toFixed(1)}%) tied Bravo (${t2.toFixed(1)}%)!`, true);
        } else {
          const winTeam = t1 > t2 ? 1 : 2;
          this.finishTeamMatch(
            winTeam,
            `Time's up! Team ${winTeam === 1 ? 'Alpha 🔵' : 'Bravo 🔴'} dominated (${Math.max(t1, t2).toFixed(1)}%)!`
          );
        }
        return;
      }
      const alive = playerList.filter(p => p.alive);
      const pool = alive.length > 0 ? alive : playerList;
      pool.sort((a, b) => b.territoryPct - a.territoryPct);
      const top = pool[0];
      const second = pool[1];
      if (!top || (second && Math.abs(top.territoryPct - second.territoryPct) < 0.005)) {
        this.finishMatch('', "Time's up! Equal top territory — DRAW!", true);
      } else {
        this.finishMatch(top.sessionId, `Time's up! ${top.name} controlled the most territory!`, false);
      }
      return;
    }

    this.emitState();
  }

  /**
   * Level 6-7/10 Smart Bot Brain:
   * - Hunts nearby exposed enemy trails opportunistically
   * - Retreats home immediately when an enemy threatens its own exposed trail
   * - Carves medium/large clean loops and picks up nearby power-ups
   */
  thinkBot(bot, allPlayers, now) {
    const brain = this.botBrains.get(bot.sessionId);
    if (!brain || now < brain.nextThinkAt) return;
    const isPro = brain.level >= 8;
    brain.nextThinkAt = now + (isPro ? 220 + Math.random() * 90 : 280 + Math.random() * 120);

    const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(bot.x / CELL_SIZE)));
    const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(bot.y / CELL_SIZE)));
    const alliedSet = this.getAlliedIndices(bot, allPlayers);
    const onHome = alliedSet.has(this.grid[gy * GRID_SIZE + gx]);
    const trailLen = bot.trail.length;
    const personality = brain.personality || 'builder';
    const isHunter = personality === 'hunter';
    const isThief = personality === 'thief';

    // 1. Threat check: if bot has exposed trail and an enemy is close to any trail point, retreat!
    let threatened = false;
    if (!onHome && trailLen > 0) {
      let minEnemyToTrail = Infinity;
      for (const other of allPlayers) {
        if (!other.alive || other.sessionId === bot.sessionId) continue;
        if (bot.team > 0 && other.team === bot.team) continue;
        for (let i = 0; i < bot.trail.length; i += isPro ? 1 : 2) {
          const tp = bot.trail[i];
          const d = Math.hypot(other.x - tp.x, other.y - tp.y);
          if (d < minEnemyToTrail) minEnemyToTrail = d;
        }
        const dHead = Math.hypot(other.x - bot.x, other.y - bot.y);
        if (dHead < minEnemyToTrail) minEnemyToTrail = dHead;
      }
      const dangerDist = isHunter ? 175 : isPro ? 245 : 210;
      const maxTrail = isHunter ? 28 : isThief ? 30 : isPro ? 32 : 22;
      if (minEnemyToTrail < dangerDist || trailLen > maxTrail || now >= brain.returnAt) {
        threatened = true;
        if (bot.hasTeleport && minEnemyToTrail < (isPro ? 180 : 155)) {
          this.tryTeleportPlayer(bot, now);
          return;
        }
      }
    }

    if (threatened) {
      const homePt = this.findNearestOwnedPoint(bot.playerIndex, bot.x, bot.y, alliedSet);
      if (homePt) {
        this.targetAngles.set(bot.sessionId, Math.atan2(homePt.y - bot.y, homePt.x - bot.x));
        return;
      }
    }

    // 2. Tail Hunter / Opportunistic hunting: look for an exposed enemy trail
    let bestPrey = null;
    let bestPreyDist = isHunter ? 680 : isPro ? 380 : 290;
    for (const other of allPlayers) {
      if (!other.alive || other.sessionId === bot.sessionId || other.shieldUntil > now || other.ghostUntil > now) continue;
      if (bot.team > 0 && other.team === bot.team) continue;
      if (!other.trail || other.trail.length < 2) continue;
      for (let i = 0; i < other.trail.length; i += isPro ? 1 : 2) {
        const tp = other.trail[i];
        const d = Math.hypot(tp.x - bot.x, tp.y - bot.y);
        if (d < bestPreyDist) {
          bestPreyDist = d;
          bestPrey = tp;
        }
      }
    }

    if (bestPrey && (onHome || trailLen < (isHunter ? 28 : isPro ? 20 : 14))) {
      this.targetAngles.set(bot.sessionId, Math.atan2(bestPrey.y - bot.y, bestPrey.x - bot.x));
      return;
    }

    // 3. Territory Thief / Raider: actively steer into opponent territory to steal turf
    if (isThief && (onHome || trailLen < 22)) {
      const enemyPt = this.findNearestEnemyPoint(bot, allPlayers);
      if (enemyPt) {
        const angToEnemy = Math.atan2(enemyPt.y - bot.y, enemyPt.x - bot.x);
        this.targetAngles.set(bot.sessionId, normalizeAngle(angToEnemy + (Math.random() - 0.5) * 0.45));
        return;
      }
    }

    // 4. Grab nearby power-up if safe
    if (trailLen < (isPro ? 22 : 14)) {
      let bestPu = null;
      let bestPuDist = isPro ? 310 : 220;
      for (const pu of this.state.powerUps) {
        const d = Math.hypot(pu.x - bot.x, pu.y - bot.y);
        if (d < bestPuDist) {
          bestPuDist = d;
          bestPu = pu;
        }
      }
      if (bestPu) {
        this.targetAngles.set(bot.sessionId, Math.atan2(bestPu.y - bot.y, bestPu.x - bot.x));
        return;
      }
    }

    // 5. Keep away from outer arena boundary
    const center = ARENA_PIXELS * 0.5;
    const dx = bot.x - center;
    const dy = bot.y - center;
    const distFromCenter = Math.hypot(dx, dy);
    const maxR = getArenaRadiusAtAngle(Math.atan2(dy, dx), this.arenaShape, this.arenaParams) * CELL_SIZE;
    if (distFromCenter > maxR * 0.86) {
      const inward = Math.atan2(center - bot.y, center - bot.x) + (Math.random() - 0.5) * 0.6;
      this.targetAngles.set(bot.sessionId, inward);
      return;
    }

    // 6. Normal loop carving (smooth, natural human-like curves)
    if (onHome) {
      brain.returnAt = now + (personality === 'builder' ? 1900 : 2400) + Math.random() * 1200;
      if (now >= brain.turnAt) {
        brain.turnAt = now + 1100 + Math.random() * 900;
        brain.desiredAngle = normalizeAngle(bot.angle + (Math.random() - 0.5) * 1.1);
      }
    } else if (now >= brain.turnAt) {
      brain.turnAt = now + 950 + Math.random() * 850;
      const sign = Math.random() < 0.5 ? 1 : -1;
      brain.desiredAngle = normalizeAngle(bot.angle + sign * (0.7 + Math.random() * 0.55));
    }

    this.targetAngles.set(bot.sessionId, brain.desiredAngle);
  }

  findNearestEnemyPoint(bot, allPlayers) {
    const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(bot.x / CELL_SIZE)));
    const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(bot.y / CELL_SIZE)));
    const alliedIndices = new Set([bot.playerIndex]);
    if (bot.team > 0) {
      for (const p of allPlayers) {
        if (p.team === bot.team) alliedIndices.add(p.playerIndex);
      }
    }
    let best = null;
    let bestD = Infinity;
    for (let y = 0; y < GRID_SIZE; y += 3) {
      for (let x = 0; x < GRID_SIZE; x += 3) {
        const o = this.grid[y * GRID_SIZE + x];
        if (o > 0 && !alliedIndices.has(o)) {
          const d = (x - gx) * (x - gx) + (y - gy) * (y - gy);
          if (d < bestD) {
            bestD = d;
            best = { x: x * CELL_SIZE + CELL_SIZE * 0.5, y: y * CELL_SIZE + CELL_SIZE * 0.5 };
          }
        }
      }
    }
    return best;
  }

  findNearestOwnedPoint(ownerIndex, wx, wy, alliedSet = null) {
    const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(wx / CELL_SIZE)));
    const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(wy / CELL_SIZE)));
    let best = null;
    let bestD = Infinity;
    for (let y = 0; y < GRID_SIZE; y += 2) {
      for (let x = 0; x < GRID_SIZE; x += 2) {
        const o = this.grid[y * GRID_SIZE + x];
        if (alliedSet ? alliedSet.has(o) : o === ownerIndex) {
          const d = (x - gx) * (x - gx) + (y - gy) * (y - gy);
          if (d < bestD) {
            bestD = d;
            best = { x: x * CELL_SIZE + CELL_SIZE * 0.5, y: y * CELL_SIZE + CELL_SIZE * 0.5 };
          }
        }
      }
    }
    return best;
  }

  stepPlayer(player, dt, now) {
    this.prevPositions.set(player.sessionId, { x: player.x, y: player.y });
    if (player.freezeUntil > now || player.iceFreezeUntil > now) return;

    const target = this.targetAngles.get(player.sessionId);
    if (target !== undefined) {
      if (player.isBot) {
        // Bots steer smoothly like a real joystick instead of instant 1-frame 180° snaps
        const diff = normalizeAngle(target - player.angle);
        const maxTurn = 6.5 * dt;
        player.angle = Math.abs(diff) <= maxTurn ? normalizeAngle(target) : normalizeAngle(player.angle + Math.sign(diff) * maxTurn);
      } else {
        player.angle = normalizeAngle(target);
      }
    }
    player.dirX = Math.cos(player.angle);
    player.dirY = Math.sin(player.angle);

    const center = ARENA_PIXELS * 0.5;
    const curDx = player.x - center;
    const curDy = player.y - center;
    const curDist = Math.hypot(curDx, curDy);
    const curTheta = Math.atan2(curDy, curDx);
    const curMaxR = getArenaRadiusAtAngle(curTheta, this.arenaShape, this.arenaParams) * CELL_SIZE - CELL_SIZE * 1.15;
    const autoSign = this.boundaryAutopilot.get(player.sessionId);
    const nearBoundary = autoSign !== undefined || curDist >= curMaxR - CELL_SIZE * 1.4;
    const speedMult = (player.speedUntil > now ? SPEED_BOOST_MULT : 1.0) * (nearBoundary ? BOUNDARY_SPEED_MULT : 1.0);
    const speed = BASE_SPEED * speedMult;

    if (autoSign !== undefined) {
      if (player.isBot) {
        this.boundaryAutopilot.delete(player.sessionId);
      } else {
        const eps = 0.025;
        const r1 = getArenaRadiusAtAngle(curTheta - eps, this.arenaShape, this.arenaParams) * CELL_SIZE - CELL_SIZE * 1.15;
        const r2 = getArenaRadiusAtAngle(curTheta + eps, this.arenaShape, this.arenaParams) * CELL_SIZE - CELL_SIZE * 1.15;
        const tx = Math.cos(curTheta + eps) * r2 - Math.cos(curTheta - eps) * r1;
        const ty = Math.sin(curTheta + eps) * r2 - Math.sin(curTheta - eps) * r1;
        const t1 = normalizeAngle(Math.atan2(ty, tx));
        const tangent = autoSign > 0 ? t1 : normalizeAngle(t1 + Math.PI);
        const stepX = player.x + Math.cos(tangent) * speed * dt;
        const stepY = player.y + Math.sin(tangent) * speed * dt;
        const nTheta = Math.atan2(stepY - center, stepX - center);
        const nMaxR = getArenaRadiusAtAngle(nTheta, this.arenaShape, this.arenaParams) * CELL_SIZE - CELL_SIZE * 1.15;
        player.x = center + Math.cos(nTheta) * nMaxR;
        player.y = center + Math.sin(nTheta) * nMaxR;
        player.angle = tangent;
        player.dirX = Math.cos(tangent);
        player.dirY = Math.sin(tangent);
        this.targetAngles.set(player.sessionId, tangent);
        return;
      }
    }

    let nx = player.x + player.dirX * speed * dt;
    let ny = player.y + player.dirY * speed * dt;
    const dx = nx - center;
    const dy = ny - center;
    const dist = Math.hypot(dx, dy);
    const theta = Math.atan2(dy, dx);
    const maxR = getArenaRadiusAtAngle(theta, this.arenaShape, this.arenaParams) * CELL_SIZE - CELL_SIZE * 1.15;
    if (dist >= maxR && dist > 0) {
      nx = center + (dx / dist) * maxR;
      ny = center + (dy / dist) * maxR;
      const eps = 0.025;
      const r1 = getArenaRadiusAtAngle(theta - eps, this.arenaShape, this.arenaParams) * CELL_SIZE - CELL_SIZE * 1.15;
      const r2 = getArenaRadiusAtAngle(theta + eps, this.arenaShape, this.arenaParams) * CELL_SIZE - CELL_SIZE * 1.15;
      const tx = Math.cos(theta + eps) * r2 - Math.cos(theta - eps) * r1;
      const ty = Math.sin(theta + eps) * r2 - Math.sin(theta - eps) * r1;
      const t1 = normalizeAngle(Math.atan2(ty, tx));
      const t2 = normalizeAngle(t1 + Math.PI);
      const useT1 = Math.abs(normalizeAngle(t1 - player.angle)) <= Math.abs(normalizeAngle(t2 - player.angle));
      const tangent = useT1 ? t1 : t2;
      if (!player.isBot) {
        this.boundaryAutopilot.set(player.sessionId, useT1 ? 1 : -1);
      }
      player.angle = tangent;
      player.dirX = Math.cos(player.angle);
      player.dirY = Math.sin(player.angle);
      this.targetAngles.set(player.sessionId, tangent);
    }
    player.x = nx;
    player.y = ny;
  }

  getAlliedIndices(player, allPlayers) {
    const allied = new Set([player.playerIndex]);
    if (player.team > 0) {
      for (const p of allPlayers) {
        if (p.team === player.team) allied.add(p.playerIndex);
      }
    }
    return allied;
  }

  processPlayerStep(player, allPlayers, gx, gy) {
    const idx = gy * GRID_SIZE + gx;
    const owner = this.grid[idx];
    const allied = this.getAlliedIndices(player, allPlayers);
    let cells = this.trailCells.get(player.sessionId);
    if (!cells) {
      cells = [];
      this.trailCells.set(player.sessionId, cells);
    }

    if (!allied.has(owner)) {
      const last = cells[cells.length - 1];
      if (!last || last.gx !== gx || last.gy !== gy) {
        if (last) {
          let cx = last.gx;
          let cy = last.gy;
          while (cx !== gx || cy !== gy) {
            if (Math.abs(gx - cx) >= Math.abs(gy - cy)) cx += Math.sign(gx - cx);
            else cy += Math.sign(gy - cy);
            if (allied.has(this.grid[cy * GRID_SIZE + cx])) break;
            cells.push({ gx: cx, gy: cy });
          }
        } else {
          cells.push({ gx, gy });
        }
      }
      const lastVis = player.trail[player.trail.length - 1];
      if (!lastVis || Math.hypot(player.x - lastVis.x, player.y - lastVis.y) >= 8) {
        player.trail.push({ x: Math.round(player.x), y: Math.round(player.y) });
      }
      return null;
    }

    if (cells.length === 0) return null;

    const captured = [];
    const affectedOpponents = new Set();
    for (const c of cells) {
      const cIdx = c.gy * GRID_SIZE + c.gx;
      if (this.validMask[cIdx] && !allied.has(this.grid[cIdx])) {
        if (this.grid[cIdx] > 0) affectedOpponents.add(this.grid[cIdx]);
        this.grid[cIdx] = player.playerIndex;
        captured.push(cIdx);
      }
    }

    const enclosed = this.floodFillEnclosed(allied);
    for (const eIdx of enclosed) {
      if (this.grid[eIdx] > 0 && !allied.has(this.grid[eIdx])) {
        affectedOpponents.add(this.grid[eIdx]);
      }
      if (!allied.has(this.grid[eIdx])) {
        this.grid[eIdx] = player.playerIndex;
        captured.push(eIdx);
      }
    }

    if (player.magnetUntil > Date.now() && captured.length > 0) {
      const baseSnap = captured.slice();
      for (const cIdx of baseSnap) {
        const cx = cIdx % GRID_SIZE;
        const cy = (cIdx - cx) / GRID_SIZE;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= GRID_SIZE || ny >= GRID_SIZE) continue;
            const nIdx = ny * GRID_SIZE + nx;
            if (!this.validMask[nIdx] || allied.has(this.grid[nIdx])) continue;
            if (this.grid[nIdx] > 0) affectedOpponents.add(this.grid[nIdx]);
            this.grid[nIdx] = player.playerIndex;
            captured.push(nIdx);
          }
        }
      }
    }

    const clearedOpponentCells = [];
    for (const oppIdx of affectedOpponents) {
      const opp = allPlayers.find(p => p.playerIndex === oppIdx && p.alive);
      if (opp) clearedOpponentCells.push(...this.pruneDisconnectedTerritory(opp));
    }

    cells.length = 0;
    player.trail = [];
    return { capturedCells: captured, clearedOpponentCells };
  }

  floodFillEnclosed(allied) {
    const extW = GRID_SIZE + 2;
    const extH = GRID_SIZE + 2;
    const visited = new Uint8Array(extW * extH);
    const queue = new Int32Array(extW * extH);
    let head = 0;
    let tail = 0;
    visited[0] = 1;
    queue[tail++] = 0;

    while (head < tail) {
      const cur = queue[head++];
      const lx = cur % extW;
      const ly = (cur - lx) / extW;
      const tryPush = (nx, ny) => {
        if (nx < 0 || nx >= extW || ny < 0 || ny >= extH) return;
        const nIdx = ny * extW + nx;
        if (visited[nIdx]) return;
        const gx = nx - 1;
        const gy = ny - 1;
        if (gx >= 0 && gx < GRID_SIZE && gy >= 0 && gy < GRID_SIZE) {
          if (allied.has(this.grid[gy * GRID_SIZE + gx])) return;
        }
        visited[nIdx] = 1;
        queue[tail++] = nIdx;
      };
      tryPush(lx + 1, ly);
      tryPush(lx - 1, ly);
      tryPush(lx, ly + 1);
      tryPush(lx, ly - 1);
    }

    const enclosed = [];
    for (let gy = 0; gy < GRID_SIZE; gy++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const idx = gy * GRID_SIZE + gx;
        if (!this.validMask[idx] || allied.has(this.grid[idx])) continue;
        if (!visited[(gy + 1) * extW + (gx + 1)]) enclosed.push(idx);
      }
    }
    return enclosed;
  }

  pruneDisconnectedTerritory(opponent) {
    const owner = opponent.playerIndex;
    const oppCells = this.trailCells.get(opponent.sessionId);
    const anchor = oppCells && oppCells[0] ? oppCells[0] : {
      gx: Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(opponent.x / CELL_SIZE))),
      gy: Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(opponent.y / CELL_SIZE)))
    };

    let seedIdx = -1;
    for (let r = 0; r <= 2 && seedIdx === -1; r++) {
      for (let dy = -r; dy <= r && seedIdx === -1; dy++) {
        for (let dx = -r; dx <= r && seedIdx === -1; dx++) {
          const nx = anchor.gx + dx;
          const ny = anchor.gy + dy;
          if (nx >= 0 && nx < GRID_SIZE && ny >= 0 && ny < GRID_SIZE) {
            const idx = ny * GRID_SIZE + nx;
            if (this.grid[idx] === owner) seedIdx = idx;
          }
        }
      }
    }
    if (seedIdx === -1) return [];

    const keep = new Uint8Array(TOTAL_CELLS);
    const queue = new Int32Array(TOTAL_CELLS);
    let head = 0;
    let tail = 0;
    keep[seedIdx] = 1;
    queue[tail++] = seedIdx;

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % GRID_SIZE;
      const cy = (cur - cx) / GRID_SIZE;
      if (cx > 0 && this.grid[cur - 1] === owner && !keep[cur - 1]) { keep[cur - 1] = 1; queue[tail++] = cur - 1; }
      if (cx + 1 < GRID_SIZE && this.grid[cur + 1] === owner && !keep[cur + 1]) { keep[cur + 1] = 1; queue[tail++] = cur + 1; }
      if (cy > 0 && this.grid[cur - GRID_SIZE] === owner && !keep[cur - GRID_SIZE]) { keep[cur - GRID_SIZE] = 1; queue[tail++] = cur - GRID_SIZE; }
      if (cy + 1 < GRID_SIZE && this.grid[cur + GRID_SIZE] === owner && !keep[cur + GRID_SIZE]) { keep[cur + GRID_SIZE] = 1; queue[tail++] = cur + GRID_SIZE; }
    }

    const cleared = [];
    for (let i = 0; i < TOTAL_CELLS; i++) {
      if (this.grid[i] === owner && !keep[i]) {
        this.grid[i] = 0;
        cleared.push(i);
      }
    }
    return cleared;
  }

  claimCircle(ownerIndex, worldX, worldY, radiusCells) {
    const cx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(worldX / CELL_SIZE)));
    const cy = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(worldY / CELL_SIZE)));
    const rCeil = Math.ceil(radiusCells);
    const rSq = radiusCells * radiusCells;
    const captured = [];
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        if (dx * dx + dy * dy > rSq) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= GRID_SIZE || ny < 0 || ny >= GRID_SIZE) continue;
        const idx = ny * GRID_SIZE + nx;
        if (this.validMask[idx] && this.grid[idx] !== ownerIndex) {
          this.grid[idx] = ownerIndex;
          captured.push(idx);
        }
      }
    }
    return captured;
  }

  checkCollisions(players, now) {
    const hitDistSq = (CELL_SIZE * 0.8) ** 2;
    for (const attacker of players) {
      if (!attacker.alive || attacker.ghostUntil > now) continue;
      for (const defender of players) {
        if (!defender.alive || attacker.sessionId === defender.sessionId) continue;
        if (attacker.team > 0 && attacker.team === defender.team) continue;
        if (defender.ghostUntil > now) continue;
        const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(defender.x / CELL_SIZE)));
        const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(defender.y / CELL_SIZE)));
        if (this.grid[gy * GRID_SIZE + gx] === defender.playerIndex || defender.trail.length === 0) continue;

        let hit = false;
        for (let i = 0; i < defender.trail.length; i++) {
          const p1 = defender.trail[i];
          if ((attacker.x - p1.x) ** 2 + (attacker.y - p1.y) ** 2 <= hitDistSq) { hit = true; break; }
          if (i + 1 < defender.trail.length) {
            const p2 = defender.trail[i + 1];
            if (pointToSegmentDistSq(attacker.x, attacker.y, p1.x, p1.y, p2.x, p2.y) <= hitDistSq) { hit = true; break; }
          }
        }
        if (hit) {
          if (defender.shieldUntil > now) return { shieldBlockedSessionId: defender.sessionId };
          return { winnerSessionId: attacker.sessionId, loserSessionId: defender.sessionId };
        }
      }
    }
    return null;
  }

  updatePowerUps(players, now) {
    // Magnet pulls nearby power-ups toward magnetized players
    for (const pu of this.state.powerUps) {
      let nearest = null;
      let nearestDist = CELL_SIZE * 5.5;
      for (const p of players) {
        if (!p.alive || p.magnetUntil <= now) continue;
        const d = Math.hypot(p.x - pu.x, p.y - pu.y);
        if (d < nearestDist && d > 1) {
          nearestDist = d;
          nearest = p;
        }
      }
      if (nearest) {
        const pull = Math.min(nearestDist, 14);
        pu.x += ((nearest.x - pu.x) / nearestDist) * pull;
        pu.y += ((nearest.y - pu.y) / nearestDist) * pull;
      }
    }

    for (let i = this.state.powerUps.length - 1; i >= 0; i--) {
      const pu = this.state.powerUps[i];
      let pickedBy = null;
      for (const p of players) {
        if (p.alive && Math.hypot(p.x - pu.x, p.y - pu.y) < CELL_SIZE * 1.25) {
          pickedBy = p;
          break;
        }
      }
      if (pickedBy) {
        const kind = pu.kind;
        if (kind === 'SPEED') pickedBy.speedUntil = now + 5000;
        else if (kind === 'SHIELD') pickedBy.shieldUntil = now + 5000;
        else if (kind === 'DOUBLE_CAPTURE') pickedBy.doubleUntil = now + 8000;
        else if (kind === 'RADAR') pickedBy.radarUntil = now + 6000;
        else if (kind === 'ZOOM_OUT') pickedBy.zoomOutUntil = now + 8000;
        else if (kind === 'MAGNET') pickedBy.magnetUntil = now + 8000;
        else if (kind === 'GHOST') pickedBy.ghostUntil = now + 5000;
        else if (kind === 'FREEZE') {
          for (const opp of players) {
            if (!opp.alive || opp.sessionId === pickedBy.sessionId) continue;
            if (pickedBy.team > 0 && opp.team === pickedBy.team) continue;
            opp.iceFreezeUntil = now + 3000;
          }
          this.emitMsg('freezeFx', { sessionId: pickedBy.sessionId, team: pickedBy.team, x: pu.x, y: pu.y });
        } else if (kind === 'TELEPORT') pickedBy.hasTeleport = true;
        else if (kind === 'AREA_BLAST') {
          pickedBy.freezeUntil = now + 1020;
          const bx = pickedBy.x;
          const by = pickedBy.y;
          this.pendingBlasts.push({
            sessionId: pickedBy.sessionId,
            ownerIndex: pickedBy.playerIndex,
            x: bx,
            y: by,
            stages: [
              { at: now + 180, rCells: 3.0 },
              { at: now + 440, rCells: 6.0 },
              { at: now + 700, rCells: 9.0 },
              { at: now + 960, rCells: 12.0 }
            ]
          });
          this.emitMsg('areaBlastFx', {
            sessionId: pickedBy.sessionId,
            team: pickedBy.team,
            x: bx,
            y: by,
            color: pickedBy.color,
            maxRadius: 240,
            durationMs: 1000
          });
        }
        this.emitMsg('powerUpPickup', { sessionId: pickedBy.sessionId, kind, x: pu.x, y: pu.y });
        this.state.powerUps.splice(i, 1);
      }
    }

    if (now >= this.nextAreaBlastAt) {
      this.nextAreaBlastAt = now + 10000;
      const hasBlast = this.state.powerUps.some(p => p && p.kind === 'AREA_BLAST');
      if (!hasBlast && this.state.powerUps.length < 6) {
        for (let a = 0; a < 25; a++) {
          const gx = 4 + Math.floor(Math.random() * (GRID_SIZE - 8));
          const gy = 4 + Math.floor(Math.random() * (GRID_SIZE - 8));
          if (!this.validMask[gy * GRID_SIZE + gx]) continue;
          this.state.powerUps.push({
            id: `pu_${++this.puCounter}`,
            kind: 'AREA_BLAST',
            gx,
            gy,
            x: gx * CELL_SIZE + CELL_SIZE * 0.5,
            y: gy * CELL_SIZE + CELL_SIZE * 0.5
          });
          break;
        }
      }
    }

    if (now >= this.nextPuAt && this.state.powerUps.length < 5) {
      this.nextPuAt = now + 7500;
      for (let a = 0; a < 25; a++) {
        const gx = 4 + Math.floor(Math.random() * (GRID_SIZE - 8));
        const gy = 4 + Math.floor(Math.random() * (GRID_SIZE - 8));
        if (!this.validMask[gy * GRID_SIZE + gx]) continue;
        this.state.powerUps.push({
          id: `pu_${++this.puCounter}`,
          kind: POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)],
          gx,
          gy,
          x: gx * CELL_SIZE + CELL_SIZE * 0.5,
          y: gy * CELL_SIZE + CELL_SIZE * 0.5
        });
        break;
      }
    }
  }

  tryTeleportPlayer(player, now) {
    if (!player.alive || !player.hasTeleport || now < player.teleportCooldownUntil) return;
    const pt = this.findNearestOwnedPoint(player.playerIndex, player.x, player.y);
    if (!pt) return;
    const fromX = player.x;
    const fromY = player.y;
    player.x = pt.x;
    player.y = pt.y;
    player.trail = [];
    this.trailCells.delete(player.sessionId);
    player.hasTeleport = false;
    player.teleportCooldownUntil = now + 10000;
    this.emitMsg('teleportFx', { sessionId: player.sessionId, fromX, fromY, toX: pt.x, toY: pt.y, color: player.color });
  }

  isCircleCompletelyEmpty(cx, cy, radius) {
    const rSq = (radius + 0.5) * (radius + 0.5);
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > rSq) continue;
        const gx = cx + dx;
        const gy = cy + dy;
        if (gx < 1 || gy < 1 || gx >= GRID_SIZE - 1 || gy >= GRID_SIZE - 1) return false;
        const idx = gy * GRID_SIZE + gx;
        if (!this.validMask[idx] || this.grid[idx] !== 0) return false;
      }
    }
    return true;
  }

  findRandomEmptyStart(placed) {
    const c = (GRID_SIZE - 1) * 0.5;
    let chosen = null;
    let bestSep = -1;
    for (let attempt = 0; attempt < 80; attempt++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 10 + Math.sqrt(Math.random()) * 28;
      const gx = Math.round(c + Math.cos(ang) * rad);
      const gy = Math.round(c + Math.sin(ang) * rad);
      if (!this.isCircleCompletelyEmpty(gx, gy, 3)) continue;
      let minSep = placed.length === 0 ? 50 : Infinity;
      for (const p of placed) minSep = Math.min(minSep, Math.hypot(p.gx - gx, p.gy - gy));
      if (minSep > bestSep) {
        bestSep = minSep;
        chosen = { gx, gy, angle: Math.atan2(c - gy, c - gx) };
        if (minSep >= 24) break;
      }
    }
    return chosen;
  }

  spawnAtEmptyArea(ownerIndex, alivePlayers) {
    const c = (GRID_SIZE - 1) * 0.5;
    for (const radius of [3, 2]) {
      let bestGx = -1;
      let bestGy = -1;
      let bestScore = -1;

      const scoreCandidate = (gx, gy) => {
        if (!this.isCircleCompletelyEmpty(gx, gy, radius)) return;
        let minD = alivePlayers.length === 0 ? 40 : Infinity;
        for (const p of alivePlayers) {
          if (!p.alive) continue;
          minD = Math.min(minD, Math.hypot(p.x / CELL_SIZE - gx, p.y / CELL_SIZE - gy));
        }
        if (minD > bestScore) {
          bestScore = minD;
          bestGx = gx;
          bestGy = gy;
        }
      };

      for (let i = 0; i < 90; i++) {
        const ang = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * 40;
        scoreCandidate(Math.round(c + Math.cos(ang) * r), Math.round(c + Math.sin(ang) * r));
      }
      if (bestGx === -1) {
        for (let gy = 4; gy < GRID_SIZE - 4; gy += 3) {
          for (let gx = 4; gx < GRID_SIZE - 4; gx += 3) {
            scoreCandidate(gx, gy);
          }
        }
      }

      if (bestGx !== -1) {
        const cells = [];
        const rSq = (radius + 0.5) * (radius + 0.5);
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            if (dx * dx + dy * dy > rSq) continue;
            const nx = bestGx + dx;
            const ny = bestGy + dy;
            const idx = ny * GRID_SIZE + nx;
            if (nx >= 0 && nx < GRID_SIZE && ny >= 0 && ny < GRID_SIZE && this.validMask[idx]) {
              this.grid[idx] = ownerIndex;
              cells.push(idx);
            }
          }
        }
        return {
          canSpawn: true,
          x: bestGx * CELL_SIZE + CELL_SIZE * 0.5,
          y: bestGy * CELL_SIZE + CELL_SIZE * 0.5,
          angle: Math.atan2(c - bestGy, c - bestGx),
          cells
        };
      }
    }
    return { canSpawn: false, x: 0, y: 0, angle: 0, cells: [] };
  }

  clearPlayerTrail(player) {
    player.trail = [];
    this.trailCells.delete(player.sessionId);
  }

  clearPlayerTerritory(ownerIndex) {
    const cleared = [];
    for (let i = 0; i < TOTAL_CELLS; i++) {
      if (this.grid[i] === ownerIndex) {
        this.grid[i] = 0;
        cleared.push(i);
      }
    }
    return cleared;
  }

  transferPlayerTerritory(fromOwnerIndex, toOwnerIndex, loser, cutX, cutY) {
    const transferred = [];
    for (let i = 0; i < TOTAL_CELLS; i++) {
      if (this.grid[i] === fromOwnerIndex) {
        this.grid[i] = toOwnerIndex;
        transferred.push(i);
      }
    }
    if (loser) {
      const cells = this.trailCells.get(loser.sessionId);
      if (cells && cells.length > 0) {
        let cutIdx = cells.length - 1;
        if (typeof cutX === 'number' && typeof cutY === 'number') {
          const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(cutX / CELL_SIZE)));
          const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(cutY / CELL_SIZE)));
          let bestDist = Infinity;
          for (let i = 0; i < cells.length; i++) {
            const d = (cells[i].gx - gx) ** 2 + (cells[i].gy - gy) ** 2;
            if (d < bestDist) {
              bestDist = d;
              cutIdx = i;
            }
          }
        }
        for (let i = 0; i <= cutIdx; i++) {
          const c = cells[i];
          const idx = c.gy * GRID_SIZE + c.gx;
          if (this.validMask[idx] && this.grid[idx] !== toOwnerIndex) {
            this.grid[idx] = toOwnerIndex;
            transferred.push(idx);
          }
        }
      }
    }
    return transferred;
  }

  countCells(ownerIndex) {
    let c = 0;
    for (let i = 0; i < TOTAL_CELLS; i++) if (this.grid[i] === ownerIndex) c++;
    return c;
  }

  updateScores() {
    const counts = new Map();
    for (let i = 0; i < TOTAL_CELLS; i++) {
      const owner = this.grid[i];
      if (owner > 0) counts.set(owner, (counts.get(owner) || 0) + 1);
    }
    this.state.players.forEach(p => {
      const c = counts.get(p.playerIndex) || 0;
      p.territoryPct = Number(((c / this.validCellCount) * 100).toFixed(2));
    });
  }

  finishTeamMatch(winTeam, reason) {
    this.state.winningTeam = winTeam;
    let bestPlayer = null;
    this.state.players.forEach(p => {
      if (p.team === winTeam && (!bestPlayer || p.territoryPct > bestPlayer.territoryPct)) {
        bestPlayer = p;
      }
    });
    const teamLabel = winTeam === 1 ? 'TEAM ALPHA 🔵' : 'TEAM BRAVO 🔴';
    this.state.phase = 'ended';
    this.state.isDraw = false;
    this.state.winnerSessionId = bestPlayer ? bestPlayer.sessionId : '';
    this.state.winnerName = teamLabel;
    this.state.winnerColor = winTeam === 1 ? '#00d4ff' : '#f43f5e';
    this.state.winnerReason = reason;
    this.emitMsg('matchEnd', {
      isDraw: false,
      winningTeam: winTeam,
      winnerSessionId: this.state.winnerSessionId,
      winnerName: teamLabel,
      winnerColor: this.state.winnerColor,
      reason,
      duration: Math.round(this.state.matchDuration)
    });
    this.emitState();
  }

  finishMatch(winnerSessionId, reason, isDraw) {
    this.state.phase = 'ended';
    this.state.isDraw = isDraw;
    this.state.winnerSessionId = winnerSessionId;
    this.state.winnerReason = reason;
    const winner = winnerSessionId ? this.state.players.get(winnerSessionId) : null;
    this.state.winnerName = winner ? winner.name : '';
    this.state.winnerColor = winner ? winner.color : '';
    this.emitMsg('matchEnd', { winnerSessionId, reason, isDraw });
    this.emitState();
  }
}
