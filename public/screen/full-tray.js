// Full Tray: the rules and the physics, with no drawing. Distances are in meters.
// On the tray x is to the right and y away from the player, from the tray's middle.
import { rotate, Smoother } from '../shared/motion.js';
import { layWalk, THINGS } from './full-tray-levels.js';

export const TRAY = 0.28;      // radius
export const STRIKES = 3;      // this many broken things end the round
const GRAVITY = 9.8;

const DEG = Math.PI / 180;
const FLAT = 30;               // degrees from level that still counts as holding it flat
const STEADY = 0.35;           // seconds over which "holding still" is judged
const MAX_TILT = 40;
const CHECK = 0.7;             // seconds to hold it flat
const COUNT = 3;

const STEP = 1 / 240;
const TEETER = 1.9;            // how fast something goes over the edge, per m/s² too much
const RECOVER = 1.8;           // and how fast it gets back on its foot
const HIT_EDGE = 1.4;          // how far over the edge it goes per m/s it arrives with
const SOFT_HIT = 0.14;         // slower than this doesn't count
const FALL = 0.5;              // seconds from the tray to the floor
export const WARN = 1.4;            // seconds that trouble is announced ahead
export const LANDING = 0.7;         // seconds to put something on the tray
const SERVING = 0.32;          // seconds to put each thing on the table
const HARD_CLINK = 0.2;        // m/s from which a clink costs some of the tip
const CLINK_COST = 0.02;       // part of the tip
const BREAK_COST = 0.25;

const BUMP = 0.5;              // m/s the waiter is pushed sideways
const BUMP_TIME = 0.09;
const SIDESTEP = { far: 0.23, time: 1.7 };
const STOP = { brake: 2, speed: 0.35, wait: 0.5 };

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const length = ([x, y, z]) => Math.hypot(x, y, z);

// The shortest turn, as a quaternion, that brings one direction to another.
function between(a, b) {
  const q = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + a[0] * b[0] + a[1] * b[1] + a[2] * b[2]];
  const size = Math.hypot(...q);
  return size < 1e-6 ? [1, 0, 0, 0] : q.map((n) => n / size);
}
const UP = [0, 0, 1];

// How far the phone is tipped, compared with how it was held when the round began.
// Only gravity counts, so it can't drift and it doesn't matter where the phone points.
export class Tilt {
  constructor() {
    this.smoothX = new Smoother(2.2, 10);
    this.smoothY = new Smoother(2.2, 10);
    this.reset();
  }

  reset() {
    this.up = UP;       // which way is up, seen from the phone
    this.zero = UP;     // the same when the tray is level
    this.slow = null;   // a slow average, to see whether it is held still
    this.x = this.y = 0; // how steep it goes down to the right and away: 1 is straight down
    this.last = null;
    this.smoothX.reset();
    this.smoothY.reset();
  }

  read([x, y, z, w], ms) {
    const dt = this.last === null ? 1 / 60 : clamp((ms - this.last) / 1000, 0.001, 0.1);
    this.last = ms;
    this.up = rotate([-x, -y, -z, w], UP);
    this.slow ??= this.up;
    this.slow = this.slow.map((n, i) => n + (this.up[i] - n) * (1 - Math.exp(-dt / STEADY)));
    const up = rotate(between(this.zero, UP), this.up);
    const most = Math.sin(MAX_TILT * DEG);
    const sideways = Math.hypot(up[0], up[1]);
    const part = up[2] < 0 ? most / Math.max(sideways, 0.01) : Math.min(1, most / Math.max(sideways, 0.01));
    this.x = this.smoothX.next(-up[0] * part, dt);
    this.y = this.smoothY.next(-up[1] * part, dt);
  }

  get flat() { return this.up[2] > Math.cos(FLAT * DEG); }
  get still() { return !!this.slow && Math.hypot(...this.up.map((n, i) => n - this.slow[i])) < 0.12; }

  // Takes the way it is held as level, all at once or a little at a time.
  level(part = 1) {
    const mixed = this.zero.map((n, i) => n + (this.slow ?? this.up)[i] * part - n * part);
    this.zero = mixed.map((n) => n / length(mixed));
  }

  // For drawing: x to the right, y up, z toward the player.
  quaternion() {
    const { x, y } = this;
    const [qx, qy, qz, qw] = between([-x, -y, Math.sqrt(Math.max(0.1, 1 - x * x - y * y))], UP);
    return [qx, qz, -qy, qw];
  }
}

export class FullTray {
  constructor(random = Math.random) {
    this.random = random;
    this.tilt = new Tilt();
    this.events = [];
    this.quit();
  }

