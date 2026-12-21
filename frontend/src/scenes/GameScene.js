import Phaser from 'phaser';
import { PlayerEntity } from '../entities/Player.js';
import { PowerUpEntity } from '../entities/PowerUp.js';
import { Territory } from '../entities/Territory.js';
import { roomManager } from '../multiplayer/RoomManager.js';
import { CameraController } from '../systems/CameraController.js';
import { InputController } from '../systems/InputController.js';
import { soundManager } from '../systems/SoundManager.js';

export class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
    this.territory = null;
    this.cameraCtrl = null;
    this.inputCtrl = null;
    this.playerEntities = new Map();
    this.powerUpEntities = new Map();
    this.unsubs = [];
  }

  create() {
    this.territory = new Territory(this);
    this.cameraCtrl = new CameraController(this, 2000);
    this.cameraCtrl.fitArena();

    this.inputCtrl = new InputController(
      this.game.canvas,
      (dx, dy) => roomManager.sendInput(dx, dy),
      () => roomManager.sendTeleport()
    );

    if (roomManager.latestTerritoryRle) {
      this.territory.applyRle(roomManager.latestTerritoryRle);
    } else {
      roomManager.room?.send('requestSync');
    }

    this.scale.on('resize', () => {
      this.cameraCtrl?.fitArena();
    });

    this.unsubs.push(
      roomManager.on('territorySync', msg => {
        this.territory?.applyRle(msg.rle);
      }),
      roomManager.on('territoryDelta', msg => {
        this.territory?.applyDelta(msg.ownerIndex, msg.cells, msg.clearedCells);
        soundManager.playCapture();
      }),
      roomManager.on('powerUpPickup', msg => {
        soundManager.playPowerUp();
        this.spawnBurst(msg.x, msg.y, 0xfacc15, 16);
      }),
      roomManager.on('shieldDeflect', msg => {
        soundManager.playPowerUp();
        this.spawnBurst(msg.x, msg.y, 0x38bdf8, 18);
      }),
      roomManager.on('teleportFx', msg => {
        soundManager.playPowerUp();
        const col = parseInt((msg.color || '#00d4ff').replace('#', ''), 16);
        this.spawnBurst(msg.fromX, msg.fromY, col, 14);
        this.spawnBurst(msg.toX, msg.toY, col, 22);
      }),
      roomManager.on('playerEliminated', msg => {
        soundManager.playEliminate();
        const col = parseInt((msg.color || '#ef4444').replace('#', ''), 16);
        this.spawnBurst(msg.x, msg.y, col, 34);
      }),
      roomManager.on('countdownStep', msg => {
        soundManager.playCountdown(msg.value);
      }),
      roomManager.on('stateChange', state => {
        this.syncFromRoomState(state);
      })
    );

    if (roomManager.room?.state) {
      this.syncFromRoomState(roomManager.room.state);
    }

    this.events.once('shutdown', () => this.cleanupScene());
    this.events.once('destroy', () => this.cleanupScene());
  }

  syncFromRoomState(state) {
    if (!state) return;
    const myId = roomManager.room?.sessionId;
    const nowApprox = Date.now();

    const localPlayer = myId ? state.players.get(myId) : null;
    const localHasRadar = !!(localPlayer && localPlayer.radarUntil > nowApprox);

    this.inputCtrl?.setEnabled(state.phase === 'playing' && !!(localPlayer && localPlayer.alive));

    // Sync players
    const seenPlayers = new Set();
    state.players.forEach((ps, sid) => {
      seenPlayers.add(sid);
      let entity = this.playerEntities.get(sid);
      if (!entity) {
        entity = new PlayerEntity(this, ps, sid === myId);
        this.playerEntities.set(sid, entity);
      }
      entity.syncFromState(ps, nowApprox, localHasRadar);
    });

    for (const [sid, entity] of this.playerEntities.entries()) {
      if (!seenPlayers.has(sid)) {
        entity.destroy();
        this.playerEntities.delete(sid);
      }
    }

    // Sync power-ups
    const seenPu = new Set();
    if (state.powerUps) {
      for (let i = 0; i < state.powerUps.length; i++) {
        const pu = state.powerUps[i];
        if (!pu) continue;
        seenPu.add(pu.id);
        if (!this.powerUpEntities.has(pu.id)) {
          this.powerUpEntities.set(pu.id, new PowerUpEntity(this, pu));
        }
      }
    }
    for (const [id, entity] of this.powerUpEntities.entries()) {
      if (!seenPu.has(id)) {
        entity.destroy();
        this.powerUpEntities.delete(id);
      }
    }
  }

  spawnBurst(x, y, colorInt, count = 18) {
    const emitter = this.add.particles(x, y, 'spark', {
      speed: { min: 60, max: 260 },
      scale: { start: 0.9, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: 480,
      tint: colorInt,
      quantity: count,
      emitting: false
    });
    emitter.setDepth(12);
    emitter.explode(count);
    this.time.delayedCall(600, () => emitter.destroy());
  }

  update(_time, delta) {
    const dt = Math.min(0.05, delta / 1000);
    this.playerEntities.forEach(entity => entity.updateInterpolation(dt));
  }

  cleanupScene() {
    this.unsubs.forEach(u => u?.());
    this.unsubs = [];
    this.inputCtrl?.destroy();
    this.inputCtrl = null;
    this.playerEntities.forEach(e => e.destroy());
    this.playerEntities.clear();
    this.powerUpEntities.forEach(e => e.destroy());
    this.powerUpEntities.clear();
    this.territory?.destroy();
    this.territory = null;
  }
}
