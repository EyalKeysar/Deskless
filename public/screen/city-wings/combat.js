// The guns, the bullets, the damage, the computer pilot and the targets, with
// no drawing. Used by the dogfight, the duel with a second phone, and target
// practice. Distances are metres, like in flight.js.
import { EDGE, clamp, floorAt } from './city.js';
import { CLIMB, DEAD, FULL_BANK, FULL_CLIMB, Flight, TURN } from './flight.js';

const DEG = Math.PI / 180;
const { abs, acos, atan2, cos, hypot, max, min, sign, sin } = Math;
const wrap = (a) => atan2(sin(a), cos(a));

// Where the two gun muzzles are on the plane: right, up, and forward is -z, like the plane model.
export const GUNS = [[-2.53, -1.06, -1.65], [2.53, -1.06, -1.65]];
export const RATE = 11;        // shots per second, the two guns taking turns
export const SPEED = 330;      // a bullet's speed, on top of the plane's
export const LIFE = 1.25;      // seconds before a bullet is gone
export const DAMAGE = 4;
export const REACH = 6.2;      // how close to a plane's middle a bullet hits it
export const ASSIST = 5 * DEG; // a bullet this close to an enemy's path bends to meet it
export const DOWN_TIME = 3.2;  // seconds from being shot down to flying again
export const SAFE_TIME = 2.5;  // seconds after that when bullets do nothing
export const TARGET_REACH = 8.5;

// Which way the plane points, as a unit vector.
export function forward(f) {
  return [cos(f.climb) * sin(f.heading), sin(f.climb), -cos(f.climb) * cos(f.heading)];
}

// The angle of the barrel roll the plane is in, as the drawing turns it.
export const rollAngle = (f) => (f.roll ? f.roll.way * (f.roll.t * f.roll.t * (3 - 2 * f.roll.t)) * Math.PI * 2 : 0);

// A point on the plane, in the world. The plane is turned as plane.js turns it.
export function onPlane(f, [x, y, z]) {
  const r = (-f.bank * DEG) - rollAngle(f);
  [x, y] = [x * cos(r) - y * sin(r), x * sin(r) + y * cos(r)];
  [y, z] = [y * cos(f.climb) - z * sin(f.climb), y * sin(f.climb) + z * cos(f.climb)];
  const b = -f.heading;
  [x, z] = [x * cos(b) + z * sin(b), -x * sin(b) + z * cos(b)];
  return [f.x + x, f.y + y, f.z + z];
}

// The steering a hand would give, to turn at `rate` (radians per second) and climb at `angle`.
// It undoes steer() in flight.js.
const unsteer = (part, full) => sign(part) * (DEAD + min(1, abs(part)) ** (1 / 1.35) * (full - DEAD));
export const handFor = (rate, angle) => ({ bank: unsteer(rate / TURN, FULL_BANK), climb: unsteer(angle / CLIMB, FULL_CLIMB) });

// --- A plane with guns ---------------------------------------------------------

export class Fighter {
  constructor(city, { name, side }) {
    this.flight = new Flight(city);
    Object.assign(this, { name, side, health: 100, alive: true, downFor: 0, safe: 0, kills: 0, deaths: 0, shots: 0, hits: 0, firing: false, wait: 0, gun: 0, hurt: 0, spin: 1 });
  }

  // Back in the air at `spot`, whole again.
  spawn(spot, safe = SAFE_TIME) {
    this.flight.begin(spot);
    Object.assign(this, { health: 100, alive: true, downFor: 0, safe, wait: 0, hurt: 0 });
  }

  get dodging() { return !!this.flight.roll; }
  get open() { return this.alive && this.safe <= 0 && !this.dodging; } // bullets can hit it
}

// --- Bullets -----------------------------------------------------------------

export class Gunnery {
  constructor(city) {
    this.city = city;
    this.bullets = [];
    this.events = [];
  }

  emit(type, data) { this.events.push({ type, ...data }); }
  takeEvents() { return this.events.splice(0); }

  // `fighters` shoot at each other; `targets` are { x, y, z, alive } things that can be shot too.
  update(dt, fighters, targets = []) {
    for (const f of fighters) {
      f.wait = max(0, f.wait - dt);
      while (f.alive && f.firing && f.wait <= 0) { this.fire(f, fighters, targets); f.wait += 1 / RATE; }
      if (!f.firing && f.wait <= 0) f.wait = 0;
    }
    const keep = [];
    for (const b of this.bullets) {
      const from = [b.x, b.y, b.z];
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.t += dt;
      if (this.strike(b, from, fighters, targets)) continue;
      if (b.t < LIFE) keep.push(b);
    }
    this.bullets = keep;
  }

