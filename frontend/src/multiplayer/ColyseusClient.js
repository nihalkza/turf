import * as Colyseus from 'colyseus.js';
import { HTTP_SERVER_URL, WS_SERVER_URL } from '../config/environment.js';

export class ColyseusClientWrapper {
  constructor() {
    this.client = new Colyseus.Client(WS_SERVER_URL);
    this.deviceId = this.getOrCreateDeviceId();
  }

  getOrCreateDeviceId() {
    try {
      const key = 'tt_device_id';
      let id = localStorage.getItem(key);
      if (!id) {
        id = `dev_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
        localStorage.setItem(key, id);
      }
      return id;
    } catch {
      return `dev_${Math.random().toString(36).slice(2, 10)}`;
    }
  }

  async createPrivateRoom(playerName) {
    return this.client.create('territory', {
      create: true,
      name: playerName,
      deviceId: this.deviceId
    });
  }

  async joinByRoomCode(rawCode, playerName) {
    const code = String(rawCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');

    if (code.length !== 6) {
      throw new Error('Enter a valid 6-character room code.');
    }

    let lookupRes;
    try {
      lookupRes = await fetch(`${HTTP_SERVER_URL}/api/rooms/${encodeURIComponent(code)}`);
    } catch {
      throw new Error('Cannot reach game server. Check your connection.');
    }

    const payload = await lookupRes.json().catch(() => ({}));
    if (!lookupRes.ok) {
      throw new Error(payload.error || 'Could not join room.');
    }

    return this.client.joinById(payload.roomId, {
      create: false,
      roomCode: code,
      name: playerName,
      deviceId: this.deviceId
    });
  }

  async reconnect(token) {
    return this.client.reconnect(token);
  }

  async fetchOpenRooms() {
    const res = await fetch(`${HTTP_SERVER_URL}/api/open-rooms`);
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return Array.isArray(data.rooms) ? data.rooms : [];
  }
}

export const colyseusClient = new ColyseusClientWrapper();
