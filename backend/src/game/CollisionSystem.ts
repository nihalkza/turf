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
    const alive = players.filter(p => p.alive);
    if (alive.length < 2) return null;

    // 1. Opponent trail cut checks across all alive pairs (self-trail, teammate, and Ghost-mode are immune)
    for (const attacker of alive) {
      if (attacker.ghostUntil > now) continue;
      const ga = territory.worldToGrid(attacker.x, attacker.y);
      for (const victim of alive) {
        if (attacker === victim) continue;
        if (attacker.team > 0 && attacker.team === victim.team) continue;
        if (victim.ghostUntil > now) continue;
        const vCells = territory.getTrailCells(victim.sessionId);
        if (vCells.length === 0) continue;
        if (this.hitsTrail(ga.gx, ga.gy, vCells, 0)) {
          if (victim.shieldUntil > now) {
            return {
              winnerSessionId: '',
              loserSessionId: '',
              reason: 'SHIELD_BLOCKED',
              shieldBlockedSessionId: victim.sessionId
            };
          }
          return {
            winnerSessionId: attacker.sessionId,
            loserSessionId: victim.sessionId,
            reason: `${attacker.name} sliced ${victim.name}'s trail!`
          };
        }
      }
    }

    // 2. Head-to-head collision across all alive pairs
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const p1 = alive[i]!;
        const p2 = alive[j]!;
        if (p1.team > 0 && p1.team === p2.team) continue;
        if (p1.ghostUntil > now || p2.ghostUntil > now) continue;
        const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        if (dist >= CELL_SIZE * 0.85) continue;

        const g1 = territory.worldToGrid(p1.x, p1.y);
        const g2 = territory.worldToGrid(p2.x, p2.y);
        const o1 = territory.getOwnerAtGrid(g1.gx, g1.gy);
        const o2 = territory.getOwnerAtGrid(g2.gx, g2.gy);
        const p1Safe =
          o1 === p1.playerIndex ||
          (p1.team > 0 && alive.some(a => a.team === p1.team && a.playerIndex === o1));
        const p2Safe =
          o2 === p2.playerIndex ||
          (p2.team > 0 && alive.some(a => a.team === p2.team && a.playerIndex === o2));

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
    }

    return null;
  }

  private hitsTrail(gx: number, gy: number, cells: Array<{ gx: number; gy: number }>, skipTailCount: number): boolean {
    const limit = cells.length - skipTailCount;
    for (let i = 0; i < limit; i++) {
      const tp = cells[i];
      if (tp && tp.gx === gx && tp.gy === gy) return true;
    }
    return false;
  }
}
