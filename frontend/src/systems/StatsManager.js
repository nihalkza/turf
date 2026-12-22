const STORAGE_KEY = 'tt_player_stats_v1';

const DEFAULT_STATS = {
  matches: 0,
  wins: 0,
  defeats: 0,
  totalKills: 0,
  bestKillsInMatch: 0,
  bestTerritoryPct: 0,
  winStreak: 0,
  bestStreak: 0,
  powerUpsCollected: 0
};

class StatsManager {
  constructor() {
    this.stats = this.load();
    this.currentMatchKills = 0;
  }

  load() {
    try {
      if (typeof localStorage === 'undefined') return { ...DEFAULT_STATS };
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_STATS };
      return { ...DEFAULT_STATS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_STATS };
    }
  }

  save() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.stats));
      }
    } catch {
      // ignore storage quota errors
    }
  }

  startMatch() {
    this.currentMatchKills = 0;
  }

  recordKill() {
    this.currentMatchKills += 1;
    this.stats.totalKills += 1;
    if (this.currentMatchKills > this.stats.bestKillsInMatch) {
      this.stats.bestKillsInMatch = this.currentMatchKills;
    }
    this.save();
  }

  recordPowerUp() {
    this.stats.powerUpsCollected += 1;
    this.save();
  }

  recordMatchEnd({ won, isDraw, territoryPct }) {
    this.stats.matches += 1;
    if (!isDraw) {
      if (won) {
        this.stats.wins += 1;
        this.stats.winStreak += 1;
        if (this.stats.winStreak > this.stats.bestStreak) {
          this.stats.bestStreak = this.stats.winStreak;
        }
      } else {
        this.stats.defeats += 1;
        this.stats.winStreak = 0;
      }
    }
    if (typeof territoryPct === 'number' && territoryPct > this.stats.bestTerritoryPct) {
      this.stats.bestTerritoryPct = Number(territoryPct.toFixed(1));
    }
    this.currentMatchKills = 0;
    this.save();
  }

  getStats() {
    const winRate = this.stats.matches > 0 ? Math.round((this.stats.wins / this.stats.matches) * 100) : 0;
    return { ...this.stats, winRate };
  }

  reset() {
    this.stats = { ...DEFAULT_STATS };
    this.currentMatchKills = 0;
    this.save();
  }
}

export const statsManager = new StatsManager();
