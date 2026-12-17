// How the toy plane flies, with no drawing: the hand, the plane, what it bounces
// off, and the things there are to find. A heading of 0 is north, and right is positive.
import { rotate } from '../../shared/motion.js';
import { BRIDGES, CEILING, EDGE, WATER, airshipAt, balloonY, clamp, flockAt, floorAt, fromRiver, ground, lerp, placeAt, ramp, whaleAt } from './city.js';

const DEG = Math.PI / 180;
const { abs, atan2, cos, exp, hypot, max, min, sign, sin } = Math;
const wrap = (a) => atan2(sin(a), cos(a));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const d = hypot(...a); return a.map((n) => n / d); };

// --- The hand ---------------------------------------------------------------

export const DEAD = 4;        // degrees that still count as level
export const FULL_BANK = 40;  // a tilt to the side for the tightest turn
export const FULL_CLIMB = 32; // a tilt up or down for the steepest climb
const FLICK = 230;            // degrees per second, for a barrel roll
const FLICK_FROM = 48;

// How hard a tilt steers, from -1 to 1. Gentle near the middle, with no jump at the dead zone.
export function steer(degrees, full) {
  const t = clamp((abs(degrees) - DEAD) / (full - DEAD), 0, 1);
  return sign(degrees) * t ** 1.35;
}

// Reads the phone as a small toy plane. It only looks at which way is down, so
// turning around with the phone does nothing and nothing can drift.
export class Hand {
  // With `flipped`, tipping the top edge down makes the plane climb.
  constructor(flipped = false) { this.start = null; this.flipped = flipped; this.calm(); }

  calm() { Object.assign(this, { bank: 0, climb: 0, rate: 0, ms: null, flick: 0, quiet: 0 }); }

  // The way the phone is held now becomes straight and level.
  level(q) {
    const up = upIn(q);
    // The nose is the phone's top edge. If that points at the ceiling, it's the back of the phone.
    let nose = flat([0, 1, 0], up);
    if (hypot(...nose) < 0.42) nose = flat([0, 0, up[1] > 0 ? -1 : 1], up);
    nose = unit(nose);
    this.start = { up, nose, right: cross(nose, up) };
    this.calm();
  }

  update(q, ms) {
    if (!this.start) return;
    const up = upIn(q);
    const bank = atan2(-dot(up, this.start.right), dot(up, this.start.up)) / DEG;
    this.climb = (Math.asin(clamp(dot(up, this.start.nose), -1, 1)) / DEG) * (this.flipped ? -1 : 1);
    const dt = this.ms === null ? 0 : (ms - this.ms) / 1000;
    if (dt > 0.004 && dt < 0.2) {
      const turned = wrap((bank - this.bank) * DEG) / DEG;
      this.rate += (turned / dt - this.rate) * 0.5;
      // A quick flick away from level is a barrel roll. Coming back from one isn't.
      if (abs(bank) > FLICK_FROM && this.rate * sign(bank) > FLICK && ms > this.quiet) {
        this.flick = sign(bank);
        this.quiet = ms + 1500;
      }
    }
    if (dt > 0.004 || this.ms === null || dt < 0) this.ms = ms;
    else return;
    this.bank = bank;
  }

  // 1 or -1 once after a flick, else 0.
  takeFlick() { const { flick } = this; this.flick = 0; return flick; }
}
const upIn = ([x, y, z, w]) => rotate([-x, -y, -z, w], [0, 0, 1]);
const flat = (v, up) => v.map((n, i) => n - dot(v, up) * up[i]);

// Tells when the phone has been held still for a moment, so flying can begin.
export class Settle {
  constructor({ least = 1.6, still = 0.9, most = 6 } = {}) { Object.assign(this, { least, still, most, time: 0, calm: 0, up: null }); }

  // Returns how far along it is, from 0 to 1. At 1 it's time to fly.
  update(q, dt) {
    this.time += dt;
    const up = upIn(q);
    const moved = this.up ? Math.acos(clamp(dot(up, this.up), -1, 1)) / DEG : 99;
    if (moved > 5) { this.up = up; this.calm = 0; } else this.calm += dt;
    return this.time >= this.most ? 1 : min(this.calm / this.still, this.time / this.least, 1);
  }
}

