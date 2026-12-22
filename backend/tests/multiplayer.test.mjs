import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const Colyseus = require('../../frontend/node_modules/colyseus.js');

const PORT = 12567;
const HTTP_URL = `http://127.0.0.1:${PORT}`;
const WS_URL = `ws://127.0.0.1:${PORT}`;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function waitForHealth() {
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`${HTTP_URL}/health`);
      if (res.ok) return res.json();
    } catch {
      // wait
    }
    await sleep(150);
  }
  throw new Error('Backend server did not become healthy in time');
}

async function waitForPhase(room, targetPhase, timeoutMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (room.state?.phase === targetPhase) return;
    await sleep(50);
  }
  throw new Error(`Timed out waiting for phase "${targetPhase}", current: "${room.state?.phase}"`);
}

test('TERRITORY THIEF 1v1 full multiplayer lifecycle', async () => {
  const serverProc = spawn('node', ['dist/index.js'], {
    cwd: path.resolve(process.cwd()),
    env: { ...process.env, PORT: String(PORT), CORS_ORIGIN: '*' },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  try {
    const health = await waitForHealth();
    assert.equal(health.status, 'ok');

    // 1. Invalid room code validation
    const badFormat = await fetch(`${HTTP_URL}/api/rooms/AB`);
    assert.equal(badFormat.status, 400);
    const missingRoom = await fetch(`${HTTP_URL}/api/rooms/ZZZZZZ`);
    assert.equal(missingRoom.status, 404);

    // 2. Player 1 creates private room
    const client1 = new Colyseus.Client(WS_URL);
    const room1 = await client1.create('territory', { create: true, name: 'Alpha' });
    let r1Sync = null;
    room1.onMessage('territorySync', m => { r1Sync = m; });
    await sleep(200);

    const code = room1.state.roomCode;
    assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
    assert.ok(r1Sync && Array.isArray(r1Sync.rle));

    // Verify open-rooms endpoint lists created room with hostName & player count
    const openRes = await fetch(`${HTTP_URL}/api/open-rooms`);
    assert.equal(openRes.status, 200);
    const openData = await openRes.json();
    const listed = openData.rooms.find(r => r.roomCode === code);
    assert.ok(listed && listed.hostName === 'Alpha' && listed.players === 1 && listed.maxPlayers === 6);

    // 3. Up to 5 players can join via room code; 6th player is rejected
    const lookupRes = await fetch(`${HTTP_URL}/api/rooms/${code}`);
    assert.equal(lookupRes.status, 200);
    const lookupData = await lookupRes.json();
    assert.equal(lookupData.roomId, room1.roomId);

    const client2 = new Colyseus.Client(WS_URL);
    const room2 = await client2.joinById(lookupData.roomId, { create: false, roomCode: code, name: 'Bravo' });
    room2.onMessage('territorySync', () => {});

    // Test lobby group chat broadcast
    let chatReceived = null;
    room2.onMessage('chatMessage', m => { chatReceived = m; });
    room1.send('chat', { text: 'Ready up! ⚡' });
    await sleep(150);
    assert.ok(chatReceived && chatReceived.text === 'Ready up! ⚡' && chatReceived.name === 'Alpha');

    // Join players 3, 4, 5, 6
    const extraRooms = [];
    for (const n of ['Charlie', 'Delta', 'Echo', 'Foxtrot']) {
      const c = new Colyseus.Client(WS_URL);
      const r = await c.joinById(lookupData.roomId, { create: false, roomCode: code, name: n });
      r.onMessage('territorySync', () => {});
      extraRooms.push(r);
    }
    await sleep(200);
    assert.equal(room1.state.players.size, 6);

    // 7th player must be rejected (HTTP 409 + Colyseus maxClients/onAuth)
    const fullLookup = await fetch(`${HTTP_URL}/api/rooms/${code}`);
    assert.equal(fullLookup.status, 409);
    const client7 = new Colyseus.Client(WS_URL);
    await assert.rejects(async () => {
      await client7.joinById(lookupData.roomId, { create: false, roomCode: code, name: 'Golf' });
    });

    // Leave extra 3 players so 2 remain, then host switches mode and starts anytime
    for (const r of extraRooms) await r.leave(true);
    await sleep(150);
    assert.equal(room1.state.players.size, 2);

    // Non-host cannot change gameMode; host can switch between 'endless' and 'win'
    room2.send('setGameMode', { mode: 'endless' });
    await sleep(100);
    assert.equal(room1.state.gameMode, 'win', 'Non-host must not change gameMode');
    room1.send('setGameMode', { mode: 'endless' });
    await sleep(100);
    assert.equal(room1.state.gameMode, 'endless', 'Host must be able to set endless mode');
    room1.send('setGameMode', { mode: 'win' });
    await sleep(100);
    assert.equal(room1.state.gameMode, 'win');

    // 5. Host starts match immediately with >= 2 players (even without ready)
    room1.send('startMatch');
    await waitForPhase(room1, 'countdown', 2000);
    await waitForPhase(room1, 'playing', 5000);
    await waitForPhase(room2, 'playing', 1000);

    // 6. Both players move & Player 1 performs a rectangular loop capture
    let deltaCount = 0;
    room2.onMessage('territoryDelta', () => { deltaCount++; });

    // P1 moves right out of starting zone, up, left, and down back into home zone
    room1.send('input', { dx: 1, dy: 0 });
    await sleep(450);
    room1.send('input', { dx: 0, dy: -1 });
    await sleep(380);
    room1.send('input', { dx: -1, dy: 0 });
    await sleep(450);
    room1.send('input', { dx: 0, dy: 1 });
    await sleep(500);

    const p1State = room1.state.players.get(room1.sessionId);
    assert.ok(p1State.territoryPct > 0.49, `Expected P1 territory > 0.49%, got ${p1State.territoryPct}`);
    assert.ok(deltaCount >= 1, 'Expected territoryDelta broadcast to opponent');

    // 7. Rematch test after Player 2 leaves / triggers matchEnd
    await room2.leave(true);
    await waitForPhase(room1, 'ended', 2000);
    assert.equal(room1.state.winnerSessionId, room1.sessionId);

    await room1.leave(true);
  } finally {
    serverProc.kill('SIGTERM');
  }
});
