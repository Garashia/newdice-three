// Eight bars in D major. Entries use MIDI pitches and eighth-note offsets.
// The off-beat chords leave room for the higher, brighter dice sounds.
const bars = [
  [38, [54, 59, 64], [69, 0, 73, 76, 0, 73, 71, 0]],
  [43, [54, 59, 62], [0, 69, 71, 0, 74, 0, 0, 0]],
  [40, [55, 59, 62], [67, 0, 71, 74, 0, 71, 69, 0]],
  [45, [55, 59, 61], [0, 66, 64, 0, 0, 0, 0, 69]],
  [38, [54, 57, 61], [73, 0, 74, 0, 0, 76, 78, 0]],
  [35, [54, 57, 62], [0, 74, 73, 0, 71, 0, 0, 0]],
  [40, [55, 59, 62], [0, 67, 69, 0, 71, 0, 74, 0]],
  [45, [55, 59, 61], [73, 0, 69, 0, 0, 0, 0, 0]],
];
const tempo = { title: 88, tutorial: 92, game: 108, results: 84 };
const hz = (note) => 440 * 2 ** ((note - 69) / 12);

export class Sound {
  constructor() {
    this.enabled = true;
    this.mode = 'title';
    this.visibility = () => this.sync();
  }

  // Call inside a user gesture, including the gesture that turns sound on.
  unlock() {
    try {
      if (!this.ctx) {
        const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!Context) return;
        const ctx = new Context();
        const master = ctx.createGain();
        master.gain.value = 0;
        master.connect(ctx.destination);
        this.ctx = ctx;
        this.master = master;
        document.addEventListener('visibilitychange', this.visibility);
        this.sync();
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    } catch {
      // Some embedded browsers disallow AudioContext creation entirely.
    }
  }

  setEnabled(value) {
    this.enabled = Boolean(value);
    this.sync();
  }

  setMode(mode) {
    this.mode = mode;
    this.sync();
  }

  sync() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const audible = this.enabled && !document.hidden;
    this.master.gain.setTargetAtTime(audible ? 0.68 : 0, now, 0.009);
    const mode = audible && tempo[this.mode] ? this.mode : null;
    if (this.track?.mode === mode) return;
    if (this.track) {
      clearInterval(this.track.timer);
      this.track.bus.gain.setTargetAtTime(0, now, 0.025);
      this.track = null;
    }
    if (!mode) return;

    const bus = this.ctx.createGain();
    bus.connect(this.master);
    bus.gain.value = mode === 'game' ? 0.64 : 0.8;
    const beat = 30 / tempo[mode];
    let next = now + (mode === 'results' ? 1.1 : 0.18);
    let step = 0;
    const schedule = () => {
      // Short lookahead, driven by the audio clock. Never replay overdue notes.
      const clock = this.ctx.currentTime;
      if (next < clock) next = clock + 0.01;
      while (next < clock + 0.16) {
        const [bass, chord, melody] = bars[Math.floor(step / 8)];
        const i = step % 8;
        const t = next + (i % 2 ? beat * 0.085 : 0);
        if (i === 0 || i === 4) {
          this.note(t, hz(bass + (i === 4 ? 7 : 0)), beat * 2.4, 0.105, 'triangle', bus);
        }
        if (i === 2 || i === 5) {
          chord.forEach((n, j) => this.note(t + 0.012 * j, hz(n), beat * 1.65, 0.047, 'sine', bus));
        }
        if (melody[i]) {
          const f = hz(melody[i]);
          this.note(t, f, 2.3 * beat, 0.068, 'sine', bus);
          this.note(t, f * 2.008, beat * 0.68, 0.018, 'sine', bus);
        }
        next += beat;
        step = (step + 1) % (bars.length * 8);
      }
    };
    this.track = { mode, bus, timer: setInterval(schedule, 70) };
    schedule();
  }

  note(time, frequency, length, volume, type = 'sine', bus = this.master, end) {
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, time);
    if (end) osc.frequency.exponentialRampToValueAtTime(end, time + length * 0.72);
    env.gain.setValueAtTime(0, time);
    env.gain.linearRampToValueAtTime(volume, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, time + length);
    osc.connect(env).connect(bus);
    osc.start(time);
    osc.stop(time + length + 0.01);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };
  }

  play(event, combo = 1) {
    if (!this.ctx || !this.enabled || document.hidden) return;
    const now = this.ctx.currentTime;
    const pop = (delay, start, end, length, volume) =>
      this.note(now + delay, start, length, volume, 'triangle', this.master, end);
    const bells = (pitches, spacing, sustain, offset = 0) => {
      pitches.forEach((pitch, i) => {
        const t = now + i * spacing;
        const f = hz(pitch + offset);
        this.note(t, f, sustain, 0.16);
        this.note(t, f * 2.015, sustain * 0.29, 0.04);
      });
    };
    switch (event) {
      case 'tap':
        pop(0, 830, 460, 0.075, 0.15);
        break;
      case 'select':
        pop(0, 430, 880, 0.13, 0.175);
        break;
      case 'move':
        pop(0, 390, 155, 0.095, 0.16);
        pop(0.14, 295, 105, 0.12, 0.21);
        break;
      case 'block':
        pop(0, 165, 78, 0.17, 0.22);
        break;
      case 'go':
        bells([69, 74, 78, 81], 0.082, 0.38);
        break;
      case 'clear':
      case 'wave': {
        const raise = [0, 2, 5, 7, 9][combo - 1] ?? 0;
        if (event === 'wave') bells([69, 74, 78, 81, 86, 90], 0.06, 0.5, raise);
        else bells([74, 78, 81], 0.065, 0.37, raise);
        break;
      }
      case 'warning':
        bells([81, 81], 0.11, 0.09);
        break;
      case 'finish':
        bells([81, 78, 74, 76, 81, 86], 0.12, 0.64);
        break;
    }
  }

  dispose() {
    if (!this.ctx) return;
    document.removeEventListener('visibilitychange', this.visibility);
    if (this.track) clearInterval(this.track.timer);
    this.track = null;
    this.ctx.close().catch(() => {});
    this.ctx = this.master = null;
  }
}