// --- The plane --------------------------------------------------------------

export const CRUISE = 50;     // meters per second
export const BOOST = 98;
export const SIZE = 5;        // the plane is a ball this big when it bumps into things
export const TURN = 58 * DEG; // per second, at full bank
export const CLIMB = 46 * DEG;
const ROLL_TIME = 0.95;
const RING = 15;
export const START = { x: 0, y: 62, z: 1230, heading: 0 };

export const FINDS = [
  ['bridge', 'Fly under a bridge'],
  ['bridges', 'Fly under all four bridges'],
  ['arch', 'Go through the Big Arch'],
  ['river', 'Skim along the river'],
  ['stadium', 'Drop in on the stadium'],
  ['clock', 'Circle the clock tower'],
  ['lighthouse', 'Circle the lighthouse'],
  ['wheel', 'Pass close to the big wheel'],
  ['clouds', 'Climb above the clouds'],
  ['birds', 'Fly along with the birds'],
  ['balloon', 'Boop a balloon'],
  ['airship', 'Catch up with the airship'],
  ['whale', 'Meet the whale'],
  ['roll', 'Do a barrel roll'],
].map(([id, name]) => ({ id, name }));

export class Flight {
  constructor(city, found = []) {
    this.city = city;
    this.found = new Set(found.filter((id) => FINDS.some((f) => f.id === id)));
    this.time = 0; // for everything that moves by itself
    this.events = [];
    this.begin();
  }

