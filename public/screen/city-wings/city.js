// The map of the city: what stands where, and what the plane bounces off. No
// drawing here. Distances are in meters: x to the east, y up, z to the south.
// The streets are a grid, and a river runs through the middle from north to south.
import { Solids } from './solids.js';

export const BLOCK = 150;     // from one street to the next
export const STREET = 28;     // their width
export const WATER = -3;      // height of the sea and the river. The streets are at 0
export const EDGE = 1600;     // this far from the middle, the wind starts to turn you back
export const CEILING = 440;

const HALF = 750;             // the grid goes this far from the middle each way
const { PI, abs, cos, exp, hypot, max, min, sin } = Math;

export const clamp = (n, lo, hi) => min(hi, max(lo, n));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ramp = (a, b, n) => { const t = clamp((n - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Land and water ---------------------------------------------------------

export const riverX = (z) => 45 * sin(((z + 600) * PI) / 450); // straight at every bridge
export const riverHalf = (z) => 52 + max(0, z - 800) * 0.3 + max(0, -z - 820) * 0.2;
export const LAKE = { x: -525, z: -560, w: 125, d: 78 };
export const LIGHTHOUSE = { x: -560, z: 1135 };
const HARBOR = { x0: 140, x1: 900, z: 880 };

// How far a spot is from the water, in meters. Negative is in the water.
export const fromRiver = (x, z) => abs(x - riverX(z)) - riverHalf(z);
const fromLake = (x, z) => (hypot((x - LAKE.x) / LAKE.w, (z - LAKE.z) / LAKE.d) - 1) * LAKE.d;
const fromSea = (x, z) => {
  const round = Math.cbrt((abs(x) / 1190) ** 3 + (abs(z) / 1130) ** 3);
  const angle = Math.atan2(z, x);
  const coast = (1 - round) * 1100 + 16 * sin(angle * 9) + 9 * sin(angle * 23 + 1);
  return max(coast, 62 - hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z));
};
const fromHarbor = (x, z) => max(HARBOR.x0 - x, x - HARBOR.x1, HARBOR.z - z);
export const shore = (x, z) => min(fromSea(x, z), fromRiver(x, z), fromHarbor(x, z), fromLake(x, z));

const HILLS = [[-560, -1000, 120, 210], [-930, -760, 85, 190], [480, -990, 95, 190], [900, -780, 75, 170], [-1010, 120, 55, 190], [960, 690, 60, 170]]
  .map(([x, z, height, size]) => ({ x, z, height, size }));

export function ground(x, z) {
  const sea = fromSea(x, z);
  const edge = min(fromRiver(x, z), fromHarbor(x, z), fromLake(x, z));
  const bed = -10 + 10 * min(ramp(-34, 22, sea), ramp(-12, 9, edge));
  const out = max(abs(x), abs(z)) - HALF - 20;
  if (out <= 0 || bed < -2) return bed;
  let hills = 0;
  for (const h of HILLS) hills += h.height * exp(-((x - h.x) ** 2 + (z - h.z) ** 2) / h.size ** 2);
  return bed + hills * ramp(0, 130, out) * ramp(15, 190, sea) * ramp(15, 150, edge);
}

// The plane never comes lower than this, so nobody on the street has to duck.
export function floorAt(x, z) {
  const land = ramp(-10, 14, shore(x, z));
  return lerp(WATER + 3, ground(x, z) + 10, land);
}

// --- Streets and bridges ----------------------------------------------------

// Each bridge carries the street at its z over the river.
export const BRIDGES = [
  { z: 750, top: 34, kind: 'cables', name: 'Harbor Bridge' },
  { z: 300, top: 26, kind: 'arch', name: 'Rainbow Bridge' },
  { z: -150, top: 26, kind: 'stone', name: 'Old Stone Bridge' },
  { z: -600, top: 26, kind: 'towers', name: 'North Bridge' },
];
export const bridgeY = (bridge, x) => bridge.top * (1 - ramp(62, 150, abs(x)));

// Places where streets stop: [x from, x to, z from, z to].
const PARK = [-750, -300, -750, -300];
const STADIUM = [450, 750, -750, -450];
const FAIR = [450, 750, 300, 600];
const GARDENS = [300, 450, -300, 150]; // gardens through the middle of downtown, with the arch
const inside = ([x0, x1, z0, z1], x, z) => x > x0 && x < x1 && z > z0 && z < z1;

function makeRoads() {
  const roads = []; // { along: 'x' or 'z', at, from, to, bridge }
  const add = (along, at, blocked) => {
    let from = null;
    for (let s = -HALF; s <= HALF; s += BLOCK) {
      const open = s < HALF && !blocked(s + BLOCK / 2);
      if (open && from === null) from = s;
      if (!open && from !== null) { roads.push({ along, at, from, to: s }); from = null; }
    }
  };
  const big = [PARK, STADIUM, FAIR, GARDENS];
  for (let i = -5; i <= 5; i++) {
    const at = i * BLOCK;
    if (i) add('z', at, (z) => big.some((b) => inside(b, at, z)));
    const bridge = BRIDGES.find((b) => b.z === at);
    add('x', at, (x) => big.some((b) => inside(b, x, at)) || (!bridge && abs(x) < BLOCK));
  }
  for (const road of roads) road.bridge = road.along === 'x' && road.from < 0 && road.to > 0 ? BRIDGES.find((b) => b.z === road.at) : undefined;
  return roads;
}

// Cars drive in short rows that all reach the crossings at the same moment, and the
// cross streets half a beat later. So they never meet, without a single traffic light.
export const CAR_SPEED = 13;
const ROW = 14;
function makeCars(roads, random) {
  const colors = [0xe9edf0, 0xe9edf0, 0x3a4a55, 0xd8483e, 0x2f7fb5, 0xf2b632, 0x5ba88a, 0x8f9aa3, 0xef8a4a];
  const cars = [];
  for (const road of roads) {
    const beat = road.along === 'x' ? BLOCK / 2 : 0;
    for (const way of [1, -1]) {
      for (let s = road.from; s < road.to; s += BLOCK) {
        for (const spot of [-1, 0, 1]) {
          if (random() < 0.38) continue;
          cars.push({ road, way, start: s - road.from + beat + spot * ROW, color: colors[Math.floor(random() * colors.length)], bus: spot === 0 && random() < 0.1 });
        }
      }
    }
  }
  return cars;
}
export function carAt(car, time) {
  const { road, way } = car;
  const length = road.to - road.from;
  const s = (((car.start + time * CAR_SPEED) % length) + length) % length;
  const along = way > 0 ? road.from + s : road.to - s;
  const side = way * (road.along === 'x' ? 5.5 : -5.5); // they keep right
  const y = road.bridge ? bridgeY(road.bridge, along) + 1.2 : 0.1;
  const size = clamp(min(s, length - s) / 9, 0, 1); // they come and go at the ends of a street
  return road.along === 'x' ? { x: along, y, z: road.at + side, turn: way > 0 ? -PI / 2 : PI / 2, size } : { x: road.at + side, y, z: along, turn: way > 0 ? PI : 0, size };
}

// --- Buildings --------------------------------------------------------------

const PLAIN = 0, WINDOWS = 1, GLASS = 2; // how a wall looks
export const LOOKS = { PLAIN, WINDOWS, GLASS };

export function buildCity(seed = 11) {
  const random = dice(seed);
  const range = (a, b) => a + (b - a) * random();
  const pick = (list) => list[Math.floor(random() * list.length)];
  const solids = new Solids();
  const city = { boxes: [], posts: [], cones: [], gables: [], trees: [], lamps: [], solids };

  // y is the bottom of everything, x and z its middle.
  const box = (x, y, z, w, h, d, color, look = PLAIN, solid = true) => {
    city.boxes.push({ x, y, z, w, h, d, color, look, seed: random() });
    if (solid) solids.box(x, y, z, w, h, d);
  };
  const post = (x, y, z, r, h, color, look = PLAIN, solid = true, top = 1) => {
    city.posts.push({ x, y, z, r, h, color, look, top, seed: random() });
    if (solid) solids.post(x, y, z, r, h);
  };
  const cone = (x, y, z, r, h, color, sides = 24) => {
    city.cones.push({ x, y, z, r, h, color, sides });
    solids.post(x, y, z, r * 0.55, h * 0.75);
  };
  const gable = (x, y, z, w, h, d, color, along) => {
    city.gables.push({ x, y, z, w, h, d, color, along });
    solids.box(x, y, z, along === 'x' ? w : w * 0.5, h * 0.8, along === 'x' ? d * 0.5 : d);
  };
  const tree = (x, z, size = range(0.8, 1.3), kind = 'round', y = ground(x, z)) => {
    city.trees.push({ x, y, z, size, kind, shade: random() });
    if (size > 1.6) solids.post(x, y, z, 4, size * 9);
  };

  const walls = { old: [0xf3dfc1, 0xeec7a0, 0xe8ae93, 0xf5ead6, 0xd9c7a8, 0xdfa98b, 0xc9d5c5, 0xf0d58c], mid: [0xe6ddd0, 0xc98f74, 0xd9c2a3, 0xb9c4c9, 0xa8705a, 0xeae6df, 0x9fb0ae], glass: [0x7fb3cc, 0x93c4cf, 0x6b96b8, 0xa9cdd3, 0x7d9fc4, 0x8fb7ae] };
  const tiles = [0xc65f43, 0xb9503c, 0xd27a50, 0xa84a3f, 0x5f7f86, 0xcf6a48];

  function roofTop(x, y, z, w, d) {
    if (random() < 0.3) { // a garden
      box(x, y, z, w - 3, 0.6, d - 3, 0x79b565, PLAIN, false);
      for (let i = 0; i < 4; i++) tree(x + range(-0.35, 0.35) * w, z + range(-0.35, 0.35) * d, range(0.45, 0.65), 'round', y + 0.6);
      return;
    }
    box(x + range(-0.2, 0.2) * w, y, z + range(-0.2, 0.2) * d, range(6, 11), range(3, 5), range(6, 11), 0xc9d0d3);
    if (random() < 0.45) box(x - 0.28 * w, y, z - 0.28 * d, 5, 2.4, 5, 0x9aa8ad);
    if (random() < 0.3) post(x + 0.3 * w, y, z + 0.28 * d, 3, 6, 0xa9764f);
  }

  function tower(x, z, wide, high) {
    const color = pick(walls.glass);
    const look = random() < 0.78 ? GLASS : WINDOWS;
    const paint = look === GLASS ? color : pick(walls.mid);
    const style = random();
    if (style < 0.22) { // round
      post(x, 0, z, wide / 2, high, paint, look);
      post(x, high, z, wide / 2 - 5, 9, 0xe3e9ea);
      return;
    }
    if (style < 0.62) { // steps
      const low = high * range(0.5, 0.62);
      const mid = high * range(0.22, 0.28);
      box(x, 0, z, wide, low, wide, paint, look);
      box(x, low, z, wide * 0.76, mid, wide * 0.76, paint, look);
      box(x, low + mid, z, wide * 0.5, high - low - mid, wide * 0.5, paint, look);
      if (high > 140) post(x, high, z, 1.4, 26, 0xeef2f3);
      return;
    }
    box(x, 0, z, wide, high, wide * range(0.8, 1), paint, look);
    if (style < 0.8) cone(x, high, z, wide * 0.62, wide * 0.5, 0xdfe7ea, 4); else roofTop(x, high, z, wide * 0.8, wide * 0.8);
  }

  function downtown(x, z) {
    const high = 74 + 165 * exp(-(((x - 375) / 260) ** 2 + ((z + 75) / 270) ** 2)) * range(0.75, 1.1) + range(0, 20);
    if (random() < 0.6) {
      box(x, 0, z, 98, range(9, 15), 98, pick(walls.mid), WINDOWS);
      tower(x, z, range(50, 62), high);
    } else {
      const side = random() < 0.5 ? 1 : -1;
      tower(x - 30, z - 30 * side, range(40, 48), high * 0.9);
      tower(x + 30, z + 30 * side, range(40, 48), high * 0.65);
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) tree(x + s * 30 + range(-16, 16), z - s * 30 * side + range(-16, 16), range(0.7, 1));
    }
    streetTrees(x, z, 16);
  }

  function midtown(x, z) {
    for (const sx of [-1, 1]) {
      if (random() < 0.3) {
        const high = range(18, 42);
        box(x + sx * 30, 0, z, 46, high, 108, pick(walls.mid), WINDOWS);
        roofTop(x + sx * 30, high, z, 46, 108);
        continue;
      }
      for (const sz of [-1, 1]) {
        if (random() < 0.14) { for (let i = 0; i < 7; i++) tree(x + sx * 30 + range(-20, 20), z + sz * 30 + range(-20, 20)); continue; }
        const wide = range(38, 50), deep = range(38, 50), high = range(16, 58);
        box(x + sx * 30, 0, z + sz * 30, wide, high, deep, pick(walls.mid), WINDOWS);
        if (high > 34 && random() < 0.5) box(x + sx * 30, high, z + sz * 30, wide * 0.6, 12, deep * 0.6, pick(walls.mid), WINDOWS);
        else roofTop(x + sx * 30, high, z + sz * 30, wide, deep);
      }
    }
    streetTrees(x, z, 20);
  }

  function streetTrees(x, z, step) {
    for (let s = -50; s <= 50; s += step) for (const e of [-57, 57]) {
      if (random() < 0.6) tree(x + s, z + e, range(0.55, 0.8));
      if (random() < 0.6) tree(x + e, z + s, range(0.55, 0.8));
    }
  }

  const house = (x, z, w, d, along, high = range(11, 19)) => {
    const roof = range(5, 8);
    box(x, 0, z, w, high, d, pick(walls.old), WINDOWS);
    gable(x, high, z, w + 1.4, roof, d + 1.4, pick(tiles), along);
    if (random() < 0.5) box(x + w * 0.25, high + 1, z + d * 0.2, 1.6, roof + 1, 1.6, 0x9c6450, PLAIN, false);
  };

  function oldTown(x, z) {
    for (const side of [-1, 1]) {
      for (let s = -56; s < 50;) { const w = min(range(14, 20), 56 - s); house(x + s + w / 2, z + side * 49, w - 0.4, 14, 'x'); s += w; }
      for (let s = -38; s < 32;) { const w = min(range(14, 20), 38 - s); house(x + side * 49, z + s + w / 2, 14, w - 0.4, 'z'); s += w; }
    }
    for (let i = 0; i < 6; i++) tree(x + range(-28, 28), z + range(-28, 28));
  }

  function houses(x, z) {
    for (const sx of [-42, 0, 42]) for (const sz of [-38, 38]) {
      house(x + sx + range(-3, 3), z + sz, range(13, 17), range(12, 15), random() < 0.5 ? 'x' : 'z', range(6, 9));
      for (let i = 0; i < 3; i++) tree(x + sx + range(-18, 18), z + sz * 0.45 + range(-7, 7));
    }
    streetTrees(x, z, 18);
  }

  const gardens = (x, z) => {
    for (let s = -48; s <= 48; s += 16) for (const e of [-50, -38, 38, 50]) tree(x + e, z + s, range(0.8, 1.1));
  };

  for (let i = -5; i <= 4; i++) {
    for (let j = -5; j <= 4; j++) {
      const x = (i + 0.5) * BLOCK, z = (j + 0.5) * BLOCK;
      if (i === -1 || i === 0) continue; // the river
      if ([PARK, STADIUM, FAIR].some((b) => inside(b, x, z))) continue;
      if (inside(GARDENS, x, z)) { if (j !== -1) gardens(x, z); continue; }
      if (i === -3 && j === 0) continue; // the market square
      if (i >= 1 && i <= 3 && j >= -3 && j <= 1) downtown(x, z);
      else if (i <= -2 && j >= -2 && j <= 2) oldTown(x, z);
      else if (i <= -2 && j > 2) houses(x, z);
      else midtown(x, z);
    }
  }

  // Trees along the river, and on everything green outside the streets.
  for (let z = -740; z < 745; z += 13) for (const side of [-1, 1]) {
    if (BRIDGES.some((b) => abs(b.z - z) < 26)) continue;
    const x = side * range(112, 128);
    if (fromRiver(x, z) > 16) tree(x, z, range(0.8, 1.2));
  }
  for (let n = 0; n < 1500; n++) {
    const x = range(-1180, 1180), z = range(-1120, 1120);
    if (max(abs(x), abs(z)) < HALF + 30 || shore(x, z) < 45) continue;
    if (inside([130, 910, 700, 900], x, z) || inside(AIRFIELD.clear, x, z)) continue;
    const high = ground(x, z);
    tree(x, z, range(0.9, 1.5), high > 25 ? 'pine' : 'round', high);
  }

  // --- Landmarks ---

  // The Big Arch, over the gardens downtown.
  const ARCH = { x: 375, z: -75, hole: 34, tall: 78 };
  for (const side of [-1, 1]) box(ARCH.x + side * 46, 0, ARCH.z, 24, ARCH.tall, 34, 0xf6efe2, WINDOWS);
  box(ARCH.x, ARCH.tall, ARCH.z, 116, 22, 34, 0xf6efe2, WINDOWS);
  box(ARCH.x, ARCH.tall + 22, ARCH.z, 108, 1, 28, 0x79b565, PLAIN, false);
  for (let s = -45; s <= 45; s += 10) tree(ARCH.x + s, ARCH.z + range(-8, 8), 0.7, 'round', ARCH.tall + 23);
  city.arch = ARCH;

  // The market square with the clock tower.
  const CLOCK = { x: -375, z: 75, y: 62, half: 9 };
  box(CLOCK.x, 0, CLOCK.z, 18, 54, 18, 0xd98f6c, WINDOWS);
  box(CLOCK.x, 54, CLOCK.z, 21, 16, 21, 0xf4ead8);
  cone(CLOCK.x, 70, CLOCK.z, 15, 24, 0x3f8f87, 4);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let i = 0; i < 4; i++) {
    const x = CLOCK.x + sx * (20 + (i % 2) * 14), z = CLOCK.z + sz * (20 + (i >> 1) * 14);
    cone(x, 2, z, 5.5, 3.5, pick([0xe2574c, 0xf2b632, 0x4fa3c7, 0x6fb56a]), 4);
    box(x, 0, z, 5, 2.2, 5, 0xfaf3e6);
  }
  streetTrees(CLOCK.x, CLOCK.z, 14);
  city.clock = CLOCK;

  // The park: trees around the lake, a hedge maze and a pavilion.
  for (let n = 0; n < 330; n++) {
    const x = range(-735, -315), z = range(-735, -315);
    if (shore(x, z) < 12 || inside([-480, -320, -450, -320], x, z) || abs(x - z) < 9 || abs(hypot((x - LAKE.x) / 150, (z - LAKE.z) / 103) - 1) < 0.07) continue;
    tree(x, z, range(0.9, 1.5), random() < 0.2 ? 'pine' : 'round');
  }
  for (let ring = 0; ring < 5; ring++) {
    const r = 12 + ring * 10, gap = ring % 2 ? 1 : -1;
    for (const side of [-1, 1]) {
      box(-400, 0, -385 + side * r, r * 2 + 3, 4, 3, 0x4f8f4f, PLAIN, false);
      const open = side === gap;
      for (const half of open ? [-1, 1] : [0]) box(-400 + side * r, 0, -385 + half * (r / 2 + 3), 3, 4, open ? r - 6 : r * 2, 0x4f8f4f, PLAIN, false);
    }
  }
  post(-400, 0, -385, 4, 6, 0xfaf3e6);
  cone(-400, 6, -385, 6, 4, 0xe2874c, 8);

  // The stadium: an oval bowl. Round posts inside its wall are what the plane bounces off.
  const BOWL = { x: 600, z: -600, w: 118, d: 98, wall: 34, high: 34 };
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * PI * 2;
    solids.post(BOWL.x + cos(a) * (BOWL.w - 15), 0, BOWL.z + sin(a) * (BOWL.d - 15), 15, BOWL.high - 2);
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    post(BOWL.x + sx * 98, 0, BOWL.z + sz * 84, 1.6, 62, 0xdfe6e8);
    box(BOWL.x + sx * 97, 60, BOWL.z + sz * 83, 13, 8, 13, 0xf3f6f7);
  }
  for (let s = -130; s <= 130; s += 13) for (const e of [-133, 133]) { tree(BOWL.x + s, BOWL.z + e, range(0.7, 0.95)); tree(BOWL.x + e, BOWL.z + s, range(0.7, 0.95)); }
  city.bowl = BOWL;

  // The fairground.
  const WHEEL = { x: 600, y: 58, z: 372, r: 46, half: 6 };
  solids.wheel(WHEEL.x, WHEEL.y, WHEEL.z, WHEEL.r + 3, WHEEL.half);
  city.wheel = WHEEL;
  const bright = [0xe2574c, 0xf2b632, 0x4fa3c7, 0x8a6bbd, 0x5ba88a, 0xef8a4a];
  for (const [x, z, r] of [[500, 350, 15], [488, 420, 11], [700, 350, 13], [718, 410, 10], [650, 425, 12]]) {
    post(x, 0, z, r, 8, 0xfaf3e6);
    cone(x, 8, z, r * 1.2, r * 0.9, pick(bright), 12);
  }
  for (let i = 0; i < 26; i++) box(range(475, 725), 0, i % 2 ? range(437, 446) : range(392, 400), 5, 4, 5, pick(bright));
  // The roller coaster, as points of a closed loop.
  city.coaster = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * PI * 2;
    return [600 + cos(a) * 108 + cos(a * 3) * 12, 17 + 11 * sin(a * 4) + 6 * sin(a * 2 + 1), 520 + sin(a) * 52];
  });
  for (const [x, y, z] of city.coaster) solids.post(x, 0, z, 1.5, y + 1);
  streetTrees(525, 375, 12);
  streetTrees(675, 525, 12);

  // The harbor: warehouses, containers, cranes and ships.
  const steel = [0xd8483e, 0x2f7fb5, 0xf2b632, 0x5ba88a, 0xef8a4a, 0x7d8a92];
  for (const x of [640, 715, 790]) { box(x, 0, 815, 56, 17, 62, pick([0xc7cfd2, 0xb9836a, 0xd6c9b3])); gable(x, 17, 815, 58, 8, 64, 0x7d8a92, 'z'); }
  for (let x = 190; x < 590; x += 17) for (const z of [795, 804, 819, 828]) {
    const n = Math.floor(range(0, 4));
    for (let i = 0; i < n; i++) box(x, i * 4, z, 14, 3.9, 6, pick(steel));
  }
  city.cranes = [240, 390, 540].map((x) => ({ x, z: 866 }));
  for (const { x, z } of city.cranes) {
    for (const sx of [-9, 9]) for (const sz of [-9, 9]) box(x + sx, 0, z + sz, 2.4, 46, 2.4, 0xe2574c);
    box(x, 42, z, 22, 4, 22, 0xe2574c);
    box(x, 46, z + 14, 5, 4, 84, 0xe2574c);
    box(x, 50, z - 6, 8, 7, 8, 0xfaf3e6);
    box(x, 50, z + 4, 2, 20, 2, 0xe2574c);
  }
  for (const x of [315, 690]) box(x, -9, 975, 22, 10.5, 190, 0xb9b2a4);
  ship(city, box, post, 352, 975, steel, pick);
  cruiser(box, post, 735, 975);

  // The lighthouse, on its own little cape.
  for (let i = 0; i < 5; i++) post(LIGHTHOUSE.x, ground(LIGHTHOUSE.x, LIGHTHOUSE.z) + i * 9, LIGHTHOUSE.z, 7 - i * 0.6, 9, i % 2 ? 0xe2574c : 0xfaf6ee);
  post(LIGHTHOUSE.x, 45, LIGHTHOUSE.z, 5.6, 1.2, 0x3a4a55);
  post(LIGHTHOUSE.x, 46, LIGHTHOUSE.z, 3, 5, 0xffe9a8);
  cone(LIGHTHOUSE.x, 51, LIGHTHOUSE.z, 4.6, 4.5, 0xe2574c);
  house(LIGHTHOUSE.x + 20, LIGHTHOUSE.z - 8, 14, 11, 'x', 6);
  city.lighthouse = { ...LIGHTHOUSE, y: 48.5 };

  // Windmills and a dome on the hills.
  city.windmills = [[-660, -960], [-560, -1010], [-455, -965], [-900, -780]].map(([x, z]) => ({ x, z, y: ground(x, z) + 58 }));
  for (const { x, y, z } of city.windmills) { post(x, y - 60, z, 2.2, 60, 0xf6f8f8, PLAIN, true, 0.6); solids.ball(x, y, z, 5); }
  const DOME = { x: 480, z: -985, r: 22 };
  DOME.y = ground(DOME.x, DOME.z) + 8;
  post(DOME.x, DOME.y - 14, DOME.z, DOME.r, 14, 0xf2ede2, WINDOWS);
  solids.ball(DOME.x, DOME.y, DOME.z, DOME.r);
  city.dome = DOME;

  // The little airfield.
  for (const z of [-60, 0, 60]) { box(AIRFIELD.x - 62, 0, z, 34, 10, 40, 0xdfe5e7); gable(AIRFIELD.x - 62, 10, z, 36, 8, 42, 0x4fa3c7, 'x'); }
  box(AIRFIELD.x - 60, 0, 120, 11, 22, 11, 0xfaf3e6, WINDOWS);
  box(AIRFIELD.x - 60, 22, 120, 15, 6, 15, 0x7fb3cc, GLASS);

  makeBridges(solids, box);

  // --- Things that move ---

  city.roads = makeRoads();
  city.cars = makeCars(city.roads, random);
  for (const road of city.roads) {
    for (let s = road.from + 20; s < road.to; s += 37) for (const side of [-1, 1]) {
      const y = road.bridge ? bridgeY(road.bridge, s) : 0;
      city.lamps.push(road.along === 'x' ? [s, y + 8, road.at + side * 11] : [road.at + side * 11, y + 8, s]);
    }
  }
  city.balloons = [[-520, 170, 420, 0xe2574c, 0xfaf3e6], [-250, 230, 180, 0xf2b632, 0xe2874c], [-640, 130, -420, 0x4fa3c7, 0xfaf3e6], [120, 200, -820, 0x8a6bbd, 0xf2b632], [840, 160, 480, 0x5ba88a, 0xf5ead6], [-60, 150, 1020, 0xef8a4a, 0x4fa3c7], [880, 210, -420, 0xe2574c, 0xf2b632], [-860, 180, 640, 0x3f8f87, 0xfaf3e6]]
    .map(([x, y, z, a, b], i) => ({ x, y, z, r: 15, colors: [a, b], phase: i * 1.7 }));
  for (const b of city.balloons) b.solid = solids.ball(b.x, b.y, b.z, b.r, 'balloon');
  city.birds = [{ x: -60, y: 46, z: 930, r: 120 }, { x: -525, y: 62, z: -540, r: 130 }, { x: 560, y: 70, z: 1010, r: 150 }].map((f, i) => ({ ...f, speed: 24 / f.r, phase: i * 2 }));
  city.whale = { x: -1010, z: 1010 };

  city.rings = makeRings();
  solids.index();
  return city;
}