  quit() {
    this.state = 'idle'; // -> check -> count -> walk -> serve -> won, or lost on the way
    this.level = null;
    this.things = [];
    this.troubles = [];
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  takeEvents() { return this.events.splice(0); }

  play(level) {
    this.prepare(level);
    this.begin();
  }

  // Puts everything in place, without starting.
  prepare(level) {
    this.state = 'idle';
    this.level = level;
    this.walk = layWalk(level.walk);
    this.things = [];
    for (const [kind, x, y] of level.things) this.add(kind, x, y);
    this.troubles = level.events.map(([at, what]) => ({
      at: at + (this.random() - 0.5) * 1.2,
      what: THINGS[what] ? 'add' : what,
      kind: THINGS[what] ? what : null,
      side: this.random() < 0.5 ? -1 : 1, // where it comes from: -1 is the left
      state: 'ahead',
    }));
    this.went = 0;       // meters
    this.speed = 0;
    this.aside = 0;      // meters the waiter is off his walk, to the right
    this.push = [0, 0];  // how the tray's own movement pulls at what's on it, in m/s²
    this.pulls = [];     // bumps and side steps going on now
    this.stopped = null;
    this.rolled = 0;     // counts up with time, for the waiter's swaying walk
    this.broken = 0;
    this.tip = level.tip;
    this.bill = 0;
  }

  // Asks for a level phone first, also when the phone was away for a while.
  begin() {
    this.state = 'check';
    this.held = 0;
    for (const thing of this.things) thing.vx = thing.vy = 0;
  }

  pause() { if (this.state === 'count' || this.state === 'walk') this.begin(); }

  get playing() { return ['check', 'count', 'walk', 'serve'].includes(this.state); }
  get onTray() { return this.things.filter((t) => t.state === 'on'); }
  get progress() { return clamp(this.went / this.walk.length, 0, 1); }
  get total() { return this.level.things.length + this.level.events.filter(([, what]) => THINGS[what]).length; }
  get score() { return Math.round((this.bill + this.tip) * 100) / 100; }

  add(kind, x, y, state = 'on') {
    const thing = { kind, ...THINGS[kind], x, y, vx: 0, vy: 0, state, time: 0, over: 0, dx: 0, dy: 0, shake: 0 };
    this.things.push(thing);
    return thing;
  }

  motion(q, ms) { this.tilt.read(q, ms); }

  update(dt) {
    if (this.state === 'check') this.check(dt);
    else if (this.state === 'count') this.count(dt);
    else if (this.state === 'walk') {
      this.spare = (this.spare ?? 0) + dt;
      while (this.spare >= STEP && this.state === 'walk') { this.spare -= STEP; this.step(STEP); }
    } else if (this.state === 'serve') this.serve(dt);
    if (this.state !== 'walk') this.dropping(dt);
  }

  check(dt) {
    const { tilt } = this;
    this.held = tilt.flat && tilt.still && tilt.last !== null ? this.held + dt : 0;
    if (tilt.flat) tilt.level(1 - Math.exp(-dt * 6));
    if (this.held < CHECK) return;
    tilt.level();
    this.state = 'count';
    this.left = COUNT;
    this.emit('tick', { left: COUNT });
  }

  count(dt) {
    if (!this.tilt.flat) { this.begin(); return; }
    this.tilt.level(1 - Math.exp(-dt * 2)); // a hand that still sinks a little is fine
    const before = Math.ceil(this.left);
    this.left -= dt;
    if (this.left <= 0) { this.state = 'walk'; this.emit('go'); return; }
    if (Math.ceil(this.left) < before) this.emit('tick', { left: Math.ceil(this.left) });
  }

  // --- The walk ---------------------------------------------------------------

  step(dt) {
    this.rolled += dt;
    this.meetTrouble();
    const before = this.speed;
    this.speed = this.pace(dt);
    this.went += this.speed * dt;
    const { bend } = this.walk.at(this.went);

    // What the tray does, the things on it feel the other way around.
    let right = this.speed * this.speed * bend + Math.sin(this.rolled * 5.6) * 0.16 * this.speed;
    this.aside *= 1 - dt * 2;
    this.pulls = this.pulls.filter((pull) => {
      pull.time += dt;
      const { time, side } = pull;
      if (pull.what === 'bump') {
        if (time < BUMP_TIME) right -= side * BUMP / BUMP_TIME;
        const speed = BUMP * Math.min(1, time / BUMP_TIME) * Math.exp(-time / 0.35);
        this.aside -= side * speed * dt;
        return time < 1.5;
      }
      const turn = 2 * Math.PI / SIDESTEP.time;
      right -= side * SIDESTEP.far * turn * turn / 2 * Math.cos(turn * time);
      this.aside -= side * SIDESTEP.far * turn / 2 * Math.sin(turn * time) * dt;
      return time < SIDESTEP.time;
    });
    this.push = [-right, -(this.speed - before) / dt];

    for (const thing of this.things) {
      if (thing.state === 'landing') this.land(thing, dt);
      if (thing.state === 'on') this.slide(thing, dt);
    }
    this.dropping(dt);
    this.knock();
    if (this.state === 'walk' && this.went >= this.walk.length - 0.02) this.arrive();
  }

  pace(dt) {
    const left = this.walk.length - this.went;
    const most = Math.min(this.level.pace, Math.sqrt(2 * 0.9 * left) + 0.02);
    if (this.stopped) {
      if (this.speed > STOP.speed) return this.speed - STOP.brake * dt;
      this.stopped.wait -= dt;
      if (this.stopped.wait > 0) return this.speed;
      this.stopped = null;
    }
    return Math.min(most, this.speed + 1.1 * dt);
  }

  // Which way things will want to slide in a moment, as [right, away] in m/s².
  pullAhead() {
    const { bend } = this.walk.at(this.went + this.speed * 0.55);
    let right = -bend * this.speed * this.speed;
    let away = 0;
    for (const { state, what, side, at } of this.troubles) {
      if (state !== 'near' || at - this.went > this.speed * 1.1) continue;
      if (what === 'bump' || what === 'child') right += side * 2.5;
      if (what === 'dog') away += 2.5;
    }
    return [right, away];
  }

  meetTrouble() {
    for (const trouble of this.troubles) {
      const ahead = trouble.at - this.went;
      if (trouble.state === 'ahead' && ahead < this.level.pace * WARN) {
        trouble.state = 'near';
        this.emit('warn', { trouble });
      }
      if (trouble.state !== 'near' || ahead > 0) continue;
      trouble.state = 'met';
      if (trouble.what === 'dog') this.stopped = { wait: STOP.wait };
      else if (trouble.what === 'add') this.receive(trouble.kind);
      else this.pulls.push({ what: trouble.what, side: trouble.side, time: 0 });
      this.emit(trouble.what, { trouble });
    }
  }

  // Finds the emptiest spot for one more thing.
  receive(kind) {
    const { r } = THINGS[kind];
    let best = null;
    for (let i = 0; i < 80; i++) {
      const away = Math.sqrt(this.random()) * (TRAY - r - 0.05);
      const turn = this.random() * 2 * Math.PI;
      const x = Math.cos(turn) * away;
      const y = Math.sin(turn) * away;
      const room = Math.min(0.06, ...this.onTray.map((t) => Math.hypot(t.x - x, t.y - y) - t.r - r)) - away * 0.1;
      if (!best || room > best.room) best = { x, y, room };
    }
    this.add(kind, best.x, best.y, 'landing');
  }

  land(thing, dt) {
    thing.time += dt;
    if (thing.time < LANDING) return;
    thing.state = 'on';
    thing.shake = 0.5;
    this.emit('land', { thing });
  }

  slide(thing, dt) {
    const { level, tilt } = this;
    const ax = GRAVITY * tilt.x + this.push[0];
    const ay = GRAVITY * tilt.y + this.push[1];
    const speed = Math.hypot(thing.vx, thing.vy);
    const hold = GRAVITY * thing.grip * level.grip;
    thing.shake = Math.max(0, thing.shake - dt * 1.5);

    if (thing.rolls) {
      const slow = 1 - 0.25 * dt;
      thing.vx = (thing.vx + ax * 5 / 7 * dt) * slow;
      thing.vy = (thing.vy + ay * 5 / 7 * dt) * slow;
    } else if (speed < 0.004 && Math.hypot(ax, ay) < hold) {
      thing.vx = thing.vy = 0;
    } else {
      // Once it slides, it holds on less than it did standing still.
      const drag = hold * 0.72 * dt;
      let vx = thing.vx + ax * dt;
      let vy = thing.vy + ay * dt;
      const now = Math.hypot(vx, vy);
      const keep = now > drag ? (now - drag) / now : 0;
      thing.vx = vx * keep;
      thing.vy = vy * keep;
    }
    thing.x += thing.vx * dt;
    thing.y += thing.vy * dt;

    // The edge of the tray holds things back, up to a point.
    let tipping = 0;
    let dx = ax;
    let dy = ay;
    const far = Math.hypot(thing.x, thing.y);
    const most = TRAY - thing.r;
    thing.atEdge = far > most - 0.004;
    if (thing.atEdge) {
      dx = thing.x / far;
      dy = thing.y / far;
      tipping = ax * dx + ay * dy - level.lip;
      const out = thing.vx * dx + thing.vy * dy;
      if (out > 0 && far > most) {
        if (out > SOFT_HIT) {
          thing.over += (out - SOFT_HIT) * HIT_EDGE;
          thing.shake = Math.min(1, thing.shake + out);
          this.emit('clink', { thing, speed: out, edge: true });
        }
        thing.vx -= dx * out * 1.15;
        thing.vy -= dy * out * 1.15;
      }
      if (far > most) { thing.x = dx * most; thing.y = dy * most; }
    }
    // Tall things also fall over anywhere on the tray.
    if (thing.tall) {
      const pull = Math.hypot(ax, ay);
      const stands = GRAVITY * thing.r / (thing.h * 0.48);
      if (pull - stands > tipping) { tipping = pull - stands; dx = ax; dy = ay; }
    }
    const before = thing.over;
    thing.over = Math.max(0, thing.over + (tipping > 0 ? tipping * TEETER : -RECOVER) * dt);
    if (thing.over > 0) {
      const size = Math.hypot(dx, dy) || 1;
      thing.dx = dx / size;
      thing.dy = dy / size;
    }
    if (before < 0.3 && thing.over >= 0.3) this.emit('teeter', { thing });
    if (thing.over >= 1) { thing.state = 'falling'; thing.time = 0; this.emit('fall', { thing }); }
  }

  // Keeps things from standing inside each other.
  knock() {
    const on = this.onTray;
    for (let i = 0; i < on.length; i++) {
      for (let k = i + 1; k < on.length; k++) {
        const a = on[i];
        const b = on[k];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const apart = Math.hypot(dx, dy) || 0.001;
        const inside = a.r + b.r - apart;
        if (inside <= 0) continue;
        const nx = dx / apart;
        const ny = dy / apart;
        const all = a.mass + b.mass;
        const ease = Math.min(inside, 0.002); // new things make room gently
        a.x -= nx * ease * b.mass / all;
        a.y -= ny * ease * b.mass / all;
        b.x += nx * ease * a.mass / all;
        b.y += ny * ease * a.mass / all;
        const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (closing <= 0) continue;
        const kick = closing * 1.25 / all;
        a.vx -= nx * kick * b.mass;
        a.vy -= ny * kick * b.mass;
        b.vx += nx * kick * a.mass;
        b.vy += ny * kick * a.mass;
        if (closing < 0.05) continue;
        a.shake = Math.min(1, a.shake + closing);
        b.shake = Math.min(1, b.shake + closing);
        if (closing > HARD_CLINK) this.lose(CLINK_COST);
        this.emit('clink', { thing: a, other: b, speed: closing });
      }
    }
  }

  lose(part) { this.tip = Math.max(0, this.tip - this.level.tip * part); }

  dropping(dt) {
    for (const thing of this.things) {
      if (thing.state !== 'falling') continue;
      thing.time += dt;
      if (thing.time < FALL) continue;
      thing.state = 'broken';
      this.broken++;
      this.lose(BREAK_COST);
      this.emit('smash', { thing, broken: this.broken });
      if (this.broken >= STRIKES && this.state !== 'lost') { this.state = 'lost'; this.emit('lost'); }
    }
  }

  // --- At the table -------------------------------------------------------------

  arrive() {
    this.state = 'serve';
    this.speed = 0;
    this.push = [0, 0];
    this.left = 0.9;
    for (const thing of this.things) if (thing.state === 'landing') thing.state = 'on';
    this.emit('arrive');
  }

  serve(dt) {
    if (this.things.some((t) => t.state === 'falling')) return;
    this.left -= dt;
    if (this.left > 0) return;
    const [thing] = this.onTray;
    if (thing) {
      thing.state = 'served';
      thing.spot = this.things.filter((t) => t.state === 'served').length - 1;
      this.bill += thing.price;
      this.left = this.onTray.length ? SERVING : 1.3;
      this.emit('served', { thing });
      return;
    }
    this.state = 'won';
    this.emit('won', { score: this.score, stars: this.stars, perfect: !this.broken });
  }

  get stars() { return this.broken === 0 ? 3 : this.broken === 1 ? 2 : 1; }
}

// The best score of each level. Also works, until the page closes, if the browser
// keeps nothing. `storage` is a function because only looking at it can fail.
export class BestScores {
  constructor(storage, key = 'full-tray') {
    Object.assign(this, { storage, key, scores: {} });
    try {
      const saved = JSON.parse(storage().getItem(key));
      if (saved && typeof saved === 'object') this.scores = saved;
    } catch { /* start empty */ }
  }

  get(id) {
    const best = this.scores[id];
    return best && Number.isFinite(best.score) ? best : null;
  }

  // Returns whether the score is better than before. The most stars ever earned are kept.
  add(id, score, stars) {
    const before = this.get(id);
    const better = !before || score > before.score;
    if (!better && stars <= before.stars) return false;
    this.scores[id] = { score: better ? score : before.score, stars: Math.max(stars, before?.stars ?? 0) };
    try { this.storage().setItem(this.key, JSON.stringify(this.scores)); } catch { /* only for now */ }
    return better;
  }
}
