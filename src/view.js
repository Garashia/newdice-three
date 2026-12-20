import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCat } from './cat.js';

const { PI, sin, cos, min, max } = Math;
const headings = new Map();
const up = new T.Vector3(0, 1, 0);
const dirs = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const size = 0.925;

// A physical cube has one permanent texture. Local +X, +Y, +Z carry 3, 2, 1.
// Use axes derived from the rolled faces, avoiding Euler angle accumulation.
function heading([top, north, east]) {
  const key = top * 10 + north;
  if (!headings.has(key)) {
    const axes = [];
    for (const [n, v] of [
      [east, [1, 0, 0]],
      [top, [0, 1, 0]],
      [north, [0, 0, -1]],
    ]) {
      axes[n] = new T.Vector3(...v);
      axes[7 - n] = axes[n].clone().negate();
    }
    headings.set(
      key,
      new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(axes[3], axes[2], axes[1]))
    );
  }
  return headings.get(key);
}

function paint(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'));
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function diceAssets() {
  // Six bevelled pip designs share a single atlas and one draw per cube.
  const atlas = paint(1536, 256, (c) => {
    c.fillStyle = '#fffefa';
    c.fillRect(0, 0, 1536, 256);
    for (let n = 1; n <= 6; n++) {
      const spots = [];
      if (n % 2) spots.push([0, 0]);
      if (n >= 2) spots.push([-1, 1], [1, -1]);
      if (n >= 4) spots.push([-1, -1], [1, 1]);
      if (n === 6) spots.push([-1, 0], [1, 0]);
      for (const [dx, dy] of spots) {
        const x = (n - 1) * 256 + 128 + dx * 58,
          y = 128 + dy * 58,
          r = n === 1 ? 43 : n === 6 ? 20.5 : 23;
        const bevel = c.createLinearGradient(x, y - r, x, y + r);
        bevel.addColorStop(0, '#b1c2ce');
        bevel.addColorStop(1, 'white');
        c.fillStyle = bevel;
        c.beginPath();
        c.arc(x, y, r + 3, 0, 2 * PI);
        c.fill();
        const g = c.createLinearGradient(x, y - r, x, y + r);
        g.addColorStop(0, n === 1 ? '#9c1930' : '#071a33');
        g.addColorStop(0.45, n === 1 ? '#f1343d' : '#142c51');
        g.addColorStop(1, n === 1 ? '#ff674e' : '#324971');
        c.fillStyle = g;
        c.beginPath();
        c.arc(x, y, r, 0, 2 * PI);
        c.fill();
      }
    }
  });
  const geo = new RoundedBoxGeometry(size, size, size, 4, 0.126);
  const uv = geo.attributes.uv;
  for (const [i, group] of geo.groups.entries()) {
    const index = [3, 4, 2, 5, 1, 6][i] - 1;
    for (let j = group.start; j < group.start + group.count; j++) {
      uv.setX(j, (index + 0.018 + 0.964 * uv.getX(j)) / 6);
    }
  }
  geo.clearGroups();
  const mat = (color) => new T.MeshStandardMaterial({ color, map: atlas, roughness: 0.32 });
  return { geo, white: mat(0xffffff), gold: mat(0xffbf19), sink: mat(0x60efdf) };
}

function softSpot() {
  return paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 1, 64, 64, 64);
    g.addColorStop(0, 'white');
    g.addColorStop(0.44, '#ffffffb0');
    g.addColorStop(0.75, '#ffffff50');
    g.addColorStop(1, '#ffffff00');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
}

function makeBoard(n) {
  const geos = [];
  function add(g, color, x, y, z) {
    const col = new T.Color(color);
    g.translate(x, y, z);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let j = 0; j < colors.length; j += 3) col.toArray(colors, j);
    g.setAttribute('color', new T.BufferAttribute(colors, 3));
    g.clearGroups();
    geos.push(g);
  }
  function layer(width, h, y, color, r) {
    add(new RoundedBoxGeometry(width, h, width, 3, r), color, 0, y, 0);
  }
  layer(n + 0.44, 0.44, -0.48, 0x064baf, 0.19);
  layer(n + 0.5, 0.17, -0.41, 0x1cb5ee, 0.08);
  layer(n + 0.52, 0.155, -0.335, 0xffbd29, 0.07);
  layer(n + 0.57, 0.25, -0.212, 0x1474d5, 0.119);
  layer(n + 0.49, 0.145, -0.104, 0xf4fcff, 0.072);
  layer(n + 0.11, 0.08, -0.07, 0x0b6ec0, 0.03);
  for (let x = 0; x < n; x++)
    for (let z = 0; z < n; z++) {
      add(
        new RoundedBoxGeometry(0.977, 0.144, 0.977, 2, 0.062),
        (x + z) % 2 ? 0x64dcf0 : 0x36b4e0,
        x - (n - 1) / 2,
        -0.072,
        z - (n - 1) / 2
      );
    }
  for (const dx of [-1, 1])
    for (const dz of [-1, 1]) {
      add(
        new T.SphereGeometry(0.056, 10, 8).toNonIndexed(),
        0xffac0f,
        dx * (n / 2 + 0.119),
        -0.031,
        dz * (n / 2 + 0.119)
      );
    }
  const board = new T.Mesh(
    mergeGeometries(geos),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.43 })
  );
  board.receiveShadow = true;
  return board;
}