  fire(f, fighters, targets) {
    const muzzle = onPlane(f.flight, GUNS[f.gun]);
    f.gun = 1 - f.gun;
    f.shots++;
    let dir = forward(f.flight);
    const goal = this.lead(f, muzzle, dir, fighters, targets);
    if (goal) dir = goal;
    const v = f.flight.speed;
    const fwd = forward(f.flight);
    this.bullets.push({ x: muzzle[0], y: muzzle[1], z: muzzle[2], vx: dir[0] * SPEED + fwd[0] * v, vy: dir[1] * SPEED + fwd[1] * v, vz: dir[2] * SPEED + fwd[2] * v, t: 0, owner: f });
    this.emit('shot', { by: f, x: muzzle[0], y: muzzle[1], z: muzzle[2] });
  }

  // Phones are not precise, so a shot that is nearly right is made right:
  // toward where the enemy will be when the bullet gets there.
  lead(f, muzzle, dir, fighters, targets) {
    let best = null, bestAngle = ASSIST;
    const speed = SPEED + f.flight.speed;
    const aimAt = (x, y, z, vx, vy, vz) => {
      const d = hypot(x - muzzle[0], y - muzzle[1], z - muzzle[2]);
      if (d > speed * LIFE) return;
      const t = d / speed;
      const p = [x + vx * t - muzzle[0], y + vy * t - muzzle[1], z + vz * t - muzzle[2]];
      const n = hypot(...p);
      const u = p.map((c) => c / n);
      const angle = acos(clamp(u[0] * dir[0] + u[1] * dir[1] + u[2] * dir[2], -1, 1));
      if (angle < bestAngle) { bestAngle = angle; best = u; }
    };
    for (const e of fighters) {
      if (e === f || !e.alive) continue;
      const v = forward(e.flight).map((c) => c * e.flight.speed);
      aimAt(e.flight.x, e.flight.y, e.flight.z, ...v);
    }
    for (const t of targets) if (t.alive) aimAt(t.x, t.y, t.z, 0, 0, 0);
    return best;
  }

  // Whether the bullet hit something on its way from `from` to where it is now.
  strike(b, from, fighters, targets) {
    const close = (x, y, z, reach) => {
      const d = [b.x - from[0], b.y - from[1], b.z - from[2]];
      const len = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1;
      const s = clamp(((x - from[0]) * d[0] + (y - from[1]) * d[1] + (z - from[2]) * d[2]) / len, 0, 1);
      return hypot(from[0] + d[0] * s - x, from[1] + d[1] * s - y, from[2] + d[2] * s - z) < reach;
    };
    for (const e of fighters) {
      if (e === b.owner || !e.alive) continue;
      if (!close(e.flight.x, e.flight.y, e.flight.z, REACH)) continue;
      if (!e.open) { if (e.dodging) this.emit('dodge', { by: b.owner, to: e }); continue; } // a roll or a fresh start: it flies on through
      b.owner.hits++;
      e.health = max(0, e.health - DAMAGE);
      e.hurt = 1;
      this.emit('hit', { by: b.owner, to: e, x: b.x, y: b.y, z: b.z });
      if (e.health <= 0) this.down(e, b.owner);
      return true;
    }
    for (const t of targets) {
      if (!t.alive || !close(t.x, t.y, t.z, TARGET_REACH)) continue;
      t.alive = false;
      b.owner.hits++;
      this.emit('target', { by: b.owner, target: t, x: t.x, y: t.y, z: t.z });
      return true;
    }
    if (b.y < floorAt(b.x, b.z) || this.city.solids.touch(b.x, b.y, b.z, 0.4)) {
      this.emit('spark', { x: b.x, y: max(b.y, floorAt(b.x, b.z)), z: b.z });
      return true;
    }
    return false;
  }

  down(e, by) {
    e.alive = false;
    e.downFor = 0;
    e.deaths++;
    e.spin = Math.random() < 0.5 ? -1 : 1;
    e.firing = false;
    if (by && by !== e) by.kills++;
    this.emit('down', { by, to: e, x: e.flight.x, y: e.flight.y, z: e.flight.z });
  }
}

