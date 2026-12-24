import { ArraySchema, MapSchema, Schema, type } from '@colyseus/schema';
import { PlayerState } from './PlayerState';

export type MatchPhase = 'lobby' | 'countdown' | 'playing' | 'ended';
export type GameMode = 'win' | 'endless' | 'fun' | 'team' | 'fog';
export type PowerUpType =
  | 'SPEED'
  | 'SHIELD'
  | 'TELEPORT'
  | 'DOUBLE_CAPTURE'
  | 'RADAR'
  | 'ZOOM_OUT'
  | 'AREA_BLAST'
  | 'MAGNET'
  | 'GHOST'
  | 'FREEZE';

export class PowerUpItem extends Schema {
  @type('string') id: string = '';
  @type('string') kind: PowerUpType = 'SPEED';
  @type('uint8') gx: number = 0;
  @type('uint8') gy: number = 0;
  @type('float32') x: number = 0;
  @type('float32') y: number = 0;
}

export class GameState extends Schema {
  @type('string') roomCode: string = '';
  @type('string') hostSessionId: string = '';
  @type('string') phase: MatchPhase = 'lobby';
  @type('string') gameMode: GameMode = 'win';
  @type('uint8') countdown: number = 3;
  @type('float32') timeLeft: number = 180;
  @type('float32') matchDuration: number = 0;

  @type('string') winnerSessionId: string = '';
  @type('string') winnerName: string = '';
  @type('string') winnerColor: string = '';
  @type('string') winnerReason: string = '';
  @type('boolean') isDraw: boolean = false;

  @type('uint8') gridWidth: number = 140;
  @type('uint8') gridHeight: number = 140;
  @type('uint8') cellSize: number = 20;
  @type('uint32') territoryVersion: number = 0;
  @type('string') arenaShape: string = 'circle';
  @type('string') arenaParams: string = '';
  @type('uint8') winningTeam: number = 0;

  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type([PowerUpItem]) powerUps = new ArraySchema<PowerUpItem>();
}
