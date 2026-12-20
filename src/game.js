// Pure board rules. Coordinates and directions follow the screen, not the camera.
export const SIZE = 6;
const CELLS = SIZE * SIZE;
export const DURATION = 90;
const SINK = 3,
  COMBO = 4;
const EPSILON = 1e-9;
const cell = (die) => die.z * SIZE + die.x;
const around = Array.from({ length: CELLS }, (_, i) => [
  i < SIZE ? -1 : i - SIZE,
  i % SIZE === SIZE - 1 ? -1 : i + 1,
  i >= CELLS - SIZE ? -1 : i + SIZE,
  i % SIZE === 0 ? -1 : i - 1,
]);

// [top, north, east]. The opposite of each face is 7 minus that face.
export function rolled([top, north, east], dir) {
  switch (dir) {
    case 0:
      return [7 - north, top, east];
    case 1:
      return [7 - east, north, top];
    case 2:
      return [north, 7 - top, east];
    case 3:
      return [east, north, 7 - top];
    default:
      throw new RangeError('Invalid direction');
  }
}

// Enumerating rotations preserves handedness for every random heading.
const headings = Array.from({ length: 7 }, () => []);
const orientations = [[2, 6, 3]];
for (const f of orientations) {
  headings[f[0]].push(f);
  for (let dir = 0; dir < 4; dir++) {
    const g = rolled(f, dir);
    if (!orientations.some((h) => h[0] === g[0] && h[1] === g[1])) orientations.push(g);
  }
}

function gridOf(dice) {
  const grid = Array(CELLS);
  for (const die of dice) grid[cell(die)] = die;
  return grid;
}

function adjacentSink(grid, i) {
  let highest = 0;
  for (const n of around[i]) {
    const other = grid[n];
    if (other?.sink) highest = Math.max(highest, other.value);
  }
  return highest;
}

// The moving die's original square must be treated as vacant during a hint search.
// A shrinking die can complete a group but must never connect two separate groups.
function groupAt(grid, start, face, moving) {
  if (face === 1) return adjacentSink(grid, start) ? [start] : null;
  const cells = [start];
  let extension = false;
  for (const i of cells) {
    for (const n of around[i]) {
      const die = grid[n];
      if (!die || die === moving || die.value !== face || cells.includes(n)) continue;
      if (die.sink) extension = true;
      else cells.push(n);
    }
  }
  return extension || cells.length >= face ? cells : null;
}

// Keep simultaneous triggers independent of iteration order. Each round consumes
// at least one live ace, so this loop terminates even with several adjacent aces.
function sweep(grid, ids) {
  let wave = false;
  for (;;) {
    const triggers = [];
    for (const die of grid) {
      if (!die || die.sink || die.faces[0] !== 1) continue;
      const value = adjacentSink(grid, cell(die));
      if (value) triggers.push([die, value]);
    }
    if (!triggers.length) return wave;
    wave = true;
    for (const [ace, value] of triggers) {
      ace.value = value;
      for (const other of grid) {
        if (other && !other.sink && other.value === value) {
          other.sink = SINK;
          ids.push(other.id);
        }
      }
    }
  }
}

const weights = [1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 6, 6];
// Leave the four initial directions plus the follow-up path open.
const reserved = new Set([7, 12, 14, 19, 20]);

export class Game {
  constructor(seed = Math.floor(Math.random() * 2 ** 32), tutorial = false) {
    this.seed = seed >>> 0;
    this.randomState = this.seed;
    this.tutorial = tutorial;
    this.dice = [];
    this.nextId = 1;
    this.score = this.combo = this.comboLeft = this.maxCombo = this.cleared = 0;
    this.remaining = DURATION;
    this.spawnIn = tutorial ? Infinity : 4;
    this.over = null;

    // → connects a pair of twos. ↑ then turns the next two into a sweeping ace.
    this.add(13, [3, 6, 5]);
    this.add(26, [2, 6, 3]);
    this.add(15, [2, 6, 3]);
    this.add(28, [2, 6, 3]);
    if (!tutorial) while (this.dice.length < 14) this.spawn(true);
  }

  pick(list) {
    // A 32-bit counter with an integer mixer, deterministic including seed 0.
    let x = (this.randomState = (this.randomState + 0x9e3779b9) >>> 0);
    x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
    x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
    return list[((x ^ (x >>> 15)) >>> 0) % list.length];
  }

  add(i, faces) {
    this.dice.push({
      id: this.nextId++,
      x: i % SIZE,
      z: Math.floor(i / SIZE),
      faces: [...faces],
      value: faces[0],
      sink: 0,
      born: 0,
    });
  }

  at(x, z) {
    return this.dice.find((d) => d.x === x && d.z === z);
  }