// --- Where planes start --------------------------------------------------------

const SPOTS = [
  { x: 0, y: 150, z: 700, heading: 0 },
  { x: 0, y: 150, z: -700, heading: Math.PI },
  { x: 700, y: 150, z: 0, heading: -Math.PI / 2 },
  { x: -700, y: 150, z: 0, heading: Math.PI / 2 },
];
// Two planes face each other a few seconds apart.
// They pass each other well apart, then turn to fight.
export const FACE_OFF = [{ x: 110, y: 150, z: 380, heading: 0 }, { x: -110, y: 150, z: -380, heading: Math.PI }];

// The start that is farthest from everyone else in the air.
export function spawnSpot(others) {
  const live = others.filter((o) => o.alive).map((o) => o.flight);
  if (!live.length) return SPOTS[Math.floor(Math.random() * SPOTS.length)];
  const room = (s) => min(...live.map((f) => hypot(f.x - s.x, f.z - s.z)));
  return SPOTS.reduce((a, b) => (room(b) > room(a) ? b : a));
}

// --- The computer pilot --------------------------------------------------------

export const LEVELS = {
  easy: { name: 'Easy', turn: 0.55, cone: 3 * DEG, react: 0.8, aim: 0.6, dodge: 0, headOn: false },
  normal: { name: 'Normal', turn: 0.8, cone: 5 * DEG, react: 0.45, aim: 0.85, dodge: 0.35, headOn: false },
  ace: { name: 'Ace', turn: 1, cone: 7 * DEG, react: 0.2, aim: 1, dodge: 0.8, headOn: true },
};

// Flies a Fighter: chases the enemy, keeps off the ground and the buildings,
// shoots when it can, and rolls out of the way when it is being shot at.
export class Pilot {
  constructor(level = 'normal', random = Math.random) {
    this.level = LEVELS[level] ?? LEVELS.normal;
    this.random = random;
    this.seen = 0;    // seconds the enemy has been in its sights
    this.wobble = 0;
    this.think = 0;
    this.hand = { bank: 0, climb: 0 };
    this.away = null; // a spot to fly to when there is nobody to chase
  }

  // Sets `me.firing` and returns the hand for me.flight.update().
  fly(me, enemy, city, dt) {
    const f = me.flight;
    const L = this.level;
    this.think -= dt;
    this.wobble += dt;
    let turn = 0, climb = 0;
    me.firing = false;

    // Where to go: behind the enemy, or toward the middle of the city.
    let goal;
    if (enemy?.alive) {
      const e = enemy.flight;
      const d = hypot(e.x - f.x, e.y - f.y, e.z - f.z);
      const t = min(2, d / (SPEED + f.speed)) * L.aim;
      const ev = forward(e).map((c) => c * e.speed);
      goal = { x: e.x + ev[0] * t, y: e.y + ev[1] * t, z: e.z + ev[2] * t, d };
    } else {
      if (!this.away || hypot(this.away.x - f.x, this.away.z - f.z) < 120) this.away = { x: (this.random() - 0.5) * 1400, y: 120 + this.random() * 120, z: (this.random() - 0.5) * 1400 };
      goal = { ...this.away, d: 999 };
    }
    const dx = goal.x - f.x, dy = goal.y - f.y, dz = goal.z - f.z;
    const flat = hypot(dx, dz) || 1;
    const off = wrap(atan2(dx, -dz) - f.heading);
    // A slow pilot doesn't turn as hard, and wavers a little.
    turn = clamp(off * 2.4, -TURN, TURN) * L.turn + sin(this.wobble * 1.3) * 0.08 * (1 - L.aim);
    climb = clamp(atan2(dy, flat) * 1.2, -0.6, 0.7);

    // Shoot when the enemy is in front, near enough, for long enough.
    const dir = forward(f);
    const to = [dx / (hypot(dx, dy, dz) || 1), dy / (hypot(dx, dy, dz) || 1), dz / (hypot(dx, dy, dz) || 1)];
    const angle = acos(clamp(dir[0] * to[0] + dir[1] * to[1] + dir[2] * to[2], -1, 1));
    // Only an ace shoots at a plane that is coming straight at it.
    const them = enemy ? forward(enemy.flight) : dir;
    const headOn = dir[0] * them[0] + dir[1] * them[1] + dir[2] * them[2] < -0.5;
    if (enemy?.alive && enemy.safe <= 0 && angle < L.cone && goal.d < 400 && (L.headOn || !headOn)) this.seen += dt; else this.seen = max(0, this.seen - dt * 2);
    if (this.seen > L.react) me.firing = true;

    // Being shot at from behind: a barrel roll, now and then.
    if (enemy?.alive && enemy.firing && !f.roll && me.hurt > 0.5 && this.think <= 0) {
      this.think = 1.5;
      if (this.random() < L.dodge) f.barrelRoll(this.random() < 0.5 ? -1 : 1);
    }

    // Keep away from the ground, the buildings and the edge of the sea.
    const look = [40, 80, 130].map((ahead) => ({ x: f.x + sin(f.heading) * ahead, z: f.z - cos(f.heading) * ahead, ahead }));
    const low = max(...look.map((p) => floorAt(p.x, p.z)), floorAt(f.x, f.z));
    if (f.y - low < 45) climb = max(climb, 0.65);
    else if (f.y - low < 80) climb = max(climb, 0.2);
    if (look.some((p) => city.solids.touch(p.x, f.y, p.z, 9))) climb = max(climb, 0.7);
    if (f.y > 400) climb = min(climb, -0.2);
    if (hypot(f.x, f.z) > EDGE - 200) turn = clamp(wrap(atan2(-f.x, f.z) - f.heading) * 2, -TURN, TURN);

    const want = handFor(turn, climb);
    this.hand.bank += (want.bank - this.hand.bank) * min(1, dt * 6);
    this.hand.climb += (want.climb - this.hand.climb) * min(1, dt * 6);
    return this.hand;
  }
}

