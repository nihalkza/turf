import { GRID_SIZE } from './MovementSystem';

export type ArenaShapeType = 'circle' | 'oval_h' | 'oval_v' | 'wavy';

export interface ArenaLobe {
  freq: number;
  amp: number;
  phase: number;
}

export interface ArenaShapeParams {
  rx: number;
  ry: number;
  lobes: ArenaLobe[];
}

const ARENA_SHAPES: ArenaShapeType[] = ['circle', 'oval_h', 'oval_v', 'wavy'];

export function pickRandomArenaShape(): { shape: ArenaShapeType; params: string } {
  const shape = ARENA_SHAPES[Math.floor(Math.random() * ARENA_SHAPES.length)] || 'circle';
  if (shape === 'oval_h') {
    return { shape, params: JSON.stringify({ rx: GRID_SIZE * 0.485, ry: GRID_SIZE * 0.345, lobes: [] }) };
  }
  if (shape === 'oval_v') {
    return { shape, params: JSON.stringify({ rx: GRID_SIZE * 0.345, ry: GRID_SIZE * 0.485, lobes: [] }) };
  }
  if (shape === 'wavy') {
    const f1 = 3 + Math.floor(Math.random() * 3); // 3, 4, or 5 lobes
    const f2 = f1 + 2 + Math.floor(Math.random() * 2);
    const lobes: ArenaLobe[] = [
      { freq: f1, amp: 0.14 + Math.random() * 0.06, phase: Math.random() * Math.PI * 2 },
      { freq: f2, amp: 0.06 + Math.random() * 0.04, phase: Math.random() * Math.PI * 2 }
    ];
    return { shape, params: JSON.stringify({ rx: GRID_SIZE * 0.415, ry: GRID_SIZE * 0.415, lobes }) };
  }
  return { shape: 'circle', params: JSON.stringify({ rx: GRID_SIZE * 0.49, ry: GRID_SIZE * 0.49, lobes: [] }) };
}

export function parseArenaParams(shape: string, paramsJson?: string): ArenaShapeParams {
  if (paramsJson) {
    try {
      const parsed = JSON.parse(paramsJson);
      if (parsed && typeof parsed.rx === 'number' && typeof parsed.ry === 'number') {
        return {
          rx: parsed.rx,
          ry: parsed.ry,
          lobes: Array.isArray(parsed.lobes) ? parsed.lobes : []
        };
      }
    } catch {
      // fallback below
    }
  }
  if (shape === 'oval_h') return { rx: GRID_SIZE * 0.485, ry: GRID_SIZE * 0.345, lobes: [] };
  if (shape === 'oval_v') return { rx: GRID_SIZE * 0.345, ry: GRID_SIZE * 0.485, lobes: [] };
  return { rx: GRID_SIZE * 0.49, ry: GRID_SIZE * 0.49, lobes: [] };
}

/**
 * Returns the arena boundary radius in grid cells along angle `theta` from arena center.
 */
export function getArenaRadiusAtAngle(theta: number, shape: string, params: ArenaShapeParams): number {
  if (shape === 'oval_h' || shape === 'oval_v') {
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const denom = Math.hypot(c / params.rx, s / params.ry);
    return denom > 0 ? 1 / denom : 40;
  }
  if (shape === 'wavy' && params.lobes.length > 0) {
    let mod = 1;
    for (const lobe of params.lobes) {
      mod += lobe.amp * Math.sin(lobe.freq * theta + lobe.phase);
    }
    return Math.max(GRID_SIZE * 0.26, Math.min(GRID_SIZE * 0.488, params.rx * mod));
  }
  return params.rx || GRID_SIZE * 0.49;
}

export function isGridCellInArena(gx: number, gy: number, shape: string, params: ArenaShapeParams): boolean {
  const c = (GRID_SIZE - 1) * 0.5;
  const dx = gx - c;
  const dy = gy - c;
  if (shape === 'oval_h' || shape === 'oval_v') {
    const nx = dx / params.rx;
    const ny = dy / params.ry;
    return nx * nx + ny * ny <= 1;
  }
  if (shape === 'wavy') {
    const dist = Math.hypot(dx, dy);
    const theta = Math.atan2(dy, dx);
    return dist <= getArenaRadiusAtAngle(theta, shape, params);
  }
  return dx * dx + dy * dy <= (params.rx || GRID_SIZE * 0.49) * (params.rx || GRID_SIZE * 0.49);
}