export const AIRFIELD = { x: 960, half: 230, clear: [850, 1120, -290, 290] };

function ship(city, box, post, x, z, steel, pick) {
  city.hulls = [{ x, z, w: 30, l: 170, h: 15, color: 0x2f5f86 }, { x: 735, z: 975, w: 28, l: 180, h: 14, color: 0xf7fafb }];
  city.solids.box(x, -6, z, 30, 15, 166);
  for (let s = -60; s <= 30; s += 15) for (const w of [-9, 0, 9]) for (let i = 0; i < 3 - ((s / 15) & 1); i++) box(x + w, 9 + i * 4, z + s, 8, 3.9, 14, pick(steel));
  box(x, 9, z + 58, 24, 24, 14, 0xfaf6ee, WINDOWS);
  box(x, 33, z + 58, 30, 4, 9, 0xfaf6ee, GLASS);
  post(x, 9, z + 71, 3.5, 36, 0xe2574c);
}

function cruiser(box, post, x, z) {
  box(x, -6, z, 27, 14, 174, 0xf7fafb, PLAIN);
  for (let i = 0; i < 4; i++) box(x, 8 + i * 5, z + 4 + i * 4, 25 - i * 2, 5, 140 - i * 16, 0xfdfdfb, WINDOWS);
  for (const s of [10, 34]) post(x, 28, z + s, 4, 13, 0xef8a4a);
  box(x, 28, z - 44, 22, 5, 10, 0x9fd0de, GLASS);
}

