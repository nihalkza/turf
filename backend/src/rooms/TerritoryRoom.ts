import { Client, Room, ServerError } from '@colyseus/core';
import { CollisionSystem } from '../game/CollisionSystem';
import { MovementSystem } from '../game/MovementSystem';
import { POWERUP_DURATIONS_MS, PowerUpSystem } from '../game/PowerUpSystem';
import { ScoreSystem } from '../game/ScoreSystem';
import { TerritorySystem } from '../game/TerritorySystem';
import { GameState } from '../schemas/GameState';
import { PlayerState } from '../schemas/PlayerState';
import { generateRoomCode, isValidRoomCode, normalizeRoomCode } from '../utils/RoomCode';
import { InputRateLimiter, normalizeInputVector, sanitizeName } from '../utils/Validation';

const MATCH_DURATION_SEC = 180;
const TICK_MS = 50; // 20 Hz authoritative simulation
const MAX_PLAYERS = 5;
const MIN_PLAYERS_TO_START = 2;
const PLAYER_COLORS = ['#00d4ff', '#a855f7', '#22c55e', '#f59e0b', '#f43f5e'];

export class TerritoryRoom extends Room<GameState> {
  private static activeCodes = new Set<string>();

  private movement = new MovementSystem();
  private territory = new TerritorySystem();
  private collision = new CollisionSystem();
  private powerUps = new PowerUpSystem();
  private scores = new ScoreSystem();
  private rateLimiter = new InputRateLimiter(45, 1000);
  private chatLimiter = new InputRateLimiter(8, 5000);
  private clientDeviceIds = new Map<string, string>();

  private lastTickAt = Date.now();
  private countdownAccum = 0;
  private pendingFinish: { at: number; winnerSessionId: string; reason: string; isDraw: boolean } | null = null;
  private pendingBlasts: Array<{
    sessionId: string;
    ownerIndex: number;
    x: number;
    y: number;
    stages: Array<{ at: number; rCells: number }>;
  }> = [];

  onCreate(options: { roomCode?: string } = {}): void {
    this.maxClients = MAX_PLAYERS;
    this.autoDispose = true;

    const state = new GameState();
    let code = normalizeRoomCode(options.roomCode);
    if (!isValidRoomCode(code) || TerritoryRoom.activeCodes.has(code)) {
      code = generateRoomCode(TerritoryRoom.activeCodes);
    }
    TerritoryRoom.activeCodes.add(code);
    state.roomCode = code;
    this.setState(state);
    this.syncRoomMetadata();

    this.territory.reset([1, 2]);
    this.scores.reset();

    this.onMessage('ready', (client, payload: { ready?: boolean } = {}) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      if (this.state.phase !== 'lobby' && this.state.phase !== 'ended') return;
      player.ready = typeof payload.ready === 'boolean' ? payload.ready : !player.ready;
    });

    this.onMessage('setGameMode', (client, payload: { mode?: unknown } = {}) => {
      if (client.sessionId !== this.state.hostSessionId) return;
      if (this.state.phase !== 'lobby') return;
      if (payload.mode === 'win' || payload.mode === 'endless') {
        this.state.gameMode = payload.mode;
        this.syncRoomMetadata();
      }
    });

    // Host can start anytime as soon as at least 2 players have joined
    this.onMessage('startMatch', client => {
      if (client.sessionId !== this.state.hostSessionId) return;
      if (this.state.phase !== 'lobby') return;
      if (this.state.players.size < MIN_PLAYERS_TO_START) {
        client.send('roomError', { message: `Need at least ${MIN_PLAYERS_TO_START} players to start.` });
        return;
      }
      this.beginMatchCountdown();
    });

