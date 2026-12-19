// The town plaza One Wheel is ridden in, with no drawing: where things stand, the
// stars, the slalom gates, and what the wheel bumps into.
//
// Meters. x is east, z is south, so north is -z. A heading of 0 is north and
// right (clockwise from above) is positive, as in City Wings.
// Things are circles { x, z, r }, and some are boxes too { w, d, angle }: a box
// faces `angle` (a heading), `w` runs across it along (cos angle, sin angle) and
// `d` along it. In three.js that is rotation.y = -angle.
// `h` is how tall a thing is for the wheel: anything under HOPPABLE can be hopped.

const { abs, atan2, cos, hypot, max, min, PI, sin } = Math;
const DEG = PI / 180;

export const HALF = 120;      // the plaza is 240 x 240
export const HEDGE = 117;     // the hedge all round stops the wheel here
export const HOPPABLE = 0.35; // a hop (0.4 m) clears anything lower than this
export const PROMENADE = 60;  // the ring path the slalom runs along
const PATH_WIDTH = 8;

// Heights of each kind, as far as the wheel is concerned.
export const HEIGHT = { tree: 6, bench: 0.9, fountain: 0.8, lamp: 4, planter: 0.9, kiosk: 3, curb: 0.2, cone: 0.3 };

// A spot `r` meters out from the fountain, `deg` degrees clockwise from north.
const out = (r, deg) => ({ x: r * sin(deg * DEG), z: -r * cos(deg * DEG) });
// The heading from a spot toward another.
const toward = (from, to) => atan2(to.x - from.x, -(to.z - from.z));

function build() {
  const obstacles = [];
  const add = (kind, at, more = {}) => obstacles.push({ kind, x: at.x, z: at.z, r: 0.5, h: HEIGHT[kind], ...more });
  const center = { x: 0, z: 0 };

  // The fountain in the middle, with benches facing it and planters on the diagonals.
  add('fountain', center, { r: 6.5 });
  for (let k = 0; k < 8; k++) {
    const at = out(11.5, 22.5 + k * 45);
    add('bench', at, { r: 1.1, w: 2, d: 0.7, angle: toward(at, center) });
  }
  for (let k = 0; k < 4; k++) add('planter', out(17, 45 + k * 90), { r: 1.6 });

  // Four tree-lined paths run out to the hedge. They open up where they cross the promenade.
  const across = (deg, r, side) => { const a = out(r, deg), s = { x: cos(deg * DEG), z: sin(deg * DEG) }; return { x: a.x + s.x * side, z: a.z + s.z * side }; };
  for (const deg of [0, 90, 180, 270]) {
    for (const r of [26, 37, 48, 74, 85, 96, 107]) for (const side of [-6.5, 6.5]) add('tree', across(deg, r, side), { r: 0.6 });
    for (const r of [31.5, 79.5, 101.5]) for (const side of [-5, 5]) add('lamp', across(deg, r, side), { r: 0.25 });
    // A low curb across the path, there to be hopped.
    const curbAt = deg % 180 === 0 ? 40 : 91;
    add('curb', out(curbAt, deg), { r: 3.5, w: 7, d: 0.4, angle: deg * DEG });
  }

  // A kiosk on the north-east lawn and lamps round the promenade.
  const kiosk = out(34, 45);
  add('kiosk', kiosk, { r: 2.5, w: 4, d: 3, angle: toward(kiosk, center) });
  for (let k = 0; k < 8; k++) add('lamp', out(PROMENADE + 7.5, 22.5 + k * 45), { r: 0.25 });

  // Little groves out on the lawns.
  const groves = [[38, 82], [52, 95], [128, 84], [140, 100], [225, 86], [232, 102], [310, 82], [322, 98], [305, 40], [212, 35]];
  for (const [deg, r] of groves) add('tree', out(r, deg), { r: 0.6 });
  for (const [deg, r] of [[68, 40], [160, 30], [250, 42], [290, 30]]) add('planter', out(r, deg), { r: 1.4 });

  // A line of cones to hop on the south-west lawn.
  for (let k = 0; k < 5; k++) add('cone', out(84 + k * 4, 225), { r: 0.3 });

  // Stars: low ones to ride through, high ones (1.6 m) to hop for.
  const star = (at, y = 0.6) => ({ x: at.x, z: at.z, y });
  const stars = [
    ...[0, 60, 120, 180, 240, 300].map((deg) => star(out(20, deg + 30))),
    ...[0, 90, 180, 270].flatMap((deg) => [star(out(30, deg)), star(out(102, deg))]),
    ...[0, 180].map((deg) => star(out(40, deg), 1.6)),
    ...[90, 270].map((deg) => star(out(91, deg), 1.6)),
    star(out(88, 225), 1.6), star(out(96, 225), 1.6),
    star(out(90, 45)), star(out(92, 135)), star(out(88, 315)), star(out(40, 135)),
  ];

  // The slalom: 14 gates round the promenade, clockwise, swinging in and out.
  const slalom = [];
  for (let k = 0; k < 14; k++) {
    const deg = k * (360 / 14);
    const at = out(PROMENADE + (k % 2 ? 4 : -4), deg);
    slalom.push({ x: at.x, z: at.z, angle: deg * DEG + PI / 2, width: 6 });
  }

  const paths = [0, 90, 180, 270].map((deg) => ({ from: out(16, deg), to: out(HEDGE, deg), width: PATH_WIDTH }));
  const slalomStart = out(PROMENADE, -14);
  return {
    half: HALF,
    bounds: { half: HEDGE },
    obstacles,
    stars,
    slalom,
    paths,
    rings: [{ x: 0, z: 0, r: PROMENADE, width: PATH_WIDTH }, { x: 0, z: 0, r: 14, width: 9 }],
    start: {
      free: { x: 0, z: 34, heading: 0 }, // past the south curb, a first star just ahead
      slalom: { ...slalomStart, heading: toward(slalomStart, slalom[0]) }, // facing the first gate
    },
  };
}

