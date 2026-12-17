// Everything hard in the city, as simple shapes, and how a ball bounces off them.
// They are kept in a grid of cells, so only the ones close by are looked at.

const CELL = 60;
const { abs, hypot, max, min } = Math;
const clamp = (n, lo, hi) => min(hi, max(lo, n));

export class Solids {
  constructor() { this.list = []; this.cells = null; }

  // y is the bottom of a box and a post, and the middle of a wheel and a ball.
  box(x, y, z, w, h, d) { return this.add({ type: 'box', x, y, z, hw: w / 2, h, hd: d / 2, reach: [w / 2, d / 2], y1: y + h }); }
  post(x, y, z, r, h) { return this.add({ type: 'post', x, y, z, r, h, reach: [r, r], y1: y + h }); }
  wheel(x, y, z, r, half) { return this.add({ type: 'wheel', x, y, z, r, half, reach: [r, half], y1: y + r }); } // a disc that faces z
  ball(x, y, z, r, name) { return this.add({ type: 'ball', x, y, z, r, name, reach: [r, r], y1: y + r }); }
  add(solid) { this.list.push(solid); return solid; }

  index() {
    this.cells = new Map();
    for (const s of this.list) {
      const [rx, rz] = s.reach;
      for (let i = Math.floor((s.x - rx - 12) / CELL); i <= Math.floor((s.x + rx + 12) / CELL); i++) {
        for (let j = Math.floor((s.z - rz - 12) / CELL); j <= Math.floor((s.z + rz + 12) / CELL); j++) {
          const key = i * 1000 + j;
          if (!this.cells.has(key)) this.cells.set(key, []);
          this.cells.get(key).push(s);
        }
      }
    }
  }

  near(x, z) { return this.cells.get(Math.floor(x / CELL) * 1000 + Math.floor(z / CELL)) ?? []; }

  // The solid a ball of radius r is deepest in, and the way out: { solid, nx, ny, nz, depth }. Else null.
  touch(x, y, z, r, also = []) {
    let worst = null;
    for (const list of [this.near(x, z), also]) {
      for (const solid of list) {
        const hit = wayOut(solid, x, y, z, r);
        if (hit && hit.depth > (worst?.depth ?? 1e-6)) worst = { solid, ...hit };
      }
    }
    return worst;
  }

  // The highest top under a spot, or null. For the plane's shadow.
  topUnder(x, y, z) {
    let top = null;
    for (const s of this.near(x, z)) {
      if (s.type === 'ball' || s.type === 'wheel' || s.y1 > y + 1) continue;
      const over = s.type === 'box' ? abs(x - s.x) < s.hw && abs(z - s.z) < s.hd : hypot(x - s.x, z - s.z) < s.r;
      if (over) top = max(top ?? -99, s.y1);
    }
    return top;
  }

  // How much of the line between two points is free, from 0 to 1. For the camera.
  free(from, to, r) {
    const length = hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    const steps = Math.ceil(length / 2.5);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (this.touch(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, from.z + (to.z - from.z) * t, r)) return (i - 1) / steps;
    }
    return 1;
  }
}

function wayOut(s, x, y, z, r) {
  let dx = x - s.x, dy = y - s.y, dz = z - s.z;
  if (s.type === 'ball') {
    const d = hypot(dx, dy, dz);
    if (d >= s.r + r) return null;
    return d < 1e-6 ? { nx: 0, ny: 1, nz: 0, depth: s.r + r } : { nx: dx / d, ny: dy / d, nz: dz / d, depth: s.r + r - d };
  }
  if (s.type === 'box') {
    if (abs(dx) > s.hw + r || abs(dz) > s.hd + r || dy > s.h + r || dy < -r) return null;
    const px = dx - clamp(dx, -s.hw, s.hw), py = dy - clamp(dy, 0, s.h), pz = dz - clamp(dz, -s.hd, s.hd);
    const d = hypot(px, py, pz);
    if (d >= r) return null;
    if (d > 1e-6) return { nx: px / d, ny: py / d, nz: pz / d, depth: r - d };
    // Its middle is inside: leave by the nearest side.
    const ways = [[s.hw - dx, 1, 0, 0], [s.hw + dx, -1, 0, 0], [s.h - dy, 0, 1, 0], [s.hd - dz, 0, 0, 1], [s.hd + dz, 0, 0, -1]];
    const [depth, nx, ny, nz] = ways.reduce((a, b) => (b[0] < a[0] ? b : a));
    return { nx, ny, nz, depth: depth + r };
  }
  // A post stands up along y, and a wheel lies along z.
  const post = s.type === 'post';
  const across = post ? hypot(dx, dz) : hypot(dx, dy);
  const lo = post ? 0 : -s.half, hi = post ? s.h : s.half, along = post ? dy : dz;
  if (across > s.r + r || along > hi + r || along < lo - r) return null;
  const pa = max(0, across - s.r), pl = along - clamp(along, lo, hi);
  const d = hypot(pa, pl);
  if (d >= r) return null;
  const out = (a, l, depth) => {
    const ux = across > 1e-6 ? dx / across : 1, uo = across > 1e-6 ? (post ? dz : dy) / across : 0;
    return post ? { nx: ux * a, ny: l, nz: uo * a, depth } : { nx: ux * a, ny: uo * a, nz: l, depth };
  };
  if (d > 1e-6) return out(pa / d, pl / d, r - d);
  const side = s.r - across, high = hi - along, low = post ? Infinity : along - lo;
  const least = min(side, high, low);
  return least === side ? out(1, 0, side + r) : least === high ? out(0, 1, high + r) : out(0, -1, low + r);
}
