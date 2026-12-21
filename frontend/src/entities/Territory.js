export const GRID_SIZE = 100;
export const CELL_SIZE = 20;
export const TEX_CELL = 10; // 1000x1000 CanvasTexture scaled 2x -> 2000x2000 arena

const OWNER_COLORS = {
  0: '#0b1120',
  1: '#00a8cc',
  2: '#9333ea'
};

const OWNER_HIGHLIGHT = {
  1: 'rgba(0, 212, 255, 0.35)',
  2: 'rgba(192, 132, 252, 0.35)'
};

export class Territory {
  constructor(scene) {
    this.scene = scene;
    this.grid = new Uint8Array(GRID_SIZE * GRID_SIZE);
    this.texKey = `territory-tex-${Date.now()}`;

    const texSize = GRID_SIZE * TEX_CELL;
    this.canvasTex = scene.textures.createCanvas(this.texKey, texSize, texSize);
    this.ctx = this.canvasTex.getContext();

    this.sprite = scene.add.image(1000, 1000, this.texKey);
    this.sprite.setDisplaySize(GRID_SIZE * CELL_SIZE, GRID_SIZE * CELL_SIZE);
    this.sprite.setDepth(1);

    // Subtle arena border
    this.borderGfx = scene.add.graphics();
    this.borderGfx.setDepth(2);
    this.borderGfx.lineStyle(6, 0x00d4ff, 0.55);
    this.borderGfx.strokeRect(0, 0, GRID_SIZE * CELL_SIZE, GRID_SIZE * CELL_SIZE);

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
      if (idx >= 0 && idx < this.grid.length) {
        this.grid[idx] = 0;
        this.paintCell(idx, 0);
      }
    }
    for (const idx of cells) {
      if (idx >= 0 && idx < this.grid.length) {
        this.grid[idx] = ownerIndex;
        this.paintCell(idx, ownerIndex);
      }
    }
    this.canvasTex.refresh();

    if (cells.length > 0) {
      this.spawnCapturePop(ownerIndex, cells);
    }
  }

  redrawAll() {
    const texSize = GRID_SIZE * TEX_CELL;
    this.ctx.fillStyle = OWNER_COLORS[0];
    this.ctx.fillRect(0, 0, texSize, texSize);

    for (let i = 0; i < this.grid.length; i++) {
      const owner = this.grid[i];
      if (owner !== 0) {
        this.paintCell(i, owner);
      } else {
        this.paintNeutralGridCell(i);
      }
    }
    this.canvasTex.refresh();
  }

  paintNeutralGridCell(idx) {
    const gx = idx % GRID_SIZE;
    const gy = (idx - gx) / GRID_SIZE;
    const x = gx * TEX_CELL;
    const y = gy * TEX_CELL;
    this.ctx.fillStyle = OWNER_COLORS[0];
    this.ctx.fillRect(x, y, TEX_CELL, TEX_CELL);
    this.ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    this.ctx.lineWidth = 1;
    this.ctx.strokeRect(x + 0.5, y + 0.5, TEX_CELL - 1, TEX_CELL - 1);
  }

  paintCell(idx, owner) {
    if (owner === 0) {
      this.paintNeutralGridCell(idx);
      return;
    }
    const gx = idx % GRID_SIZE;
    const gy = (idx - gx) / GRID_SIZE;
    const x = gx * TEX_CELL;
    const y = gy * TEX_CELL;
    this.ctx.fillStyle = OWNER_COLORS[owner] || OWNER_COLORS[1];
    this.ctx.fillRect(x, y, TEX_CELL, TEX_CELL);
    this.ctx.fillStyle = OWNER_HIGHLIGHT[owner] || 'rgba(255,255,255,0.15)';
    this.ctx.fillRect(x, y, TEX_CELL, 1.5);
  }

  spawnCapturePop(ownerIndex, cells) {
    const color = ownerIndex === 1 ? 0x00d4ff : 0xc084fc;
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
