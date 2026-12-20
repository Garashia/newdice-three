import {
  BufferAttribute,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  CatmullRomCurve3,
  TubeGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Original ginger kitten. All pieces with the same motion share one draw call. */
export function createCat() {
  const group = new Group();
  const fur = new Color(0xffa329),
    stripe = new Color(0xe2611d);
  const white = new Color(0xfff6dd),
    ink = new Color(0x361f32);
  const rose = new Color(0xff827b),
    blue = new Color(0x00c6bb);
  const cloth = new MeshStandardMaterial({ vertexColors: true, roughness: 0.65 });
  const gloss = new MeshStandardMaterial({ vertexColors: true, roughness: 0.28 });
  const parts = [];
  const color = new Color();
  const softEdge = (depth, feather = 0.055) => Math.max(0, Math.min(1, 0.5 + (0.5 * depth) / feather));
  function paint(geo, tint) {
    const pos = geo.attributes.position;
    const rgb = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      if (typeof tint === 'function') {
        tint(color, pos.getX(i), pos.getY(i), pos.getZ(i));
      } else color.set(tint);
      color.toArray(rgb, i * 3);
    }
    geo.setAttribute('color', new BufferAttribute(rgb, 3));
    parts.push(geo);
    return geo;
  }
  function ball(tint, x, y, z, w, h, d, rad = 0, segments = 16) {
    return paint(new SphereGeometry(1, segments, segments * 0.625), tint)
      .scale(w, h, d)
      .rotateZ(rad)
      .translate(x, y, z);
  }
  function cord(tint, radius, coords, steps = 10) {
    const path = new CatmullRomCurve3(coords.map((p) => new Vector3(...p)));
    return paint(new TubeGeometry(path, steps, radius, 8), tint);
  }
  function join(parent, material = cloth) {
    const mesh = new Mesh(mergeGeometries(parts), material);
    for (const geo of parts) geo.dispose();
    parts.length = 0;
    parent.add(mesh);
    return mesh;
  }

  const lift = new Group();
  group.add(lift);
  const arms = [];
  for (const side of [-1, 1]) {
    // Short sleeves and soft paws, pivoting at the shoulders.
    ball(fur, 0.044 * side, -0.065, 0, 0.084, 0.128, 0.085, 0.43 * side);
    ball(white, 0.088 * side, -0.157, 0.002, 0.079, 0.076, 0.081);
    const arm = join(lift);
    arm.position.set(side * 0.177, 0.373, 0.01);
    arms.push(arm);
  }
  for (const side of [-1, 1]) {
    ball(fur, 0.129 * side, 0.136, 0, 0.112, 0.122, 0.102);
    ball(white, 0.135 * side, 0.075, 0.056, 0.121, 0.076, 0.142);
  }
  ball(fur, 0, 0.272, 0, 0.237, 0.237, 0.2);
  ball(white, 0, 0.258, 0.098, 0.186, 0.183, 0.125);
  // Knotted scarf with a brass bell.
  ball(0x009c9a, 0, 0.405, 0, 0.26, 0.093, 0.243);
  ball(blue, 0, 0.441, 0.016, 0.27, 0.084, 0.24);
  ball(blue, -0.258, 0.414, -0.02, 0.142, 0.058, 0.051, 0.33);
  ball(blue, -0.264, 0.384, -0.02, 0.116, 0.051, 0.046, 0.84);
  ball(0xf5a213, 0, 0.34, 0.236, 0.069, 0.069, 0.064);
  ball(0xffda3c, 0, 0.35, 0.238, 0.067, 0.064, 0.065);
  ball(ink, 0, 0.324, 0.299, 0.013, 0.013, 0.006);
  ball(white, -0.02, 0.373, 0.298, 0.013, 0.01, 0.005);
  join(lift);

  const tailPath = [
    [0, 0, 0],
    [0.215, -0.05, -0.091],
    [0.411, 0.039, -0.12],
    [0.493, 0.206, -0.135],
    [0.458, 0.31, -0.14],
    [0.415, 0.331, -0.14],
  ];
  cord(
    (c, x, y) => c.copy(y > 0.222 ? white : y > 0.114 || (y > -0.02 && y < 0.041) ? stripe : fur),
    0.068,
    tailPath,
    32
  );
  ball(white, ...tailPath.at(-1), 0.069, 0.069, 0.069);
  const tail = join(lift);
  tail.position.set(0.078, 0.21, -0.137);

  const neck = new Group();
  lift.add(neck);
  neck.position.y = 0.792;
  // Organic markings are baked into the head, including its underside and back.
  const head = ball(
    (c, x, y, z) => {
      const a = Math.abs(x);
      c.copy(fur);
      if (z > 0) c.lerp(white, softEdge(0.084 - 1.94 * a * a - y, 0.12));
      // Feathering these mask edges keeps markings smooth on small displays.
      const blaze = Math.min(y - 0.456, 0.082 + 0.058 * (y - 0.5) - a);
      const brow = Math.min(y - 0.534, 0.085 + 0.04 * (y - 0.53) - Math.abs(a - 0.384 + 0.093 * y));
      const cheek = Math.min(a - 0.706, 0.065 - Math.abs(y - 0.214));
      const whisker = Math.min(a - 0.746, 0.059 - Math.abs(y + 0.009));
      c.lerp(stripe, softEdge(Math.max(blaze, brow, cheek, whisker)));
      if (z > 0) c.lerp(rose, Math.max(0, 1 - ((a - 0.583) / 0.17) ** 2 - ((y + 0.225) / 0.115) ** 2));
    },
    0,
    0,
    0,
    0.468,
    0.359,
    0.382,
    0,
    88
  );
  const position = head.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i) / 0.359;
    const widen = 1 - 0.085 * y + 0.08 * y * y;
    position.setX(i, position.getX(i) * widen);
    position.setZ(i, position.getZ(i) * widen);
  }
  head.computeVertexNormals();
  for (const side of [-1, 1]) {
    // Round the tips of the ears and flare their bases.
    const ear = ball(
      (c, x, y, z) => {
        c.copy(fur);
        if (z > 0)
          c.lerp(
            rose,
            softEdge(Math.min(y + 0.395, 0.683 - y, 0.54 * (1 - y * 0.58) - Math.abs(x)), 0.1)
          );
      },
      0,
      0,
      0,
      1,
      1,
      1,
      0,
      48
    );
    const p = ear.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      p.setXYZ(
        i,
        (0.296 + 0.092 * y) * side + p.getX(i) * 0.156 * (1 - 0.49 * y),
        0.258 + y * 0.225,
        0.021 + p.getZ(i) * 0.127 * (1 - 0.4 * y)
      );
    }
    ear.computeVertexNormals();
    ball(white, 0.086 * side, -0.105, 0.334, 0.131, 0.114, 0.064, side * -0.22);
    ball(rose, 0.274 * side, -0.094, 0.307, 0.055, 0.023, 0.025);
  }
  ball(ink, 0, -0.143, 0.399, 0.055, 0.054, 0.013);
  ball(rose, 0, -0.165, 0.409, 0.037, 0.024, 0.008);
  for (const s of [-1, 1]) {
    cord(ink, 0.011, [
      [0, -0.089, 0.407],
      [s * 0.046, -0.119, 0.41],
      [s * 0.094, -0.102, 0.4],
    ]);
    ball(ink, s * 0.094, -0.102, 0.4, 0.011, 0.011, 0.011);
  }
  ball(ink, 0, -0.063, 0.405, 0.038, 0.025, 0.017);
  join(neck);
  for (const s of [-1, 1]) {
    ball(0x24192b, 0, 0, 0, 0.066, 0.087, 0.038, 0, 24)
      .rotateY(0.37 * s)
      .translate(s * 0.176, 0.006, 0.346);
    ball(0xffffff, s * 0.176 - 0.013, 0.037, 0.378, 0.019, 0.021, 0.013);
    ball(0xffffff, s * 0.176 + 0.007, -0.033, 0.379, 0.008, 0.009, 0.007);
  }
  const eyes = join(neck, gloss);
  eyes.position.y = -0.004;
  function update(t, movingFraction = 0) {
    const wave = Math.sin(t * 2.6);
    const jump = Math.sin(Math.PI * movingFraction);
    lift.scale.y = 1 + wave * 0.009 - 0.025 * jump;
    neck.rotation.x = -0.448 + 0.026 * wave - 0.06 * jump;
    neck.rotation.z = 0.046 * Math.sin(t * 1.68);
    tail.rotation.z = 0.17 * Math.sin(t * 3.1) - 0.145;
    tail.rotation.y = 0.13 * Math.cos(2 * t);
    arms[0].rotation.z = -0.09 - 0.07 * wave - 1.58 * jump;
    arms[1].rotation.z = 0.09 + 0.07 * wave + 1.58 * jump;
    const blink = Math.abs((t % 4.8) - 3.2);
    eyes.scale.y = Math.min(1, 0.065 + blink * 10);
  }
  update(0);
  return { group, update };
}