    this.onMessage('chat', (client, payload: { text?: unknown } = {}) => {
      if (!this.chatLimiter.allow(client.sessionId)) return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      const raw = typeof payload.text === 'string' ? payload.text : '';
      const text = raw.replace(/[<>&`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120);
      if (!text) return;

      this.broadcast('chatMessage', {
        sessionId: player.sessionId,
        name: player.name,
        color: player.color,
        text,
        ts: Date.now()
      });
    });

    this.onMessage('input', (client, payload: { dx?: unknown; dy?: unknown } = {}) => {
      if (this.state.phase !== 'playing') return;
      if (!this.rateLimiter.allow(client.sessionId)) return;
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.alive) return;
      const vec = normalizeInputVector(payload.dx, payload.dy);
      if (!vec) return;
      this.movement.setTargetDirection(client.sessionId, vec.x, vec.y);
    });

    this.onMessage('useTeleport', client => {
      if (this.state.phase !== 'playing') return;
      const player = this.state.players.get(client.sessionId);
      if (!player || !player.alive || !player.hasTeleport) return;
      const now = Date.now();
      if (now < player.teleportCooldownUntil) return;

      const dest = this.territory.findRandomOwnedPosition(player.playerIndex);
      if (!dest) return;

      const fromX = player.x;
      const fromY = player.y;
      player.hasTeleport = false;
      player.teleportCooldownUntil = now + POWERUP_DURATIONS_MS.TELEPORT_COOLDOWN;
      this.territory.clearPlayerTrail(player);
      this.movement.initPlayer(player, dest.x, dest.y, player.angle);

      this.broadcast('teleportFx', {
        sessionId: player.sessionId,
        fromX,
        fromY,
        toX: dest.x,
        toY: dest.y,
        color: player.color
      });
    });

    this.onMessage('rematch', client => {
      if (this.state.phase !== 'ended') return;
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      player.ready = true;

      if (this.state.players.size >= MIN_PLAYERS_TO_START) {
        let allReady = true;
        this.state.players.forEach(p => {
          if (!p.ready) allReady = false;
        });
        if (allReady || client.sessionId === this.state.hostSessionId) {
          if (allReady) this.beginMatchCountdown();
        }
      }
    });

    this.onMessage('requestSync', client => {
      client.send('territorySync', {
        rle: this.territory.encodeRle(),
        version: this.state.territoryVersion
      });
    });

    this.setSimulationInterval(() => this.tick(), TICK_MS);
  }

  onAuth(_client: Client, options: { create?: boolean; roomCode?: string; deviceId?: string } = {}): boolean {
    if (this.clients.length >= MAX_PLAYERS) {
      throw new ServerError(409, `Room is already full (${MAX_PLAYERS}/${MAX_PLAYERS} players).`);
    }
    if (!options.create) {
      const supplied = normalizeRoomCode(options.roomCode);
      if (!supplied || supplied !== this.state.roomCode) {
        throw new ServerError(403, 'Invalid room code.');
      }
    }
    const devId = typeof options.deviceId === 'string' ? options.deviceId.trim().slice(0, 64) : '';
    if (devId) {
      for (const [sid, existingDev] of this.clientDeviceIds.entries()) {
        if (existingDev !== devId) continue;
        const existingPlayer = this.state.players.get(sid);
        if (existingPlayer && existingPlayer.connected) {
          throw new ServerError(409, 'You are already in this room from this device.');
        }
        // Clean up stale disconnected session from the same device
        this.state.players.delete(sid);
        this.clientDeviceIds.delete(sid);
      }
    }
    return true;
  }

  onJoin(client: Client, options: { name?: string; deviceId?: string } = {}): void {
    const devId = typeof options.deviceId === 'string' ? options.deviceId.trim().slice(0, 64) : '';
    if (devId) {
      this.clientDeviceIds.set(client.sessionId, devId);
    }
    const usedIndices = new Set<number>();
    this.state.players.forEach(p => usedIndices.add(p.playerIndex));
    let playerIndex = 1;
    while (usedIndices.has(playerIndex) && playerIndex <= MAX_PLAYERS) {
      playerIndex++;
    }

    const player = new PlayerState();
    player.sessionId = client.sessionId;
    player.playerIndex = playerIndex;
    player.name = sanitizeName(options.name, `Player ${playerIndex}`);
    player.color = PLAYER_COLORS[(playerIndex - 1) % PLAYER_COLORS.length] || '#00d4ff';
    player.ready = false;
    player.connected = true;
    player.alive = this.state.phase === 'lobby';

    const start = this.territory.getStartPosition(playerIndex);
    this.movement.initPlayer(player, start.x, start.y, start.angle);

    this.state.players.set(client.sessionId, player);
    if (!this.state.hostSessionId) {
      this.state.hostSessionId = client.sessionId;
    }
    this.syncRoomMetadata();

    if (this.state.phase === 'lobby') {
      const activeIndices: number[] = [];
      this.state.players.forEach(p => activeIndices.push(p.playerIndex));
      this.territory.reset(activeIndices);
      this.state.territoryVersion++;
      this.scores.updateScores(this.state, this.territory);
    }

    client.send('territorySync', {
      rle: this.territory.encodeRle(),
      version: this.state.territoryVersion
    });
  }

  async onLeave(client: Client, consented: boolean): Promise<void> {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;

    player.connected = false;

    const inActiveMatch = this.state.phase === 'countdown' || this.state.phase === 'playing';
    if (!consented && (inActiveMatch || this.state.phase === 'lobby')) {
      try {
        await this.allowReconnection(client, this.state.phase === 'lobby' ? 15 : 8);
        player.connected = true;
        client.send('territorySync', {
          rle: this.territory.encodeRle(),
          version: this.state.territoryVersion
        });
        return;
      } catch {
        // Reconnection window expired
      }
    }

    this.rateLimiter.remove(client.sessionId);
    this.chatLimiter.remove(client.sessionId);
    this.movement.removePlayer(client.sessionId);
    this.clientDeviceIds.delete(client.sessionId);

    if (inActiveMatch) {
      player.alive = false;
      this.territory.clearPlayerTrail(player);
      const cleared = this.territory.clearPlayerTerritory(player.playerIndex);
      if (cleared.length > 0) {
        this.state.territoryVersion++;
        this.broadcast('territoryDelta', {
          ownerIndex: 0,
          cells: [],
          clearedCells: cleared,
          version: this.state.territoryVersion,
          doubleActive: false
        });
      }
      this.state.players.delete(client.sessionId);
      if (this.state.hostSessionId === client.sessionId) {
        const nextHost = this.getFirstConnectedPlayer();
        this.state.hostSessionId = nextHost ? nextHost.sessionId : '';
      }

      const alivePlayers = this.getAlivePlayers();
      if (alivePlayers.length === 1) {
        const survivor = alivePlayers[0]!;
        this.scores.updateScores(this.state, this.territory);
        this.finishMatch(survivor.sessionId, `${player.name} exited the game! ${survivor.name} wins!`, false);
      } else if (alivePlayers.length === 0) {
        this.state.phase = 'ended';
      }
      this.syncRoomMetadata();
      return;
    }

    this.state.players.delete(client.sessionId);
    if (this.state.hostSessionId === client.sessionId) {
      const nextHost = this.getFirstConnectedPlayer();
      this.state.hostSessionId = nextHost ? nextHost.sessionId : '';
    }
    if (this.state.phase === 'lobby') {
      const activeIndices: number[] = [];
      this.state.players.forEach(p => {
        p.ready = false;
        activeIndices.push(p.playerIndex);
      });
      this.territory.reset(activeIndices);
      this.state.territoryVersion++;
      this.scores.updateScores(this.state, this.territory);
    }
    this.syncRoomMetadata();
  }

  onDispose(): void {
    TerritoryRoom.activeCodes.delete(this.state.roomCode);
  }

  private beginMatchCountdown(): void {
    const activeIndices: number[] = [];
    this.state.players.forEach(p => activeIndices.push(p.playerIndex));
    this.territory.reset(activeIndices);
    this.scores.reset();
    this.state.powerUps.clear();
    this.state.territoryVersion++;

    this.state.winnerSessionId = '';
    this.state.winnerName = '';
    this.state.winnerColor = '';
    this.state.winnerReason = '';
    this.state.isDraw = false;
    this.state.timeLeft = this.state.gameMode === 'win' ? MATCH_DURATION_SEC : 0;
    this.state.matchDuration = 0;
    this.state.countdown = 3;
    this.countdownAccum = 0;
    this.pendingFinish = null;
    this.pendingBlasts = [];
    this.state.phase = 'countdown';
    this.syncRoomMetadata();

    const now = Date.now();
    this.powerUps.reset(now);

    this.state.players.forEach(p => {
      p.alive = true;
      p.ready = false;
      p.kills = 0;
      p.respawnAt = 0;
      this.territory.clearPlayerTrail(p);
      p.speedUntil = 0;
      p.shieldUntil = 0;
      p.doubleUntil = 0;
      p.radarUntil = 0;
      p.hasTeleport = false;
      p.teleportCooldownUntil = 0;
      const start = this.territory.getStartPosition(p.playerIndex);
      this.movement.initPlayer(p, start.x, start.y, start.angle);
    });

    this.scores.updateScores(this.state, this.territory);
    this.broadcast('territorySync', {
      rle: this.territory.encodeRle(),
      version: this.state.territoryVersion
    });
    this.broadcast('countdownStep', { value: 3 });
  }

  private tick(): void {
    const now = Date.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTickAt) / 1000));
    this.lastTickAt = now;

    if (this.state.phase === 'countdown') {
      this.countdownAccum += dt;
      if (this.countdownAccum >= 1.0) {
        this.countdownAccum -= 1.0;
        if (this.state.countdown > 1) {
          this.state.countdown -= 1;
          this.broadcast('countdownStep', { value: this.state.countdown });
        } else {
          this.state.countdown = 0;
          this.state.phase = 'playing';
          this.powerUps.reset(now);
          this.broadcast('countdownStep', { value: 0 });
        }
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

    if (this.state.gameMode === 'win') {
      this.state.timeLeft = Math.max(0, this.state.timeLeft - dt);
    }
    this.state.matchDuration += dt;

    const playerList: PlayerState[] = [];
    this.state.players.forEach(p => playerList.push(p));

    // Endless Mode: respawn eliminated players after 3-second countdown
    if (this.state.gameMode === 'endless') {
      const aliveNow = this.getAlivePlayers();
      for (const pl of playerList) {
        if (!pl.alive && pl.connected && pl.respawnAt > 0 && now >= pl.respawnAt) {
          pl.respawnAt = 0;
          pl.alive = true;
          pl.speedUntil = 0;
          pl.shieldUntil = 0;
          pl.doubleUntil = 0;
          pl.radarUntil = 0;
          pl.hasTeleport = false;
          this.territory.clearPlayerTrail(pl);
          const spawn = this.territory.spawnAtEmptyArea(pl.playerIndex, aliveNow);
          this.movement.initPlayer(pl, spawn.x, spawn.y, spawn.angle);
          this.state.territoryVersion++;
          this.scores.updateScores(this.state, this.territory);
          this.broadcast('territoryDelta', {
            ownerIndex: pl.playerIndex,
            cells: spawn.cells,
            clearedCells: [],
            version: this.state.territoryVersion,
            doubleActive: false
          });
          this.broadcast('playerRespawned', {
            sessionId: pl.sessionId,
            x: spawn.x,
            y: spawn.y,
            color: pl.color
          });
        }
      }
    }

    // 1. Step movement for all alive players
    for (const pl of playerList) {
      if (pl.alive) this.movement.stepPlayer(pl, dt, now);
    }

    // 2. Process territory & trail updates
    let territoryChanged = false;
    let lastCapturer: PlayerState | null = null;

    // Process staged 0.5 -> 1 -> 1.5 -> 2 AREA_BLAST circle captures
    for (let i = this.pendingBlasts.length - 1; i >= 0; i--) {
      const blast = this.pendingBlasts[i]!;
      const ownerPlayer = this.state.players.get(blast.sessionId);
      if (!ownerPlayer || !ownerPlayer.alive) {
        this.pendingBlasts.splice(i, 1);
        continue;
      }
      while (blast.stages.length > 0 && now >= blast.stages[0]!.at) {
        const st = blast.stages.shift()!;
        const captured = this.territory.claimCircle(blast.ownerIndex, blast.x, blast.y, st.rCells);
        if (captured.length > 0) {
          territoryChanged = true;
          lastCapturer = ownerPlayer;
          this.state.territoryVersion++;
          this.scores.addCaptureBonus(ownerPlayer, captured.length, now);
          this.broadcast('territoryDelta', {
            ownerIndex: blast.ownerIndex,
            cells: captured,
            clearedCells: [],
            version: this.state.territoryVersion,
            doubleActive: ownerPlayer.doubleUntil > now
          });
        }
      }
      if (blast.stages.length === 0) {
        this.pendingBlasts.splice(i, 1);
      }
    }

    for (const pl of playerList) {
      if (!pl.alive) continue;
      const { gx, gy } = this.territory.worldToGrid(pl.x, pl.y);
      const capture = this.territory.processPlayerStep(pl, playerList, gx, gy);

      if (capture && capture.capturedCells.length > 0) {
        territoryChanged = true;
        lastCapturer = pl;
        this.state.territoryVersion++;
        this.scores.addCaptureBonus(pl, capture.capturedCells.length, now);
        this.broadcast('territoryDelta', {
          ownerIndex: pl.playerIndex,
          cells: capture.capturedCells,
          clearedCells: capture.clearedOpponentCells,
          version: this.state.territoryVersion,
          doubleActive: pl.doubleUntil > now
        });
      }
    }

    if (territoryChanged) {
      this.scores.updateScores(this.state, this.territory);

      // Early 100% win check (in both Win Mode and Endless Mode)
      for (const pl of playerList) {
        if (pl.alive && pl.territoryPct >= 99.5) {
          this.finishMatch(pl.sessionId, `${pl.name} conquered 100% of the arena!`, false);
          return;
        }
      }

      // Eliminate any alive player whose territory reached 0 cells (base swallowed)
      for (const opp of playerList) {
        if (opp.alive && this.territory.countCells(opp.playerIndex) === 0) {
          opp.alive = false;
          this.territory.clearPlayerTrail(opp);
          if (lastCapturer && lastCapturer !== opp) lastCapturer.kills += 1;
          if (this.state.gameMode === 'endless') {
            opp.respawnAt = now + 3000;
          }
          this.broadcast('playerEliminated', {
            loserSessionId: opp.sessionId,
            winnerSessionId: lastCapturer && lastCapturer !== opp ? lastCapturer.sessionId : '',
            x: opp.x,
            y: opp.y,
            color: opp.color
          });
        }
      }
      if (this.state.gameMode === 'win') {
        const survivors = this.getAlivePlayers();
        if (survivors.length === 1) {
          const winner = survivors[0]!;
          this.pendingFinish = {
            at: now + 2200,
            winnerSessionId: winner.sessionId,
            reason: `${winner.name} conquered the last rival's base!`,
            isDraw: false
          };
          return;
        }
      }
    }

