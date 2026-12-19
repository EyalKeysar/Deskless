// One Wheel: the picture. A sunny town plaza in the same bright, low-poly look as
// City Wings, the rider on a red unicycle, the stars and slalom gates, dust, and a
// chase camera that stays behind the rider. Nothing here changes the ride: it only
// reads the state of ride.js and draws it.
import * as THREE from 'three';
import { glue, many } from '../city-wings/world.js';
import { WHEEL } from './ride.js';
import { coarse, loadModels, modelsNow } from './models.js';

const { PI, abs, atan2, cos, exp, hypot, max, min, sin, sqrt } = Math;
const DEG = PI / 180;
const wrap = (a) => atan2(sin(a), cos(a));
const clamp = (n, lo, hi) => min(hi, max(lo, n));
const luck = (x, z) => { const s = sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };
const shadows = (mesh, cast = true, receive = true) => Object.assign(mesh, { castShadow: cast, receiveShadow: receive });

// City Wings' day.
const SKY = { zenith: 0x2f86d4, horizon: 0xc9e6f2, glow: 0x4a4434, above: 0xe2f1ff, below: 0x9fae92, light: 0xfff0d4 };
const SUN = new THREE.Vector3(0.5, 0.72, 0.42).normalize();
const GOLD = [0xffd75e, 0xfff3c4, 0xffc21f];
const CONFETTI = [0xe2574c, 0xf2b632, 0x4fa3c7, 0x5ba88a, 0x8a6bbd, 0xffffff];

// The rider and the unicycle, in meters.
const R = WHEEL;        // wheel radius, the same as the ride's so the spokes don't slip
const CRANK = 0.13;
const CRANKS = 0.125;   // how far out the cranks are from the wheel's middle
const PEDAL = 0.17;     // and the pedals
const FORK = 0.43;      // the fork's crown, above the axle
const SEAT = 0.74;      // the saddle (the model's seat is at about 0.78)
const HIP = 0.8;        // above the axle
const THIGH = 0.46, SHIN = 0.5;

const flat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
const mixed = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

// --- The course, read loosely so small changes in course.js don't break the picture ---

export function readBounds(course) {
  const b = course.bounds ?? {};
  if (Array.isArray(b)) return null;
  if (Number.isFinite(b.r) && !Number.isFinite(b.half)) return { round: true, r: b.r, x0: -b.r, x1: b.r, z0: -b.r, z1: b.r };
  const half = b.half ?? (Number.isFinite(b.size) ? b.size / 2 : 120);
  const hx = b.halfX ?? b.hx ?? (Number.isFinite(b.w) ? b.w / 2 : half);
  const hz = b.halfZ ?? b.hz ?? (Number.isFinite(b.d) ? b.d / 2 : half);
  return {
    round: false,
    x0: b.x0 ?? b.minX ?? b.left ?? -hx,
    x1: b.x1 ?? b.maxX ?? b.right ?? hx,
    z0: b.z0 ?? b.minZ ?? b.top ?? -hz,
    z1: b.z1 ?? b.maxZ ?? b.bottom ?? hz,
  };
}

// --- The sky ---

function makeSky() {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uZenith: { value: new THREE.Color(SKY.zenith) }, uHorizon: { value: new THREE.Color(SKY.horizon) }, uGlow: { value: new THREE.Color(SKY.glow) }, uSun: { value: SUN }, uLight: { value: new THREE.Color(SKY.light) } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform vec3 uZenith, uHorizon, uGlow, uSun, uLight; varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        float up = max(dir.y, 0.0);
        vec3 col = mix(uHorizon, uZenith, 1.0 - exp(-up * 3.4));
        float near = max(dot(normalize(vec3(dir.x, up * 0.8, dir.z)), uSun), 0.0);
        col += uGlow * (pow(near, 5.0) * 0.55 + pow(near, 40.0) * 0.5);
        col += uLight * smoothstep(0.9991, 0.9996, dot(dir, uSun));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  return dome;
}

// Soft white clouds, far away.
function makeClouds() {
  const puff = new THREE.IcosahedronGeometry(1, 1);
  const list = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * PI * 2 + luck(i, 3) * 0.3, d = 330 + luck(i, 7) * 160;
    for (let k = 0; k < 4; k++) list.push({ x: cos(a) * d + (k - 1.5) * 16, y: 95 + luck(i, 1) * 60 + (k % 2) * 4, z: sin(a) * d + luck(k, i) * 8, s: 10 + luck(i, k) * 9 });
  }
  return many(puff, new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xb9d2e2, fog: false }), list, (o, c) => { o.position.set(c.x, c.y, c.z); o.scale.set(c.s * 1.5, c.s * 0.55, c.s); });
}

// --- The ground: grass, with paving wherever the paths and plazas are ---

function paintGround(course, box, size) {
  const el = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const pen = el.getContext('2d');
  const span = max(box.x1 - box.x0, box.z1 - box.z0) + 40;
  const cx = (box.x0 + box.x1) / 2, cz = (box.z0 + box.z1) / 2;
  const k = size / span;
  const px = (x) => (x - cx + span / 2) * k, pz = (z) => (z - cz + span / 2) * k;

  // Grass, with lighter and darker patches.
  pen.fillStyle = '#7cbf5a';
  pen.fillRect(0, 0, size, size);
  for (let i = 0; i < 1800; i++) {
    const x = luck(i, 1) * size, y = luck(i, 2) * size, r = (2 + luck(i, 3) * 9) * k;
    pen.fillStyle = luck(i, 4) > 0.5 ? '#86c862' : '#70b153';
    pen.globalAlpha = 0.5;
    pen.beginPath(); pen.arc(x, y, r, 0, PI * 2); pen.fill();
  }
  pen.globalAlpha = 1;

  // Paving: a warm stone, with tile lines.
  const tile = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const t = tile.getContext('2d');
  t.fillStyle = '#e9dcc3'; t.fillRect(0, 0, 64, 64);
  t.fillStyle = '#e2d2b5'; t.fillRect(0, 0, 32, 32); t.fillRect(32, 32, 32, 32);
  t.strokeStyle = '#cdbb9b'; t.lineWidth = 2; t.strokeRect(1, 1, 31, 31); t.strokeRect(33, 33, 31, 31); t.strokeRect(33, 1, 31, 31); t.strokeRect(1, 33, 31, 31);
  const stone = pen.createPattern(tile, 'repeat');
  stone.setTransform?.(new DOMMatrix().scale((k * 2.4) / 64));

  // Straight paths { from, to, width }, or { points, width }; ring paths { x, z, r, width }.
  const paths = [
    ...(course.paths ?? course.paving ?? []).map((p) => (p.from && p.to ? { points: [p.from, p.to], width: p.width } : p)),
    ...(course.rings ?? []).map((r) => ({ ring: true, ...r })),
  ];
  const walk = (draw) => {
    pen.save();
    draw();
    pen.restore();
  };
  // The edge first, a little wider and darker, then the stone on top.
  for (const [style, grow] of [['#bfae8e', 0.7], [stone, 0]]) {
    pen.fillStyle = pen.strokeStyle = style;
    pen.lineCap = pen.lineJoin = 'round';
    for (const p of paths) walk(() => {
      if (p.ring) {
        pen.lineWidth = ((p.width ?? 6) + grow * 2) * k;
        pen.beginPath(); pen.arc(px(p.x), pz(p.z), p.r * k, 0, PI * 2); pen.stroke();
        // A small ring is a round plaza: paved all the way in.
        if (p.r < 25) { pen.beginPath(); pen.arc(px(p.x), pz(p.z), p.r * k, 0, PI * 2); pen.fill(); }
      } else if (p.points) {
        pen.lineWidth = ((p.width ?? 6) + grow * 2) * k;
        pen.beginPath();
        p.points.forEach((q, i) => (i ? pen.lineTo(px(q.x), pz(q.z)) : pen.moveTo(px(q.x), pz(q.z))));
        if (p.closed) pen.closePath();
        pen.stroke();
      } else if (Number.isFinite(p.r)) {
        pen.beginPath(); pen.arc(px(p.x), pz(p.z), (p.r + grow) * k, 0, PI * 2); pen.fill();
      } else if (Number.isFinite(p.w)) {
        pen.translate(px(p.x), pz(p.z));
        pen.rotate(p.angle ?? 0);
        pen.fillRect((-p.w / 2 - grow) * k, (-p.d / 2 - grow) * k, (p.w + grow * 2) * k, (p.d + grow * 2) * k);
      }
    });
    if (!paths.length) { // no paths in the course: a plaza around the middle, and a ring inside the hedge
      const fountain = (course.obstacles ?? []).find((o) => o.kind === 'fountain') ?? { x: cx, z: cz, r: 4 };
      pen.beginPath(); pen.arc(px(fountain.x), pz(fountain.z), (fountain.r + 14 + grow) * k, 0, PI * 2); pen.fill();
      pen.lineWidth = (6 + grow * 2) * k;
      for (const [x0, z0, x1, z1] of [[box.x0 + 8, cz, box.x1 - 8, cz], [cx, box.z0 + 8, cx, box.z1 - 8]]) { pen.beginPath(); pen.moveTo(px(x0), pz(z0)); pen.lineTo(px(x1), pz(z1)); pen.stroke(); }
      pen.strokeRect(px(box.x0 + 8), pz(box.z0 + 8), (box.x1 - box.x0 - 16) * k, (box.z1 - box.z0 - 16) * k);
    }
  }
  // A dark ring around every tree and planter, where nothing grows.
  for (const o of course.obstacles ?? []) {
    if (o.kind !== 'tree') continue;
    pen.fillStyle = '#5e8f45';
    pen.beginPath(); pen.arc(px(o.x), pz(o.z), (o.r + 0.9) * k, 0, PI * 2); pen.fill();
  }
  return { el, span, cx, cz };
}

