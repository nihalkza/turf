import { GameState, PowerUpItem, PowerUpType } from '../schemas/GameState';
import { PlayerState } from '../schemas/PlayerState';
import { CELL_SIZE, GRID_SIZE } from './MovementSystem';
import { TerritorySystem } from './TerritorySystem';

const POWERUP_TYPES: PowerUpType[] = [
  'SPEED',
  'SHIELD',
  'TELEPORT',
  'DOUBLE_CAPTURE',
  'RADAR',
  'ZOOM_OUT',
  'AREA_BLAST',
  'MAGNET',
  'GHOST',
  'FREEZE'
];
const MAX_ACTIVE_POWERUPS = 5;
const SPAWN_INTERVAL_MS = 7500;
const AREA_BLAST_INTERVAL_MS = 10000;

export const POWERUP_DURATIONS_MS = {
  SPEED: 5000,
  SHIELD: 5000,
  DOUBLE_CAPTURE: 8000,
  RADAR: 6000,
  ZOOM_OUT: 8000,
  MAGNET: 8000,
  GHOST: 5000,
  ICE_FREEZE: 3000,
  AREA_BLAST_FREEZE: 1020,
  TELEPORT_COOLDOWN: 10000
};

export class PowerUpSystem {
  private nextSpawnAt = 0;
  private nextAreaBlastAt = 0;
  private counter = 0;

  reset(now: number): void {
    this.nextSpawnAt = now + 4000;
    this.nextAreaBlastAt = now + 5000;
    this.counter = 0;
  }

  update(state: GameState, territory: TerritorySystem, now: number): { pickedUpBy?: PlayerState; kind?: PowerUpType; x?: number; y?: number } {
    // 0. Magnet pulls nearby power-ups toward magnetized players
    for (let i = 0; i < state.powerUps.length; i++) {
      const pu = state.powerUps[i];
      if (!pu) continue;
      let nearest: PlayerState | null = null;
      let nearestDist = CELL_SIZE * 5.5;
      state.players.forEach(p => {
        if (!p.alive || p.magnetUntil <= now) return;
        const d = Math.hypot(p.x - pu.x, p.y - pu.y);
        if (d < nearestDist && d > 1) {
          nearestDist = d;
          nearest = p;
        }
      });
      if (nearest) {
        const np = nearest as PlayerState;
        const pull = Math.min(nearestDist, 14);
        pu.x += ((np.x - pu.x) / nearestDist) * pull;
        pu.y += ((np.y - pu.y) / nearestDist) * pull;
      }
    }

    // 1. Check pickups
    for (let i = state.powerUps.length - 1; i >= 0; i--) {
      const pu = state.powerUps[i];
      if (!pu) continue;
      let pickedBy: PlayerState | null = null;
      state.players.forEach(p => {
        if (!pickedBy && p.alive && Math.hypot(p.x - pu.x, p.y - pu.y) < CELL_SIZE * 1.25) {
          pickedBy = p;
        }
      });

      if (pickedBy) {
        const kind = pu.kind;
        const px = pu.x;
        const py = pu.y;
        this.applyPowerUp(state, pickedBy, kind, now);
        state.powerUps.splice(i, 1);
        return { pickedUpBy: pickedBy, kind, x: px, y: py };
      }
    }

    // 2. Guaranteed 4x4 AREA_BLAST spawn every 10 seconds
    if (now >= this.nextAreaBlastAt) {
      this.nextAreaBlastAt = now + AREA_BLAST_INTERVAL_MS;
      const hasBlast = state.powerUps.some(p => p && p.kind === 'AREA_BLAST');
      if (!hasBlast && state.powerUps.length < MAX_ACTIVE_POWERUPS + 1) {
        this.spawnOne(state, territory, 'AREA_BLAST');
      }
    }

    // 3. Random spawning
    if (now >= this.nextSpawnAt && state.powerUps.length < MAX_ACTIVE_POWERUPS) {
      this.nextSpawnAt = now + SPAWN_INTERVAL_MS;
      this.spawnOne(state, territory);
    }

    return {};
  }

  private applyPowerUp(state: GameState, player: PlayerState, kind: PowerUpType, now: number): void {
    switch (kind) {
      case 'SPEED':
        player.speedUntil = now + POWERUP_DURATIONS_MS.SPEED;
        break;
      case 'SHIELD':
        player.shieldUntil = now + POWERUP_DURATIONS_MS.SHIELD;
        break;
      case 'DOUBLE_CAPTURE':
        player.doubleUntil = now + POWERUP_DURATIONS_MS.DOUBLE_CAPTURE;
        break;
      case 'RADAR':
        player.radarUntil = now + POWERUP_DURATIONS_MS.RADAR;
        break;
      case 'ZOOM_OUT':
        player.zoomOutUntil = now + POWERUP_DURATIONS_MS.ZOOM_OUT;
        break;
      case 'AREA_BLAST':
        player.freezeUntil = now + POWERUP_DURATIONS_MS.AREA_BLAST_FREEZE;
        break;
      case 'MAGNET':
        player.magnetUntil = now + POWERUP_DURATIONS_MS.MAGNET;
        break;
      case 'GHOST':
        player.ghostUntil = now + POWERUP_DURATIONS_MS.GHOST;
        break;
      case 'FREEZE':
        state.players.forEach(opp => {
          if (!opp.alive || opp.sessionId === player.sessionId) return;
          if (player.team > 0 && opp.team === player.team) return;
          opp.iceFreezeUntil = now + POWERUP_DURATIONS_MS.ICE_FREEZE;
        });
        break;
      case 'TELEPORT':
        player.hasTeleport = true;
        break;
    }
  }

  private spawnOne(state: GameState, territory: TerritorySystem, forcedKind?: PowerUpType): void {
    for (let attempt = 0; attempt < 35; attempt++) {
      const gx = 4 + Math.floor(Math.random() * (GRID_SIZE - 8));
      const gy = 4 + Math.floor(Math.random() * (GRID_SIZE - 8));
      if (!territory.validMask[gy * GRID_SIZE + gx]) continue;
      const x = gx * CELL_SIZE + CELL_SIZE * 0.5;
      const y = gy * CELL_SIZE + CELL_SIZE * 0.5;

      let tooClose = false;
      state.players.forEach(p => {
        if (Math.hypot(p.x - x, p.y - y) < CELL_SIZE * 8) tooClose = true;
      });
      if (tooClose) continue;

      const item = new PowerUpItem();
      item.id = `pu_${++this.counter}`;
      item.kind = forcedKind || POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
      item.gx = gx;
      item.gy = gy;
      item.x = x;
      item.y = y;
      state.powerUps.push(item);
      return;
    }
  }
}
