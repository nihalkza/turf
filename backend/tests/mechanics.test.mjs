import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { TerritorySystem } = require('../dist/game/TerritorySystem.js');
const { CollisionSystem } = require('../dist/game/CollisionSystem.js');
const { ScoreSystem } = require('../dist/game/ScoreSystem.js');
const { PlayerState, TrailPoint } = require('../dist/schemas/PlayerState.js');
const { GameState } = require('../dist/schemas/GameState.js');

function makePlayer(sessionId, idx, name, x, y) {
  const p = new PlayerState();
  p.sessionId = sessionId;
  p.playerIndex = idx;
  p.name = name;
  p.x = x;
  p.y = y;
  p.alive = true;
  return p;
}

test('TerritorySystem captures enclosed loop and updates ScoreSystem', () => {
  const territory = new TerritorySystem();
  const scores = new ScoreSystem();
  const state = new GameState();
  territory.reset([1, 2], false);

  const p1 = makePlayer('s1', 1, 'P1', 20 * 20 + 10, 24 * 20 + 10);
  const p2 = makePlayer('s2', 2, 'P2', 79 * 20 + 10, 24 * 20 + 10);
  state.players.set('s1', p1);
  state.players.set('s2', p2);

  // Walk P1 out of right edge (gx=23, gy=24) -> (24..28, 24) -> (28, 22..24) -> back into circular base at (22, 22)
  const path = [
    [24, 24], [25, 24], [26, 24], [27, 24], [28, 24],
    [28, 23], [28, 22],
    [27, 22], [26, 22], [25, 22], [24, 22], [23, 22],
    [22, 22]
  ];
  let capture = null;
  for (const [gx, gy] of path) {
    capture = territory.processPlayerStep(p1, [p1, p2], gx, gy);
  }

  assert.ok(capture && capture.capturedCells.length > 10, 'Expected enclosed rectangle to be captured');
  assert.equal(territory.getOwnerAtGrid(26, 23), 1, 'Interior cell (26,23) must belong to P1');

  p1.doubleUntil = Date.now() + 5000;
  scores.addCaptureBonus(p1, capture.capturedCells.length, Date.now());
  scores.updateScores(state, territory);
  assert.ok(p1.territoryPct > 0.49);
  assert.ok(p1.score > 490);
});

test('CollisionSystem cuts exposed trail and respects Shield power-up', () => {
  const territory = new TerritorySystem();
  const collision = new CollisionSystem();
  territory.reset([1, 2], false);

  const p1 = makePlayer('s1', 1, 'Attacker', 50 * 20 + 10, 50 * 20 + 10);
  const p2 = makePlayer('s2', 2, 'Victim', 60 * 20 + 10, 50 * 20 + 10);
  const now = Date.now();
  // Create p2 grid trail via processPlayerStep
  territory.processPlayerStep(p2, [p1, p2], 50, 50);

  // Shield active -> blocks trail cut
  p2.shieldUntil = now + 5000;
  const blocked = collision.checkCollisions([p1, p2], territory, now);
  assert.ok(blocked && blocked.shieldBlockedSessionId === 's2');

  // Shield expired -> P2 eliminated, P1 wins
  p2.shieldUntil = 0;
  const hit = collision.checkCollisions([p1, p2], territory, now);
  assert.ok(hit && hit.winnerSessionId === 's1' && hit.loserSessionId === 's2');

  // Self-trail crossing must be allowed (no elimination)
  territory.clearPlayerTrail(p2);
  for (let i = 0; i < 8; i++) {
    p1.x = (50 + i) * 20 + 10;
    p1.y = 50 * 20 + 10;
    territory.processPlayerStep(p1, [p1, p2], 50 + i, 50);
  }
  p1.x = 50 * 20 + 10;
  p1.y = 50 * 20 + 10;
  const selfCross = collision.checkCollisions([p1, p2], territory, now);
  assert.equal(selfCross, null, 'Crossing own trail must be allowed');
});

test('Swallowing opponent entire base reduces opponent cells to 0 while opponent roams outside', () => {
  const territory = new TerritorySystem();
  territory.reset([1, 2], false);

  const p1 = makePlayer('s1', 1, 'SwallowerA', 20 * 20 + 10, 24 * 20 + 10);
  const p2 = makePlayer('s2', 2, 'VictimB', 50 * 20 + 10, 50 * 20 + 10);

  // Victim B is roaming outside in center with an active trail
  territory.processPlayerStep(p2, [p1, p2], 50, 50);

  // Swallower A exits base at (20,21) -> loops completely around B's base (center 79,24) -> returns to base at (20,27)
  const loop = [];
  for (let gy = 20; gy >= 18; gy--) loop.push([20, gy]);
  for (let gx = 21; gx <= 84; gx++) loop.push([gx, 18]);
  for (let gy = 19; gy <= 30; gy++) loop.push([84, gy]);
  for (let gx = 83; gx >= 20; gx--) loop.push([gx, 30]);
  for (let gy = 29; gy >= 27; gy--) loop.push([20, gy]);

  let cap = null;
  for (const [gx, gy] of loop) {
    p1.x = gx * 20 + 10;
    p1.y = gy * 20 + 10;
    const res = territory.processPlayerStep(p1, [p1, p2], gx, gy);
    if (res) cap = res;
  }

  assert.ok(cap && cap.capturedCells.length > 0, 'Loop around opponent base must capture');
  assert.equal(territory.countCells(2), 0, 'Opponent base cells must drop to 0 so TerritoryRoom eliminates B immediately');
});
