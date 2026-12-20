import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { Playback, Recording } from '../src/replay.js';

const initial = { id: 1, x: 1, z: 2 };

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-7, `expected ${expected}, got ${actual}`);
}

// Time can accumulate in different frame sizes. Require exact agreement on
// non-clock values, including identities, orientation and the generator state.
function compareGames(actual, expected) {
  for (const key of ['score', 'cleared', 'combo', 'maxCombo', 'over', 'nextId', 'randomState']) {
    assert.equal(actual[key], expected[key], key);
  }
  for (const key of ['remaining', 'spawnIn', 'comboLeft']) close(actual[key], expected[key]);
  assert.equal(actual.dice.length, expected.dice.length);
  expected.dice.forEach(({ born, sink, ...die }, i) => {
    const { born: age, sink: left, ...sampled } = actual.dice[i];
    assert.deepEqual(sampled, die);
    close(age, born);
    close(left, sink);
  });
}

test('recording restores the instant before a roll, its progress and the landing', () => {
  const recording = new Recording();
  const game = new Game(77);
  recording.capture(game, initial, null, 1);
  game.tick(1);
  recording.capture(game, initial, null, 1);
  const result = game.roll(1, 1);
  const moving = { ...result, id: 1, dir: 1, elapsed: 0, duration: 0.24 };
  const target = { id: 1, x: 2, z: 2 };
  recording.capture(game, target, moving);
  game.tick(0.08);
  moving.elapsed += 0.08;
  recording.capture(game, target, moving);
  game.tick(0.16);
  const next = { id: 2, x: 2, z: 4 };
  recording.capture(game, next, null, 0);
  game.tick(1);
  recording.capture(game, next, null, 0);
  close(recording.duration, 2.24);

  const before = recording.sample(0.999);
  assert.equal(before.game.score, 0);
  assert.equal(before.motion, null);
  assert.deepEqual(before.cursor, initial);
  assert.equal(before.guide, 1);
  const start = recording.sample(1);
  assert.equal(start.game.score, 40);
  close(start.motion.elapsed, 0);
  const mid = recording.sample(1.12);
  close(mid.motion.elapsed, 0.12);
  close(mid.game.at(2, 2).sink, 2.88);
  assert.deepEqual(mid.motion.ids, [1, 3]);
  assert.deepEqual(mid.cursor, target);
  assert.equal(mid.guide, null);
  const landed = recording.sample(1.24);
  assert.equal(landed.motion, null);
  assert.deepEqual(landed.cursor, next);
  assert.equal(landed.guide, 0); // North is a valid, falsy hint direction.
});

test('mutating the live game or a returned sample cannot alter earlier captures', () => {
  const recording = new Recording();
  const game = new Game(2);
  recording.capture(game, initial);
  game.tick(0.5);
  const cursor = { id: 1, x: 2, z: 2 };
  const move = { ...game.roll(1, 1), id: 1, dir: 1, elapsed: 0, duration: 0.24 };
  recording.capture(game, cursor, move);
  game.dice[0].faces[0] = 99;
  cursor.id = 9;
  move.ids.push(-1);
  const first = recording.sample(0.5);
  assert.equal(first.cursor.id, 1);
  assert.deepEqual(first.motion.ids, [1, 3]);
  assert.deepEqual(first.game.at(2, 2).faces, [2, 6, 3]);
  first.cursor.id = 4;
  first.motion.ids.pop();
  first.game.at(2, 2).faces[0] = 6;
  first.game.tick(4);
  const again = recording.sample(0.5);
  assert.deepEqual(again.cursor, { id: 1, x: 2, z: 2 });
  assert.deepEqual(again.motion.ids, [1, 3]);
  assert.deepEqual(again.game.at(2, 2).faces, [2, 6, 3]);
  close(again.game.remaining, 89.5);
  assert.equal(recording.sample(0).game.at(1, 2).faces[0], 3);
});

test('backward seeks reproduce seeded spawns, ace waves, sinking and combo expiry', () => {
  const recording = new Recording();
  const cursor = { id: 0, x: 2, z: 3 };
  function run(until, rec) {
    const game = new Game(77);
    rec?.capture(game, initial);
    for (const [time, id, dir] of [
      [0.5, 1, 1],
      [2, 2, 0],
    ]) {
      if (time > until) break;
      game.tick(time - (90 - game.remaining));
      const result = game.roll(id, dir);
      if (id === 2) assert.ok(result.wave);
      rec?.capture(game, cursor);
    }
    game.tick(until - (90 - game.remaining));
    rec?.capture(game, cursor);
    return game;
  }
  run(40, recording);
  for (const time of [40, 6.1, 5, 4.999, 3.5, 3.49, 2, 1.99, 0.5, 0, 16.4, 2.6]) {
    compareGames(recording.sample(time).game, run(time));
  }
});

test('a full board records only the elapsed play time, even on a long last frame', () => {
  const recording = new Recording();
  const game = new Game(13);
  recording.capture(game, initial);
  while (!game.over) {
    game.tick(0.37);
    recording.capture(game, initial);
  }
  assert.equal(game.over, 'full');
  close(recording.duration, 90 - game.remaining);
  assert.ok(recording.duration < 90);
  const end = recording.sample(recording.duration);
  compareGames(end.game, game);
  assert.equal(end.game.dice.length, 36);
  const earlier = recording.sample(recording.duration - 0.01);
  assert.equal(earlier.game.over, null);
  assert.equal(earlier.game.dice.length, 35);
});