  // Puts the plane at the start, or at another spot.
  begin(at = START) {
    Object.assign(this, {
      x: at.x, y: at.y, z: at.z, heading: at.heading, climb: 0, bank: 0, turning: 0,
      speed: CRUISE, boost: 0, push: { x: 0, y: 0, z: 0 }, bump: null, roll: null, lastBump: -9, windy: false,
      rings: new Set(), under: new Set(), circles: {}, timers: {}, place: null, placeFor: 0,
    });
    return this;
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  takeEvents() { return this.events.splice(0); }

  // `hand` is { bank, climb } in degrees, with climb up as positive.
  update(dt, hand, boosting = false) {
    const steps = max(1, Math.ceil(dt * 90));
    const from = { x: this.x, y: this.y, z: this.z };
    for (let i = 0; i < steps; i++) this.step(dt / steps, hand, boosting);
    this.look(dt, from);
  }

  barrelRoll(way) {
    if (this.roll) return;
    this.roll = { way, t: 0 };
    this.emit('roll');
    this.find('roll');
  }

  step(h, hand, boosting) {
    this.time += h;
    const ease = (rate) => 1 - exp(-rate * h);

    this.bank += (clamp(hand.bank, -100, 100) - this.bank) * ease(11);
    let turn = steer(this.bank, FULL_BANK) * TURN;
    let climb = steer(hand.climb, FULL_CLIMB) * CLIMB;

    if (this.roll) {
      this.roll.t += h / ROLL_TIME;
      turn *= 0.25;
      const side = this.roll.way * 26 * h;
      this.x += cos(this.heading) * side;
      this.z += sin(this.heading) * side;
      if (this.roll.t >= 1) this.roll = null;
    }

    // Far out at sea, the wind turns the plane back to the city.
    const out = hypot(this.x, this.z);
    const wind = ramp(EDGE, EDGE + 260, out);
    if (wind > 0) turn = lerp(turn, clamp(wrap(atan2(-this.x, this.z) - this.heading) * 1.6, -TURN, TURN), wind);
    if (wind > 0.05 && !this.windy) this.emit('wind');
    this.windy = wind > 0.05 || (this.windy && out > EDGE - 100);

    // After bumping into a wall, the plane turns along it by itself for a moment.
    if (this.bump) {
      this.bump.t += h;
      const own = ramp(0.45, 0.95, this.bump.t);
      turn = lerp(clamp(wrap(this.bump.heading - this.heading) * 8, -3.6, 3.6), turn, own);
      climb = lerp(max(climb, 0.1), climb, own);
      if (this.bump.t > 0.95) this.bump = null;
    }
    this.turning += (turn - this.turning) * ease(this.bump ? 18 : 12);
    this.heading = wrap(this.heading + this.turning * h);

    // It eases off below the ceiling.
    if (climb > 0) climb *= clamp((CEILING - this.y) / 50, 0, 1);
    this.climb += (climb - this.climb) * ease(6);

    this.boost += ((boosting ? 1 : 0) - this.boost) * ease(boosting ? 3 : 1.6);
    const goal = lerp(CRUISE, BOOST, this.boost) * (1 - 0.28 * sin(this.climb)) * (this.bump ? 0.6 : 1);
    this.speed += (goal - this.speed) * ease(2.5);

    const dir = { x: sin(this.heading), z: -cos(this.heading) };
    const level = this.speed * cos(this.climb);
    let up = this.speed * sin(this.climb);

    // A cushion of air over the ground, the streets and the water: the closer, the softer.
    const floor = floorAt(this.x, this.z);
    const ahead = floorAt(this.x + dir.x * 30, this.z + dir.z * 30);
    const least = -(this.y - floor) * 1.9 + max(0, (ahead - floor) / 30) * level;
    this.cushion = up < least;
    up = max(up, least);

    const fade = exp(-2.6 * h);
    for (const k of ['x', 'y', 'z']) this.push[k] *= fade;
    this.x += (dir.x * level + this.push.x) * h;
    this.y += (up + this.push.y) * h;
    this.z += (dir.z * level + this.push.z) * h;
    this.y = clamp(this.y, floorAt(this.x, this.z) - 4, CEILING + 20);
    this.bounce(dir);
  }

  // Soft things that float around.
  floating() {
    const ship = airshipAt(this.time);
    const list = [-20, -7, 7, 20].map((d) => ({ type: 'ball', x: ship.x + sin(ship.heading) * d, y: ship.y, z: ship.z - cos(ship.heading) * d, r: abs(d) > 10 ? 8 : 11, name: 'airship' }));
    for (const b of this.city.balloons) b.solid.y = balloonY(b, this.time);
    return list;
  }

  // Takes the plane out of anything solid, and turns it away gently. Never a crash.
  bounce(dir) {
    const { solids } = this.city;
    const near = this.floating();
    let first = null;
    for (let i = 0; i < 8; i++) {
      const hit = solids.touch(this.x, this.y, this.z, SIZE, near);
      if (!hit) break;
      first ??= hit;
      this.x += hit.nx * (hit.depth + 0.01);
      this.y += hit.ny * (hit.depth + 0.01);
      this.z += hit.nz * (hit.depth + 0.01);
    }
    // Wedged between two things: the way up is always free in the end.
    for (let hit, i = 0; i < 60 && (hit = solids.touch(this.x, this.y, this.z, SIZE, near)); i++) this.y = max(this.y + 1, hit.solid.y1 + SIZE + 0.01);
    if (!first) return;

    const { nx, ny, nz, solid } = first;
    if (solid.name === 'balloon') this.find('balloon');
    if (ny > 0.75) this.push.y = max(this.push.y, 16);
    else if (ny < -0.75) { this.push.y = min(this.push.y, -14); this.climb = min(this.climb, -0.1); }
    else {
      const d = hypot(nx, nz);
      const n = { x: nx / d, z: nz / d };
      const into = dir.x * n.x + dir.z * n.z; // -1 is straight into the wall
      const side = { x: dir.x - n.x * into, z: dir.z - n.z * into };
      const slide = hypot(side.x, side.z);
      if (slide > 0.3) { side.x /= slide; side.z /= slide; } else Object.assign(side, this.freeSide(n));
      // Along the wall and a little away from it.
      if (!this.bump || this.bump.t > 0.3) this.bump = { t: 0, heading: atan2(side.x + n.x * 0.45, -(side.z + n.z * 0.45)) };
      const force = 14 + 22 * clamp(-into, 0, 1);
      this.push = { x: n.x * force, y: max(this.push.y, 7), z: n.z * force };
    }
    if (this.time - this.lastBump > 0.35) this.emit('bump', { x: this.x - nx * SIZE, y: this.y - ny * SIZE, z: this.z - nz * SIZE, what: solid.name });
    this.lastBump = this.time;
  }

  // Straight into a wall: go to the side the hand leans to, or the one with more room.
  freeSide(n) {
    const sides = [{ x: -n.z, z: n.x }, { x: n.z, z: -n.x }];
    const room = sides.map((s) => {
      for (let d = 10; d <= 90; d += 10) if (this.city.solids.touch(this.x + s.x * d + n.x * 6, this.y, this.z + s.z * d + n.z * 6, SIZE)) return d;
      return 100;
    });
    if (room[0] !== room[1]) return sides[room[0] > room[1] ? 0 : 1];
    const right = { x: cos(this.heading), z: sin(this.heading) };
    return sides.find((s) => (s.x * right.x + s.z * right.z) * (this.bank || 1) >= 0) ?? sides[0];
  }

  find(id) {
    if (this.found.has(id)) return;
    this.found.add(id);
    this.emit('find', FINDS.find((f) => f.id === id));
  }

  // Counts seconds spent doing something, and finds it when that's long enough.
  during(id, on, dt, seconds) {
    const t = this.timers[id] = on ? (this.timers[id] ?? 0) + dt : max(0, (this.timers[id] ?? 0) - dt);
    if (t >= seconds) this.find(id);
  }

  // Once around a place, in either direction.
  circle(id, spot, reach) {
    const dx = this.x - spot.x, dz = this.z - spot.z;
    if (hypot(dx, dz) > reach) { delete this.circles[id]; return; }
    const angle = atan2(dz, dx);
    const c = this.circles[id] ??= { angle, sum: 0 };
    c.sum += wrap(angle - c.angle);
    c.angle = angle;
    if (abs(c.sum) > 5.6) this.find(id);
  }

  // Rings and finds. `from` is where the plane was before this update.
  look(dt, from) {
    const { city, x, y, z, time } = this;
    const close = (p, reach) => hypot(p.x - x, p.y - y, p.z - z) < reach;

    city.rings.forEach((ring, i) => {
      if (this.rings.has(i) || !close(ring, RING)) return;
      this.rings.add(i);
      this.emit('ring', { ring, count: this.rings.size });
    });

    for (const bridge of BRIDGES) {
      if ((from.z - bridge.z) * (z - bridge.z) > 0 || from.z === z || abs(x) > 62 || y > bridge.top) continue;
      this.under.add(bridge.z);
      this.emit('under', { name: bridge.name });
      this.find('bridge');
      if (this.under.size === BRIDGES.length) this.find('bridges');
    }
    const { arch, bowl, wheel } = city;
    if ((from.z - arch.z) * (z - arch.z) <= 0 && from.z !== z && abs(x - arch.x) < arch.hole && y < arch.tall) this.find('arch');
    if (hypot((x - bowl.x) / (bowl.w - 24), (z - bowl.z) / (bowl.d - 24)) < 1 && y < bowl.high + 4) this.find('stadium');
    if (close(wheel, wheel.r + 30)) this.find('wheel');
    if (y > 345) this.find('clouds');
    this.circle('clock', city.clock, 130);
    this.circle('lighthouse', city.lighthouse, 150);
    this.during('river', fromRiver(x, z) < 0 && abs(z) < 1000 && y < WATER + 13, dt, 2.5);
    this.during('birds', city.birds.some((f) => close(flockAt(f, time), 50)), dt, 1.2);
    if (close(airshipAt(time), 75)) this.find('airship');
    const whale = whaleAt(city.whale, time);
    if (whale.up > 0.2 && hypot(whale.x - x, whale.z - z) < 170 && y < 130) this.find('whale');

    const place = y < 190 ? placeAt(x, z) : null;
    if (place === this.place) this.placeFor = 0;
    else if ((this.placeFor += dt) > 0.6) { this.place = place; this.placeFor = 0; if (place) this.emit('place', { name: place }); }
  }

  // What the plane's shadow falls on.
  below() { return max(ground(this.x, this.z), WATER, this.city.solids.topUnder(this.x, this.y, this.z) ?? -99); }
}
