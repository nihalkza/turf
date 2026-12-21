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

export class TerritoryRoom extends Room<GameState> {
  private static activeCodes = new Set<string>();

  private movement = new MovementSystem();
  private territory = new TerritorySystem();
  private collision = new CollisionSystem();
  private powerUps = new PowerUpSystem();
  private scores = new ScoreSystem();
  private rateLimiter = new InputRateLimiter(45, 1000);

  private lastTickAt = Date.now();
  private countdownAccum = 0;

  onCreate(options: { roomCode?: string } = {}): void {
    this.maxClients = 2;
    this.autoDispose = true;

    const state = new GameState();
    let code = normalizeRoomCode(options.roomCode);
    if (!isValidRoomCode(code) || TerritoryRoom.activeCodes.has(code)) {
      code = generateRoomCode(TerritoryRoom.activeCodes);
    }
    TerritoryRoom.activeCodes.add(code);
    state.roomCode = code;
    this.setState(state);
    this.setMetadata({ roomCode: code });

    this.territory.reset();
    this.scores.reset();

    this.onMessage('ready', (client, payload: { ready?: boolean } = {}) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;
      if (this.state.phase !== 'lobby' && this.state.phase !== 'ended') return;
      player.ready = typeof payload.ready === 'boolean' ? payload.ready : !player.ready;
    });

