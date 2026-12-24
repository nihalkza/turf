import { colyseusClient } from './ColyseusClient.js';
import { OfflineMatchEngine } from '../offline/OfflineMatchEngine.js';

export class RoomManager {
  constructor() {
    this.room = null;
    this.reconnectionToken = null;
    this.lastReconnectionToken = null;
    this.listeners = new Map();
    this.connectionStatus = 'disconnected';
    this.isConsentedLeave = false;
    this.latestTerritoryRle = null;
    this.territoryGrid = new Uint8Array(140 * 140);
    this.spectateTargetId = null;
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event)?.delete(fn);
  }

  emit(event, data) {
    const set = this.listeners.get(event);
    if (set) set.forEach(fn => fn(data));
  }

  async createRoom(name) {
    if (this.room) await this.leaveRoom();
    this.isConsentedLeave = false;
    const room = await colyseusClient.createPrivateRoom(name);
    this.bindRoom(room);
    return room;
  }

  async joinRoom(code, name) {
    if (this.room) await this.leaveRoom();
    this.isConsentedLeave = false;
    const room = await colyseusClient.joinByRoomCode(code, name);
    this.bindRoom(room);
    return room;
  }

  startOfflineMatch(name, gameMode = 'win') {
    this.isConsentedLeave = false;
    if (this.room?.isOffline) this.room.stop();
    this.cleanup();
    const engine = new OfflineMatchEngine(name, gameMode);
    this.bindRoom(engine);
    engine.start();
    return engine;
  }

  bindRoom(room) {
    this.room = room;
    this.reconnectionToken = room.reconnectionToken;
    this.connectionStatus = 'connected';
    this.emit('connection', 'connected');

    room.onStateChange(state => {
      this.emit('stateChange', state);
    });

    room.onMessage('territorySync', msg => {
      this.latestTerritoryRle = msg.rle;
      if (Array.isArray(msg.rle)) {
        this.territoryGrid.fill(0);
        let idx = 0;
        for (let i = 0; i < msg.rle.length; i += 2) {
          const val = msg.rle[i];
          const count = msg.rle[i + 1];
          if (val !== 0 && count > 0) {
            this.territoryGrid.fill(val, idx, Math.min(this.territoryGrid.length, idx + count));
          }
          idx += count;
        }
      }
      this.emit('territorySync', msg);
    });

    room.onMessage('territoryDelta', msg => {
      if (Array.isArray(msg.clearedCells)) {
        for (const c of msg.clearedCells) {
          if (c >= 0 && c < this.territoryGrid.length) this.territoryGrid[c] = 0;
        }
      }
      if (Array.isArray(msg.cells)) {
        for (const c of msg.cells) {
          if (c >= 0 && c < this.territoryGrid.length) this.territoryGrid[c] = msg.ownerIndex;
        }
      }
      this.emit('territoryDelta', msg);
    });

    room.onMessage('countdownStep', msg => {
      this.emit('countdownStep', msg);
    });

    room.onMessage('powerUpPickup', msg => {
      this.emit('powerUpPickup', msg);
    });

    room.onMessage('shieldDeflect', msg => {
      this.emit('shieldDeflect', msg);
    });

    room.onMessage('teleportFx', msg => {
      this.emit('teleportFx', msg);
    });

    room.onMessage('areaBlastFx', msg => {
      this.emit('areaBlastFx', msg);
    });

    room.onMessage('freezeFx', msg => {
      this.emit('freezeFx', msg);
    });

    room.onMessage('playerEliminated', msg => {
      this.emit('playerEliminated', msg);
    });

    room.onMessage('playerRespawned', msg => {
      this.emit('playerRespawned', msg);
    });

    room.onMessage('matchEnd', msg => {
      this.emit('matchEnd', msg);
    });

    room.onMessage('roomError', msg => {
      this.emit('roomError', msg);
    });

    room.onMessage('chatMessage', msg => {
      this.emit('chatMessage', msg);
    });

    room.onLeave(async code => {
      if (room.isOffline || this.isConsentedLeave || code === 1000) {
        this.lastReconnectionToken = null;
        this.cleanup();
        this.emit('left', { consented: true });
        return;
      }

      const token = this.reconnectionToken || this.lastReconnectionToken;
      if (token) this.lastReconnectionToken = token;
      this.connectionStatus = 'reconnecting';
      this.emit('connection', 'reconnecting');

      if (token) {
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            await new Promise(r => setTimeout(r, 1000));
            const reconnected = await colyseusClient.reconnect(token);
            this.bindRoom(reconnected);
            reconnected.send('requestSync');
            return;
          } catch {
            // retry
          }
        }
        // Keep lastReconnectionToken so user can tap Retry Rejoin in the popup
        this.room = null;
        this.connectionStatus = 'disconnected';
        this.emit('connection', 'disconnected');
        this.emit('reconnectPrompt', { token });
        return;
      }

      this.cleanup();
      this.emit('connection', 'disconnected');
      this.emit('left', { consented: false });
    });
  }

  async retryReconnect() {
    const token = this.lastReconnectionToken || this.reconnectionToken;
    if (!token) return false;
    this.connectionStatus = 'reconnecting';
    this.emit('connection', 'reconnecting');
    try {
      const reconnected = await colyseusClient.reconnect(token);
      this.bindRoom(reconnected);
      reconnected.send('requestSync');
      return true;
    } catch {
      this.connectionStatus = 'disconnected';
      this.emit('connection', 'disconnected');
      return false;
    }
  }

  sendReady(ready) {
    this.room?.send('ready', { ready });
  }

  sendStartMatch() {
    this.room?.send('startMatch');
  }

  sendInput(dx, dy) {
    this.room?.send('input', { dx, dy });
  }

  sendTeleport() {
    this.room?.send('useTeleport');
  }

  sendRematch() {
    this.room?.send('rematch');
  }

  sendGameMode(mode) {
    this.room?.send('setGameMode', { mode });
  }

  sendChat(text) {
    this.room?.send('chat', { text });
  }

  async leaveRoom() {
    this.isConsentedLeave = true;
    const r = this.room;
    this.cleanup();
    if (r) {
      try {
        await r.leave(true);
      } catch {
        // ignore close errors
      }
    }
    this.emit('left', { consented: true });
  }

  cleanup() {
    if (this.room?.isOffline) this.room.stop();
    this.room = null;
    this.reconnectionToken = null;
    this.latestTerritoryRle = null;
    this.connectionStatus = 'disconnected';
  }
}

export const roomManager = new RoomManager();