function makeGround(course, box, renderer) {
  const group = new THREE.Group();
  const picture = paintGround(course, box, min(4096, renderer.capabilities.maxTextureSize));
  const texture = new THREE.CanvasTexture(picture.el);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = min(8, renderer.capabilities.getMaxAnisotropy());
  const near = new THREE.Mesh(new THREE.PlaneGeometry(picture.span, picture.span).rotateX(-PI / 2), new THREE.MeshLambertMaterial({ map: texture }));
  near.position.set(picture.cx, 0, picture.cz);
  near.receiveShadow = true;
  const far = new THREE.Mesh(new THREE.CircleGeometry(1100, 48).rotateX(-PI / 2), new THREE.MeshLambertMaterial({ color: 0x74b555 }));
  far.position.set(picture.cx, -0.02, picture.cz);
  group.add(near, far);
  return group;
}

// --- Things in the plaza. Each kind is drawn in one go ---

function treeShape() {
  const shape = glue([
    [new THREE.CylinderGeometry(0.18, 0.26, 2.2, 6, 1, true), 0x8a6248, 0, 1.1, 0],
    [new THREE.IcosahedronGeometry(1.7, 1), 0xffffff, 0, 3.3, 0],
    [new THREE.IcosahedronGeometry(1.15, 0), 0xffffff, 0.9, 2.6, 0.5],
    [new THREE.IcosahedronGeometry(1.0, 0), 0xffffff, -0.8, 2.9, -0.5],
  ]);
  // Round shading, so a crown looks full and not like a cut stone (as in City Wings).
  for (let i = 0, p = shape.attributes.position, v = new THREE.Vector3(); i < p.count; i++) {
    if (p.getY(i) < 1.9 && hypot(p.getX(i), p.getZ(i)) < 0.4) continue;
    v.set(p.getX(i), p.getY(i) - 2.9, p.getZ(i)).normalize();
    shape.attributes.normal.setXYZ(i, v.x, v.y, v.z);
  }
  return shape;
}
const pineShape = () => glue([
  [new THREE.CylinderGeometry(0.16, 0.22, 1.4, 6, 1, true), 0x8a6248, 0, 0.7, 0],
  [new THREE.ConeGeometry(1.5, 2.6, 7), 0xffffff, 0, 2.1, 0],
  [new THREE.ConeGeometry(1.1, 2.2, 7), 0xffffff, 0, 3.5, 0],
]);
// One meter long, half a meter deep.
const benchShape = () => glue([
  ...[-0.42, 0.42].flatMap((x) => [[new THREE.BoxGeometry(0.06, 0.42, 0.4), 0x3b4450, x, 0.21, 0], [new THREE.BoxGeometry(0.06, 0.5, 0.06), 0x3b4450, x, 0.68, 0.2]]),
  ...[-0.13, 0, 0.13].map((z) => [new THREE.BoxGeometry(1, 0.05, 0.11), 0xc98a4b, 0, 0.44, z]),
  ...[0.62, 0.8].map((y) => [new THREE.BoxGeometry(1, 0.12, 0.04), 0xb97a3d, 0, y, 0.22]),
]);
const lampShape = () => glue([
  [new THREE.CylinderGeometry(0.16, 0.2, 0.3, 8), 0x2f4a44, 0, 0.15, 0],
  [new THREE.CylinderGeometry(0.06, 0.07, 3.3, 6), 0x2f4a44, 0, 1.8, 0],
  [new THREE.ConeGeometry(0.26, 0.22, 6), 0x2f4a44, 0, 3.86, 0],
  [new THREE.CylinderGeometry(0.15, 0.11, 0.36, 6), 0xfff1c4, 0, 3.6, 0],
  [new THREE.SphereGeometry(0.05, 6, 4), 0x2f4a44, 0, 4.0, 0],
]);
// A round planter one meter across, with a bush and flowers.
function planterShape() {
  const parts = [
    [new THREE.CylinderGeometry(1, 0.9, 0.55, 8), 0xd9cbb3, 0, 0.275, 0],
    [new THREE.CylinderGeometry(0.88, 0.88, 0.04, 8), 0x6b4a33, 0, 0.56, 0],
    [new THREE.IcosahedronGeometry(0.55, 0), 0x5fa24c, 0, 0.85, 0],
  ];
  const colors = [0xf06292, 0xffd54f, 0xba68c8, 0xff8a65, 0xffffff, 0xf06292, 0xffd54f];
  colors.forEach((color, i) => { const a = (i / colors.length) * PI * 2; parts.push([new THREE.IcosahedronGeometry(0.16, 0), color, cos(a) * 0.62, 0.72, sin(a) * 0.62]); });
  return glue(parts);
}
// One meter each way, two and a half high: a small striped kiosk.
function kioskShape() {
  const parts = [
    [new THREE.BoxGeometry(1, 1.9, 1), 0xfdf4e3, 0, 0.95, 0],
    [new THREE.BoxGeometry(0.7, 0.55, 0.04), 0x24414f, 0, 1.25, -0.505],
    [new THREE.BoxGeometry(1.04, 0.08, 0.2), 0xc98a4b, 0, 0.98, -0.58],
    [new THREE.ConeGeometry(0.82, 0.6, 4, 1).rotateY(PI / 4), 0xe2483c, 0, 2.2, 0],
  ];
  for (let i = 0; i < 6; i++) parts.push([new THREE.BoxGeometry(1 / 6, 0.05, 0.36), i % 2 ? 0xffffff : 0xe2483c, -0.5 + (i + 0.5) / 6, 1.86, -0.68, -0.35, 0, 0]);
  return glue(parts);
}
const coneShape = () => glue([
  [new THREE.BoxGeometry(0.4, 0.04, 0.4), 0xe2683c, 0, 0.02, 0],
  [new THREE.ConeGeometry(0.15, 0.36, 10), 0xff7a2f, 0, 0.21, 0],
  [new THREE.CylinderGeometry(0.085, 0.11, 0.07, 10), 0xffffff, 0, 0.2, 0],
]);
const curbShape = () => glue([[new THREE.BoxGeometry(1, 1, 1), 0xc4bcae, 0, 0.5, 0]]);
const hedgeShape = () => glue([
  [new THREE.BoxGeometry(1, 1, 1), 0xffffff, 0, 0.5, 0],
  [new THREE.BoxGeometry(0.94, 0.12, 0.94), 0xffffff, 0, 1.04, 0],
]);
const houseShape = () => {
  const roof = new THREE.BufferGeometry();
  const [a, b, c, d, e, f] = [[-0.55, 0, 0.55], [0.55, 0, 0.55], [0.55, 0, -0.55], [-0.55, 0, -0.55], [-0.55, 0.5, 0], [0.55, 0.5, 0]];
  roof.setAttribute('position', new THREE.BufferAttribute(new Float32Array([a, b, f, a, f, e, c, d, e, c, e, f, d, a, e, b, c, f].flat()), 3));
  roof.computeVertexNormals();
  return glue([[new THREE.BoxGeometry(1, 1, 1), 0xffffff, 0, 0.5, 0], [roof, 0xc0503f, 0, 1, 0]]);
};

function tint(mesh, list, color) { list.forEach((item, i) => mesh.setColorAt(i, new THREE.Color(color(item, i)))); return mesh; }

