import { PlayerState } from '../schemas/PlayerState';
import { CELL_SIZE } from './MovementSystem';
import { TerritorySystem } from './TerritorySystem';

export interface EliminationEvent {
  winnerSessionId: string;
  loserSessionId: string;
  reason: string;
  isDraw?: boolean;
  shieldBlockedSessionId?: string;
}

export class CollisionSystem {
  checkCollisions(
    players: PlayerState[],
    territory: TerritorySystem,
    now: number
  ): EliminationEvent | null {
    if (players.length < 2) return null;
    const p1 = players[0];
    const p2 = players[1];
    if (!p1.alive || !p2.alive) return null;

    const g1 = territory.worldToGrid(p1.x, p1.y);
    const g2 = territory.worldToGrid(p2.x, p2.y);

    // 1. Opponent trail cut checks (P1 cuts P2's trail, P2 cuts P1's trail)
    if (this.hitsTrail(g1.gx, g1.gy, p2, 0)) {
      if (p2.shieldUntil > now) {
        return { winnerSessionId: '', loserSessionId: '', reason: 'SHIELD_BLOCKED', shieldBlockedSessionId: p2.sessionId };
      }
      return {
        winnerSessionId: p1.sessionId,
        loserSessionId: p2.sessionId,
        reason: `${p1.name} sliced ${p2.name}'s trail!`
      };
    }

    if (this.hitsTrail(g2.gx, g2.gy, p1, 0)) {
      if (p1.shieldUntil > now) {
        return { winnerSessionId: '', loserSessionId: '', reason: 'SHIELD_BLOCKED', shieldBlockedSessionId: p1.sessionId };
      }
      return {
        winnerSessionId: p2.sessionId,
        loserSessionId: p1.sessionId,
        reason: `${p2.name} sliced ${p1.name}'s trail!`
      };
    }

    // 2. Self-trail collision (skip most recent 3 cells so tight turns are safe)
    if (p1.trail.length >= 6 && this.hitsTrail(g1.gx, g1.gy, p1, 4)) {
      if (p1.shieldUntil <= now) {
        return {
          winnerSessionId: p2.sessionId,
          loserSessionId: p1.sessionId,
          reason: `${p1.name} crossed their own trail!`
        };
      }
    }

    if (p2.trail.length >= 6 && this.hitsTrail(g2.gx, g2.gy, p2, 4)) {
      if (p2.shieldUntil <= now) {
        return {
          winnerSessionId: p1.sessionId,
          loserSessionId: p2.sessionId,
          reason: `${p2.name} crossed their own trail!`
        };
      }
    }

    // 3. Head-to-head collision outside both home territories
    const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
    if (dist < CELL_SIZE * 0.85) {
      const o1 = territory.getOwnerAtGrid(g1.gx, g1.gy);
      const o2 = territory.getOwnerAtGrid(g2.gx, g2.gy);
      const p1Safe = o1 === p1.playerIndex;
      const p2Safe = o2 === p2.playerIndex;

      if (p1Safe && !p2Safe) {
        return {
          winnerSessionId: p1.sessionId,
          loserSessionId: p2.sessionId,
          reason: `${p1.name} defended their turf in a head-on clash!`
        };
      }
      if (p2Safe && !p1Safe) {
        return {
          winnerSessionId: p2.sessionId,
          loserSessionId: p1.sessionId,
          reason: `${p2.name} defended their turf in a head-on clash!`
        };
      }
      if (!p1Safe && !p2Safe) {
        const s1 = p1.shieldUntil > now;
        const s2 = p2.shieldUntil > now;
        if (s1 && !s2) {
          return { winnerSessionId: p1.sessionId, loserSessionId: p2.sessionId, reason: `${p1.name}'s Shield won the clash!` };
        }
        if (s2 && !s1) {
          return { winnerSessionId: p2.sessionId, loserSessionId: p1.sessionId, reason: `${p2.name}'s Shield won the clash!` };
        }
        if (p1.territoryPct > p2.territoryPct) {
          return { winnerSessionId: p1.sessionId, loserSessionId: p2.sessionId, reason: 'Head-on collision (higher territory wins)!' };
        }
        if (p2.territoryPct > p1.territoryPct) {
          return { winnerSessionId: p2.sessionId, loserSessionId: p1.sessionId, reason: 'Head-on collision (higher territory wins)!' };
        }
        return { winnerSessionId: '', loserSessionId: '', reason: 'Mutual head-on elimination!', isDraw: true };
      }
    }

    return null;
  }

  private hitsTrail(gx: number, gy: number, victim: PlayerState, skipTailCount: number): boolean {
    const limit = victim.trail.length - skipTailCount;
    for (let i = 0; i < limit; i++) {
      const tp = victim.trail[i];
      if (tp && tp.gx === gx && tp.gy === gy) return true;
    }
    return false;
  }
}
