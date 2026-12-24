import { PlayerState, TrailPoint } from '../schemas/PlayerState';
import { ArenaShapeParams, isGridCellInArena, parseArenaParams } from './ArenaShape';
import { CELL_SIZE, GRID_SIZE } from './MovementSystem';

export interface CaptureResult {
  capturedCells: number[];
  clearedOpponentCells: number[];
  opponentIndex: number;
  opponentCellCount: number;
}

export class TerritorySystem {
  public readonly width = GRID_SIZE;
  public readonly height = GRID_SIZE;
  public readonly totalCells = GRID_SIZE * GRID_SIZE;
  public readonly grid = new Uint8Array(GRID_SIZE * GRID_SIZE);
  public readonly validMask = new Uint8Array(GRID_SIZE * GRID_SIZE);
  public validCellCount: number = 0;
  private arenaShape = 'circle';
  private arenaParams: ArenaShapeParams = parseArenaParams('circle');
  private trailCells = new Map<string, Array<{ gx: number; gy: number }>>();

  constructor() {
    this.setArenaShape('circle');
  }

  setArenaShape(shape: string, paramsJson?: string): void {
    this.arenaShape = shape || 'circle';
    this.arenaParams = parseArenaParams(this.arenaShape, paramsJson);
    this.validMask.fill(0);
    let valid = 0;
    for (let gy = 0; gy < GRID_SIZE; gy++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        if (isGridCellInArena(gx, gy, this.arenaShape, this.arenaParams)) {
          this.validMask[gy * GRID_SIZE + gx] = 1;
          valid++;
        }
      }
    }
    this.validCellCount = valid;
  }

  private readonly spawnCenters: Array<{ gx: number; gy: number; angle: number }> = [
    { gx: 20, gy: 24, angle: 0.4 },
    { gx: 79, gy: 24, angle: Math.PI - 0.4 },
    { gx: 79, gy: 75, angle: Math.PI + 0.4 },
    { gx: 20, gy: 75, angle: -0.4 },
    { gx: 50, gy: 50, angle: -Math.PI / 2 }
  ];
  private spawnStarts = new Map<number, { gx: number; gy: number; angle: number }>();

  reset(activeIndices: number[] = [1, 2], randomize = true): void {
    this.grid.fill(0);
    this.trailCells.clear();
    this.spawnStarts.clear();
    const c = (GRID_SIZE - 1) * 0.5;
    const placed: Array<{ gx: number; gy: number }> = [];

    for (const idx of activeIndices) {
      let chosen: { gx: number; gy: number } | null = null;
      if (randomize) {
        let bestDist = -1;
        for (let attempt = 0; attempt < 80; attempt++) {
          const ang = Math.random() * Math.PI * 2;
          const rad = GRID_SIZE * 0.1 + Math.sqrt(Math.random()) * (GRID_SIZE * 0.3);
          const gx = Math.round(c + Math.cos(ang) * rad);
          const gy = Math.round(c + Math.sin(ang) * rad);
          if (!this.isCircleCompletelyEmpty(gx, gy, 3)) continue;

          let minSep = placed.length === 0 ? 60 : Infinity;
          for (const p of placed) {
            minSep = Math.min(minSep, Math.hypot(p.gx - gx, p.gy - gy));
          }
          if (minSep > bestDist) {
            bestDist = minSep;
            chosen = { gx, gy };
            if (minSep >= GRID_SIZE * 0.25) break;
          }
        }
      }

      const fallback = this.spawnCenters[(idx - 1) % this.spawnCenters.length]!;
      const finalSpot = chosen || { gx: fallback.gx, gy: fallback.gy };
      placed.push(finalSpot);
      this.paintBlock(finalSpot.gx, finalSpot.gy, 3, idx);
      this.spawnStarts.set(idx, {
        gx: finalSpot.gx,
        gy: finalSpot.gy,
        angle: Math.atan2(c - finalSpot.gy, c - finalSpot.gx)
      });
    }
  }

  getTrailCells(sessionId: string): Array<{ gx: number; gy: number }> {
    return this.trailCells.get(sessionId) || [];
  }

  clearPlayerTrail(player: PlayerState): void {
    player.trail.clear();
    this.trailCells.delete(player.sessionId);
  }

  private paintBlock(cx: number, cy: number, radius: number, owner: number): void {
    const rSq = (radius + 0.5) * (radius + 0.5);
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > rSq) continue;
        const gx = cx + dx;
        const gy = cy + dy;
        const idx = gy * this.width + gx;
        if (gx >= 0 && gx < this.width && gy >= 0 && gy < this.height && this.validMask[idx]) {
          this.grid[idx] = owner;
        }
      }
    }
  }

  getStartPosition(playerIndex: number): { x: number; y: number; angle: number } {
    const sp = this.spawnStarts.get(playerIndex) || this.spawnCenters[(playerIndex - 1) % this.spawnCenters.length] || this.spawnCenters[0]!;
    return {
      x: sp.gx * CELL_SIZE + CELL_SIZE * 0.5,
      y: sp.gy * CELL_SIZE + CELL_SIZE * 0.5,
      angle: sp.angle
    };
  }

  private isCircleCompletelyEmpty(cx: number, cy: number, radius: number): boolean {
    const rSq = (radius + 0.5) * (radius + 0.5);
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > rSq) continue;
        const gx = cx + dx;
        const gy = cy + dy;
        if (gx < 1 || gy < 1 || gx >= this.width - 1 || gy >= this.height - 1) return false;
        const idx = gy * this.width + gx;
        if (!this.validMask[idx] || this.grid[idx] !== 0) return false;
      }
    }
    return true;
  }

  clearPlayerTerritory(ownerIndex: number): number[] {
    const cleared: number[] = [];
    for (let i = 0; i < this.totalCells; i++) {
      if (this.grid[i] === ownerIndex) {
        this.grid[i] = 0;
        cleared.push(i);
      }
    }
    return cleared;
  }

  /**
   * Transfers all territory and the trail segment from the cut point back to the opponent's base (Fun Mode).
   * Front trail points between cut point and opponent's face disappear instead of converting.
   */
  transferPlayerTerritory(
    fromOwnerIndex: number,
    toOwnerIndex: number,
    loser?: PlayerState,
    cutX?: number,
    cutY?: number
  ): number[] {
    const transferred: number[] = [];
    for (let i = 0; i < this.totalCells; i++) {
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
          const { gx, gy } = this.worldToGrid(cutX, cutY);
          let bestDist = Infinity;
          for (let i = 0; i < cells.length; i++) {
            const d = (cells[i]!.gx - gx) ** 2 + (cells[i]!.gy - gy) ** 2;
            if (d < bestDist) {
              bestDist = d;
              cutIdx = i;
            }
          }
        }
        // cells[0] is at the base (9), cells[cutIdx] is the cut point (4); cells[cutIdx+1..] (1..3) vanish
        for (let i = 0; i <= cutIdx; i++) {
          const c = cells[i]!;
          const idx = c.gy * this.width + c.gx;
          if (this.validMask[idx] && this.grid[idx] !== toOwnerIndex) {
            this.grid[idx] = toOwnerIndex;
            transferred.push(idx);
          }
        }
      }
    }
    return transferred;
  }

  /**
   * Finds a strictly empty circular area far from alive players; returns canSpawn=false if none exists.
   */
  spawnAtEmptyArea(
    ownerIndex: number,
    alivePlayers: PlayerState[]
  ): { canSpawn: boolean; x: number; y: number; angle: number; cells: number[] } {
    const c = (GRID_SIZE - 1) * 0.5;
    for (const radius of [3, 2]) {
      let bestGx = -1;
      let bestGy = -1;
      let bestScore = -1;

      const scoreCandidate = (gx: number, gy: number) => {
        if (!this.isCircleCompletelyEmpty(gx, gy, radius)) return;
        let minD = alivePlayers.length === 0 ? 40 : Infinity;
        for (const p of alivePlayers) {
          const pg = this.worldToGrid(p.x, p.y);
          minD = Math.min(minD, Math.hypot(pg.gx - gx, pg.gy - gy));
        }
        if (minD > bestScore) {
          bestScore = minD;
          bestGx = gx;
          bestGy = gy;
        }
      };

      for (let attempt = 0; attempt < 90; attempt++) {
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.sqrt(Math.random()) * (GRID_SIZE * 0.42);
        scoreCandidate(Math.round(c + Math.cos(ang) * rad), Math.round(c + Math.sin(ang) * rad));
      }

      if (bestGx === -1) {
        for (let gy = 4; gy < this.height - 4; gy += 3) {
          for (let gx = 4; gx < this.width - 4; gx += 3) {
            scoreCandidate(gx, gy);
          }
        }
      }

      if (bestGx !== -1) {
        const cells: number[] = [];
        const rSq = (radius + 0.5) * (radius + 0.5);
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            if (dx * dx + dy * dy > rSq) continue;
            const gx = bestGx + dx;
            const gy = bestGy + dy;
            const idx = gy * this.width + gx;
            if (gx >= 0 && gx < this.width && gy >= 0 && gy < this.height && this.validMask[idx]) {
              this.grid[idx] = ownerIndex;
              cells.push(idx);
            }
          }
        }
        const angle = Math.atan2(c - bestGy, c - bestGx);
        return {
          canSpawn: true,
          x: bestGx * CELL_SIZE + CELL_SIZE * 0.5,
          y: bestGy * CELL_SIZE + CELL_SIZE * 0.5,
          angle,
          cells
        };
      }
    }

    return { canSpawn: false, x: 0, y: 0, angle: 0, cells: [] };
  }

  worldToGrid(x: number, y: number): { gx: number; gy: number } {
    let gx = Math.max(0, Math.min(this.width - 1, Math.floor(x / CELL_SIZE)));
    let gy = Math.max(0, Math.min(this.height - 1, Math.floor(y / CELL_SIZE)));
    if (!this.validMask[gy * this.width + gx]) {
      const c = (this.width - 1) * 0.5;
      const dx = gx - c;
      const dy = gy - c;
      const d = Math.hypot(dx, dy);
      if (d > 0) {
        for (let step = 1; step <= 4; step++) {
          const sx = Math.max(0, Math.min(this.width - 1, Math.round(c + (dx / d) * Math.max(0, d - step))));
          const sy = Math.max(0, Math.min(this.height - 1, Math.round(c + (dy / d) * Math.max(0, d - step))));
          if (this.validMask[sy * this.width + sx]) {
            gx = sx;
            gy = sy;
            break;
          }
        }
      }
    }
    return { gx, gy };
  }

  getOwnerAtGrid(gx: number, gy: number): number {
    if (gx < 0 || gy < 0 || gx >= this.width || gy >= this.height) return 0;
    return this.grid[gy * this.width + gx];
  }

  getOwnerAtWorld(x: number, y: number): number {
    const { gx, gy } = this.worldToGrid(x, y);
    return this.grid[gy * this.width + gx];
  }

  countCells(ownerIndex: number): number {
    let count = 0;
    for (let i = 0; i < this.totalCells; i++) {
      if (this.grid[i] === ownerIndex) count++;
    }
    return count;
  }

  /**
   * Finds a safe cell inside the player's own territory for the Teleport power-up.
   */
  findRandomOwnedPosition(ownerIndex: number): { x: number; y: number } | null {
    const candidates: number[] = [];
    for (let i = 0; i < this.totalCells; i++) {
      if (this.grid[i] === ownerIndex) candidates.push(i);
    }
    if (candidates.length === 0) return null;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    const gx = pick % this.width;
    const gy = (pick - gx) / this.width;
    return {
      x: gx * CELL_SIZE + CELL_SIZE * 0.5,
      y: gy * CELL_SIZE + CELL_SIZE * 0.5
    };
  }

  /**
   * Encodes the 100x100 grid as run-length pairs [owner, count, ...].
   */
  encodeRle(): number[] {
    const rle: number[] = [];
    let cur = this.grid[0];
    let run = 1;
    for (let i = 1; i < this.totalCells; i++) {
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

  private getAlliedIndices(player: PlayerState, allPlayers: PlayerState[]): Set<number> {
    const allied = new Set<number>([player.playerIndex]);
    if (player.team > 0) {
      for (const p of allPlayers) {
        if (p.team === player.team) allied.add(p.playerIndex);
      }
    }
    return allied;
  }

  /**
   * Advances smooth visual trail + 4-connected grid trail, or triggers capture on return.
   */
  processPlayerStep(
    player: PlayerState,
    allPlayers: PlayerState[],
    gx: number,
    gy: number
  ): CaptureResult | null {
    const idx = gy * this.width + gx;
    const owner = this.grid[idx];
    const allied = this.getAlliedIndices(player, allPlayers);
    let cellsList = this.trailCells.get(player.sessionId);

    if (!allied.has(owner)) {
      // 1. Update smooth world-space trail (no grid staircase!)
      const sx = Math.round(player.x);
      const sy = Math.round(player.y);
      const vLen = player.trail.length;
      if (vLen === 0) {
        this.pushVisualTrailPoint(player, sx, sy);
      } else {
        const lastV = player.trail[vLen - 1];
        if (lastV && Math.hypot(sx - lastV.x, sy - lastV.y) >= 10) {
          this.pushVisualTrailPoint(player, sx, sy);
        }
      }

      // 2. Update 4-connected grid trail for accurate capture & collision
      if (!cellsList) {
        cellsList = [];
        this.trailCells.set(player.sessionId, cellsList);
      }
      const cLen = cellsList.length;
      if (cLen === 0) {
        cellsList.push({ gx, gy });
      } else {
        const last = cellsList[cLen - 1];
        if (last && (last.gx !== gx || last.gy !== gy)) {
          if (Math.abs(gx - last.gx) + Math.abs(gy - last.gy) > 1) {
            this.bridgeTrail(player, cellsList, last.gx, last.gy, gx, gy);
          } else {
            cellsList.push({ gx, gy });
          }
        }
      }
      return null;
    }

    // Returned inside own territory with an active trail -> capture enclosed area!
    if (!cellsList || cellsList.length === 0) {
      if (player.trail.length > 0) player.trail.clear();
      return null;
    }

    const capturedCells: number[] = [];
    const touchedOwners = new Set<number>();

    for (let i = 0; i < cellsList.length; i++) {
      const tp = cellsList[i];
      if (!tp) continue;
      const tIdx = tp.gy * this.width + tp.gx;
      const prev = this.grid[tIdx];
      if (!allied.has(prev)) {
        if (prev > 0) touchedOwners.add(prev);
        this.grid[tIdx] = player.playerIndex;
        capturedCells.push(tIdx);
      }
    }

    // Padded (W+2)x(H+2) exterior BFS flood fill to find all enclosed cells
    const pw = this.width + 2;
    const ph = this.height + 2;
    const visited = new Uint8Array(pw * ph);
    const queue = new Int32Array(pw * ph);
    let head = 0;
    let tail = 0;

    visited[0] = 1;
    queue[tail++] = 0;

    while (head < tail) {
      const cur = queue[head++];
      const lx = cur % pw;
      const ly = (cur - lx) / pw;

      if (lx > 0) this.tryEnqueueOutside(cur - 1, lx - 1, ly, allied, visited, queue, () => tail++);
      if (lx < pw - 1) this.tryEnqueueOutside(cur + 1, lx + 1, ly, allied, visited, queue, () => tail++);
      if (ly > 0) this.tryEnqueueOutside(cur - pw, lx, ly - 1, allied, visited, queue, () => tail++);
      if (ly < ph - 1) this.tryEnqueueOutside(cur + pw, lx, ly + 1, allied, visited, queue, () => tail++);
    }

    for (let cy = 0; cy < this.height; cy++) {
      for (let cx = 0; cx < this.width; cx++) {
        const lIdx = (cy + 1) * pw + (cx + 1);
        if (!visited[lIdx]) {
          const gIdx = cy * this.width + cx;
          if (!this.validMask[gIdx]) continue;
          const prev = this.grid[gIdx];
          if (!allied.has(prev)) {
            if (prev > 0) touchedOwners.add(prev);
            this.grid[gIdx] = player.playerIndex;
            capturedCells.push(gIdx);
          }
        }
      }
    }

    this.clearPlayerTrail(player);

    // Magnet power-up: expand captured cells outward by a 1-cell magnetic halo
    if (player.magnetUntil > Date.now() && capturedCells.length > 0) {
      const baseSnap = capturedCells.slice();
      for (const cIdx of baseSnap) {
        const cx = cIdx % this.width;
        const cy = (cIdx - cx) / this.width;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= this.width || ny >= this.height) continue;
            const nIdx = ny * this.width + nx;
            if (!this.validMask[nIdx]) continue;
            const prev = this.grid[nIdx];
            if (!allied.has(prev)) {
              if (prev > 0) touchedOwners.add(prev);
              this.grid[nIdx] = player.playerIndex;
              capturedCells.push(nIdx);
            }
          }
        }
      }
    }

    // If any enemy territory was split, keep only the component connected to that enemy's body/trail
    const clearedOpponentCells: number[] = [];
    for (const opp of allPlayers) {
      if (opp.playerIndex === player.playerIndex || !opp.alive) continue;
      if (touchedOwners.has(opp.playerIndex)) {
        const pruned = this.pruneDisconnectedTerritory(opp);
        for (const c of pruned) clearedOpponentCells.push(c);
      }
    }

    return {
      capturedCells,
      clearedOpponentCells,
      opponentIndex: 0,
      opponentCellCount: 0
    };
  }

  private tryEnqueueOutside(
    lIdx: number,
    lx: number,
    ly: number,
    allied: Set<number>,
    visited: Uint8Array,
    queue: Int32Array,
    nextTail: () => number
  ): void {
    if (visited[lIdx]) return;
    const gx = lx - 1;
    const gy = ly - 1;
    if (gx >= 0 && gx < this.width && gy >= 0 && gy < this.height) {
      if (allied.has(this.grid[gy * this.width + gx])) return;
    }
    visited[lIdx] = 1;
    queue[nextTail()] = lIdx;
  }

  /**
   * Keeps only the territory component connected to the opponent's body or trail anchor.
   */
  private pruneDisconnectedTerritory(opponent: PlayerState): number[] {
    const owner = opponent.playerIndex;
    const oppCells = this.trailCells.get(opponent.sessionId);
    const firstTrail = oppCells && oppCells[0];
    const anchorPos = firstTrail ? { gx: firstTrail.gx, gy: firstTrail.gy } : this.worldToGrid(opponent.x, opponent.y);

    // Find a starting cell owned by opponent near anchorPos
    let seedIdx = -1;
    for (let r = 0; r <= 2 && seedIdx === -1; r++) {
      for (let dy = -r; dy <= r && seedIdx === -1; dy++) {
        for (let dx = -r; dx <= r && seedIdx === -1; dx++) {
          const nx = anchorPos.gx + dx;
          const ny = anchorPos.gy + dy;
          if (nx >= 0 && nx < this.width && ny >= 0 && ny < this.height) {
            const idx = ny * this.width + nx;
            if (this.grid[idx] === owner) seedIdx = idx;
          }
        }
      }
    }

    if (seedIdx === -1) return [];

    const keep = new Uint8Array(this.totalCells);
    const queue = new Int32Array(this.totalCells);
    let head = 0;
    let tail = 0;
    keep[seedIdx] = 1;
    queue[tail++] = seedIdx;

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % this.width;
      const cy = (cur - cx) / this.width;
      if (cx > 0 && this.grid[cur - 1] === owner && !keep[cur - 1]) {
        keep[cur - 1] = 1;
        queue[tail++] = cur - 1;
      }
      if (cx < this.width - 1 && this.grid[cur + 1] === owner && !keep[cur + 1]) {
        keep[cur + 1] = 1;
        queue[tail++] = cur + 1;
      }
      if (cy > 0 && this.grid[cur - this.width] === owner && !keep[cur - this.width]) {
        keep[cur - this.width] = 1;
        queue[tail++] = cur - this.width;
      }
      if (cy < this.height - 1 && this.grid[cur + this.width] === owner && !keep[cur + this.width]) {
        keep[cur + this.width] = 1;
        queue[tail++] = cur + this.width;
      }
    }

    const cleared: number[] = [];
    for (let i = 0; i < this.totalCells; i++) {
      if (this.grid[i] === owner && !keep[i]) {
        this.grid[i] = 0;
        cleared.push(i);
      }
    }
    return cleared;
  }

  private bridgeTrail(
    player: PlayerState,
    cellsList: Array<{ gx: number; gy: number }>,
    x0: number,
    y0: number,
    x1: number,
    y1: number
  ): void {
    let cx = x0;
    let cy = y0;
    while (cx !== x1 || cy !== y1) {
      if (Math.abs(x1 - cx) >= Math.abs(y1 - cy)) {
        cx += Math.sign(x1 - cx);
      } else {
        cy += Math.sign(y1 - cy);
      }
      if (this.grid[cy * this.width + cx] === player.playerIndex) break;
      cellsList.push({ gx: cx, gy: cy });
    }
  }

  claimCircle(ownerIndex: number, worldX: number, worldY: number, radiusCells: number): number[] {
    const { gx: cx, gy: cy } = this.worldToGrid(worldX, worldY);
    const rCeil = Math.ceil(radiusCells);
    const rSq = radiusCells * radiusCells;
    const captured: number[] = [];

    for (let dy = -rCeil; dy <= rCeil; dy++) {
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        if (dx * dx + dy * dy > rSq) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= this.width || ny < 0 || ny >= this.height) continue;
        const idx = ny * this.width + nx;
        if (!this.validMask[idx]) continue;
        if (this.grid[idx] !== ownerIndex) {
          this.grid[idx] = ownerIndex;
          captured.push(idx);
        }
      }
    }
    return captured;
  }

  private pushVisualTrailPoint(player: PlayerState, x: number, y: number): void {
    const tp = new TrailPoint();
    tp.x = Math.max(0, Math.min(65535, x));
    tp.y = Math.max(0, Math.min(65535, y));
    player.trail.push(tp);
  }
}
