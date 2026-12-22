const ARENA_SHAPES = ['circle', 'oval_h', 'oval_v', 'wavy'];

export function pickRandomArenaShape() {
  const shape = ARENA_SHAPES[Math.floor(Math.random() * ARENA_SHAPES.length)] || 'circle';
  if (shape === 'oval_h') {
    return { shape, params: JSON.stringify({ rx: 48.5, ry: 34.5, lobes: [] }) };
  }
  if (shape === 'oval_v') {
    return { shape, params: JSON.stringify({ rx: 34.5, ry: 48.5, lobes: [] }) };
  }
  if (shape === 'wavy') {
    const f1 = 3 + Math.floor(Math.random() * 3);
    const f2 = f1 + 2 + Math.floor(Math.random() * 2);
    const lobes = [
      { freq: f1, amp: 0.14 + Math.random() * 0.06, phase: Math.random() * Math.PI * 2 },
      { freq: f2, amp: 0.06 + Math.random() * 0.04, phase: Math.random() * Math.PI * 2 }
    ];
    return { shape, params: JSON.stringify({ rx: 41.5, ry: 41.5, lobes }) };
  }
  return { shape: 'circle', params: JSON.stringify({ rx: 49.0, ry: 49.0, lobes: [] }) };
}

export function parseArenaParams(shape, paramsJson) {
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
  if (shape === 'oval_h') return { rx: 48.5, ry: 34.5, lobes: [] };
  if (shape === 'oval_v') return { rx: 34.5, ry: 48.5, lobes: [] };
  return { rx: 49.0, ry: 49.0, lobes: [] };
}

export function getArenaRadiusAtAngle(theta, shape, params) {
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
    return Math.max(26, Math.min(48.8, params.rx * mod));
  }
  return params.rx || 49.0;
}

export function isGridCellInArena(gx, gy, gridSize, shape, params) {
  const c = (gridSize - 1) * 0.5;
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
  return dx * dx + dy * dy <= (params.rx || 49.0) * (params.rx || 49.0);
}

export function getArenaBoundaryPoints(shape, params, arenaPixels = 2000, cellSize = 20, insetPx = 20, segments = 160) {
  const center = arenaPixels * 0.5;
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const r = getArenaRadiusAtAngle(theta, shape, params) * cellSize - insetPx;
    pts.push({
      x: center + Math.cos(theta) * r,
      y: center + Math.sin(theta) * r
    });
  }
  return pts;
}