    // 3. Collision & elimination checks
    const collision = this.collision.checkCollisions(playerList, this.territory, now);
    if (collision) {
      if (collision.shieldBlockedSessionId) {
        const shielded = this.state.players.get(collision.shieldBlockedSessionId);
        if (shielded) {
          shielded.shieldUntil = 0;
          this.broadcast('shieldDeflect', {
            sessionId: shielded.sessionId,
            x: shielded.x,
            y: shielded.y
          });
        }
      } else if (collision.isDraw) {
        const survivors = this.getAlivePlayers();
        if (survivors.length <= 2) {
          this.scores.updateScores(this.state, this.territory);
          this.finishMatch('', collision.reason, true);
          return;
        }
      } else {
        const loser = this.state.players.get(collision.loserSessionId);
        const winner = this.state.players.get(collision.winnerSessionId);
        if (loser) {
          loser.alive = false;
          this.territory.clearPlayerTrail(loser);
          if (this.state.gameMode === 'endless') {
            loser.respawnAt = now + 3000;
          }
          const cleared = this.territory.clearPlayerTerritory(loser.playerIndex);
          if (cleared.length > 0) {
            this.state.territoryVersion++;
            this.broadcast('territoryDelta', {
              ownerIndex: 0,
              cells: [],
              clearedCells: cleared,
              version: this.state.territoryVersion,
              doubleActive: false
            });
          }
        }
        if (winner) winner.kills += 1;
        this.scores.updateScores(this.state, this.territory);
        this.broadcast('playerEliminated', {
          loserSessionId: collision.loserSessionId,
          winnerSessionId: collision.winnerSessionId,
          winnerName: winner ? winner.name : '',
          x: loser ? loser.x : 0,
          y: loser ? loser.y : 0,
          cutX: winner ? winner.x : (loser ? loser.x : 0),
          cutY: winner ? winner.y : (loser ? loser.y : 0),
          color: loser ? loser.color : '#ffffff'
        });

        if (this.state.gameMode === 'win') {
          const survivors = this.getAlivePlayers();
          if (survivors.length === 1) {
            this.pendingFinish = {
              at: now + 2200,
              winnerSessionId: survivors[0]!.sessionId,
              reason: collision.reason,
              isDraw: false
            };
            return;
          }
        }
      }
    }

