// WebGL-free projection for browsers with hardware acceleration disabled.
// Gameplay, hit areas, animation timing and world coordinates are shared.
import { Vector3 } from 'three';

const sin = Math.sin((65 * Math.PI) / 180),
  cos = Math.cos((65 * Math.PI) / 180);
const dirs = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const normals = [
  [0, 1, 0],
  [0, 0, -1],
  [1, 0, 0],
  [0, -1, 0],
  [0, 0, 1],
  [-1, 0, 0],
];
const pair = [
    [-1, 1],
    [1, -1],
  ],
  corners = [...pair, [-1, -1], [1, 1]];
const pips = [
  [],
  [[0, 0]],
  pair,
  [...pair, [0, 0]],
  corners,
  [...corners, [0, 0]],
  [...corners, [-1, 0], [1, 0]],
];

function rect(c, x, y, w, h, r, fill) {
  c.beginPath();
  if (c.roundRect) c.roundRect(x, y, w, h, r);
  else c.rect(x, y, w, h);
  c.fillStyle = fill;
  c.fill();
}
function load(src) {
  const img = new Image();
  img.src = src;
  return img;
}

export class CanvasView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    if (!this.ctx) throw new Error('Canvas unavailable');
    this.raft = load(canvas.dataset.raft);
    this.cat = load(canvas.dataset.cat);
    this.home = true;
    this.hits = [];
    this.resize();
  }
  resize() {
    const { width: w, height: h } = this.canvas.getBoundingClientRect();
    this.width = w;
    this.height = h;
    const scale = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = w * scale;
    this.canvas.height = h * scale;
    this.ctx.setTransform(scale, 0, 0, scale, 0, 0);
    this.unit = Math.min(w / 6.92, h / 6.95);
  }
  setHome(home) {
    this.home = home;
    this.resize();
  }
  project(x, z, y = 0.05) {
    return [
      this.width / 2 + (x - 2.5) * this.unit,
      this.height / 2 + ((z - 2.5) * sin - (y - 0.22) * cos) * this.unit,
    ];
  }
  pick(cx, cy) {
    const b = this.canvas.getBoundingClientRect();
    const x = cx - b.left,
      y = cy - b.top,
      u = this.unit;
    for (const hit of this.hits) {
      if (Math.abs(x - hit.px) < 0.466 * u && y >= hit.top && y <= hit.bottom)
        return { x: hit.x, z: hit.z };
    }
    const [ax, ay] = this.project(-0.5, -0.5, 0);
    const i = Math.floor((x - ax) / u),
      j = Math.floor((y - ay) / (u * sin));
    return i >= 0 && i < 6 && j >= 0 && j < 6 ? { x: i, z: j } : null;
  }
  board() {
    const c = this.ctx;
    const u = this.unit;
    const [x, y] = this.project(2.5, 2.5, 0);
    c.save();
    c.translate(x, y);
    c.scale(u, u * sin);
    for (const [r, bottom, fill] of [
      [3.25, 0.32, '#0b478f'],
      [3.27, 0.24, '#ffb314'],
      [3.29, 0.17, '#1874ca'],
      [3.26, 0.03, '#f8fdff'],
      [3.06, 0, '#1676ba'],
    ]) {
      rect(c, -r, -r + bottom, r * 2, r * 2, 0.17, fill);
    }
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 6; j++) {
        rect(c, i - 2.98, j - 2.98, 0.96, 0.96, 0.06, (i + j) % 2 ? '#73eeff' : '#42c5f3');
      }
    for (const i of [-3.14, 3.14])
      for (const j of [-3.14, 3.14]) rect(c, i - 0.048, j - 0.048, 0.1, 0.1, 0.05, '#ffb31a');
    c.restore();
  }
  cube(d, x, z, y, h, gold, sinking, axis, angle) {
    const c = this.ctx,
      u = this.unit;
    const [px, py] = this.project(x, z, y * h);
    const [t, n, e] = d.faces;
    const numbers = [t, n, e, 7 - t, 7 - n, 7 - e];
    const visible = [];
    for (let k = 0; k < 6; k++) {
      const normal = new Vector3(...normals[k]);
      const right = new Vector3(...(normal.x ? [0, 0, 1] : [1, 0, 0]));
      const down = new Vector3().crossVectors(right, normal);
      for (const a of [normal, right, down]) a.applyAxisAngle(axis, angle);
      const shade = normal.y * sin + normal.z * cos * h;
      if (shade < 0.001) continue;
      visible.push({ shade, normal, right, down, n: numbers[k] });
    }
    visible.sort((a, b) => a.shade - b.shade);
    for (const { normal: v, right, down, n } of visible) {
      c.save();
      const vertical = (a) => a.z * sin - a.y * cos * h;
      const side = u * 0.928;
      c.transform(
        right.x * side,
        vertical(right) * side,
        down.x * side,
        vertical(down) * side,
        px + (v.x * side) / 2,
        py + (vertical(v) * side) / 2
      );
      const top = v.y > 0.5;
      const fill = sinking
        ? top
          ? '#7cffed'
          : '#29cfc9'
        : gold
          ? top
            ? '#ffcf23'
            : '#eba514'
          : top
            ? '#fffefa'
            : '#c4d9ed';
      rect(c, -0.5, -0.5, 1, 1, 0.095, fill);
      c.lineWidth = 0.018;
      c.strokeStyle = top ? '#ffffff99' : '#38669440';
      c.stroke();
      for (const [a, b] of pips[n]) {
        c.beginPath();
        c.arc(a * 0.256, b * 0.252, n === 1 ? 0.18 : n === 6 ? 0.087 : 0.102, 0, 2 * Math.PI);
        c.fillStyle = n === 1 ? '#ed3841' : '#142e59';
        c.fill();
      }
      c.restore();
    }
    this.hits.unshift({
      x: d.x,
      z: d.z,
      px,
      top: py - u * (0.46 * sin + 0.46 * cos * h),
      bottom: py + u * (0.46 * sin + 0.46 * cos * h),
    });
  }
  draw(game, cursor, motion, time, reduce) {
    const c = this.ctx,
      u = this.unit;
    c.clearRect(0, 0, this.width, this.height);
    if (this.home) {
      const w = Math.min(this.width, (this.height * 6.51) / 5.24),
        h = (w * 5.24) / 6.51;
      if (this.raft.naturalWidth)
        c.drawImage(
          this.raft,
          (this.width - w) / 2,
          (this.height - h) / 2 + (reduce ? 0 : Math.sin(time * 1.75) * h * 0.008),
          w,
          h
        );
      return;
    }
    this.board();
    this.hits = [];
    let cat = this.project(cursor.x - 0.35, cursor.z, 0.35);
    for (const d of [...game.dice].sort((a, b) => a.z - b.z)) {
      const moving = motion?.id === d.id;
      const [dx, dz] = dirs[moving ? motion.dir : 0];
      const v = moving ? Math.min(1, motion.elapsed / motion.duration) : 1;
      const a = ((v * v * (3 - 2 * v) - 1) * Math.PI) / 2;
      const offset = (Math.cos(a) + Math.sin(a) - 1) * 0.5;
      const x = d.x + offset * dx,
        z = d.z + offset * dz,
        y = 0.464 * (Math.cos(a) - Math.sin(a));
      const sinking = d.sink && !motion?.ids.includes(d.id);
      const h = sinking
        ? Math.max(0.05, d.sink / 3)
        : reduce
          ? 1
          : Math.max(0.05, Math.min(1, d.born / 0.2));
      const [px, py] = this.project(x, z, 0);
      rect(c, px - u * 0.36, py - u * 0.56, u * 1.06, u * 0.99, u * 0.15, '#04477c44');
      this.cube(d, x, z, y, h, d.id === cursor.id, sinking, new Vector3(dz, 0, -dx), a);
      if (cursor.x === d.x && cursor.z === d.z) cat = this.project(x - 0.35, z, 0.36 + (y + 0.464) * h);
    }
    const w = u * 0.65;
    if (this.cat.naturalWidth) c.drawImage(this.cat, cat[0] - w / 2, cat[1] - w / 2, w, w);
  }
}