  spawn(opening = false) {
    const grid = gridOf(this.dice);
    const vacant = [];
    for (let i = 0; i < CELLS; i++) {
      if (!grid[i] && !(opening && reserved.has(i))) vacant.push(i);
    }
    if (!vacant.length) return false;
    const i = this.pick(vacant);
    const excluded = new Set();
    for (const n of around[i]) {
      const neighbor = grid[n];
      if (neighbor) {
        excluded.add(neighbor.faces[0]);
        if (neighbor.sink) excluded.add(1);
      }
      // No extra matching dice or ace triggers on the guaranteed opening move.
      if (opening && (n === 14 || n === 15)) {
        excluded.add(1);
        excluded.add(2);
      }
    }
    const available = weights.filter((face) => !excluded.has(face));
    const needTwo = !this.dice.some((d) => !d.sink && d.value === 2);
    const top = needTwo && available.includes(2) ? 2 : this.pick(available);
    this.add(i, this.pick(headings[top]));
    return true;
  }

  roll(id, dir) {
    if (this.over || !Number.isInteger(dir) || dir < 0 || dir > 3) return false;
    const die = this.dice.find((d) => d.id === id);
    if (!die || die.sink) return false;
    const target = around[cell(die)][dir];
    const grid = gridOf(this.dice);
    if (target < 0 || grid[target]) return false;
    grid[cell(die)] = undefined;
    grid[target] = die;
    die.x = target % SIZE;
    die.z = Math.floor(target / SIZE);
    die.faces = rolled(die.faces, dir);
    die.value = die.faces[0];

    const ids = [];
    const group = groupAt(grid, target, die.value, die);
    if (!group) return { points: 0, wave: false, ids };
    if (die.value !== 1) {
      for (const i of group) {
        grid[i].sink = SINK;
        ids.push(grid[i].id);
      }
    }
    const wave = sweep(grid, ids);
    this.combo = Math.min(5, this.combo + 1);
    this.comboLeft = COMBO;
    this.maxCombo = Math.max(this.combo, this.maxCombo);
    this.cleared += ids.length;
    const sum = this.dice.reduce((total, d) => total + (ids.includes(d.id) ? d.value : 0), 0);
    const points = sum * 10 * this.combo;
    this.score += points;
    if (!this.tutorial) this.adjustSupply();
    return { points, wave, ids };
  }

  adjustSupply() {
    if (this.dice.length === CELLS) {
      const pending = this.dice.filter((d) => d.sink).map((d) => d.sink);
      if (!pending.length) this.over = 'full';
      else this.spawnIn = Math.max(this.spawnIn, Math.min(...pending));
    } else if (this.dice.filter((d) => !d.sink).length < 10) {
      this.spawnIn = Math.min(this.spawnIn, 0.8);
    }
  }

  // Advance to one spawn event at a time. A slow frame and several small frames
  // must agree on the order of expiry, placement, scoring and time-out.
  tick(seconds) {
    if (this.over || !Number.isFinite(seconds) || seconds <= 0) return;
    while (seconds > 0 && !this.over) {
      const dt = Math.min(seconds, this.remaining, this.spawnIn);
      seconds -= dt;
      if (!this.tutorial) {
        this.remaining -= dt;
        this.spawnIn -= dt;
      }
      if (this.combo) {
        this.comboLeft -= dt;
        if (this.comboLeft < -EPSILON) this.combo = 0;
        this.comboLeft = Math.max(0, this.comboLeft);
      }
      for (let i = this.dice.length - 1; i >= 0; i--) {
        const die = this.dice[i];
        die.born += dt;
        if (die.sink) {
          die.sink -= dt;
          if (die.sink <= EPSILON) this.dice.splice(i, 1);
        }
      }
      if (this.remaining <= EPSILON) {
        this.remaining = 0;
        this.over = 'time';
      } else if (this.spawnIn <= EPSILON) {
        this.spawn();
        this.spawnIn = 1.8 + (2.2 * this.remaining) / DURATION;
        this.adjustSupply();
      }
    }
  }

  // Multi-source breadth-first search of the current board. Each node describes
  // only one moving die, so all other locations can be shared without cloning.
  hint() {
    if (this.over) return null;
    const grid = gridOf(this.dice);
    let layer = this.dice
      .filter((d) => !d.sink)
      .map((die) => ({
        die,
        i: cell(die),
        faces: die.faces,
        first: null,
      }));
    const seen = new Set();
    for (let depth = 1; depth <= 4 && layer.length; depth++) {
      const next = [];
      for (const { die, i, faces, first } of layer) {
        for (let dir = 0; dir < 4; dir++) {
          const j = around[i][dir];
          if (j < 0 || (grid[j] && grid[j] !== die)) continue;
          const f = rolled(faces, dir);
          const key = ((die.id * CELLS + j) * 7 + f[0]) * 7 + f[1];
          if (seen.has(key)) continue;
          seen.add(key);
          if (groupAt(grid, j, f[0], die)) return { id: die.id, dir: first ?? dir };
          if (depth < 4) next.push({ die, i: j, faces: f, first: first ?? dir });
        }
      }
      layer = next;
    }
    return null;
  }
}
