import { GameState } from '../schemas/GameState';
import { PlayerState } from '../schemas/PlayerState';
import { TerritorySystem } from './TerritorySystem';

export class ScoreSystem {
  private bonusPoints = new Map<string, number>();

  reset(): void {
    this.bonusPoints.clear();
  }

  addCaptureBonus(player: PlayerState, capturedCount: number, now: number): void {
    const mult = player.doubleUntil > now ? 2 : 1;
    const prev = this.bonusPoints.get(player.sessionId) || 0;
    this.bonusPoints.set(player.sessionId, prev + capturedCount * 10 * mult);
  }

  updateScores(state: GameState, territory: TerritorySystem): void {
    state.players.forEach(player => {
      const owned = territory.countCells(player.playerIndex);
      player.territoryPct = Number(((owned / territory.validCellCount) * 100).toFixed(2));
      const bonus = this.bonusPoints.get(player.sessionId) || 0;
      player.score = owned * 10 + bonus;
    });
  }
}
