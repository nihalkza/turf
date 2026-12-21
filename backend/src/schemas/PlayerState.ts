import { ArraySchema, Schema, type } from '@colyseus/schema';

export class TrailPoint extends Schema {
  @type('uint8') gx: number = 0;
  @type('uint8') gy: number = 0;
}

export class PlayerState extends Schema {
  @type('string') sessionId: string = '';
  @type('uint8') playerIndex: number = 1; // 1 or 2
  @type('string') name: string = 'Player';
  @type('string') color: string = '#00d4ff';

  @type('float32') x: number = 0;
  @type('float32') y: number = 0;
  @type('float32') dirX: number = 1;
  @type('float32') dirY: number = 0;
  @type('float32') angle: number = 0;

  @type('boolean') alive: boolean = true;
  @type('boolean') ready: boolean = false;
  @type('boolean') connected: boolean = true;

  @type('uint32') score: number = 0;
  @type('float32') territoryPct: number = 0;
  @type('uint8') kills: number = 0;

  @type([TrailPoint]) trail = new ArraySchema<TrailPoint>();

  // Server timestamps (ms) for active power-ups & cooldowns
  @type('float64') speedUntil: number = 0;
  @type('float64') shieldUntil: number = 0;
  @type('float64') doubleUntil: number = 0;
  @type('float64') radarUntil: number = 0;
  @type('boolean') hasTeleport: boolean = false;
  @type('float64') teleportCooldownUntil: number = 0;
}
