import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, SIZE, rolled } from '../src/game.js';

const faces = [null, [1, 2, 3], [2, 6, 3], [3, 6, 5], [4, 6, 2], [5, 1, 3], [6, 5, 3]];
const eastTo = (n) => rolled(faces[n], 3);
function board(...specs) {
  const game = new Game(42, true);
  game.dice = [];
  game.nextId = 1;
  for (const [x, z, face, sink = 0] of specs) {
    game.add(z * SIZE + x, Array.isArray(face) ? face : faces[face]);
    game.dice.at(-1).sink = sink;
  }
  return game;
}

test('four directions and their inverses preserve all 24 physical orientations', () => {
  const known = new Map([['2,6,3', faces[2]]]);
  assert.deepEqual(
    [0, 1, 2, 3].map((d) => rolled(faces[2], d)[0]),
    [1, 4, 6, 3]
  );
  for (const f of known.values()) {
    assert.equal(new Set(f.flatMap((n) => [n, 7 - n])).size, 6);
    for (let d = 0; d < 4; d++) {
      const r = rolled(f, d);
      assert.deepEqual(rolled(r, (d + 2) % 4), f);
      assert.deepEqual(rolled(rolled(rolled(r, d), d), d), f);
      if (!known.has(String(r))) known.set(String(r), r);
    }
  }
  assert.equal(known.size, 24);
});

test('opening is seeded, valid and offers both guaranteed moves', () => {
  for (let seed = 0; seed < 128; seed++) {
    const g = new Game(seed);
    assert.deepEqual(g.dice, new Game(seed).dice);
    assert.equal(g.dice.length, 14);
    assert.equal(new Set(g.dice.map((d) => d.x + SIZE * d.z)).size, 14);
    for (const die of g.dice) {
      assert.notEqual(g.at(die.x + 1, die.z)?.value, die.value);
      assert.notEqual(g.at(die.x, die.z + 1)?.value, die.value);
    }
    assert.deepEqual(g.hint(), { id: 1, dir: 1 });
    assert.deepEqual(g.roll(1, 1), { points: 40, wave: false, ids: [1, 3] });
    assert.equal(g.roll(2, 0).wave, true);
  }
});

test('tutorial clock stays still and the second move sweeps a distant two', () => {
  const g = new Game(0, true);
  g.tick(130);
  assert.equal(g.remaining, 90);
  assert.equal(g.dice.length, 4);
  g.roll(1, 1);
  g.tick(2.9);
  assert.deepEqual(g.hint(), { id: 2, dir: 0 });
  assert.deepEqual(g.roll(2, 0), { points: 80, wave: true, ids: [2, 4] });
  assert.equal(g.score, 120);
  assert.equal(g.cleared, 4);
  assert.equal(g.at(2, 3).value, 2);
  assert.equal(g.at(2, 3).faces[0], 1);
  g.tick(0.1);
  assert.equal(g.dice.length, 2); // The first wave has not restarted the old sinks.
  g.tick(2.9);
  assert.equal(g.dice.length, 0);
  assert.equal(g.over, null);
});

test('off-board, occupied, sinking, missing, and malformed moves are side-effect free', () => {
  const g = board([0, 0, 2], [1, 0, 4], [0, 1, 3, 1]);
  const before = JSON.stringify(g);
  for (const d of [-1, 0, 1, 2, 3, 4, null, 1.5]) assert.equal(g.roll(1, d), false);
  assert.equal(g.roll(3, 1), false);
  assert.equal(g.roll(99, 1), false);
  assert.equal(JSON.stringify(g), before);
});

test('only connected orthogonal components meeting their threshold score', () => {
  const tooSmall = board([0, 0, eastTo(3)], [2, 0, 3], [3, 1, 3]);
  assert.equal(tooSmall.roll(1, 1).points, 0);
  const corner = board([0, 0, eastTo(3)], [2, 0, 3], [2, 1, 3], [4, 0, 3]);
  assert.deepEqual(corner.roll(1, 1), { points: 90, wave: false, ids: [1, 2, 3] });
  assert.equal(corner.at(4, 0).sink, 0);
  const six = board([0, 0, eastTo(6)], [2, 0, 6], [3, 0, 6], [4, 0, 6], [4, 1, 6], [4, 2, 6], [5, 1, 6]);
  assert.equal(six.roll(1, 1).points, 420);
  assert.equal(six.cleared, 7);
});

test('shrinking faces extend a match without bridging, double-counting or resetting', () => {
  const g = board([0, 0, eastTo(6)], [2, 0, 6, 0.5], [3, 0, 6]);
  assert.deepEqual(g.roll(1, 1), { points: 60, wave: false, ids: [1] });
  assert.equal(g.at(2, 0).sink, 0.5);
  assert.equal(g.at(3, 0).sink, 0);
  g.tick(0.5);
  assert.equal(g.at(2, 0), undefined);
  const other = board([0, 0, eastTo(6)], [2, 0, 4, 0.5]);
  assert.equal(other.roll(1, 1).points, 0);
});