    this.onMessage('startMatch', client => {
      if (client.sessionId !== this.state.hostSessionId) return;
      if (this.state.phase !== 'lobby') return;
      if (this.state.players.size !== 2) {
        client.send('roomError', { message: 'Need 2 players to start the match.' });
        return;
      }
      let allReady = true;
      this.state.players.forEach(p => {
        if (!p.ready) allReady = false;
      });
      if (!allReady) {
        client.send('roomError', { message: 'Both players must be ready.' });
        return;
      }
      this.beginMatchCountdown();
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
      player.trail.clear();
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

      if (this.state.players.size === 2) {
        let allReady = true;
        this.state.players.forEach(p => {
          if (!p.ready) allReady = false;
        });
        if (allReady) {
          this.beginMatchCountdown();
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

  onAuth(_client: Client, options: { create?: boolean; roomCode?: string } = {}): boolean {
    if (this.clients.length >= 2) {
      throw new ServerError(409, 'Room is already full (2/2 players).');
    }
    if (!options.create) {
      const supplied = normalizeRoomCode(options.roomCode);
      if (!supplied || supplied !== this.state.roomCode) {
        throw new ServerError(403, 'Invalid room code.');
      }
    }
    return true;
  }

  onJoin(client: Client, options: { name?: string } = {}): void {
    const usedIndices = new Set<number>();
    this.state.players.forEach(p => usedIndices.add(p.playerIndex));
    const playerIndex = usedIndices.has(1) ? 2 : 1;

    const player = new PlayerState();
    player.sessionId = client.sessionId;
    player.playerIndex = playerIndex;
    player.name = sanitizeName(options.name, `Player ${playerIndex}`);
    player.color = playerIndex === 1 ? '#00d4ff' : '#a855f7';
    player.ready = false;
    player.connected = true;
    player.alive = true;

    const start = this.territory.getStartPosition(playerIndex);
    this.movement.initPlayer(player, start.x, start.y, start.angle);

    this.state.players.set(client.sessionId, player);
    if (!this.state.hostSessionId) {
      this.state.hostSessionId = client.sessionId;
    }

    this.scores.updateScores(this.state, this.territory);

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
    if (!consented && inActiveMatch) {
      try {
        await this.allowReconnection(client, 20);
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
    this.movement.removePlayer(client.sessionId);

    if (inActiveMatch) {
      this.state.players.delete(client.sessionId);
      const opponent = this.getFirstConnectedPlayer();
      if (opponent) {
        this.finishMatch(opponent.sessionId, `${player.name} disconnected from the match.`, false);
      } else {
        this.state.phase = 'ended';
      }
      return;
    }

    this.state.players.delete(client.sessionId);
    if (this.state.hostSessionId === client.sessionId) {
      const nextHost = this.getFirstConnectedPlayer();
      this.state.hostSessionId = nextHost ? nextHost.sessionId : '';
    }
    this.state.players.forEach(p => {
      p.ready = false;
    });
  }

  onDispose(): void {
    TerritoryRoom.activeCodes.delete(this.state.roomCode);
  }

  private beginMatchCountdown(): void {
    this.territory.reset();
    this.scores.reset();
    this.state.powerUps.clear();
    this.state.territoryVersion++;

    this.state.winnerSessionId = '';
    this.state.winnerName = '';
    this.state.winnerColor = '';
    this.state.winnerReason = '';
    this.state.isDraw = false;
    this.state.timeLeft = MATCH_DURATION_SEC;
    this.state.matchDuration = 0;
    this.state.countdown = 3;
    this.countdownAccum = 0;
    this.state.phase = 'countdown';

    const now = Date.now();
    this.powerUps.reset(now);

    this.state.players.forEach(p => {
      p.alive = true;
      p.ready = false;
      p.kills = 0;
      p.trail.clear();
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

    this.state.timeLeft = Math.max(0, this.state.timeLeft - dt);
    this.state.matchDuration += dt;

    const playerList: PlayerState[] = [];
    this.state.players.forEach(p => playerList.push(p));

    if (playerList.length < 2) return;
    const p1 = playerList[0];
    const p2 = playerList[1];

    // 1. Step movement
    this.movement.stepPlayer(p1, dt, now);
    this.movement.stepPlayer(p2, dt, now);

    // 2. Process territory & trail updates
    let territoryChanged = false;
    for (const pl of playerList) {
      if (!pl.alive) continue;
      const opp = pl === p1 ? p2 : p1;
      const { gx, gy } = this.territory.worldToGrid(pl.x, pl.y);
      const capture = this.territory.processPlayerStep(pl, opp, gx, gy);

      if (capture && capture.capturedCells.length > 0) {
        territoryChanged = true;
        this.state.territoryVersion++;
        this.scores.addCaptureBonus(pl, capture.capturedCells.length, now);
        this.broadcast('territoryDelta', {
          ownerIndex: pl.playerIndex,
          cells: capture.capturedCells,
          clearedCells: capture.clearedOpponentCells,
          version: this.state.territoryVersion,
          doubleActive: pl.doubleUntil > now
        });

        if (capture.opponentCellCount === 0) {
          this.scores.updateScores(this.state, this.territory);
          this.finishMatch(pl.sessionId, `${pl.name} conquered 100% of ${opp.name}'s territory!`, false);
          return;
        }
      }
    }

    if (territoryChanged) {
      this.scores.updateScores(this.state, this.territory);
    }

    // 3. Collision & elimination checks
    const collision = this.collision.checkCollisions(playerList, this.territory, now);
    if (collision) {
      if (collision.shieldBlockedSessionId) {
        const shielded = this.state.players.get(collision.shieldBlockedSessionId);
        if (shielded) {
          shielded.shieldUntil = 0; // Shield consumed on block
          this.broadcast('shieldDeflect', {
            sessionId: shielded.sessionId,
            x: shielded.x,
            y: shielded.y
          });
        }
      } else if (collision.isDraw) {
        this.scores.updateScores(this.state, this.territory);
        this.finishMatch('', collision.reason, true);
        return;
      } else {
        const loser = this.state.players.get(collision.loserSessionId);
        const winner = this.state.players.get(collision.winnerSessionId);
        if (loser) loser.alive = false;
        if (winner) winner.kills += 1;
        this.scores.updateScores(this.state, this.territory);
        this.broadcast('playerEliminated', {
          loserSessionId: collision.loserSessionId,
          winnerSessionId: collision.winnerSessionId,
          x: loser ? loser.x : 0,
          y: loser ? loser.y : 0,
          color: loser ? loser.color : '#ffffff'
        });
        this.finishMatch(collision.winnerSessionId, collision.reason, false);
        return;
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
    }

    // 5. Match timer expiration
    if (this.state.timeLeft <= 0) {
      this.scores.updateScores(this.state, this.territory);
      if (Math.abs(p1.territoryPct - p2.territoryPct) < 0.005) {
        this.finishMatch('', "Time's up! Equal territory — DRAW!", true);
      } else {
        const winner = p1.territoryPct > p2.territoryPct ? p1 : p2;
        this.finishMatch(winner.sessionId, `Time's up! ${winner.name} controlled more territory!`, false);
      }
    }
  }

  private finishMatch(winnerSessionId: string, reason: string, isDraw: boolean): void {
    this.state.phase = 'ended';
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

  private getFirstConnectedPlayer(): PlayerState | undefined {
    let found: PlayerState | undefined;
    this.state.players.forEach(p => {
      if (!found && p.connected) found = p;
    });
    return found;
  }
}
