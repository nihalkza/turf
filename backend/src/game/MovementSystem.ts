import { PlayerState } from '../schemas/PlayerState';

export const GRID_SIZE = 100;
export const CELL_SIZE = 20;
export const ARENA_PIXELS = GRID_SIZE * CELL_SIZE; // 2000 x 2000
export const BASE_SPEED = 220;
export const SPEED_BOOST_MULT = 1.45;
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

    const target = this.targetAngles.get(player.sessionId);
    if (target !== undefined) {
      const diff = normalizeAngle(target - player.angle);
      const maxStep = TURN_SPEED * dt;
      player.angle = normalizeAngle(player.angle + Math.max(-maxStep, Math.min(maxStep, diff)));
    }

    player.dirX = Math.cos(player.angle);
    player.dirY = Math.sin(player.angle);

    const speedMult = player.speedUntil > now ? SPEED_BOOST_MULT : 1.0;
    const speed = BASE_SPEED * speedMult;

    const half = CELL_SIZE * 0.5;
    const minBound = half;
    const maxBound = ARENA_PIXELS - half;

    player.x = Math.max(minBound, Math.min(maxBound, player.x + player.dirX * speed * dt));
    player.y = Math.max(minBound, Math.min(maxBound, player.y + player.dirY * speed * dt));
  }

  removePlayer(sessionId: string): void {
    this.targetAngles.delete(sessionId);
    this.prevPositions.delete(sessionId);
  }
}