// The decks are short boxes that follow the curve. Ramps are solid down to the ground.
function makeBridges(solids, box) {
  for (const b of BRIDGES) {
    const stone = b.kind === 'stone';
    const deck = { cables: 0xd8584a, arch: 0xdfe5e7, stone: 0xd9c4a0, towers: 0xa9c3c9 }[b.kind];
    box(0, b.top - 3, b.z, 124, 4, 25, deck);
    for (let x = 62; x < 150; x += 8) for (const side of [-1, 1]) {
      const y = bridgeY(b, x + 4);
      if (y > 0.6) solids.box(side * (x + 4), -2, b.z, 8, y + 3, 25); // scenery.js draws them as one smooth wall
    }
    for (const e of [-12, 12]) box(0, b.top + 1, b.z + e, 124, 1.4, 1, stone ? deck : 0xfaf6ee, PLAIN, false);
    if (b.kind === 'cables' || b.kind === 'towers') {
      const high = b.kind === 'cables' ? 88 : 58;
      for (const x of [-58, 58]) {
        for (const e of [-14, 14]) box(x, -9, b.z + e, 6, high + 9, 5, deck);
        for (const y of [b.top + 22, high - 4]) box(x, y, b.z, 5, 5, 28, deck);
      }
    }
    if (stone) for (const x of [-60, 0, 60]) box(x, -9, b.z, 9, b.top + 6, 27, 0xcbb48e);
  }
}