const display = [
  [1, 1, [2, 6, 3]],
  [0, 0, [5, 4, 1]],
  [3, 0, [3, 5, 1]],
  [0, 2, [4, 2, 1]],
  [3, 2, [5, 1, 3]],
  [1, 3, [2, 6, 3]],
  [2, 1, [6, 5, 3]],
].map(([x, z, faces], i) => ({ x, z, faces, id: i + 1, sink: 0, born: 1 }));

// A suspended raft casts a broad translucent shadow and little moving ripples.
function water(spot) {
  const group = new T.Group();
  const shade = new T.Mesh(
    new T.PlaneGeometry(7.1, 6.9),
    new T.MeshBasicMaterial({
      color: 0x006e9e,
      map: spot,
      transparent: true,
      opacity: 0.66,
      depthWrite: false,
    })
  );
  shade.rotation.x = -PI / 2;
  shade.position.set(0.07, -0.91, 0.07);
  group.add(shade);
  const sea = paint(1024, 1024, (c) => {
    for (let i = 0; i < 70; i++) {
      const a = i * 2.4,
        r = 381 + 55 * sin(i * 544);
      c.lineWidth = 2 + 2 * (1 + cos(i * 8));
      c.strokeStyle = 'rgba(255,255,255,' + (0.58 + 0.32 * sin(i * 808)) + ')';
      c.lineCap = 'round';
      c.beginPath();
      c.arc(512, 512, r, a, a + 0.025 + 0.21 * (0.5 + 0.5 * cos(i * 13)));
      c.stroke();
    }
  });
  const ring = new T.Mesh(
    new T.PlaneGeometry(8.1, 8.1),
    new T.MeshBasicMaterial({ map: sea, transparent: true, depthWrite: false })
  );
  ring.rotation.x = -PI / 2;
  ring.position.y = -0.9;
  group.add(ring);
  group.userData.ring = ring;
  return group;
}

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.scene = new T.Scene();
    this.camera = new T.OrthographicCamera(-4, 4, 4, -4, 0.1, 55);
    this.scene.add(new T.HemisphereLight(0xfffaff, 0x9cd7ff, 1.94));
    const sun = new T.DirectionalLight(0xfff2d9, 2.05);
    sun.position.set(-4, 10, 5);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { top: 5, bottom: -5, left: -5, right: 5, near: 1, far: 25 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.normalBias = 0.018;
    sun.shadow.bias = -0.0003;
    const rim = new T.DirectionalLight(0xe2f7ff, 1.26);
    rim.position.set(5, 4, -5);
    this.scene.add(sun, rim);
    this.world = new T.Group();
    this.scene.add(this.world);
    this.boards = [makeBoard(6), makeBoard(4)];
    this.world.add(...this.boards);
    this.cat = createCat();
    this.world.add(this.cat.group);
    this.cat.group.traverse((c) => {
      if (c.isMesh) c.castShadow = true;
    });
    const spot = softSpot();
    this.water = water(spot);
    this.scene.add(this.water);
    const aoMat = new T.MeshBasicMaterial({
      map: spot,
      transparent: true,
      opacity: 0.48,
      color: 0x004782,
      depthWrite: false,
    });
    const plane = new T.PlaneGeometry(1.59, 1.59);
    this.assets = diceAssets();
    this.items = Array.from({ length: 36 }, () => {
      const box = new T.Mesh(this.assets.geo, this.assets.white);
      box.castShadow = true;
      box.receiveShadow = true;
      const pivot = new T.Group();
      pivot.add(box);
      const ao = new T.Mesh(plane, aoMat);
      ao.rotation.x = -PI / 2;
      this.world.add(pivot, ao);
      return { box, pivot, ao };
    });
    this.ray = new T.Raycaster();
    this.floor = new T.Plane(up, 0);
    this.hit = [];
    this.home = true;
    this.resize();
  }
  resize() {
    const { width: w, height: h } = this.canvas.getBoundingClientRect();
    if (!w || !h) return;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(min(devicePixelRatio || 1, 2, 1600 / max(w, h)));
    this.renderer.setSize(w, h, false);
    const span = max(this.home ? 6.51 : 6.92, ((this.home ? 5.24 : 6.95) * w) / h);
    const cam = this.camera;
    cam.left = -span / 2;
    cam.right = span / 2;
    cam.top = (span * h) / w / 2;
    cam.bottom = -cam.top;
    this.unit = w / span;
    this.elevation = ((this.home ? 31 : 65) * PI) / 180;
    this.azimuth = ((this.home ? 31 : 0) * PI) / 180;
    const a = this.azimuth,
      e = this.elevation;
    const center = new T.Vector3(0, this.home ? 0.53 : 0.22, 0);
    cam.position.set(16 * cos(e) * sin(a), 16 * sin(e), 16 * cos(e) * cos(a)).add(center);
    cam.lookAt(center);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
  setHome(value) {
    this.home = value;
    this.resize();
  }
  project(x, z, y = 0.05) {
    const v = new T.Vector3(x - 2.5, y, z - 2.5).project(this.camera);
    return [((v.x + 1) * this.width) / 2, ((1 - v.y) * this.height) / 2];
  }
  pick(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(
      {
        x: (2 * (clientX - rect.left)) / rect.width - 1,
        y: 1 - (2 * (clientY - rect.top)) / rect.height,
      },
      this.camera
    );
    const top = this.ray.intersectObjects(this.hit, false)[0]?.object.userData.die;
    if (top) return { x: top.x, z: top.z };
    const p = this.ray.ray.intersectPlane(this.floor, new T.Vector3());
    if (!p || Math.abs(p.x) >= 3 || Math.abs(p.z) >= 3) return null;
    return { x: Math.floor(p.x + 3), z: Math.floor(p.z + 3) };
  }
  draw(game, cursor, motion, time, reduce = false) {
    const home = this.home;
    const t = reduce ? 0 : time;
    const dice = home ? display : game.dice;
    this.boards[0].visible = !home;
    this.boards[1].visible = home;
    this.water.visible = home;
    this.water.userData.ring.scale.setScalar(1 + sin(t * 1.5) * 0.024);
    this.water.userData.ring.material.opacity = 0.74 + 0.13 * sin(t * 2);
    this.world.position.y = home ? 0.045 * sin(t * 1.75) : 0;
    this.world.rotation.y = home ? 0.037 * sin(t * 0.65) : 0;
    const mid = home ? 1.5 : 2.5;
    this.hit.length = 0;
    const cat = this.cat.group;
    let catX = cursor.x - mid,
      catZ = cursor.z - mid,
      catY = 0.015;
    const progress = motion ? min(1, motion.elapsed / motion.duration) : 1;
    const roll = progress * progress * (3 - 2 * progress);
    for (let i = 0; i < 36; i++) {
      const d = dice[i];
      const { box, pivot, ao } = this.items[i];
      box.userData.die = d;
      pivot.visible = ao.visible = !!d;
      if (!d) continue;
      const ride = home ? d.id === 1 : d.id === cursor.id;
      const moving = !home && motion?.id === d.id;
      let x = d.x - mid,
        z = d.z - mid,
        y = size / 2;
      const lit = d.sink && (!motion?.ids.includes(d.id) || progress >= 1);
      const h = lit
        ? max(0.04, d.sink / 3)
        : !reduce && !home && d.born < 0.2 && !game.tutorial
          ? max(0.08, d.born / 0.2)
          : 1;
      box.material = lit ? this.assets.sink : ride ? this.assets.gold : this.assets.white;
      box.quaternion.copy(heading(d.faces));
      if (moving) {
        const [dx, dz] = dirs[motion.dir];
        const a = ((roll - 1) * PI) / 2;
        box.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(dz, 0, -dx), a));
        const shift = (cos(a) + sin(a) - 1) / 2;
        x += dx * shift;
        z += dz * shift;
        y += (size * (cos(a) - sin(a) - 1)) / 2;
      }
      pivot.scale.set(1, h, 1);
      pivot.position.set(x, y * h, z);
      ao.position.set(x + 0.03, 0.008, z - 0.036);
      this.hit.push(box);
      if (ride || (!home && d.x === cursor.x && d.z === cursor.z)) {
        catX = x;
        catZ = z;
        catY = (y + size / 2) * h + 0.006;
        if (moving) catY += 0.22 * sin(progress * PI);
      }
    }
    cat.scale.setScalar(home ? 1.41 : 0.46);
    cat.position.set(catX - (home ? 0 : 0.37), catY, catZ + (home ? 0 : 0.045));
    cat.rotation.set(
      home ? 0 : -0.58,
      this.azimuth - (home ? this.world.rotation.y + 0.14 : 0),
      0,
      'YXZ'
    );
    this.cat.update(t, motion ? progress : 0);
    this.renderer.render(this.scene, this.camera);
  }
}