test('a full score attack can be scrubbed in either direction through time-out', () => {
  const game = new Game(5);
  const recording = new Recording();
  const cursor = { id: 0, x: 0, z: 0 };
  const frames = [];
  recording.capture(game, cursor);
  frames.push(structuredClone(game));
  for (let second = 1; second <= 90; second++) {
    game.tick(1);
    const hint = game.hint();
    if (hint) game.roll(hint.id, hint.dir);
    recording.capture(game, cursor);
    frames.push(structuredClone(game));
  }
  assert.equal(game.over, 'time');
  assert.ok(game.score > 0);
  close(recording.duration, 90);
  for (const second of [90, 89, 56, 33, 1, 0, 70, 2, 88, 90]) {
    compareGames(recording.sample(second).game, frames[second]);
  }
});

test('clearing a recording drops the last round and permits a fresh capture', () => {
  const recording = new Recording();
  assert.equal(recording.duration, 0);
  assert.equal(recording.sample(0), null);
  const game = new Game(17);
  recording.capture(game, initial);
  game.tick(5);
  recording.capture(game, initial);
  recording.clear();
  assert.equal(recording.duration, 0);
  assert.equal(recording.sample(), null);
  assert.equal(recording.sample(5), null);
  const fresh = new Game(18);
  recording.capture(fresh, initial);
  compareGames(recording.sample(0).game, fresh);
});

test('pause and toggle retain reverse direction without drift', () => {
  const p = new Playback(10);
  assert.equal(p.position, 0);
  assert.equal(p.direction, 1);
  p.advance(4);
  p.play(-1);
  p.advance(1.5);
  close(p.position, 2.5);
  p.pause();
  assert.equal(p.direction, 0);
  p.advance(2);
  close(p.position, 2.5);
  p.toggle();
  assert.equal(p.direction, -1);
  p.advance(1);
  close(p.position, 1.5);
  p.toggle();
  assert.equal(p.direction, 0);
});

test('playback stops exactly at both edges and can restart across either edge', () => {
  const p = new Playback(8);
  p.advance(10);
  assert.equal(p.position, 8);
  assert.equal(p.direction, 0);
  p.play(1);
  assert.equal(p.position, 0);
  assert.equal(p.direction, 1);
  p.advance(3);
  p.play(-1);
  p.advance(3);
  assert.equal(p.position, 0);
  assert.equal(p.direction, 0);
  p.play(-1);
  assert.equal(p.position, 8);
  assert.equal(p.direction, -1);
  p.advance(9);
  assert.equal(p.position, 0);
  assert.equal(p.direction, 0);
});

test('seeking clamps to the recording and always pauses the clock', () => {
  const p = new Playback(5);
  for (const [input, expected] of [
    [-1, 0],
    [2.125, 2.125],
    [50, 5],
  ]) {
    p.play(1);
    p.seek(input);
    assert.equal(p.direction, 0);
    assert.equal(p.position, expected);
    p.advance(3);
    assert.equal(p.position, expected);
  }
});

test('score awards reappear only during their own 1.05 seconds, including when rewinding', () => {
  const recording = new Recording();
  const game = new Game(77);
  recording.capture(game, initial);
  game.tick(0.5);
  const pair = game.roll(1, 1);
  const cursor = { id: 1, x: 2, z: 2 };
  recording.award(game, cursor, pair);
  recording.capture(game, cursor);
  game.tick(0.5);
  const wave = game.roll(2, 0);
  const second = { id: 2, x: 2, z: 3 };
  recording.award(game, second, wave);
  recording.capture(game, second);
  game.tick(2);
  recording.capture(game, second);
  assert.deepEqual(recording.sample(0.499).awards, []);
  const earned = recording.sample(0.5).awards;
  assert.deepEqual(earned, [{ time: 0.5, x: 2, z: 2, wave: false, points: 40 }]);
  earned[0].points = 999;
  assert.equal(recording.sample(1.549).awards.length, 2);
  assert.deepEqual(recording.sample(1.55).awards, [
    { time: 1, x: 2, z: 3, wave: true, points: wave.points },
  ]);
  assert.deepEqual(recording.sample(2.051).awards, []);
  assert.equal(recording.sample(0.75).awards[0].points, 40);
  recording.clear();
  recording.capture(new Game(12), initial);
  assert.deepEqual(recording.sample(0).awards, []);
});

test('input at time zero keeps the original board and the first visible motion', () => {
  const recording = new Recording();
  const game = new Game(88);
  recording.capture(game, initial, null, 1);
  const motion = { ...game.roll(1, 1), id: 1, dir: 1, elapsed: 0, duration: 0.24 };
  recording.capture(game, { id: 1, x: 2, z: 2 }, motion);
  game.tick(0.25);
  recording.capture(game, { id: 2, x: 2, z: 4 }, null, 0);
  assert.equal(recording.sample(0).game.score, 0);
  assert.equal(recording.sample(0.01).game.score, 40);
  close(recording.sample(0.01).motion.elapsed, 0.01);
});

test('playback speed applies in either direction and cannot advance a paused clock', () => {
  const p = new Playback(9);
  p.speed = 2;
  p.advance(3);
  close(p.position, 6);
  p.play(-1);
  p.speed = 0.5;
  p.advance(5);
  close(p.position, 3.5);
  p.pause();
  p.speed = 2;
  p.advance(10);
  close(p.position, 3.5);
});