// The rings make a tour: up the river, over the park and the hills, through
// downtown, around the harbor and up into the clouds. `way` is the direction to fly, in degrees.
function makeRings() {
  const river = (z, y) => [riverX(z), y, z, z % 450 === 300 || z % 450 === -150 || z % 450 === -600 ? 0 : (Math.atan2((riverX(z - 10) - riverX(z + 10)), 20) * 180) / PI];
  return [
    [0, 14, 750, 0], river(540, 20), [0, 10, 300, 0], river(75, 22), [-28, 10, -150, 0], river(-375, 26), [0, 10, -600, 0],
    [-470, 34, -560, 270], [-610, 150, -985, 290], [-505, 152, -985, 110],
    [-375, 46, 150, 270], [-300, 34, 300, 180], [-450, 30, 520, 180], [LIGHTHOUSE.x + 45, 34, LIGHTHOUSE.z, 180],
    [375, 40, -75, 0], [375, 40, 90, 0], [300, 70, -225, 0], [450, 95, 75, 0],
    [600, 34, -600, 45], [600, 128, 372, 90], [315, 30, 930, 90], [960, 30, 0, 0],
    [60, 330, 60, 0], [-220, 385, -260, 320],
  ].map(([x, y, z, way]) => ({ x, y, z, way }));
}

