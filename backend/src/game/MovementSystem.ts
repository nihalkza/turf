import { PlayerState } from '../schemas/PlayerState';

export const GRID_SIZE = 100;
export const CELL_SIZE = 20;
export const ARENA_PIXELS = GRID_SIZE * CELL_SIZE; // 2000 x 2000
export const BASE_SPEED = 220;
export const SPEED_BOOST_MULT = 1.45;
export const BOUNDARY_SPEED_MULT = 1.24;
export const TURN_SPEED = 11.5; // rad/s for responsive steering without instant 180 self-kill

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class MovementSystem {
  private targetAngles = new Map<string, number>();
  private prevPositions = new Map<string, { x: number; y: number }>();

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
    if (player.freezeUntil > now) return;

    const target = this.targetAngles.get(player.sessionId);
    if (target !== undefined) {
      const diff = normalizeAngle(target - player.angle);
      const maxStep = TURN_SPEED * dt;
      player.angle = normalizeAngle(player.angle + Math.max(-maxStep, Math.min(maxStep, diff)));
    }

    player.dirX = Math.cos(player.angle);
    player.dirY = Math.sin(player.angle);

    const center = ARENA_PIXELS * 0.5;
    const maxR = center - CELL_SIZE * 0.8;
    const curDist = Math.hypot(player.x - center, player.y - center);
    const nearBoundary = curDist >= maxR - CELL_SIZE * 1.4;
    const speedMult = (player.speedUntil > now ? SPEED_BOOST_MULT : 1.0) * (nearBoundary ? BOUNDARY_SPEED_MULT : 1.0);
    const speed = BASE_SPEED * speedMult;

    let nx = player.x + player.dirX * speed * dt;
    let ny = player.y + player.dirY * speed * dt;
    const dx = nx - center;
    const dy = ny - center;
    const dist = Math.hypot(dx, dy);
    if (dist >= maxR && dist > 0) {
      nx = center + (dx / dist) * maxR;
      ny = center + (dy / dist) * maxR;

      // Auto-steer smoothly along the circular boundary tangent so the player never gets stuck
      const radialAng = Math.atan2(dy, dx);
      const t1 = normalizeAngle(radialAng + Math.PI * 0.5);
      const t2 = normalizeAngle(radialAng - Math.PI * 0.5);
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