// The made models (models.js) are in meters, standing on their middle, and this is
// how big each one is. Each thing is scaled to its size in course.js, so what you
// see is what you bump into.
const MODEL_SIZE = {
  tree: { w: 3.06, h: 5 }, bench: { w: 1.27, d: 0.77, h: 0.9 }, lamp: { w: 1.12, h: 4 }, fountain: { w: 7.98, h: 2.4 },
  planter: { w: 0.52, d: 0.49, h: 0.8 }, kiosk: { w: 2.33, d: 2.33, h: 3.2 }, cone: { w: 0.35, h: 0.5 },
};
// The bench and the kiosk face +z in their models; here a thing's front is -z.
const MODEL_TURN = { bench: PI, kiosk: PI };
// Further than LOD_NEAR meters from the camera, things are drawn rougher: corners
// closer than this (in the model's meters) are merged. A tree goes from 4000 triangles to about 700.
const LOD_NEAR = 40;
const LOD_CELL = { tree: 0.35, lamp: 0.15, bench: 0.1, planter: 0.05, cone: 0.05 };
function modelShape(models, kind) {
  const g = models?.[kind];
  if (!g) return null;
  return MODEL_TURN[kind] ? g.clone().rotateY(MODEL_TURN[kind]) : g;
}
// Matte like the rest, and the lamps' pale globes glow a little.
function glowing() {
  const m = mixed();
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * smoothstep(0.45, 0.65, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b))) * 0.55;`);
  };
  m.customProgramCacheKey = () => 'one-wheel-glow';
  return m;
}

function makeThings(course, box) {
  const all = new THREE.Group();
  const add = (mesh) => { all.add(mesh); return mesh; };
  const obstacles = course.obstacles ?? [];
  const of = (...kinds) => obstacles.filter((o) => kinds.includes(o.kind));
  const turn = (o) => -(o.angle ?? 0);
  const known = new Set(['tree', 'pine', 'bench', 'lamp', 'planter', 'kiosk', 'cone', 'curb', 'fountain', 'hedge', 'wall']);
  // Things drawn with simple shapes until their model is here: then the model takes their place.
  const swaps = [];
  const later = (kind, mesh, items, place, { material = mixed, colors = null } = {}) => swaps.push({ kind, mesh, items, place, material, colors });

  const trees = of('tree', 'pine');
  const round = trees.filter((t, i) => t.kind === 'tree' && luck(t.x, t.z) > 0.25);
  const pines = trees.filter((t) => !round.includes(t));
  const greens = [0x5fa24c, 0x78b455, 0x4f9350, 0x8fbf5a, 0x6aa84f, 0xd9a441];
  if (round.length) {
    const mesh = add(shadows(tint(many(treeShape(), mixed(), round, (o, t) => { o.position.set(t.x, 0, t.z); o.rotation.y = luck(t.z, t.x) * 9; o.scale.setScalar(0.9 + luck(t.x, 3) * 0.45 + (t.r ?? 0.5) * 0.2); }), round, (t) => greens[Math.floor(luck(t.x, t.z + 1) * greens.length)])));
    // The model's crown is one green: a little lighter or darker from tree to tree. 4.6 to 6 m tall (they stop the wheel at 6).
    const shades = [0xffffff, 0xe4f2dc, 0xcfe3c8, 0xf4ffe8, 0xd9ead0];
    later('tree', mesh, round, (o, t) => { o.position.set(t.x, 0, t.z); o.rotation.y = luck(t.z, t.x) * 9; o.scale.setScalar(0.92 + luck(t.x, 3) * 0.28); }, { colors: (t) => shades[Math.floor(luck(t.x, t.z + 1) * shades.length)] });
  }
  if (pines.length) add(shadows(tint(many(pineShape(), mixed(), pines, (o, t) => { o.position.set(t.x, 0, t.z); o.rotation.y = luck(t.z, t.x) * 9; o.scale.setScalar(1 + luck(t.x, 5) * 0.5); }), pines, () => 0x3f7f55)));

  const benches = of('bench');
  if (benches.length) {
    const mesh = add(shadows(many(benchShape(), mixed(), benches, (o, b) => { o.position.set(b.x, 0, b.z); o.rotation.y = turn(b); o.scale.set(b.w ?? 1.8, 1, (b.d ?? 0.6) / 0.6); })));
    const S = MODEL_SIZE.bench;
    later('bench', mesh, benches, (o, b) => { o.position.set(b.x, 0, b.z); o.rotation.y = turn(b); o.scale.set((b.w ?? 1.8) / S.w, (b.h ?? S.h) / S.h, (b.d ?? 0.7) / S.d); });
  }
  const lamps = of('lamp');
  if (lamps.length) {
    const mesh = add(shadows(many(lampShape(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x000000 }), lamps, (o, l) => { o.position.set(l.x, 0, l.z); })));
    later('lamp', mesh, lamps, (o, l) => { o.position.set(l.x, 0, l.z); o.rotation.y = luck(l.x, l.z) * 6; const k = (l.h ?? 4) / MODEL_SIZE.lamp.h; o.scale.set(k * 0.75, k, k * 0.75); }, { material: glowing });
  }
  const planters = of('planter');
  if (planters.length) {
    const mesh = add(shadows(many(planterShape(), mixed(), planters, (o, p) => {
      o.position.set(p.x, 0, p.z);
      o.rotation.y = turn(p) + luck(p.x, p.z) * 3;
      if (Number.isFinite(p.w)) o.scale.set(p.w / 2, 1, (p.d ?? p.w) / 2); else o.scale.set(p.r ?? 1, clamp(p.r ?? 1, 0.8, 1.2), p.r ?? 1);
    })));
    // The model is a small square planter: here a wide raised flower bed, its corners about on the circle you bump into.
    const S = MODEL_SIZE.planter;
    later('planter', mesh, planters, (o, p) => {
      o.position.set(p.x, 0, p.z);
      o.rotation.y = turn(p) + luck(p.x, p.z) * 3;
      const w = Number.isFinite(p.w) ? p.w : (p.r ?? 1) * 1.45, d = Number.isFinite(p.w) ? p.d ?? p.w : w;
      o.scale.set(w / S.w, 1.25, d / S.d);
    });
  }
  const kiosks = of('kiosk');
  if (kiosks.length) {
    const mesh = add(shadows(many(kioskShape(), mixed(), kiosks, (o, k) => { o.position.set(k.x, 0, k.z); o.rotation.y = turn(k); const w = k.w ?? (k.r ?? 1.5) * 1.6, d = k.d ?? w; o.scale.set(w, 1.2, d); })));
    const S = MODEL_SIZE.kiosk;
    later('kiosk', mesh, kiosks, (o, k) => { o.position.set(k.x, 0, k.z); o.rotation.y = turn(k); const w = k.w ?? (k.r ?? 1.5) * 1.6, d = k.d ?? w; o.scale.set(w / S.w, 1, d / S.d); });
  }
  const cones = of('cone');
  if (cones.length) {
    const mesh = add(shadows(many(coneShape(), mixed(), cones, (o, c) => { o.position.set(c.x, 0, c.z); o.rotation.y = luck(c.x, c.z) * 6; })));
    // 0.42 m tall, so a hop (0.4 m up) only just clears the tip.
    later('cone', mesh, cones, (o, c) => { o.position.set(c.x, 0, c.z); o.rotation.y = luck(c.x, c.z) * 6; o.scale.set(1.35, 0.84, 1.35); });
  }
  const curbs = of('curb');
  if (curbs.length) add(shadows(many(curbShape(), mixed(), curbs, (o, c) => {
    o.position.set(c.x, 0, c.z); o.rotation.y = turn(c);
    o.scale.set(c.w ?? (c.r ?? 0.5) * 2, c.h ?? 0.2, c.d ?? (c.r ?? 0.5) * 2);
  })));
  // Anything else course.js might add: a plain stone block or post, so it is at least seen.
  const other = obstacles.filter((o) => !known.has(o.kind));
  if (other.length) add(shadows(many(new THREE.CylinderGeometry(1, 1, 1, 10).translate(0, 0.5, 0), flat(0xb9b4aa), other, (o, s) => {
    o.position.set(s.x, 0, s.z); o.rotation.y = turn(s);
    o.scale.set(s.w ? s.w / 2 : s.r, s.h ?? 1, s.d ? s.d / 2 : s.r);
  })));

  // The hedge all around, in short pieces of slightly different heights.
  const hedge = [...of('hedge', 'wall').map((h) => ({ x: h.x, z: h.z, w: h.w ?? h.r * 2, d: h.d ?? h.r * 2, angle: h.angle ?? 0, h: h.h ?? 1.2 }))];
  if (!hedge.length && box) {
    const step = 4;
    if (box.round) {
      const n = Math.ceil((PI * 2 * box.r) / step);
      for (let i = 0; i < n; i++) { const a = (i / n) * PI * 2; hedge.push({ x: cos(a) * (box.r + 0.6), z: sin(a) * (box.r + 0.6), w: step + 0.3, d: 1.2, angle: -(a + PI / 2), h: 1.1 + luck(i, 2) * 0.25 }); }
    } else {
      for (const [x0, z0, x1, z1] of [[box.x0, box.z0, box.x1, box.z0], [box.x1, box.z0, box.x1, box.z1], [box.x1, box.z1, box.x0, box.z1], [box.x0, box.z1, box.x0, box.z0]]) {
        const len = hypot(x1 - x0, z1 - z0), n = Math.ceil(len / step);
        const out = { x: x0 === x1 ? Math.sign(x0) * 0.6 : 0, z: z0 === z1 ? Math.sign(z0) * 0.6 : 0 };
        for (let i = 0; i < n; i++) {
          const f = (i + 0.5) / n;
          hedge.push({ x: x0 + (x1 - x0) * f + out.x, z: z0 + (z1 - z0) * f + out.z, w: len / n + 0.3, d: 1.2, angle: -atan2(z1 - z0, x1 - x0), h: 1.1 + luck(i, x0 + z0) * 0.25 });
        }
      }
    }
  }
  if (hedge.length) add(shadows(tint(many(hedgeShape(), mixed(), hedge, (o, h) => { o.position.set(h.x, 0, h.z); o.rotation.y = h.angle; o.scale.set(h.w, h.h, h.d); }), hedge, (h) => (luck(h.x, h.z) > 0.5 ? 0x4f9350 : 0x4a8a4b))));

  // Outside the hedge: the town, and more trees, fading into the haze.
  if (box) {
    const cx = (box.x0 + box.x1) / 2, cz = (box.z0 + box.z1) / 2;
    const reach = max(box.x1 - box.x0, box.z1 - box.z0) / 2;
    const homes = [], woods = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * PI * 2 + luck(i, 1) * 0.05;
      const d = reach * (box.round ? 1 : 1 / max(abs(cos(a)), abs(sin(a)))) + 24 + luck(i, 2) * 20;
      homes.push({ x: cx + cos(a) * d, z: cz + sin(a) * d, w: 8 + luck(i, 3) * 6, h: 6 + luck(i, 4) * 10, d: 8 + luck(i, 5) * 4, a });
    }
    for (let i = 0; i < 90; i++) {
      const a = luck(i, 11) * PI * 2;
      const d = reach * (box.round ? 1 : 1 / max(abs(cos(a)), abs(sin(a)))) + 6 + luck(i, 12) * 12;
      woods.push({ x: cx + cos(a) * d, z: cz + sin(a) * d, s: 1.1 + luck(i, 13) * 0.8 });
    }
    const pastel = [0xf3e3c3, 0xe9b8a0, 0xbcd7e8, 0xf6f1e7, 0xd8e6c3, 0xf0cf8e, 0xe7c2d4];
    add(shadows(tint(many(houseShape(), mixed(), homes, (o, h) => { o.position.set(h.x, 0, h.z); o.rotation.y = -h.a + PI / 2; o.scale.set(h.w, h.h, h.d); }), homes, (h, i) => pastel[i % pastel.length]), false, true));
    add(shadows(tint(many(treeShape(), mixed(), woods, (o, t) => { o.position.set(t.x, 0, t.z); o.rotation.y = t.s * 20; o.scale.setScalar(t.s * 1.3); }), woods, (t) => greens[Math.floor(luck(t.x, t.z) * 5)]), false, true));
  }
  // The models are here: each kind that has one swaps its simple shape for it.
  // Close to the camera a thing is drawn with its whole model; further off with a
  // rougher copy that casts no shadow (it is out of the sun's shadow box anyway).
  const sets = [];
  all.userData.dress = (models) => {
    for (const s of swaps.splice(0)) {
      const shape = modelShape(models, s.kind);
      if (!shape) { swaps.push(s); continue; }
      const material = s.material(), n = s.items.length;
      const near = shadows(new THREE.InstancedMesh(shape, material, n));
      const far = LOD_CELL[s.kind] ? shadows(new THREE.InstancedMesh(coarse(shape, LOD_CELL[s.kind]), material, n), false, true) : null;
      for (const mesh of [near, far]) if (mesh) { mesh.frustumCulled = false; all.add(mesh); }
      const spot = new THREE.Object3D();
      const places = s.items.map((item, i) => { spot.position.set(0, 0, 0); spot.rotation.set(0, 0, 0); spot.scale.set(1, 1, 1); s.place(spot, item, i); spot.updateMatrix(); return spot.matrix.clone(); });
      const colors = s.colors && s.items.map((item, i) => new THREE.Color(s.colors(item, i)));
      sets.push({ items: s.items, near, far, places, colors });
      all.remove(s.mesh);
      s.mesh.geometry.dispose();
      s.mesh.material.dispose();
      s.mesh.dispose();
    }
    seenFrom.set(1e9, 0, 0);
  };
  const seenFrom = new THREE.Vector3(1e9, 0, 0);
  all.userData.near = (eye) => {
    if (Math.hypot(eye.x - seenFrom.x, eye.z - seenFrom.z) < 2) return;
    seenFrom.copy(eye);
    for (const { items, near, far, places, colors } of sets) {
      let a = 0, b = 0;
      items.forEach((item, i) => {
        const [mesh, at] = !far || Math.hypot(item.x - eye.x, item.z - eye.z) < LOD_NEAR ? [near, a++] : [far, b++];
        mesh.setMatrixAt(at, places[i]);
        if (colors) mesh.setColorAt(at, colors[i]);
      });
      for (const [mesh, count] of [[near, a], [far, b]]) {
        if (!mesh) continue;
        mesh.count = count;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  };
  return all;
}

// The fountain: a stone basin, a column, water that moves, and drops that rise and fall.
function makeFountain(f) {
  const group = new THREE.Group();
  group.position.set(f.x, 0, f.z);
  const r = f.r ?? 4;
  const stone = flat(0xe4d8c2);
  const own = new THREE.Group(); // the simple stone shapes, until the model is here
  group.add(own);
  own.add(shadows(new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.1, 0.55, 28).translate(0, 0.275, 0), stone)));
  own.add(shadows(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.22, r * 0.3, 1.6, 10).translate(0, 0.8, 0), stone)));
  own.add(shadows(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.32, 0.25, 16).translate(0, 1.6, 0), stone)));
  own.add(shadows(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.1, r * 0.14, 0.7, 8).translate(0, 1.95, 0), stone)));
  const water = new THREE.Mesh(new THREE.CircleGeometry(r - 0.22, 36).rotateX(-PI / 2), new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, fogColor: { value: new THREE.Color(SKY.horizon) }, fogNear: { value: 90 }, fogFar: { value: 520 } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform float uTime; varying vec2 vP;
      void main() {
        float d = length(vP);
        float ring = sin(d * 6.0 - uTime * 4.0) * 0.5 + 0.5;
        float wave = sin(vP.x * 2.3 + uTime * 1.7) * sin(vP.y * 2.1 - uTime * 1.3);
        vec3 col = mix(vec3(0.16, 0.56, 0.72), vec3(0.42, 0.8, 0.9), ring * 0.45 + wave * 0.2);
        col += vec3(1.0) * smoothstep(0.92, 1.0, ring) * 0.25 * exp(-d * 0.4);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  water.position.y = 0.46;
  group.add(water);
  const top = new THREE.Mesh(new THREE.CircleGeometry(r * 0.4, 20).rotateX(-PI / 2), water.material);
  top.position.y = 1.74;
  own.add(top);
  let low = 0.5; // where the drops land

  // Drops: each follows its own arc from the top, again and again.
  const N = 150;
  const spot = new Float32Array(N * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(spot, 3));
  const drops = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xe4f7ff, size: 0.22, map: softDot(), transparent: true, depthWrite: false, opacity: 0.9 }));
  drops.frustumCulled = false;
  group.add(drops);
  const seeds = Array.from({ length: N }, (_, i) => ({ a: luck(i, 1) * PI * 2, out: 0.5 + luck(i, 2) * 0.9, up: 3.6 + luck(i, 3) * 1.2, phase: luck(i, 4) }));
  return {
    group,
    update(time) {
      water.material.uniforms.uTime.value = time;
      seeds.forEach((s, i) => {
        const life = 2 * s.up / 9.8 + 0.15;
        const t = ((time / life + s.phase) % 1) * life;
        const reach = min(r * 0.8, s.out * r * 0.38);
        spot[i * 3] = cos(s.a) * reach * (t / life) * 1.4;
        spot[i * 3 + 1] = max(low, 2.3 + s.up * t - 4.9 * t * t);
        spot[i * 3 + 2] = sin(s.a) * reach * (t / life) * 1.4;
      });
      g.attributes.position.needsUpdate = true;
    },
    // The model: its outer wall is the edge you bump into, as tall as the ride says
    // (0.8 m); the moving water lies on the model's own, inside the wall.
    dress(shape) {
      if (!shape || !own.parent) return;
      const S = MODEL_SIZE.fountain, k = (r * 2) / S.w, up = (f.h ?? 0.8) / 0.83;
      const model = shadows(new THREE.Mesh(shape, mixed()));
      model.scale.set(k, up, k);
      group.add(model);
      group.remove(own);
      own.traverse((o) => o.geometry?.dispose());
      stone.dispose();
      water.geometry.dispose();
      water.geometry = new THREE.CircleGeometry(3.55 * k, 48).rotateX(-PI / 2);
      water.position.y = 0.6 * up;
      low = water.position.y;
    },
  };
}

let dot = null;
function softDot() {
  if (dot) return dot;
  const el = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const pen = el.getContext('2d');
  const light = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
  light.addColorStop(0, '#fff');
  light.addColorStop(0.3, '#ffffffa0');
  light.addColorStop(1, '#ffffff00');
  pen.fillStyle = light;
  pen.fillRect(0, 0, 64, 64);
  return (dot = new THREE.CanvasTexture(el));
}

// --- Stars and gates ---

function starShape() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * PI * 2, d = i % 2 ? 0.15 : 0.36;
    if (i) shape.lineTo(sin(a) * d, cos(a) * d); else shape.moveTo(0, d);
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 1 }).center();
}

function makeStars(list) {
  const pops = list.map(() => 0);
  const got = new Set();
  let time = 0;
  const mesh = many(starShape(), new THREE.MeshLambertMaterial({ color: 0xffc21f, emissive: 0xc77800, emissiveIntensity: 0.55, flatShading: true }), list, (o, s, i) => {
    const t = pops[i];
    o.position.set(s.x, (s.y ?? 0.6) + 0.12 + sin(time * 2.2 + i) * 0.1 + t * 0.9, s.z);
    o.rotation.y = time * 2.4 + i;
    o.scale.setScalar(!got.has(i) ? 1 : t >= 1 ? 0.0001 : t < 0.3 ? 1 + t * 2 : 1.6 * (1 - (t - 0.3) / 0.7));
  });
  mesh.castShadow = true;
  const spot = new Float32Array(list.length * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(spot, 3));
  const glow = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffd75e, size: 1.6, map: softDot(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.75 }));
  glow.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh, glow);
  return {
    group,
    got,
    reset(taken = []) { got.clear(); pops.fill(0); for (const i of taken) { got.add(i); pops[i] = 1; } },
    take(i) { if (i >= 0 && i < list.length && !got.has(i)) { got.add(i); pops[i] = 0; } },
    update(dt) {
      time += dt;
      for (const i of got) pops[i] = min(1, pops[i] + dt * 2.2);
      mesh.userData.move();
      list.forEach((s, i) => {
        const gone = got.has(i) && pops[i] > 0.4;
        spot.set([s.x, gone ? -50 : (s.y ?? 0.6) + 0.12 + sin(time * 2.2 + i) * 0.1, s.z], i * 3);
      });
      g.attributes.position.needsUpdate = true;
    },
  };
}

const GATE = { next: 0xff7a1a, later: 0x2f8fb3, done: 0x7fc46a, finish: 0x24414f };
function makeGates(list) {
  const group = new THREE.Group();
  const poles = [];
  list.forEach((g, i) => {
    const across = { x: cos(g.angle ?? 0), z: sin(g.angle ?? 0) }; // the way across the gate, to the right
    for (const side of [-1, 1]) poles.push({ i, side, x: g.x + across.x * side * (g.width ?? 4) / 2, z: g.z + across.z * side * (g.width ?? 4) / 2, angle: g.angle ?? 0 });
  });
  let time = 0, next = 0;
  const pole = glue([
    [new THREE.CylinderGeometry(0.05, 0.05, 2.3, 6), 0xffffff, 0, 1.15, 0],
    ...[0.4, 1.0, 1.6].map((y) => [new THREE.CylinderGeometry(0.056, 0.056, 0.22, 6), 0xe2483c, 0, y, 0]),
    [new THREE.SphereGeometry(0.08, 8, 6), 0xffc21f, 0, 2.32, 0],
    [new THREE.CylinderGeometry(0.16, 0.2, 0.08, 8), 0x3b4450, 0, 0.04, 0],
  ]);
  const poleMesh = shadows(many(pole, mixed(), poles, (o, p) => o.position.set(p.x, 0, p.z)));
  const flag = new THREE.BufferGeometry();
  flag.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0, -0.5, 0, 0.75, -0.25, 0]), 3));
  flag.computeVertexNormals();
  const flagMesh = shadows(many(flag, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), poles, (o, p) => {
    o.position.set(p.x, 2.2, p.z);
    o.rotation.y = -(p.angle) + (p.side < 0 ? PI : 0) + sin(time * 5 + p.i * 1.3 + p.side) * 0.35;
  }), true, false);
  // A glowing line on the ground between the poles of the next gate.
  const line = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb13b, transparent: true, opacity: 0.75, depthWrite: false, fog: false }));
  line.position.y = 0.03;
  const arch = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.45), new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  group.add(poleMesh, flagMesh, line, arch);
  const paint = () => {
    poles.forEach((p, i) => flagMesh.setColorAt(i, new THREE.Color(p.i < next ? GATE.done : p.i === next ? (p.i === list.length - 1 ? GATE.finish : GATE.next) : GATE.later)));
    flagMesh.instanceColor.needsUpdate = true;
    const g = list[next];
    line.visible = arch.visible = !!g;
    if (!g) return;
    line.position.set(g.x, 0.03, g.z);
    line.rotation.y = -(g.angle ?? 0);
    line.scale.x = g.width ?? 4;
    arch.position.set(g.x, 2.15, g.z);
    arch.rotation.y = -(g.angle ?? 0);
    arch.scale.x = (g.width ?? 4) - 0.1;
    arch.material.color.set(next === list.length - 1 ? 0x24414f : 0xff7a1a);
  };
  paint();
  return {
    group,
    get next() { return next; },
    setNext(n) { if (n !== next) { next = n; paint(); } },
    update(dt) {
      time += dt;
      flagMesh.userData.move();
      line.material.opacity = 0.55 + 0.3 * sin(time * 5);
    },
  };
}

// --- Dust and confetti ---

function makePuffs(scene, count = 90) {
  const list = Array.from({ length: count }, () => ({ left: 0, long: 1, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, size: 0 }));
  const mesh = many(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0xeadfc8, transparent: true, opacity: 0.6, flatShading: true, depthWrite: false }), list, (o, p) => {
    o.position.set(p.x, p.y, p.z);
    const age = 1 - p.left / p.long;
    o.scale.setScalar(p.left > 0 ? max(0.0001, p.size * (0.4 + age * 1.2) * min(1, (p.left / p.long) * 2.5)) : 0.0001);
  });
  scene.add(mesh);
  let next = 0, busy = false;
  return {
    add(x, y, z, vx, vy, vz, size, left) {
      Object.assign(list[next], { x, y, z, vx, vy, vz, size, left, long: left });
      next = (next + 1) % list.length;
      busy = true;
    },
    ring(x, z, count, speed, size = 0.35) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * PI * 2 + Math.random() * 0.4;
        this.add(x, 0.15, z, cos(a) * speed * (0.6 + Math.random() * 0.6), 0.4 + Math.random() * 0.8, sin(a) * speed * (0.6 + Math.random() * 0.6), size * (0.7 + Math.random() * 0.6), 0.6 + Math.random() * 0.4);
      }
    },
    update(dt) {
      if (!busy) return;
      busy = false;
      const slow = exp(-dt * 2.5);
      for (const p of list) {
        if (p.left <= 0) continue;
        busy = true;
        p.left -= dt;
        p.vx *= slow; p.vz *= slow; p.vy = p.vy * slow + dt * 0.3;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      }
      mesh.userData.move();
    },
  };
}

function makeBits(scene, count = 140) {
  const list = Array.from({ length: count }, () => ({ left: 0, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, size: 0, spin: 0, long: 1 }));
  const mesh = many(new THREE.OctahedronGeometry(1, 0).scale(1, 0.35, 1), new THREE.MeshLambertMaterial({ emissive: 0x333333 }), list, (o, b) => {
    o.position.set(b.x, b.y, b.z);
    o.rotation.set(b.spin * b.left, b.spin * 1.7 * b.left, 0);
    o.scale.setScalar(max(0.0001, b.left > 0 ? b.size * min(1, (b.left / b.long) * 2) : 0));
  });
  const white = new THREE.Color();
  list.forEach((_, i) => mesh.setColorAt(i, white));
  scene.add(mesh);
  let next = 0, busy = false;
  return {
    burst(x, y, z, colors, count, speed, size = 0.09) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * PI * 2, up = Math.random() * 1.4 - 0.2;
        Object.assign(list[next], { x, y, z, vx: cos(a) * speed * (0.4 + Math.random()), vy: (up + 0.6) * speed, vz: sin(a) * speed * (0.4 + Math.random()), size: size * (0.6 + Math.random() * 0.8), spin: 4 + Math.random() * 6, left: 0.9 + Math.random() * 0.7 });
        list[next].long = list[next].left;
        mesh.setColorAt(next, white.set(colors[i % colors.length]));
        next = (next + 1) % list.length;
      }
      mesh.instanceColor.needsUpdate = true;
      busy = true;
    },
    update(dt) {
      if (!busy) return;
      busy = false;
      const slow = exp(-dt * 1.4);
      for (const b of list) {
        if (b.left <= 0) continue;
        busy = true;
        b.left -= dt;
        b.vy -= 9 * dt;
        b.vx *= slow; b.vz *= slow;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        if (b.y < 0.02) { b.y = 0.02; b.vy *= -0.3; b.vx *= 0.6; b.vz *= 0.6; }
      }
      mesh.userData.move();
    },
  };
}

// --- The rider ---------------------------------------------------------------

// The made unicycle, from models.js: the wheel (axle along x, at the middle) and the
// frame (fork, post and saddle, the axle at its origin), sized so the wheel is the
// ride's. The frame's model has its pedals and cranks set in place, which can't
// turn: they are cut off (everything low and out past the fork) and our own turn
// with the wheel instead. It is turned around so the saddle's high back is behind.
const unicycleCache = new WeakMap();
function unicycleShapes(models) {
  if (!models?.wheel || !models?.frame) return null;
  if (unicycleCache.has(models)) return unicycleCache.get(models);
  const k = R / 0.36;
  const wheel = models.wheel.clone().scale(k, k, k);
  const frame = models.frame.clone();
  const p = frame.attributes.position;
  const from = frame.index ? frame.index.array : [...Array(p.count).keys()];
  const keep = [];
  for (let t = 0; t < from.length; t += 3) {
    const [a, b, c] = [from[t], from[t + 1], from[t + 2]];
    const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3, y = (p.getY(a) + p.getY(b) + p.getY(c)) / 3;
    if (abs(x) > 0.13 && y < 0.12) continue;
    keep.push(a, b, c);
  }
  frame.setIndex(keep);
  frame.rotateY(PI).scale(k, k, k);
  const shapes = { wheel, frame };
  unicycleCache.set(models, shapes);
  return shapes;
}

function makeRider() {
  const part = (geometry, material, x = 0, y = 0, z = 0) => { const m = shadows(new THREE.Mesh(geometry, material), true, false); m.position.set(x, y, z); return m; };
  const pivot = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const M = {
    frame: flat(0xe2483c), tire: flat(0x2b2f36), rim: flat(0xd8dde2), metal: flat(0x9aa4ab), saddle: flat(0x24414f),
    jersey: flat(0x2f8fb3), stripe: flat(0xf7bd2f), pants: flat(0x24414f), skin: flat(0xf1c09a), helmet: flat(0xf7bd2f),
    dark: flat(0x1d2a33), shoe: flat(0xfdf4e3), glove: flat(0xffffff), model: mixed(),
  };

  // The unicycle: a wheel with spokes and cranks turning around the axle, the fork,
  // the seat post and the saddle. `axle` is where the axle is.
  // The tire, rim and fork are simple shapes until the models are here (`dress`);
  // the cranks and pedals stay, as they turn with the wheel.
  function unicycle(axle) {
    const wheel = pivot(axle);
    const tire = pivot(wheel), fork = pivot(axle);
    tire.add(part(new THREE.TorusGeometry(R - 0.045, 0.048, 8, 28).rotateY(PI / 2), M.tire));
    tire.add(part(new THREE.TorusGeometry(R - 0.09, 0.016, 4, 28).rotateY(PI / 2), M.rim));
    const spokes = glue(Array.from({ length: 12 }, (_, i) => [new THREE.BoxGeometry(0.008, R - 0.1, 0.008), 0xc9d0d6, (i % 2 ? 0.02 : -0.02), cos((i / 12) * PI * 2) * (R - 0.1) / 2, sin((i / 12) * PI * 2) * (R - 0.1) / 2, (i / 12) * PI * 2, 0, 0]));
    tire.add(part(spokes, mixed()));
    tire.add(part(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 10).rotateZ(PI / 2), M.metal));
    for (const side of [-1, 1]) wheel.add(part(new THREE.BoxGeometry(0.02, CRANK + 0.03, 0.03).translate(0, (CRANK * side) / 2, 0), M.metal, side * CRANKS));
    for (const side of [-1, 1]) fork.add(part(new THREE.BoxGeometry(0.026, FORK, 0.034).translate(0, FORK / 2, 0), M.frame, side * 0.07));
    fork.add(part(new THREE.BoxGeometry(0.18, 0.05, 0.06), M.frame, 0, FORK));
    fork.add(part(new THREE.CylinderGeometry(0.019, 0.019, SEAT - FORK, 8).translate(0, (SEAT - FORK) / 2, 0), M.metal, 0, FORK));
    fork.add(part(new THREE.CapsuleGeometry(0.06, 0.16, 3, 8).rotateX(PI / 2).scale(1.15, 0.55, 1), M.saddle, 0, SEAT + 0.02, 0.01));
    const pedals = [-1, 1].map((side) => { const p = part(new THREE.BoxGeometry(0.09, 0.025, 0.07), M.dark, side * PEDAL); axle.add(p); return p; });
    const dress = (models) => {
      const shapes = unicycleShapes(models);
      if (!shapes || !tire.parent) return;
      for (const [own, shape, at] of [[tire, shapes.wheel, wheel], [fork, shapes.frame, axle]]) {
        at.remove(own);
        own.traverse((o) => o.geometry?.dispose());
        at.add(part(shape, M.model));
      }
    };
    return { wheel, pedals, dress };
  }

  const rig = new THREE.Group();         // on the ground, turned to the heading
  const tilt = pivot(rig);              // leans sideways from the tire's contact point, and topples
  const frame = pivot(tilt, 0, R, 0);   // the unicycle, pitching a little around the axle
  const bike = pivot(frame);            // hidden while the wheel rolls off on its own
  const { wheel, pedals, dress: dressBike } = unicycle(bike);

  // After a fall the unicycle rolls on by itself, then tips over.
  const loose = new THREE.Group();
  const looseTilt = pivot(loose);
  const looseAxle = pivot(looseTilt, 0, R, 0);
  const lone = unicycle(looseAxle);
  loose.visible = false;

  // Legs: hip to knee to pedal, found again every picture so the feet stay on the pedals.
  const legs = [-1, 1].map((side) => {
    const thigh = pivot(frame, side * 0.09, HIP, 0);
    thigh.add(part(new THREE.CapsuleGeometry(0.068, THIGH - 0.1, 3, 8).translate(0, -THIGH / 2, 0), M.pants));
    const shin = pivot(frame);
    shin.add(part(new THREE.CapsuleGeometry(0.056, SHIN - 0.08, 3, 8).translate(0, -SHIN / 2, 0), M.pants));
    const shoe = part(new THREE.BoxGeometry(0.1, 0.075, 0.2), M.shoe);
    frame.add(shoe);
    return { side, thigh, shin, shoe };
  });
  frame.add(part(new THREE.BoxGeometry(0.28, 0.14, 0.2), M.pants, 0, HIP + 0.02, 0));

  // The upper body bends at the hip.
  const torso = pivot(frame, 0, HIP + 0.04, 0);
  torso.add(part(new THREE.CapsuleGeometry(0.15, 0.26, 3, 10).scale(1.12, 1, 0.82).translate(0, 0.27, 0), M.jersey));
  torso.add(part(new THREE.BoxGeometry(0.035, 0.32, 0.02), M.stripe, 0, 0.3, -0.125));
  const neck = pivot(torso, 0, 0.56, 0);
  const head = pivot(neck);
  head.add(part(new THREE.IcosahedronGeometry(0.125, 1), M.skin, 0, 0.12, 0));
  head.add(part(new THREE.SphereGeometry(0.145, 12, 8, 0, PI * 2, 0, PI / 2).scale(1, 0.9, 1.08), M.helmet, 0, 0.15, 0.005));
  head.add(part(new THREE.BoxGeometry(0.22, 0.03, 0.08), M.helmet, 0, 0.16, -0.14));
  for (const side of [-1, 1]) head.add(part(new THREE.SphereGeometry(0.018, 6, 4), M.dark, side * 0.045, 0.12, -0.118));
  head.add(part(new THREE.TorusGeometry(0.04, 0.008, 4, 10, PI).rotateZ(PI).rotateX(-0.3), M.dark, 0, 0.078, -0.115));
  const arms = [-1, 1].map((side) => {
    const shoulder = pivot(torso, side * 0.2, 0.47, 0);
    const upper = pivot(shoulder);
    upper.add(part(new THREE.CapsuleGeometry(0.052, 0.2, 3, 8).translate(0, -0.13, 0), M.jersey));
    const elbow = pivot(upper, 0, -0.27, 0);
    elbow.add(part(new THREE.CapsuleGeometry(0.045, 0.18, 3, 8).translate(0, -0.12, 0), M.skin));
    elbow.add(part(new THREE.SphereGeometry(0.058, 8, 6), M.glove, 0, -0.27, 0));
    return { side, shoulder: upper, elbow };
  });

  // Where the knee is, given the hip and the pedal, in the frame's side view.
  // u is forward (-z), v is up.
  function leg(l, wheelAngle) {
    const a = wheelAngle + (l.side > 0 ? 0 : PI);
    const pu = sin(a) * CRANK, pv = cos(a) * CRANK;
    const du = pu, dv = pv - HIP;
    const d = clamp(hypot(du, dv), 0.15, THIGH + SHIN - 0.001);
    const at = atan2(dv, du);
    const bend = Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
    const knee = at + bend;
    const ku = cos(knee) * THIGH, kv = HIP + sin(knee) * THIGH;
    l.thigh.rotation.x = knee + PI / 2;
    l.shin.position.set(l.side * 0.12, kv, -ku);
    l.shin.rotation.x = atan2(pv - kv, pu - ku) + PI / 2;
    l.shoe.position.set(l.side * PEDAL, pv + 0.04, -pu - 0.03);
    pedals[l.side > 0 ? 1 : 0].position.set(l.side * PEDAL, pv, -pu);
  }

  let fall = 0, fallRate = 0, fallAxis = new THREE.Vector3(1, 0, 0), downBlend = 0, landed = false;
  let lie = 0, lieRate = 0, lieSide = 1; // the loose unicycle tipping over
  let squash = 0, squashT = 9, time = 0, flail = 0;
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), euler = new THREE.Euler();

  return {
    rig,
    loose,
    // The made unicycle in place of the simple one, on the rider and the one that rolls away.
    dress(models) { dressBike(models); lone.dress(models); },
    torso,
    land(strength = 1) { squash = clamp(strength, 0.3, 1.2); squashT = 0; },
    // `fallen` came on: topple the way the ride says.
    topple(s) {
      const dir = s.fallDir ?? { fwd: 1, side: 0 };
      const dx = dir.side ?? 0, dz = -(dir.fwd ?? 0);
      const n = hypot(dx, dz) || 1;
      fallAxis.set(dz / n, 0, -dx / n);
      if (!hypot(dx, dz)) fallAxis.set(-1, 0, 0);
      // From about as far over as the rider already was.
      fall = clamp(max(abs(s.side ?? 0), abs(s.lean ?? 0) * 0.7) * DEG * 0.6, 0.05, 0.6);
      fallRate = 0.8;
      landed = false;
      lieSide = (dir.side ?? 0) < 0 ? -1 : 1;
      lie = 0;
      lieRate = 0;
    },
    // Returns true the moment the body hits the ground.
    update(s, dt, x, z) {
      time += dt;
      let hit = false;
      if (s.fallen) {
        downBlend = min(1, downBlend + dt * 4);
        fallRate += (5 + 9 * sin(fall + 0.25)) * dt;
        fall += fallRate * dt;
        const LIE = 1.42;
        if (fall >= LIE) {
          fall = LIE;
          if (!landed) hit = true;
          landed = true;
          fallRate = fallRate > 1.5 ? -fallRate * 0.22 : 0;
        }
      } else {
        downBlend = max(0, downBlend - dt * 3);
        fall *= exp(-dt * 6.5);
        if (fall < 0.002) fall = 0;
      }
      // Leaping back on after a swoop: the rider springs from where they lay, up and
      // over onto the wheel, which stands itself up underneath.
      const re = s.remount;
      if (re) {
        const u = re.t * re.t * (3 - 2 * re.t);
        rig.position.set(re.fromX + (x - re.fromX) * u, (s.y ?? 0) + 4 * (re.high ?? 0.6) * re.t * (1 - re.t), re.fromZ + (z - re.fromZ) * u);
      } else rig.position.set(x, s.y ?? 0, z);
      rig.rotation.y = -s.heading;
      const w = s.loose ?? (re ? { x, y: 0, z, heading: s.heading, angle: s.wheelAngle, speed: s.speed } : null);
      bike.visible = !w;
      loose.visible = !!w;
      if (w) {
        loose.position.set(w.x, w.y ?? 0, w.z);
        loose.rotation.y = -w.heading;
        lone.wheel.rotation.x = -(w.angle ?? 0);
        for (const [i, p] of lone.pedals.entries()) { const a = (w.angle ?? 0) + (i ? 0 : PI); p.position.set(i ? PEDAL : -PEDAL, cos(a) * CRANK, -sin(a) * CRANK); }
        // Upright while it rolls fast, then over onto its side.
        if (re) { lie *= exp(-dt * 10); lieRate = 0; } else if (abs(w.speed ?? 0) < 1.6 || lie > 0.02) {
          lieRate += (4 + 10 * sin(lie + 0.1)) * dt;
          lie += lieRate * dt;
          if (lie > 1.38) { lie = 1.38; lieRate = lieRate > 1 ? -lieRate * 0.25 : 0; }
        }
        looseTilt.rotation.z = -lieSide * lie + (lie < 0.02 ? sin(time * 9) * 0.05 : 0);
        looseAxle.rotation.x = 0;
      }
      const keep = 1 - downBlend;
      euler.set(0, 0, -(s.side ?? 0) * DEG * keep);
      qa.setFromEuler(euler);
      qb.setFromAxisAngle(fallAxis, fall);
      tilt.quaternion.copy(qb).multiply(qa);

      const lean = (s.lean ?? 0) * DEG * keep;
      frame.rotation.x = -lean * 0.45;
      torso.rotation.x = -lean * 0.6 - (s.fallen ? 0.3 : 0);
      torso.rotation.z = -(s.sideError ?? 0) * DEG * 0.25 * keep;
      head.rotation.x = lean * 0.7;
      neck.rotation.z = (s.side ?? 0) * DEG * 0.4 * keep;
      wheel.rotation.x = -(s.wheelAngle ?? 0);
      for (const l of legs) leg(l, s.wheelAngle ?? 0);

      // Arms: a little out for balance, flailing as the danger grows, the high side reaching up.
      flail += dt * (8 + (s.danger ?? 0) * 10);
      const danger = s.fallen ? 1 : s.danger ?? 0;
      const tip = clamp((s.sideError ?? 0) / 35, -1, 1) * keep;
      for (const a of arms) {
        const wave = sin(flail * (a.side > 0 ? 1 : 1.13) + (a.side > 0 ? 0 : 1.7));
        let out = 0.35 + danger * (0.9 + 0.45 * wave) + (s.air || s.remount ? 0.5 : 0);
        out += -a.side * tip * 0.8;
        if (s.fallen) out = 1.3 + 0.1 * sin(time * 3 + a.side);
        a.shoulder.rotation.z = a.side * out;
        a.shoulder.rotation.x = -0.35 - danger * 0.6 * sin(flail * 0.9 + a.side) + clamp((s.error ?? 0) / 40, -1, 1) * 0.6 * keep;
        a.elbow.rotation.x = -0.5 - danger * 0.3;
      }

      // Squash on landing.
      squashT += dt;
      const sq = squash * exp(-squashT * 7) * cos(squashT * 22);
      rig.scale.set(1 + sq * 0.12, 1 - sq * 0.18, 1 + sq * 0.12);
      return hit;
    },
  };
}

// --- The view ----------------------------------------------------------------

export function createView(renderer, course, { reduced = false } = {}) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(SKY.horizon, 90, 520);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1500);
  const sky = makeSky();
  scene.add(sky, makeClouds());

  const soft = new THREE.HemisphereLight(SKY.above, SKY.below, 1.75);
  const sun = new THREE.DirectionalLight(SKY.light, 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 160 });
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(soft, sun, sun.target);

  const box = readBounds(course);
  scene.add(makeGround(course, box ?? { x0: -120, x1: 120, z0: -120, z1: 120 }, renderer));
  scene.add(makeThings(course, box));
  const fountains = (course.obstacles ?? []).filter((o) => o.kind === 'fountain').map(makeFountain);
  for (const f of fountains) scene.add(f.group);

  const stars = makeStars(course.stars ?? []);
  const gates = makeGates(course.slalom ?? course.gates ?? []);
  scene.add(stars.group, gates.group);

  const rider = makeRider();
  scene.add(rider.rig, rider.loose);
  // The made models, once they are here (at once if they came for an earlier plaza).
  const things = scene.children.find((o) => o.userData.dress);
  const dress = (models) => {
    things?.userData.dress(models);
    for (const f of fountains) f.dress(models.fountain);
    rider.dress(models);
  };
  if (modelsNow()) dress(modelsNow()); else loadModels().then(dress);
  // A soft round shadow right under the wheel, so a hop reads as height.
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0x10202a, transparent: true, opacity: 0.25, depthWrite: false }));
  scene.add(blob);
  const puffs = makePuffs(scene);
  const bits = makeBits(scene);

  // --- The camera ---
  const at = new THREE.Vector3(), eye = new THREE.Vector3(), look = new THREE.Vector3();
  let heading = 0, fresh = true, orbit = 0, fallenFor = 0, back = 4.6, high = 2.1, fov = 60, swing = 0;
  let time = 0, dust = 0, wasFallen = false, wasAir = false;
  let width = 1, height = 1;

  function follow(s, x, y, z, dt) {
    const toward = (rate) => (fresh ? 1 : 1 - exp(-rate * dt));
    if (fresh) { at.set(x, y, z); heading = s.heading; }
    at.x += (x - at.x) * toward(10);
    at.y += (y - at.y) * toward(6);
    at.z += (z - at.z) * toward(10);
    const speed = abs(s.speed ?? 0);
    const snapping = !!s.turnSnap;
    swing += ((snapping ? 1 : 0) - swing) * toward(snapping ? 8 : 2);
    if (s.fallen) {
      fallenFor += dt;
      orbit += reduced ? 0 : dt * 0.32;
    } else { fallenFor = 0; orbit *= exp(-dt * 3); }
    // About 0.25 s behind the rider's heading; slower in a jump turn, so the camera swings around.
    heading = wrap(heading + wrap(s.heading - heading) * toward(s.fallen ? 1 : 4 - swing * 2.2));
    const down = s.fallen ? min(1, fallenFor * 1.5) : 0;
    back += (4.3 + min(speed, 9) * 0.2 + down * 2.6 + swing * 0.8 - back) * toward(3);
    high += (1.95 + min(speed, 9) * 0.04 + down * 1.6 + swing * 0.4 - high) * toward(3);
    const a = heading + orbit;
    eye.set(at.x - sin(a) * back, at.y + high, at.z + cos(a) * back);
    const ahead = s.fallen ? 0 : clamp(s.speed ?? 0, -4, 9) * 0.35 + 2.4;
    look.set(at.x + sin(heading) * ahead, at.y + (s.fallen ? 0.4 : 0.95), at.z - cos(heading) * ahead);
    const shake = reduced ? 0 : (s.danger ?? 0) ** 2 * 0.07;
    if (shake) {
      eye.x += sin(time * 37) * shake; eye.y += sin(time * 29 + 1) * shake; eye.z += sin(time * 33 + 2) * shake;
    }
    camera.position.copy(eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    if (!s.fallen && !reduced) camera.rotateZ(-(s.side ?? 0) * DEG * 0.12);
    const wide = 58 + (reduced ? 0 : min(speed / 9, 1) * 14 + swing * 4);
    fov += (wide - fov) * toward(4);
    if (abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    fresh = false;
  }
  // Behind the menu: slowly around the rider.
  function circle(x, y, z, dt) {
    orbit += reduced ? 0 : dt * 0.12;
    camera.position.set(x + sin(orbit) * 6.5, y + 2.4, z + cos(orbit) * 6.5);
    camera.up.set(0, 1, 0);
    camera.lookAt(x, y + 0.9, z);
    if (abs(camera.fov - 55) > 0.01) { camera.fov = 55; camera.updateProjectionMatrix(); }
    fresh = true;
  }

  return {
    scene,
    camera,
    stars,
    gates,
    resize(w, h) { width = w; height = h; camera.aspect = w / max(1, h); camera.updateProjectionMatrix(); },
    // The part of the screen the camera is drawn in, in CSS pixels.
    area() { return { x: 0, y: 0, w: width, h: height }; },
    render() {
      sky.position.copy(camera.position);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
      renderer.render(scene, camera);
    },
    // Show stars (free ride) or gates (slalom).
    setMode(mode) { stars.group.visible = mode !== 'slalom'; gates.group.visible = mode === 'slalom'; },
    // The rider was put somewhere else: don't slide over there.
    jump() { fresh = true; },
    sparkle(x, y, z) { bits.burst(x, y, z, GOLD, reduced ? 10 : 22, 3.2); },
    confetti(x, y, z) { bits.burst(x, y, z, CONFETTI, reduced ? 30 : 90, 5, 0.12); },
    bump({ x, z, hard } = {}) { if (Number.isFinite(x)) puffs.ring(x, z, hard ? 10 : 6, hard ? 2.4 : 1.4, 0.3); },
    land(strength = 1) { rider.land(strength); const p = rider.rig.position; puffs.ring(p.x, p.z, reduced ? 4 : 8, 1.6 * strength, 0.25); },
    // `ride` is a Ride (or anything with the same fields). menu: the camera goes around.
    update(s, dt, { menu = false } = {}) {
      time += dt;
      // When the rider falls, the body stays where it fell.
      if (s.fallen && !wasFallen) rider.topple(s);
      wasFallen = !!s.fallen;
      const { x, z } = s, y = s.y ?? 0;
      if (rider.update(s, dt, x, z)) {
        const reach = 1.2;
        const f = s.fallDir ?? { fwd: 1, side: 0 };
        const fx = sin(s.heading) * (f.fwd ?? 0) + cos(s.heading) * (f.side ?? 0), fz = -cos(s.heading) * (f.fwd ?? 0) + sin(s.heading) * (f.side ?? 0);
        puffs.ring(x + fx * reach, z + fz * reach, reduced ? 8 : 18, 2.6, 0.4);
        rider.land(0.6);
      }
      // Dust from the tire at speed, and when it digs in to catch a fall.
      const speed = abs(s.speed ?? 0);
      if (!s.air && !s.fallen && !menu) {
        dust += dt * (max(0, speed - 2.5) * 3 + (s.danger ?? 0) * speed * 4) * (reduced ? 0.4 : 1);
        for (; dust > 1; dust--) {
          const dir = Math.sign(s.speed || 1);
          puffs.add(s.x - sin(s.heading) * 0.3 * dir + (Math.random() - 0.5) * 0.2, 0.1, s.z + cos(s.heading) * 0.3 * dir, -sin(s.heading) * dir * 0.6 + (Math.random() - 0.5) * 0.5, 0.3 + Math.random() * 0.4, cos(s.heading) * dir * 0.6 + (Math.random() - 0.5) * 0.5, 0.1 + Math.random() * 0.08, 0.35 + Math.random() * 0.2); // gone before the chase cam reaches them
        }
      }
      if (wasAir && !s.air && !s.remount && !menu) this.land(0.8); // a hop, or the leap back on
      wasAir = !!(s.air || s.remount);

      blob.position.set(x, 0.02, z);
      blob.scale.setScalar(s.fallen ? 1.6 : 1 + y * 0.6);
      blob.material.opacity = 0.28 / (1 + y * 2);

      for (const f of fountains) f.update(time);
      stars.update(dt);
      gates.update(dt);
      puffs.update(dt);
      bits.update(dt);

      if (menu) circle(x, y, z, dt); else follow(s, x, y, z, dt);
      things?.userData.near(camera.position);
      // The sun's shadow box goes along with the rider.
      sun.target.position.set(round(at.x), 0, round(at.z));
      sun.position.copy(sun.target.position).addScaledVector(SUN, 80);
    },
    // Gives back the memory on the graphics card while other games play. Everything
    // stays here, so three.js sends it again the next time the plaza is drawn.
    free() {
      scene.traverse((o) => {
        o.geometry?.dispose();
        if (o.isInstancedMesh) o.dispose();
        for (const m of [o.material ?? []].flat()) {
          for (const value of [...Object.values(m), ...Object.values(m.uniforms ?? {}).map((u) => u.value)]) if (value?.isTexture) value.dispose();
          m.dispose();
        }
        if (o.shadow?.map) {
          o.shadow.map.depthTexture?.dispose();
          o.shadow.dispose();
          o.shadow.map = o.shadow.mapPass = null;
          o.shadow.needsUpdate = true;
        }
      });
    },
  };
}
// Snapped to the shadow map's dots, so shadows don't shimmer while riding.
const round = (n) => Math.round(n / 0.25) * 0.25;