// --- Target practice -------------------------------------------------------------

// Drones that hover over the city, one near each golden ring, waiting to be shot.
export function makeTargets(city) {
  return city.rings.map((ring, i) => ({ i, x: ring.x, y: ring.y + 24, z: ring.z, home: ring.y + 24, alive: true, phase: i * 1.7 }));
}
export function moveTargets(targets, time) {
  for (const t of targets) t.y = t.home + sin(time * 0.9 + t.phase) * 4;
}

// --- A dogfight or a duel ---------------------------------------------------------

// Two Fighters, the bullets between them, and the score. `goal` shoot-downs win.
export class Match {
  constructor(city, { goal = 5, names = ['You', 'Bot'], level = null, random = Math.random } = {}) {
    this.city = city;
    this.goal = goal;
    this.fighters = names.map((name, side) => new Fighter(city, { name, side }));
    this.gunnery = new Gunnery(city);
    this.pilot = level ? new Pilot(level, random) : null;
    this.time = 0;
    this.winner = null;
    this.events = [];
    this.fighters.forEach((f, i) => f.spawn(FACE_OFF[i], 0));
  }

  takeEvents() { return [...this.gunnery.takeEvents(), ...this.events.splice(0)]; }

  // `hands` are the steering of each side that a person flies; the computer flies the rest.
  // With `armed` false, nobody can shoot (before the start, and after the end).
  update(dt, hands, armed = true) {
    this.time += dt;
    const [a, b] = this.fighters;
    if (this.pilot) hands = [hands[0], this.pilot.fly(b, a, this.city, dt)];
    this.fighters.forEach((f, i) => {
      f.safe = max(0, f.safe - dt);
      f.hurt = max(0, f.hurt - dt * 1.6);
      if (!armed || this.winner) f.firing = false;
      if (f.alive) { f.flight.update(dt, hands[i] ?? { bank: 0, climb: 0 }); return; }
      // Shot down: it spins and falls, then comes back where nobody is.
      f.downFor += dt;
      f.flight.update(dt, { bank: 75 * f.spin, climb: -40 });
      if (f.downFor >= DOWN_TIME && !this.winner) {
        f.spawn(spawnSpot(this.fighters.filter((o) => o !== f)));
        this.events.push({ type: 'back', to: f });
      }
    });
    this.gunnery.update(dt, this.fighters);
    const best = this.fighters.find((f) => f.kills >= this.goal);
    if (best && !this.winner) { this.winner = best; this.events.push({ type: 'won', by: best }); }
  }

  // Flight events, like bumps, from both planes.
  takeFlightEvents() { return this.fighters.map((f) => f.flight.takeEvents()); }
}

