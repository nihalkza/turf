import { colyseusClient } from './ColyseusClient.js';

export class RoomManager {
  constructor() {
    this.room = null;
    this.reconnectionToken = null;
    this.listeners = new Map();
    this.connectionStatus = 'disconnected';
    this.isConsentedLeave = false;
    this.latestTerritoryRle = null;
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
    this.isConsentedLeave = false;
    const room = await colyseusClient.createPrivateRoom(name);
    this.bindRoom(room);
    return room;
  }

  async joinRoom(code, name) {
    this.isConsentedLeave = false;
    const room = await colyseusClient.joinByRoomCode(code, name);
    this.bindRoom(room);
    return room;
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
      this.emit('territorySync', msg);
    });

    room.onMessage('territoryDelta', msg => {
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

    room.onMessage('playerEliminated', msg => {
      this.emit('playerEliminated', msg);
    });

    room.onMessage('matchEnd', msg => {
      this.emit('matchEnd', msg);
    });

    room.onMessage('roomError', msg => {
      this.emit('roomError', msg);
    });

    room.onLeave(async code => {
      if (this.isConsentedLeave || code === 1000) {
        this.cleanup();
        this.emit('left', { consented: true });
        return;
      }

      this.connectionStatus = 'reconnecting';
      this.emit('connection', 'reconnecting');

      if (this.reconnectionToken) {
        for (let attempt = 0; attempt < 4; attempt++) {
          try {
            await new Promise(r => setTimeout(r, 1200));
            const reconnected = await colyseusClient.reconnect(this.reconnectionToken);
            this.bindRoom(reconnected);
            reconnected.send('requestSync');
            return;
          } catch {
            // retry
          }
        }
      }

      this.cleanup();
      this.emit('connection', 'disconnected');
      this.emit('left', { consented: false });
    });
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
    this.room = null;
    this.reconnectionToken = null;
    this.latestTerritoryRle = null;
    this.connectionStatus = 'disconnected';
  }
}

export const roomManager = new RoomManager();