// Names that show up when you fly over a part of the city.
export function placeAt(x, z) {
  if (inside(STADIUM, x, z)) return 'The stadium';
  if (inside(FAIR, x, z)) return 'The fairground';
  if (inside(PARK, x, z)) return 'Lake Park';
  if (inside([130, 900, 750, 1090], x, z)) return 'The harbor';
  if (inside(AIRFIELD.clear, x, z)) return 'The little airfield';
  if (inside([150, 600, -450, 300], x, z)) return 'Downtown';
  if (inside([-750, -150, -300, 450], x, z)) return 'Old Town';
  if (inside([-750, -150, 450, 750], x, z)) return 'Garden Row';
  if (inside([-900, 900, -1090, -800], x, z) && abs(x) > 250) return 'Windmill Hills';
  if (hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) < 130) return 'Lighthouse Point';
  return null;
}

// --- Where moving things are, at a time in seconds --------------------------

export function airshipAt(time) {
  const a = time * 0.032 + 2.6;
  return { x: cos(a) * 640, y: 238 + sin(time * 0.2) * 4, z: sin(a) * 640, heading: a + PI }; // it goes clockwise on the map
}
export const balloonY = (b, time) => b.y + sin(time * 0.35 + b.phase) * 5;
export function flockAt(f, time) {
  const a = time * f.speed + f.phase;
  return { x: f.x + cos(a) * f.r, y: f.y + sin(time * 0.3 + f.phase) * 8, z: f.z + sin(a) * f.r, heading: a + PI };
}
// The whale comes up for air every 24 seconds. `up` is how far, from 0 to 1.
export function whaleAt(whale, time) {
  const t = (time % 24) / 24;
  const a = time * 0.05;
  return { x: whale.x + cos(a) * 45, z: whale.z + sin(a) * 45, heading: a + PI, up: sin(clamp((t - 0.35) / 0.5, 0, 1) * PI), spout: t > 0.5 && t < 0.62 };
}
// Boats go up and down the river, and sail around the bay.
export const BOATS = [
  ...Array.from({ length: 7 }, (_, i) => ({ kind: i % 3 === 1 ? 'ferry' : 'boat', way: i % 2 ? 1 : -1, speed: 9 + (i % 3) * 2, start: i * 330 })),
  ...Array.from({ length: 12 }, (_, i) => ({ kind: 'sail', x: [-250, -40, 480, 900, 1150, -1250, -800, 60, 1080, -1250, 200, -330][i], z: [1260, 1280, 1230, 1100, 820, 300, 1250, 1330, -1010, -420, -1290, 1180][i], r: 40 + (i % 4) * 16, speed: 0.08 + (i % 3) * 0.02, start: i })),
];
export function boatAt(boat, time) {
  if (boat.kind === 'sail') {
    const a = boat.start + time * boat.speed;
    return { x: boat.x + cos(a) * boat.r, z: boat.z + sin(a) * boat.r, heading: a + PI, size: 1 };
  }
  const s = (boat.start + time * boat.speed) % 2400;
  const z = boat.way * (s - 1200);
  const at = (d) => riverX(d) * ramp(1150, 800, abs(d)) - boat.way * 16;
  return { x: at(z), z, heading: boat.way > 0 ? PI - Math.atan2(at(z + 5) - at(z - 5), 10) : Math.atan2(at(z - 5) - at(z + 5), 10), size: clamp(min(s, 2400 - s) / 40, 0, 1) };
}
