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
  territory.reset();

  const p1 = makePlayer('s1', 1, 'P1', 14 * 20 + 10, 50 * 20 + 10);
  const p2 = makePlayer('s2', 2, 'P2', 85 * 20 + 10, 50 * 20 + 10);
  state.players.set('s1', p1);
  state.players.set('s2', p2);

  // Walk P1 out of right edge (gx=17, gy=50) -> (18..22, 50) -> (22, 46..50) -> back into (17, 47)
  const path = [
    [18, 50], [19, 50], [20, 50], [21, 50], [22, 50],
    [22, 49], [22, 48], [22, 47],
    [21, 47], [20, 47], [19, 47], [18, 47],
    [17, 47]
  ];
  let capture = null;
  for (const [gx, gy] of path) {
    capture = territory.processPlayerStep(p1, p2, gx, gy);
  }

  assert.ok(capture && capture.capturedCells.length > 10, 'Expected enclosed rectangle to be captured');
  assert.equal(territory.getOwnerAtGrid(20, 48), 1, 'Interior cell (20,48) must belong to P1');

  p1.doubleUntil = Date.now() + 5000;
  scores.addCaptureBonus(p1, capture.capturedCells.length, Date.now());
  scores.updateScores(state, territory);
  assert.ok(p1.territoryPct > 0.49);
  assert.ok(p1.score > 490);
});

test('CollisionSystem cuts exposed trail and respects Shield power-up', () => {
  const territory = new TerritorySystem();
  const collision = new CollisionSystem();
  territory.reset();

  const p1 = makePlayer('s1', 1, 'Attacker', 50 * 20 + 10, 50 * 20 + 10);
  const p2 = makePlayer('s2', 2, 'Victim', 60 * 20 + 10, 50 * 20 + 10);
  const tp = new TrailPoint();
  tp.gx = 50;
  tp.gy = 50;
  p2.trail.push(tp);

  const now = Date.now();
  // Shield active -> blocks trail cut
  p2.shieldUntil = now + 5000;
  const blocked = collision.checkCollisions([p1, p2], territory, now);
  assert.ok(blocked && blocked.shieldBlockedSessionId === 's2');

  // Shield expired -> P2 eliminated, P1 wins
  p2.shieldUntil = 0;
  const hit = collision.checkCollisions([p1, p2], territory, now);
  assert.ok(hit && hit.winnerSessionId === 's1' && hit.loserSessionId === 's2');
});