    // 4. Power-up pickups and spawns
    const puEvent = this.powerUps.update(this.state, this.territory, now);
    if (puEvent.pickedUpBy && puEvent.kind) {
      this.broadcast('powerUpPickup', {
        sessionId: puEvent.pickedUpBy.sessionId,
        kind: puEvent.kind,
        x: puEvent.x,
        y: puEvent.y
      });
      if (puEvent.kind === 'AREA_BLAST' && typeof puEvent.x === 'number' && typeof puEvent.y === 'number') {
        const bx = puEvent.pickedUpBy.x;
        const by = puEvent.pickedUpBy.y;
        this.pendingBlasts.push({
          sessionId: puEvent.pickedUpBy.sessionId,
          ownerIndex: puEvent.pickedUpBy.playerIndex,
          x: bx,
          y: by,
          stages: [
            { at: now + 180, rCells: 2.0 },
            { at: now + 440, rCells: 4.0 },
            { at: now + 700, rCells: 6.0 },
            { at: now + 960, rCells: 8.0 }
          ]
        });
        this.broadcast('areaBlastFx', {
          sessionId: puEvent.pickedUpBy.sessionId,
          x: bx,
          y: by,
          color: puEvent.pickedUpBy.color,
          maxRadius: 160,
          durationMs: 1000
        });
      }
    }

