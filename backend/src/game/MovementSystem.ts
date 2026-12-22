import { PlayerState } from '../schemas/PlayerState';
import { ArenaShapeParams, getArenaRadiusAtAngle, parseArenaParams } from './ArenaShape';

export const GRID_SIZE = 100;
export const CELL_SIZE = 20;
export const ARENA_PIXELS = GRID_SIZE * CELL_SIZE; // 2000 x 2000
export const BASE_SPEED = 265;
export const SPEED_BOOST_MULT = 1.45;
export const BOUNDARY_SPEED_MULT = 1.24;
export const TURN_SPEED = 11.5;

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class MovementSystem {
  private targetAngles = new Map<string, number>();
  private prevPositions = new Map<string, { x: number; y: number }>();
  private arenaShape = 'circle';
  private arenaParams: ArenaShapeParams = parseArenaParams('circle');

  setArenaShape(shape: string, paramsJson?: string): void {
    this.arenaShape = shape || 'circle';
    this.arenaParams = parseArenaParams(this.arenaShape, paramsJson);
  }

  setTargetDirection(sessionId: string, dx: number, dy: number): void {
    this.targetAngles.set(sessionId, Math.atan2(dy, dx));
  }

  initPlayer(player: PlayerState, x: number, y: number, angle: number): void {
    player.x = x;
    player.y = y;
    player.angle = angle;
    player.dirX = Math.cos(angle);
    player.dirY = Math.sin(angle);
    this.targetAngles.set(player.sessionId, angle);
    this.prevPositions.set(player.sessionId, { x, y });
  }

  getPrevPosition(sessionId: string): { x: number; y: number } | undefined {
    return this.prevPositions.get(sessionId);
  }

  stepPlayer(player: PlayerState, dt: number, now: number): void {
    if (!player.alive) return;

    this.prevPositions.set(player.sessionId, { x: player.x, y: player.y });
    if (player.freezeUntil > now || player.iceFreezeUntil > now) return;

    const target = this.targetAngles.get(player.sessionId);
    if (target !== undefined) {
      // Instant direction snap so 180-degree reversals (e.g. up -> down) respond immediately
      player.angle = normalizeAngle(target);
    }

    player.dirX = Math.cos(player.angle);
    player.dirY = Math.sin(player.angle);

    const center = ARENA_PIXELS * 0.5;
    const curDx = player.x - center;
    const curDy = player.y - center;
    const curDist = Math.hypot(curDx, curDy);
    const curTheta = Math.atan2(curDy, curDx);
    const curMaxR = getArenaRadiusAtAngle(curTheta, this.arenaShape, this.arenaParams) * CELL_SIZE - CELL_SIZE * 1.15;
    const nearBoundary = curDist >= curMaxR - CELL_SIZE * 1.4;
    const speedMult = (player.speedUntil > now ? SPEED_BOOST_MULT : 1.0) * (nearBoundary ? BOUNDARY_SPEED_MULT : 1.0);
    const speed = BASE_SPEED * speedMult;

    let nx = player.x + player.dirX * speed * dt;
    let ny = player.y + player.dirY * speed * dt;
    const dx = nx - center;
    const dy = ny - center;
    const dist = Math.hypot(dx, dy);
    const theta = Math.atan2(dy, dx);
    const maxR = getArenaRadiusAtAngle(theta, this.arenaShape, this.arenaParams) * CELL_SIZE - CELL_SIZE * 1.15;
    if (dist >= maxR && dist > 0) {
      nx = center + (dx / dist) * maxR;
      ny = center + (dy / dist) * maxR;

      // Auto-steer smoothly along the boundary tangent (supports circle, oval, and wavy borders)
      const eps = 0.025;
      const r1 = getArenaRadiusAtAngle(theta - eps, this.arenaShape, this.arenaParams) * CELL_SIZE - CELL_SIZE * 1.15;
      const r2 = getArenaRadiusAtAngle(theta + eps, this.arenaShape, this.arenaParams) * CELL_SIZE - CELL_SIZE * 1.15;
      const tx = Math.cos(theta + eps) * r2 - Math.cos(theta - eps) * r1;
      const ty = Math.sin(theta + eps) * r2 - Math.sin(theta - eps) * r1;
      const t1 = normalizeAngle(Math.atan2(ty, tx));
      const t2 = normalizeAngle(t1 + Math.PI);
      const tangent = Math.abs(normalizeAngle(t1 - player.angle)) <= Math.abs(normalizeAngle(t2 - player.angle)) ? t1 : t2;
      player.angle = normalizeAngle(player.angle + normalizeAngle(tangent - player.angle) * Math.min(1, dt * 14));
      player.dirX = Math.cos(player.angle);
      player.dirY = Math.sin(player.angle);
      this.targetAngles.set(player.sessionId, tangent);
    }
    player.x = nx;
    player.y = ny;
  }

  removePlayer(sessionId: string): void {
    this.targetAngles.delete(sessionId);
    this.prevPositions.delete(sessionId);
  }
}