test('an isolated ace cannot clear and the sink window closes at three seconds', () => {
  const g = new Game(0, true);
  g.roll(1, 1);
  g.tick(3);
  assert.deepEqual(g.roll(2, 0), { points: 0, wave: false, ids: [] });
  assert.equal(g.score, 40);
  assert.equal(g.at(2, 3).value, 1);
});

test('an ace inherits the highest adjacent sinking value and can trigger other aces', () => {
  const g = board(
    [0, 1, eastTo(1)],
    [1, 0, 3, 1],
    [2, 1, 5, 1],
    [4, 5, 3],
    [5, 2, 5],
    [5, 3, 1],
    [5, 4, 1]
  );
  const result = g.roll(1, 1);
  assert.equal(result.wave, true);
  assert.equal(result.points, 200);
  assert.equal(g.at(4, 5).sink, 0);
  assert.equal(g.at(5, 4).value, 5);
  assert.deepEqual(new Set(result.ids), new Set([1, 5, 6, 7]));
});

test('an already stationary ace beside a new pair also triggers on that move', () => {
  const g = board([0, 0, eastTo(2)], [2, 0, 2], [2, 1, 1], [5, 5, 2]);
  assert.equal(g.roll(1, 1).points, 80);
  assert.equal(g.combo, 1);
  assert.equal(g.cleared, 4);
});

test('a four-second combo is inclusive, capped at five, and expires independently', () => {
  const g = board();
  for (const multiplier of [1, 2, 3, 4, 5, 5, 5]) {
    g.add(0, eastTo(2));
    g.add(2, faces[2]);
    assert.equal(g.roll(g.at(0, 0).id, 1).points, 40 * multiplier);
    g.tick(4);
  }
  g.tick(0.001);
  assert.equal(g.combo, 0);
  assert.equal(g.comboLeft, 0);
  assert.equal(g.maxCombo, 5);
});

test('help searches up to four moves without mutating dice, time, score, or randomness', () => {
  const g = board([0, 0, 2], [5, 0, 2]);
  for (let i = 1; i <= 4; i++) {
    const before = JSON.stringify(g);
    const move = g.hint();
    assert.equal(JSON.stringify(g), before);
    assert.deepEqual(move, { id: 1, dir: 1 });
    assert.equal(g.roll(move.id, move.dir).points, i === 4 ? 40 : 0);
  }
  assert.equal(board([0, 0, 2], [5, 1, 2]).hint(), null);
  assert.equal(board([0, 0, 2]).hint(), null);
});

test('supply accelerates with time and after a large clear', () => {
  const g = new Game(0);
  g.tick(3.99);
  assert.equal(g.dice.length, 14);
  g.tick(0.01);
  assert.equal(g.dice.length, 15);
  assert.ok(g.spawnIn < 4 && g.spawnIn > 3);
  g.dice = g.dice.slice(0, 4);
  g.roll(1, 1);
  assert.equal(g.spawnIn, 0.8);
  g.tick(0.8);
  assert.equal(g.dice.length, 5);
});

test('supply and time-out are consistent across short and long frames', () => {
  const a = new Game(321),
    b = new Game(321);
  for (const g of [a, b]) {
    g.roll(1, 1);
    g.roll(2, 0);
  }
  a.tick(50);
  for (let i = 0; i < 3000; i++) b.tick(1 / 60);
  const layout = (g) => g.dice.map(({ id, x, z, faces }) => [id, x, z, faces]);
  assert.deepEqual(layout(a), layout(b));
  assert.ok(Math.abs(a.spawnIn - b.spawnIn) < 1e-6);
  assert.ok(Math.abs(a.remaining - b.remaining) < 1e-6);
  a.tick(90);
  assert.equal(a.over, 'full');
  assert.equal(a.dice.length, 36);
  assert.equal(a.roll(1, 1), false);
  assert.equal(a.hint(), null);
});

test('a board filled during a sink remains playable until normal dice fill it', () => {
  const g = board();
  g.tutorial = false;
  g.spawnIn = 0.1;
  for (let i = 0; i < 35; i++) g.add(i, faces[3]);
  g.dice[0].sink = 1;
  g.tick(0.1);
  assert.equal(g.dice.length, 36);
  assert.equal(g.over, null);
  g.tick(0.9);
  assert.equal(g.dice.length, 35);
  assert.equal(g.over, null);
  g.tick(4);
  assert.equal(g.over, 'full');
});

test('surviving 90 seconds freezes all game state, including final score', () => {
  const g = new Game(5);
  for (let i = 0; i < 90; i++) {
    const h = g.hint();
    if (h) assert.ok(g.roll(h.id, h.dir));
    g.tick(1);
  }
  assert.equal(g.over, 'time');
  assert.equal(g.remaining, 0);
  assert.ok(g.score > 0);
  const before = JSON.stringify(g);
  g.tick(10);
  const possible = g.dice.find((d) => !d.sink);
  assert.equal(g.roll(possible.id, 1), false);
  assert.equal(JSON.stringify(g), before);
});