    // 5. Match timer expiration (Win Mode only)
    if (this.state.gameMode === 'win' && this.state.timeLeft <= 0) {
      this.scores.updateScores(this.state, this.territory);
      const candidates = this.getAlivePlayers();
      const pool = candidates.length > 0 ? candidates : playerList;
      pool.sort((a, b) => b.territoryPct - a.territoryPct);
      const top = pool[0];
      const second = pool[1];
      if (!top || (second && Math.abs(top.territoryPct - second.territoryPct) < 0.005)) {
        this.finishMatch('', "Time's up! Equal top territory — DRAW!", true);
      } else {
        this.finishMatch(top.sessionId, `Time's up! ${top.name} controlled the most territory!`, false);
      }
    }
  }

  private finishMatch(winnerSessionId: string, reason: string, isDraw: boolean): void {
    this.state.phase = 'ended';
    this.syncRoomMetadata();
    this.state.isDraw = isDraw;
    this.state.winnerSessionId = isDraw ? '' : winnerSessionId;
    const winner = winnerSessionId ? this.state.players.get(winnerSessionId) : undefined;
    this.state.winnerName = winner ? winner.name : '';
    this.state.winnerColor = winner ? winner.color : '';
    this.state.winnerReason = reason;
    this.state.players.forEach(p => {
      p.ready = false;
    });

    this.broadcast('matchEnd', {
      isDraw,
      winnerSessionId: this.state.winnerSessionId,
      winnerName: this.state.winnerName,
      winnerColor: this.state.winnerColor,
      reason,
      duration: Math.round(this.state.matchDuration)
    });
  }

  private syncRoomMetadata(): void {
    const host = this.state.hostSessionId ? this.state.players.get(this.state.hostSessionId) : undefined;
    this.setMetadata({
      roomCode: this.state.roomCode,
      hostName: host ? host.name : 'Host',
      gameMode: this.state.gameMode,
      phase: this.state.phase
    });
  }

  private getAlivePlayers(): PlayerState[] {
    const out: PlayerState[] = [];
    this.state.players.forEach(p => {
      if (p.alive) out.push(p);
    });
    return out;
  }

  private getFirstConnectedPlayer(): PlayerState | undefined {
    let found: PlayerState | undefined;
    this.state.players.forEach(p => {
      if (!found && p.connected) found = p;
    });
    return found;
  }
}
