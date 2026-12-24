import { getArenaBoundaryPoints, parseArenaParams } from '../game/ArenaShape.js';

export const GRID_SIZE = 140;
export const CELL_SIZE = 20;
export const TEX_CELL = 8; // 1120x1120 CanvasTexture scaled 2.5x -> 2800x2800 arena

const OWNER_COLORS = {
  1: '#00c4f0',
  2: '#a855f7',
  3: '#22c55e',
  4: '#f59e0b',
  5: '#f43f5e',
  6: '#38bdf8'
};

const OWNER_DARK = {
  1: '#0284c7',
  2: '#7e22ce',
  3: '#15803d',
  4: '#b45309',
  5: '#be123c',
  6: '#0369a1'
};

function darkenHex(hex) {
  const num = parseInt((hex || '#00c4f0').replace('#', ''), 16);
  const r = Math.max(0, Math.round(((num >> 16) & 255) * 0.68));
  const g = Math.max(0, Math.round(((num >> 8) & 255) * 0.68));
  const b = Math.max(0, Math.round((num & 255) * 0.68));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export class Territory {
  constructor(scene) {
    this.scene = scene;
    this.grid = new Uint8Array(GRID_SIZE * GRID_SIZE);
    this.texKey = `territory-tex-${Date.now()}`;

    const texSize = GRID_SIZE * TEX_CELL;
    this.canvasTex = scene.textures.createCanvas(this.texKey, texSize, texSize);
    this.ctx = this.canvasTex.getContext();

    this.sprite = scene.add.image(1400, 1400, this.texKey);
    this.sprite.setDisplaySize(GRID_SIZE * CELL_SIZE, GRID_SIZE * CELL_SIZE);
    this.sprite.setDepth(1);

    // Dynamic neon arena border (circle, oval, or wavy)
    this.borderGfx = scene.add.graphics();
    this.borderGfx.setDepth(2);
    this.arenaShape = 'circle';
    this.arenaParams = '';
    this.arenaShapeKey = '';
    this.ownerColors = new Map();
    this.ownerTeams = new Map();
    this.setArenaShape('circle', '');

    this.redrawAll();
  }

  setOwnerColors(players) {
    if (!players) return;
    let changed = false;
    players.forEach(ps => {
      if (!ps || !ps.playerIndex || !ps.color) return;
      if (this.ownerColors.get(ps.playerIndex) !== ps.color) {
        this.ownerColors.set(ps.playerIndex, ps.color);
        changed = true;
      }
      const team = ps.team || 0;
      if (this.ownerTeams.get(ps.playerIndex) !== team) {
        this.ownerTeams.set(ps.playerIndex, team);
        changed = true;
      }
    });
    if (changed) this.redrawAll();
  }

  setArenaShape(shape = 'circle', paramsJson = '') {
    const key = `${shape}|${paramsJson || ''}`;
    if (this.arenaShapeKey === key) return;
    this.arenaShapeKey = key;
    this.arenaShape = shape || 'circle';
    this.arenaParams = paramsJson || '';

    this.borderGfx.clear();
    const isLight = (localStorage.getItem('tt_theme') || 'light') === 'light';
    const outerCol = isLight ? 0x0284c7 : 0x00d4ff;
    const innerCol = isLight ? 0x0f172a : 0xa855f7;
    if (!shape || shape === 'circle') {
      this.borderGfx.lineStyle(12, outerCol, isLight ? 0.22 : 0.25);
      this.borderGfx.strokeCircle(1400, 1400, 1372);
      this.borderGfx.lineStyle(4, innerCol, isLight ? 0.65 : 0.9);
      this.borderGfx.strokeCircle(1400, 1400, 1364);
      this.redrawAll();
      return;
    }

    const params = parseArenaParams(shape, paramsJson);
    const outerPts = getArenaBoundaryPoints(shape, params, 2800, CELL_SIZE, 16, 180);
    const innerPts = getArenaBoundaryPoints(shape, params, 2800, CELL_SIZE, 24, 180);
    this.borderGfx.lineStyle(12, outerCol, isLight ? 0.22 : 0.28);
    this.borderGfx.strokePoints(outerPts, true);
    this.borderGfx.lineStyle(4, innerCol, isLight ? 0.65 : 0.92);
    this.borderGfx.strokePoints(innerPts, true);
    this.redrawAll();
  }

  applyRle(rle) {
    if (!Array.isArray(rle)) return;
    this.grid.fill(0);
    let idx = 0;
    for (let i = 0; i < rle.length; i += 2) {
      const val = rle[i];
      const count = rle[i + 1];
      if (val !== 0 && count > 0) {
        this.grid.fill(val, idx, Math.min(this.grid.length, idx + count));
      }
      idx += count;
    }
    this.redrawAll();
  }

  applyDelta(ownerIndex, cells = [], clearedCells = []) {
    for (const idx of clearedCells) {
      if (idx >= 0 && idx < this.grid.length) this.grid[idx] = 0;
    }
    for (const idx of cells) {
      if (idx >= 0 && idx < this.grid.length) this.grid[idx] = ownerIndex;
    }
    this.redrawAll();

    if (cells.length > 0) {
      this.spawnCapturePop(ownerIndex, cells);
    }
  }

  /**
   * Extracts smooth directed Marching-Squares vector contours for a set of owner indices
   * (in Team Mode, all teammates share one group so touching territories merge into a single stroke).
   */
  extractSmoothContours(ownerSet) {
    let minGx = GRID_SIZE, maxGx = -1, minGy = GRID_SIZE, maxGy = -1;
    for (let gy = 0; gy < GRID_SIZE; gy++) {
      const row = gy * GRID_SIZE;
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        if (ownerSet.has(this.grid[row + gx])) {
          if (gx < minGx) minGx = gx;
          if (gx > maxGx) maxGx = gx;
          if (gy < minGy) minGy = gy;
          if (gy > maxGy) maxGy = gy;
        }
      }
    }
    if (maxGx < minGx) return [];

    const has = (gx, gy) =>
      gx >= 0 && gy >= 0 && gx < GRID_SIZE && gy < GRID_SIZE && ownerSet.has(this.grid[gy * GRID_SIZE + gx]) ? 1 : 0;

    const segs = [];
    for (let gy = minGy - 1; gy <= maxGy; gy++) {
      for (let gx = minGx - 1; gx <= maxGx; gx++) {
        const st = (has(gx, gy) << 3) | (has(gx + 1, gy) << 2) | (has(gx + 1, gy + 1) << 1) | has(gx, gy + 1);
        if (st === 0 || st === 15) continue;
        const t = { x: gx + 0.5, y: gy };
        const r = { x: gx + 1, y: gy + 0.5 };
        const b = { x: gx + 0.5, y: gy + 1 };
        const l = { x: gx, y: gy + 0.5 };
        if (st === 1) segs.push([l, b]);
        else if (st === 14) segs.push([b, l]);
        else if (st === 2) segs.push([b, r]);
        else if (st === 13) segs.push([r, b]);
        else if (st === 3) segs.push([l, r]);
        else if (st === 12) segs.push([r, l]);
        else if (st === 4) segs.push([r, t]);
        else if (st === 11) segs.push([t, r]);
        else if (st === 5) segs.push([r, t], [l, b]);
        else if (st === 6) segs.push([b, t]);
        else if (st === 9) segs.push([t, b]);
        else if (st === 7) segs.push([l, t]);
        else if (st === 8) segs.push([t, l]);
        else if (st === 10) segs.push([t, l], [b, r]);
      }
    }

    const key = p => `${Math.round(p.x * 2)},${Math.round(p.y * 2)}`;
    const outEdges = new Map();
    for (const [a, b] of segs) {
      const ka = key(a), kb = key(b);
      if (!outEdges.has(ka)) outEdges.set(ka, []);
      outEdges.get(ka).push({ to: b, k: kb, used: false });
    }

    const loops = [];
    for (const edges of outEdges.values()) {
      for (const startEdge of edges) {
        if (startEdge.used) continue;
        const raw = [];
        let cur = startEdge;
        while (cur && !cur.used) {
          cur.used = true;
          raw.push({
            x: (cur.to.x + 0.5) * TEX_CELL,
            y: (cur.to.y + 0.5) * TEX_CELL
          });
          const nextList = outEdges.get(cur.k);
          cur = nextList ? nextList.find(e => !e.used) : null;
        }
        if (raw.length >= 4) {
          // 1 Chaikin smoothing pass for silky-smooth organic territory curves
          const smoothed = [];
          for (let i = 0; i < raw.length; i++) {
            const p0 = raw[i];
            const p1 = raw[(i + 1) % raw.length];
            smoothed.push({ x: p0.x * 0.75 + p1.x * 0.25, y: p0.y * 0.75 + p1.y * 0.25 });
            smoothed.push({ x: p0.x * 0.25 + p1.x * 0.75, y: p0.y * 0.25 + p1.y * 0.75 });
          }
          loops.push(smoothed);
        }
      }
    }
    return loops;
  }

  redrawAll() {
    const texSize = GRID_SIZE * TEX_CELL;
    const r = texSize * 0.486;
    this.ctx.clearRect(0, 0, texSize, texSize);

    const isLight = (localStorage.getItem('tt_theme') || 'light') === 'light';

    // Subtle stadium background outside the arena
    this.ctx.fillStyle = isLight ? 'rgba(203, 213, 225, 0.58)' : 'rgba(4, 7, 16, 0.88)';
    this.ctx.fillRect(0, 0, texSize, texSize);

    this.ctx.save();
    this.ctx.beginPath();
    if (!this.arenaShape || this.arenaShape === 'circle') {
      this.ctx.arc(texSize * 0.5, texSize * 0.5, r, 0, Math.PI * 2);
    } else {
      const params = parseArenaParams(this.arenaShape, this.arenaParams);
      const pts = getArenaBoundaryPoints(this.arenaShape, params, texSize, TEX_CELL, 8, 140);
      if (pts.length > 0) {
        this.ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) this.ctx.lineTo(pts[i].x, pts[i].y);
        this.ctx.closePath();
      }
    }
    this.ctx.clip();

    // Semi-transparent arena tint so the background image shows clearly without drowning territories
    this.ctx.clearRect(0, 0, texSize, texSize);
    this.ctx.fillStyle = isLight ? 'rgba(248, 250, 252, 0.34)' : 'rgba(10, 16, 36, 0.82)';
    this.ctx.fillRect(0, 0, texSize, texSize);

    const activeOwners = new Set();
    for (let i = 0; i < this.grid.length; i++) {
      if (this.grid[i] > 0) activeOwners.add(this.grid[i]);
    }

    // Group owners by team (so touching teammates render as ONE unified territory & stroke)
    const groups = new Map();
    for (const owner of activeOwners) {
      const team = this.ownerTeams.get(owner) || 0;
      const gKey = team > 0 ? `team_${team}` : `owner_${owner}`;
      if (!groups.has(gKey)) {
        groups.set(gKey, { primaryOwner: owner, owners: new Set() });
      }
      groups.get(gKey).owners.add(owner);
    }

    for (const { primaryOwner, owners } of groups.values()) {
      const loops = this.extractSmoothContours(owners);
      if (loops.length === 0) continue;

      const customColor = this.ownerColors.get(primaryOwner);
      const fillCol = customColor || OWNER_COLORS[primaryOwner] || OWNER_COLORS[1];
      const darkCol = customColor ? darkenHex(customColor) : (OWNER_DARK[primaryOwner] || OWNER_DARK[1]);

      // 3D base lip + soft drop shadow in both Light & Dark mode
      this.ctx.save();
      this.ctx.translate(0, 3);
      this.ctx.shadowColor = isLight ? 'rgba(15, 23, 42, 0.34)' : 'rgba(0, 0, 0, 0.55)';
      this.ctx.shadowBlur = 5;
      this.ctx.shadowOffsetY = 2;
      this.ctx.fillStyle = darkCol;
      this.ctx.beginPath();
      for (const poly of loops) {
        this.ctx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) this.ctx.lineTo(poly[i].x, poly[i].y);
        this.ctx.closePath();
      }
      this.ctx.fill('nonzero');
      this.ctx.restore();

      // Crisp top territory fill + thin dark edge stroke in both Light & Dark mode
      this.ctx.fillStyle = fillCol;
      this.ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.42)' : 'rgba(6, 9, 19, 0.65)';
      this.ctx.lineWidth = 1.3;
      this.ctx.lineJoin = 'round';
      this.ctx.beginPath();
      for (const poly of loops) {
        this.ctx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) this.ctx.lineTo(poly[i].x, poly[i].y);
        this.ctx.closePath();
      }
      this.ctx.fill('nonzero');
      this.ctx.stroke();
    }

    this.ctx.restore();
    this.canvasTex.refresh();
  }

  spawnCapturePop(ownerIndex, cells) {
    const color = ownerIndex === 1 ? 0x00d4ff : ownerIndex === 2 ? 0xc084fc : ownerIndex === 3 ? 0x22c55e : ownerIndex === 4 ? 0xf59e0b : 0xf43f5e;
    let sumX = 0;
    let sumY = 0;
    const sample = Math.min(cells.length, 60);
    const step = Math.max(1, Math.floor(cells.length / sample));
    let count = 0;
    for (let i = 0; i < cells.length; i += step) {
      const idx = cells[i];
      const gx = idx % GRID_SIZE;
      const gy = (idx - gx) / GRID_SIZE;
      sumX += gx * CELL_SIZE + CELL_SIZE * 0.5;
      sumY += gy * CELL_SIZE + CELL_SIZE * 0.5;
      count++;
    }
    if (count === 0) return;

    const ring = this.scene.add.circle(sumX / count, sumY / count, 28, color, 0.35);
    ring.setDepth(6);
    this.scene.tweens.add({
      targets: ring,
      scale: 3.4,
      alpha: 0,
      duration: 420,
      ease: 'Quad.easeOut',
      onComplete: () => ring.destroy()
    });
  }

  destroy() {
    this.sprite.destroy();
    this.borderGfx.destroy();
    if (this.scene.textures.exists(this.texKey)) {
      this.scene.textures.remove(this.texKey);
    }
  }
}