export const COURSE = build();

// What a wheel of `radius` at (x, z), `y` above the ground, is pushed out of, if
// anything: the deepest touch, with the way out { nx, nz } and how far.
export function collide(x, z, radius, y = 0, course = COURSE) {
  let best = null;
  const keep = (depth, nx, nz, thing) => { if (depth > 0 && (!best || depth > best.depth)) best = { depth, nx, nz, thing, what: thing.kind }; };
  for (const o of course.obstacles) {
    if (y >= (o.h ?? 99)) continue;
    const dx = x - o.x, dz = z - o.z;
    const reach = (o.w ? hypot(o.w, o.d) / 2 : o.r) + radius;
    if (abs(dx) > reach || abs(dz) > reach) continue;
    if (o.w) {
      // Into the box's own frame: u across it, v along it.
      const ca = cos(o.angle ?? 0), sa = sin(o.angle ?? 0);
      const u = dx * ca + dz * sa, v = -dx * sa + dz * ca;
      const hu = o.w / 2, hv = o.d / 2;
      const cu = max(-hu, min(hu, u)), cv = max(-hv, min(hv, v));
      let nu = u - cu, nv = v - cv, dist = hypot(nu, nv), depth;
      if (dist > 1e-6) { depth = radius - dist; nu /= dist; nv /= dist; }
      else {
        // The middle is inside the box: out by the nearest face.
        const pu = hu - abs(u), pv = hv - abs(v);
        if (pu < pv) { nu = u < 0 ? -1 : 1; nv = 0; depth = pu + radius; } else { nu = 0; nv = v < 0 ? -1 : 1; depth = pv + radius; }
      }
      keep(depth, nu * ca - nv * sa, nu * sa + nv * ca, o);
    } else {
      const dist = hypot(dx, dz);
      if (dist < 1e-6) keep(o.r + radius, 1, 0, o);
      else keep(o.r + radius - dist, dx / dist, dz / dist, o);
    }
  }
  const edge = course.bounds?.half ?? Infinity;
  const hedge = { kind: 'hedge' };
  keep(x + radius - edge, -1, 0, hedge);
  keep(-edge - (x - radius), 1, 0, hedge);
  keep(z + radius - edge, 0, -1, hedge);
  keep(-edge - (z - radius), 0, 1, hedge);
  return best;
}

// How far a spot is from the nearest thing's edge (negative inside it). For laying things out.
export function clearance(x, z, course = COURSE) {
  let least = Infinity;
  for (const o of course.obstacles) {
    if (o.w) {
      const ca = cos(o.angle ?? 0), sa = sin(o.angle ?? 0);
      const dx = x - o.x, dz = z - o.z;
      const u = abs(dx * ca + dz * sa) - o.w / 2, v = abs(-dx * sa + dz * ca) - o.d / 2;
      least = min(least, u > 0 || v > 0 ? hypot(max(u, 0), max(v, 0)) : max(u, v));
    } else least = min(least, hypot(x - o.x, z - o.z) - o.r);
  }
  return least;
}

// Did a move from (x0, z0) to (x1, z1) pass through a gate? Either way through counts.
export function throughGate(gate, x0, z0, x1, z1) {
  const fx = sin(gate.angle), fz = -cos(gate.angle);
  const a = (x0 - gate.x) * fx + (z0 - gate.z) * fz;
  const b = (x1 - gate.x) * fx + (z1 - gate.z) * fz;
  if (a === b || (a > 0) === (b > 0) || (a === 0 && b === 0)) return false;
  const t = a / (a - b);
  const px = x0 + (x1 - x0) * t - gate.x, pz = z0 + (z1 - z0) * t - gate.z;
  return abs(px * cos(gate.angle) + pz * sin(gate.angle)) <= gate.width / 2;
}
