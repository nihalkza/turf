import { PlayerState, TrailPoint } from '../schemas/PlayerState';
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

  reset(): void {
    this.grid.fill(0);
    // Player 1 starting zone (left side, 7x7)
    this.paintBlock(14, 50, 3, 1);
    // Player 2 starting zone (right side, 7x7)
    this.paintBlock(85, 50, 3, 2);
  }

  private paintBlock(cx: number, cy: number, radius: number, owner: number): void {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const gx = cx + dx;
        const gy = cy + dy;
        if (gx >= 0 && gx < this.width && gy >= 0 && gy < this.height) {
          this.grid[gy * this.width + gx] = owner;
        }
      }
    }
  }

  getStartPosition(playerIndex: number): { x: number; y: number; angle: number } {
    if (playerIndex === 1) {
      return { x: 14 * CELL_SIZE + CELL_SIZE * 0.5, y: 50 * CELL_SIZE + CELL_SIZE * 0.5, angle: 0 };
    }
    return { x: 85 * CELL_SIZE + CELL_SIZE * 0.5, y: 50 * CELL_SIZE + CELL_SIZE * 0.5, angle: Math.PI };
  }

  worldToGrid(x: number, y: number): { gx: number; gy: number } {
    const gx = Math.max(0, Math.min(this.width - 1, Math.floor(x / CELL_SIZE)));
    const gy = Math.max(0, Math.min(this.height - 1, Math.floor(y / CELL_SIZE)));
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

  /**
   * Advances trail or triggers enclosed-area capture when returning to own territory.
   */
  processPlayerStep(
    player: PlayerState,
    opponent: PlayerState | undefined,
    gx: number,
    gy: number
  ): CaptureResult | null {
    const idx = gy * this.width + gx;
    const owner = this.grid[idx];

    if (owner !== player.playerIndex) {
      const len = player.trail.length;
      if (len === 0) {
        this.pushTrailPoint(player, gx, gy);
      } else {
        const last = player.trail[len - 1];
        if (last && (last.gx !== gx || last.gy !== gy)) {
          // Ensure 4-connectivity on fast/diagonal steps so flood fill cannot leak
          const dx = gx - last.gx;
          const dy = gy - last.gy;
          if (Math.abs(dx) + Math.abs(dy) > 1) {
            this.bridgeTrail(player, last.gx, last.gy, gx, gy);
          } else {
            this.pushTrailPoint(player, gx, gy);
          }
        }
      }
      return null;
    }

    // Returned inside own territory with an active trail -> capture enclosed area!
    if (player.trail.length === 0) return null;

    const capturedCells: number[] = [];
    const opponentIndex = player.playerIndex === 1 ? 2 : 1;
    let touchedOpponent = false;

    for (let i = 0; i < player.trail.length; i++) {
      const tp = player.trail[i];
      if (!tp) continue;
      const tIdx = tp.gy * this.width + tp.gx;
      if (this.grid[tIdx] !== player.playerIndex) {
        if (this.grid[tIdx] === opponentIndex) touchedOpponent = true;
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

      if (lx > 0) this.tryEnqueueOutside(cur - 1, lx - 1, ly, player.playerIndex, visited, queue, () => tail++);
      if (lx < pw - 1) this.tryEnqueueOutside(cur + 1, lx + 1, ly, player.playerIndex, visited, queue, () => tail++);
      if (ly > 0) this.tryEnqueueOutside(cur - pw, lx, ly - 1, player.playerIndex, visited, queue, () => tail++);
      if (ly < ph - 1) this.tryEnqueueOutside(cur + pw, lx, ly + 1, player.playerIndex, visited, queue, () => tail++);
    }

    for (let cy = 0; cy < this.height; cy++) {
      for (let cx = 0; cx < this.width; cx++) {
        const lIdx = (cy + 1) * pw + (cx + 1);
        if (!visited[lIdx]) {
          const gIdx = cy * this.width + cx;
          if (this.grid[gIdx] !== player.playerIndex) {
            if (this.grid[gIdx] === opponentIndex) touchedOpponent = true;
            this.grid[gIdx] = player.playerIndex;
            capturedCells.push(gIdx);
          }
        }
      }
    }

    player.trail.clear();

    // If opponent territory was cut/split, keep only component connected to opponent position/trail
    let clearedOpponentCells: number[] = [];
    if (touchedOpponent && opponent) {
      clearedOpponentCells = this.pruneDisconnectedTerritory(opponent);
    }

    const opponentCellCount = this.countCells(opponentIndex);
    return {
      capturedCells,
      clearedOpponentCells,
      opponentIndex,
      opponentCellCount
    };
  }

  private tryEnqueueOutside(
    lIdx: number,
    lx: number,
    ly: number,
    ownerIndex: number,
    visited: Uint8Array,
    queue: Int32Array,
    nextTail: () => number
  ): void {
    if (visited[lIdx]) return;
    const gx = lx - 1;
    const gy = ly - 1;
    if (gx >= 0 && gx < this.width && gy >= 0 && gy < this.height) {
      if (this.grid[gy * this.width + gx] === ownerIndex) return;
    }
    visited[lIdx] = 1;
    queue[nextTail()] = lIdx;
  }

  /**
   * Keeps only the territory component connected to the opponent's body or trail anchor.
   */
  private pruneDisconnectedTerritory(opponent: PlayerState): number[] {
    const owner = opponent.playerIndex;
    const firstTrail = opponent.trail[0];
    const anchorPos =
      opponent.trail.length > 0 && firstTrail
        ? { gx: firstTrail.gx, gy: firstTrail.gy }
        : this.worldToGrid(opponent.x, opponent.y);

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

  private bridgeTrail(player: PlayerState, x0: number, y0: number, x1: number, y1: number): void {
    let cx = x0;
    let cy = y0;
    while (cx !== x1 || cy !== y1) {
      if (Math.abs(x1 - cx) >= Math.abs(y1 - cy)) {
        cx += Math.sign(x1 - cx);
      } else {
        cy += Math.sign(y1 - cy);
      }
      if (this.grid[cy * this.width + cx] === player.playerIndex) break;
      this.pushTrailPoint(player, cx, cy);
    }
  }

  private pushTrailPoint(player: PlayerState, gx: number, gy: number): void {
    const tp = new TrailPoint();
    tp.gx = gx;
    tp.gy = gy;
    player.trail.push(tp);
  }
}
