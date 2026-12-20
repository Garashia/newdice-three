import { Game, DURATION } from './game.js';

// Never run playback on the live Game. In particular, tick mutates die ages,
// the array of dice and the deterministic random generator used by spawn.
function copyGame(game) {
  return Object.assign(Object.create(Game.prototype), game, {
    dice: game.dice.map((d) => ({ ...d, faces: [...d.faces] })),
  });
}
function copyMotion(motion) {
  return motion && { ...motion, ids: [...motion.ids] };
}
const clamp = (value, max) => Math.min(max, Math.max(0, value));
const secondsOf = (game) => DURATION - game.remaining;

export class Recording {
  #frames = [];
  #awards = [];
  duration = 0;

  capture(game, cursor, motion = null, guide = null) {
    const time = (this.duration = secondsOf(game));
    const prev = this.#frames[this.#frames.length - 1];
    // Keep discrete changes. The model can reconstruct the continuous interval
    // between them, including a long frame that crossed multiple spawns.
    if (
      prev &&
      prev.cursor.id === cursor.id &&
      prev.cursor.x === cursor.x &&
      prev.cursor.z === cursor.z &&
      prev.guide === guide &&
      prev.motion?.id === motion?.id &&
      prev.motion?.dir === motion?.dir &&
      prev.game.nextId === game.nextId &&
      prev.game.dice.length === game.dice.length &&
      prev.game.score === game.score &&
      prev.game.over === game.over
    )
      return;

    // Several inputs can arrive between two paints. Retain the last visible
    // position, plus the initial, untouched board at the very start.
    if (prev?.time === time && this.#frames.length > 1) this.#frames.pop();
    this.#frames.push({
      time,
      game: copyGame(game),
      cursor: { ...cursor },
      motion: copyMotion(motion),
      guide,
    });
  }

  award(game, cursor, move) {
    this.#awards.push({
      time: secondsOf(game),
      x: cursor.x,
      z: cursor.z,
      wave: move.wave,
      points: move.points,
    });
  }

  sample(seconds) {
    if (!this.#frames.length) return null;
    const time = clamp(seconds, this.duration);
    let lo = 0,
      hi = this.#frames.length;
    while (lo + 1 < hi && time > 0) {
      const mid = (lo + hi) >>> 1;
      if (this.#frames[mid].time <= time + 1e-9) lo = mid;
      else hi = mid;
    }
    const frame = this.#frames[lo];
    const dt = Math.max(0, time - frame.time);
    const game = copyGame(frame.game);
    game.tick(dt);
    let motion = copyMotion(frame.motion);
    if (motion) {
      motion.elapsed += dt;
      if (motion.elapsed >= motion.duration) motion = null;
    }
    const awards = this.#awards
      .filter((a) => time + 1e-9 >= a.time && time + 1e-9 < a.time + 1.05)
      .map((a) => ({ ...a }));
    return { game, cursor: { ...frame.cursor }, motion, guide: frame.guide, awards };
  }

  clear() {
    this.#frames.length = this.#awards.length = this.duration = 0;
  }
}

export class Playback {
  position = 0;
  direction = 1;
  speed = 1;
  #resume = 1;

  constructor(duration) {
    this.duration = duration;
  }
  pause() {
    this.direction = 0;
  }
  play(direction) {
    if (direction === 1 && this.position === this.duration) this.position = 0;
    if (direction === -1 && this.position === 0) this.position = this.duration;
    this.direction = this.#resume = direction;
  }
  toggle() {
    if (this.direction) this.pause();
    else this.play(this.#resume);
  }
  seek(seconds) {
    this.position = clamp(seconds, this.duration);
    this.pause();
  }
  advance(dt) {
    if (!this.direction || dt <= 0) return;
    this.position = clamp(this.position + this.direction * this.speed * dt, this.duration);
    if (this.position === 0 || this.position === this.duration) this.pause();
  }
}
