// How the unicycle rides, with no drawing: an arcade inverted pendulum.
//
// Like a real unicycle, the lean is the throttle. The phone says where the
// rider's body leans, and the wheel pedals by itself to stay under it: lean
// forward and it rolls forward to catch you, lean more and it goes faster, lean
// back and it brakes, stops, and backs up. Riding at a speed needs a lean that
// grows with it, speeding up needs a bit more, and a turn at speed needs a lean
// into it. How far the body is from the lean the ride needs is the error.
//
// The wheel catches almost any error, so the balancing is about its limits:
// lean further than it can follow (past top speed, or a sudden big lean it
// can't speed up for, or a yank back it can't brake for) and the error grows by
// itself into a fall. Small errors drift too, and sideways it's as tippy as ever.
//
// Leans are in degrees (+ forward, + right). Meters and seconds. A heading of 0
// is north (-z) and right is positive, as in City Wings.
//
// The model, forward and back, every tick:
//   body B       follows the phone's pitch (a critically damped spring)
//   lean L       = B + drift d
//   need N       = steady(v) + ACCEL_LEAN · a~      (a~ is the wheel's smoothed acceleration)
//   steady(v)    = SPEED_LEAN · v + STAND_LEAN · tanh(v / STAND_SPEED)
//                  (the tanh is a soft dead zone: near standing, a couple of
//                   degrees of lean only creeps, and level stops)
//   error E      = L − N
//   wheel a      = clamp(CATCH · E, what the wheel can do at this speed)
//                  (speeding up fades out toward V_MAX forward and V_BACK backward;
//                   braking is up to A_BRAKE)
//   drift        d' = GRAV · pull(E) − RELAX · d   (a fall feeds itself once the wheel can't keep up)
// So a steady lean L settles at the speed where steady(v) = L.
import { collide as collideCourse, throughGate } from './course.js';

const DEG = Math.PI / 180;
const { abs, atan, ceil, cos, exp, hypot, max, min, sign, sin } = Math;
const clamp = (n, lo, hi) => min(hi, max(lo, n));
const smoothstep = (a, b, n) => { const t = clamp((n - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// --- Forward and back ------------------------------------------------------------

export const BODY_RATE = 16;     // the body follows the phone this briskly (critically damped, per second)
export const V_MAX = 9;          // m/s, top speed forward: the wheel can't speed up past it
export const V_BACK = 3.5;       // m/s, top speed backward
export const SPEED_LEAN = 1.4;   // degrees of lean needed per m/s of speed...
export const STAND_LEAN = 2.5;   // ...plus up to this much, all of it by about STAND_SPEED, so that
export const STAND_SPEED = 0.4;  //    standing still is easy: a lean this small barely creeps (m/s)
export const ACCEL_LEAN = 0.6;   // degrees of lean needed per m/s² of speeding up
export const ACCEL_SMOOTH = 0.1; // s, so the lean needed doesn't twitch
export const CATCH = 4;          // m/s² of wheel acceleration per degree of error: it rolls under the rider
export const A_MAX = 7;          // m/s², the most the wheel can speed up...
export const V_FADE = 2.5;       // ...fading to nothing over the last this many m/s before V_MAX
export const V_FADE_BACK = 1.2;  // ...or before V_BACK, backward
export const A_BRAKE = 8;        // m/s², the most it can brake
export const GRAV = 0.55;        // per second: how fast an error grows into a fall
export const GROW = 18;          // degrees: a fall speeds up as it goes, doubling its pull by here
export const DEAD = 2.5;         // degrees of error where gravity is weak, so a shaky hand can stand still
export const RELAX = 0.45;       // per second: small drifts settle back by themselves
export const FALL = 38;          // degrees of error that can't be saved

// --- Sideways and turning ----------------------------------------------------------

export const TURN = 260;         // degrees per second per sin(side lean): 150°/s at a 35° lean
export const TURN_STILL = 0.55;  // turning on the spot is this much of turning on the move...
export const TURN_SPEED = 3;     // ...rising to all of it by this speed
export const TURN_RATE = 10;     // per second: how quickly the turn follows the lean
export const SIDE_G = 34;        // m/s²: a turn at speed holds up a lean of atan(v·w / SIDE_G)
export const SIDE_GRAV = 0.55;   // like GRAV, sideways
export const STEADY = 0.75;      // at full speed, sideways falls are this much slower: speed is stability
export const SIDE_FALL = 42;

// --- Moves -------------------------------------------------------------------------

export const GRAVITY = 9.8;
export const HOP = 2.8;          // m/s up: 0.57 s in the air, 0.4 m high
export const HOP_COOLDOWN = 0.35;
export const AIR_GRAV = 0.5;     // a fall grows half as fast in the air
export const ROUGH_LANDING = 15; // degrees of error that make a landing wobble...
export const WOBBLE = 6;         // ...by this much
export const FLICK = 240;        // degrees per second of roll away from level for a jump turn
export const FLICK_FROM = 18;    // degrees of roll it has to get past
export const FLICK_QUIET = 600;  // ms in which the swing back is ignored
export const SNAP = 90;          // degrees a jump turn turns
export const SNAP_KEEP = 0.8;    // of the speed carried into the new heading
export const SNAP_SETTLE = 0.3;  // s after a jump turn when the side lean still doesn't count
export const RADIUS = 0.45;      // m, the rider and wheel when bumping into things
export const WHEEL = 0.36;       // m, wheel radius for the spokes
export const REACH = 1.3;        // m above the wheel's bottom that can grab a star
export const STAR_REACH = 0.9;   // m sideways
export const BOUNCE = 0.4;       // speed kept off a wall, bouncing back
export const HARD_HIT = 4;       // m/s into something that knocks the rider...
export const HIT_KICK = 10;      // ...this many degrees
export const GRACE = 1.5;        // s after getting up while gravity comes back
const STEP = 1 / 240;            // the most time one tick covers
const MOST_DT = 0.1;             // longer frames than this (a hidden tab) are cut short

// Help with balance.
export const DIFFICULTY = {
  easy: { grav: 0.6, fall: 45, sideFall: 49 },
  normal: { grav: 1, fall: FALL, sideFall: SIDE_FALL },
  wild: { grav: 1.4, fall: 32, sideFall: 36 },
};

// The pull of gravity on an error: almost none inside DEAD, then the error less
// DEAD, smooth all the way, and stronger the bigger it gets.
export function pull(error) {
  const e = abs(error);
  return sign(error) * (e - DEAD * (1 - exp(-e / DEAD))) * (1 + e / GROW);
}

// --- Getting up -------------------------------------------------------------------
//
// One swoop up gets the rider back on: a quick upward scoop of the wrist. The
// phone only tells its orientation, so a swoop is a fast turn: the top edge
// rising quickly, or any turn of the phone that is fast enough. Both are
// smoothed over a few readings, so one noisy reading never counts, while a real
// scoop (300°/s or so for a tenth of a second) always does. Tilting, a shaky
// hand, or turning the phone around at an easy pace stays far below.

export const SWOOP_AFTER = 0.5;   // s on the ground before a swoop counts: long enough to see the fall
export const SWOOP_RISE = 200;    // degrees per second of the top edge rising...
export const SWOOP_SPIN = 260;    // ...or of turning any way
export const SWOOP_SMOOTH = 0.5;  // each reading moves the smoothed rates this far toward it
export const SWOOP_REARM = 120;   // degrees per second: after a swoop, slower than this before the next counts
export const REMOUNT_REACH = 3;   // m: a riderless wheel this close is jumped back onto
export const REMOUNT_TIME = 0.45; // s, the leap back onto the seat
export const REMOUNT_HIGH = 0.6;  // m, how high the leap goes, for the picture
export const REMOUNT_KEEP = 0.6;  // of the speed at the fall, kept riding on
export const REMOUNT_BLEED = 1.6; // per second, during the grace after getting back on: the lean that
                                  // carries the kept speed fades, so the phone takes over again

// Watches the phone turning for a swoop. feed() is true once per swoop.
export class Swoop {
  constructor() { this.reset(); }
  reset() { Object.assign(this, { q: null, ms: null, top: 0, speed: 0, rise: 0, level: 0, spent: false }); }

  // Every orientation reading: a quaternion [x, y, z, w] (phone to world, world z up) and the phone's clock in ms.
  feed(q, ms) {
    if (!q?.every(Number.isFinite) || !Number.isFinite(ms)) return false;
    const n = hypot(...q) || 1;
    q = q.map((v) => v / n);
    // How high the top edge points, in degrees above the horizon.
    const top = Math.asin(clamp(2 * (q[1] * q[2] + q[0] * q[3]), -1, 1)) / DEG;
    let went = false;
    if (this.q) {
      const dt = (ms - this.ms) / 1000;
      if (dt < 0.004 && dt >= 0) return false; // too soon to tell: wait for the next one
      if (dt > 0 && dt < 0.25) {
        const d = abs(q[0] * this.q[0] + q[1] * this.q[1] + q[2] * this.q[2] + q[3] * this.q[3]);
        const speed = min(2 * Math.acos(min(1, d)) / DEG / dt, 1500);
        const rise = clamp((top - this.top) / dt, -1500, 1500);
        this.speed += (speed - this.speed) * SWOOP_SMOOTH;
        this.rise += (rise - this.rise) * SWOOP_SMOOTH;
      } else { this.speed = 0; this.rise = 0; }
      this.level = max(0, this.rise / SWOOP_RISE, this.speed / SWOOP_SPIN);
      if (this.spent) this.spent = this.speed >= SWOOP_REARM;
      else if (this.level >= 1) went = this.spent = true;
    }
    this.q = q;
    this.ms = ms;
    this.top = top;
    return went;
  }
}

// --- The ride ----------------------------------------------------------------------

// The lean that holds a speed v steadily (not speeding up or slowing down).
export function steady(v) {
  return SPEED_LEAN * v + STAND_LEAN * Math.tanh(v / STAND_SPEED);
}

// The wheel's acceleration for an error at speed v: it rolls under the rider as
// hard as it can, which is less near top speed, and braking has its own limit.
export function wheel(error, v) {
  const want = CATCH * error;
  const braking = want * v < 0;
  const most = braking ? A_BRAKE
    : want > 0 ? A_MAX * clamp((V_MAX - v) / V_FADE, 0, 1)
      : A_MAX * clamp((V_BACK + v) / V_FADE_BACK, 0, 1);
  return clamp(want, -most, most);
}

// Feed it hand(), tap() and swoop() as readings arrive, and step(dt) every frame.
// What there is to show, all read-only:
//   x, z, y          where the wheel touches down, and how high it is off the ground (hops)
//   heading, speed   radians (0 north, right +), m/s along the heading (+ forward)
//   wheelAngle       radians the wheel has turned, for the spokes and pedals
//   lean, side       degrees the rider's body leans forward and right (follows the phone, plus drift)
//   need, sideNeed   the lean the ride needs right now
//   error, sideError lean minus need: 0 is balanced. This is what the balance meter shows
//   danger           0..1, how close to a fall
//   air              in a hop
//   turnSnap         null, or { way: ±1, t: 0..1 } during a jump turn
//   fallen, fallDir  on the ground; fallDir { fwd, side } is which way the fall went (each -1..1)
//   fallSpot         { x, z, heading } where the rider lies
//   loose            while fallen, the riderless wheel rolling on: { x, z, y, heading, speed, angle }
//   getUp            0..1 while fallen and a swoop would count: how close the phone's motion is to one
//   remount          null, or { fromX, fromZ, t: 0..1, high } while leaping back onto the wheel
//   grace            1 just after getting up, down to 0 as gravity comes back
//   For the balance meter, all degrees relative to upright (+ forward, + right):
//   phoneLean, phoneSide    the lean coming purely from the phone (the body following its pitch and roll)
//   targetLean, targetSide  where the phone should be held right now to be perfectly balanced
//                           (need - drift, sideNeed - sideDrift), so phoneLean - targetLean == error.
//                           Forward, the wheel rolls to meet the phone, so the target mostly sits right
//                           on the phone; it parts from it when the wheel can't keep up (a big sudden
//                           lean, past top speed, a yank back at speed) and while the drift pulls
//   speedLean               where the phone would hold the current speed steadily (steady(speed) - drift):
//                           leaning past it speeds up, behind it slows down
//   fallLean, fallSide      how much error makes a fall right now (difficulty, plus room just after getting up)
//   stars, nextGate  Set of star indices grabbed, and the slalom gate to ride through next
//   events           { type: 'hop'|'jumpTurn'|'land'|'fall'|'up'|'bump'|'star'|'gate'|'finish', ... }
//                    'up' comes with { remount: true, from: { x, z }, to: { x, z }, speed }
export class Ride {
  constructor(course, difficulty = 'normal') {
    this.course = course;
    this.level = DIFFICULTY[difficulty] ?? DIFFICULTY.normal;
    this.events = [];
    this.swooper = new Swoop();
    this.reset(course.start?.free ?? { x: 0, z: 0, heading: 0 });
  }

  // Stands the rider still at a spot { x, z, heading }.
  reset(spot) {
    Object.assign(this, {
      x: spot.x, z: spot.z, y: 0, heading: spot.heading ?? 0, time: 0,
      speed: 0, accel: 0, wheelAngle: 0, vy: 0, air: false, hopReady: 0,
      body: 0, bodyRate: 0, drift: 0, side: 0, sideBody: 0, sideRate: 0, sideDrift: 0, turning: 0,
      lean: 0, need: 0, error: 0, sideNeed: 0, sideError: 0, danger: 0,
      phoneLean: 0, phoneSide: 0, targetLean: 0, targetSide: 0, speedLean: 0, fallLean: this.level.fall, fallSide: this.level.sideFall,
      fallen: false, fallDir: { fwd: 0, side: 0 }, fallSpot: null, fallTime: 0, fallSpeed: 0, loose: null,
      remount: null, getUp: 0, grace: 0, graceLeft: 0, turnSnap: null, settle: 0, flickWait: null,
      push: { x: 0, z: 0 }, lastBump: -9,
      input: { pitch: 0, roll: 0 },
      roll: null, rollMs: null, rollRate: 0, quiet: -Infinity,
      stars: new Set(), nextGate: 0,
    });
    this.swooper.reset();
    this.events.length = 0;
    return this;
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  takeEvents() { return this.events.splice(0); }

  // Every motion reading: how far the phone tips forward and to the right, in degrees.
  hand(pitch, roll, ms) {
    this.input.pitch = clamp(pitch || 0, -80, 80);
    this.input.roll = clamp(roll || 0, -80, 80);
    // A quick swing of the wrist away from level is a jump turn. Swinging back isn't.
    if (this.roll !== null) {
      const dt = (ms - this.rollMs) / 1000;
      if (dt < 0.004) return;
      if (dt < 0.2) {
        this.rollRate += ((this.input.roll - this.roll) / dt - this.rollRate) * 0.6;
        if (abs(this.input.roll) > FLICK_FROM && this.rollRate * sign(this.input.roll) > FLICK && ms > this.quiet) {
          this.quiet = ms + FLICK_QUIET;
          this.jumpTurn(sign(this.input.roll));
        }
      } else this.rollRate = 0;
    }
    this.roll = this.input.roll;
    this.rollMs = ms;
  }

  tap() {
    if (this.fallen || this.air || this.hopReady > 0) return false;
    this.hop();
    this.emit('hop');
    return true;
  }

  // Every orientation reading, riding or not: on the ground, a swoop gets back on.
  swoop(q, ms) {
    const went = this.swooper.feed(q, ms);
    const ready = this.fallen && this.fallTime >= SWOOP_AFTER;
    this.getUp = ready ? min(1, this.swooper.level) : 0;
    if (went && ready) this.getBackOn();
  }

  hop() {
    this.air = true;
    this.vy = HOP;
  }

  jumpTurn(way) {
    if (this.fallen || this.turnSnap || this.graceLeft > 0.5) return;
    // In the air already: it happens on landing, if that's soon.
    if (this.air) { this.flickWait = { way, until: this.time + 0.25 }; return; }
    this.hop();
    this.speed *= SNAP_KEEP;
    this.turnSnap = { way, t: 0, from: this.heading, time: 2 * HOP / GRAVITY };
    this.sideDrift = 0;
    this.emit('jumpTurn', { way });
  }

  step(dt) {
    dt = min(dt, MOST_DT);
    if (!(dt > 0)) return;
    const n = ceil(dt / STEP - 1e-9);
    for (let i = 0; i < n; i++) this.tick(dt / n);
  }

  tick(h) {
    this.time += h;
    const ease = (rate) => 1 - exp(-rate * h);
    if (this.loose) this.rollLoose(h);
    if (this.fallen) { this.down(h, ease); return; }

    const { input, level } = this;
    this.graceLeft = max(0, this.graceLeft - h);
    this.grace = this.graceLeft / GRACE;
    const gravity = level.grav * (1 - smoothstep(0, 1, this.grace)) * (this.air ? AIR_GRAV : 1);
    this.hopReady = max(0, this.hopReady - h);
    this.settle = max(0, this.settle - h);

    // The body follows the phone, quickly and without overshoot.
    const spring = (at, rate, goal) => this[rate] += (BODY_RATE * BODY_RATE * (goal - this[at]) - 2 * BODY_RATE * this[rate]) * h;
    spring('body', 'bodyRate', input.pitch);
    this.body += this.bodyRate * h;
    spring('sideBody', 'sideRate', input.roll);
    this.sideBody += this.sideRate * h;

    // The wheel pedals itself under the rider: the lean is the throttle. In the air it just spins.
    const a = this.air ? 0 : wheel(this.error, this.speed);
    this.speed += a * h;
    this.accel += (a - this.accel) * ease(1 / ACCEL_SMOOTH);

    // Forward and back: the lean the ride needs, and how far off the body is.
    this.need = steady(this.speed) + ACCEL_LEAN * this.accel;
    this.lean = this.body + this.drift;
    this.error = this.lean - this.need;
    // Just back on, the lean that carried the kept speed fades, and the phone takes over.
    const bleed = this.graceLeft > 0 ? REMOUNT_BLEED : 0;
    this.drift += (GRAV * gravity * pull(this.error) - (RELAX + bleed) * this.drift) * h;

    // Sideways: leaning turns, and a turn at speed holds the lean up.
    const snap = this.turnSnap;
    this.side = this.sideBody + this.sideDrift;
    const v = abs(this.speed);
    const turn = snap ? 0 : TURN * DEG * sin(this.side * DEG) * (TURN_STILL + (1 - TURN_STILL) * min(1, v / TURN_SPEED));
    this.turning = snap ? 0 : this.turning + (turn - this.turning) * ease(TURN_RATE);
    this.sideNeed = sign(this.turning) * atan(v * abs(this.turning) / SIDE_G) / DEG;
    if (snap || this.settle > 0) {
      this.sideError = 0;
      this.sideDrift = 0;
    } else {
      this.sideError = this.side - this.sideNeed;
      const steady = 1 - STEADY * min(1, v / V_MAX);
      this.sideDrift += (SIDE_GRAV * gravity * steady * pull(this.sideError) - RELAX * this.sideDrift) * h;
    }
    this.heading += this.turning * h;
    if (snap) {
      snap.t = min(1, snap.t + h / snap.time);
      const e = snap.t * snap.t * (3 - 2 * snap.t);
      this.heading = snap.from + snap.way * SNAP * DEG * e;
      if (snap.t >= 1) { this.turnSnap = null; this.settle = SNAP_SETTLE; }
    }
    this.heading = Math.atan2(sin(this.heading), cos(this.heading));

    this.move(h, ease);
    if (this.remount) {
      this.remount.t = min(1, this.remount.t + h / REMOUNT_TIME);
      if (this.remount.t >= 1) { this.remount = null; this.emit('land', { hard: false, speed: this.speed, remount: true }); }
    }

    // Danger, and the fall when it's too much. Just after getting up there's more room.
    const fall = level.fall + 40 * this.grace, sideFall = level.sideFall + 40 * this.grace;
    this.meter(fall, sideFall);
    this.danger = max(smoothstep(fall * 0.47, fall, abs(this.error)), smoothstep(sideFall * 0.47, sideFall, abs(this.sideError)));
    if (abs(this.error) > fall || abs(this.sideError) > sideFall) this.fall(abs(this.error) / fall >= abs(this.sideError) / sideFall);
  }

  // The read-only fields the balance meter shows.
  meter(fall, sideFall) {
    this.phoneLean = this.body;
    this.phoneSide = this.sideBody;
    this.targetLean = this.body - this.error; // = need - drift, as the error was measured
    this.targetSide = this.sideBody - this.sideError;
    this.speedLean = steady(this.speed) - this.drift;
    this.fallLean = fall;
    this.fallSide = sideFall;
  }

  // Rolls along, hops and lands, and bumps.
  move(h, ease) {
    const fx = sin(this.heading), fz = -cos(this.heading);
    const x0 = this.x, z0 = this.z;
    const fade = 1 - ease(4);
    this.push.x *= fade;
    this.push.z *= fade;
    this.x += (fx * this.speed + this.push.x) * h;
    this.z += (fz * this.speed + this.push.z) * h;
    this.wheelAngle += (this.speed / WHEEL) * h;

    if (this.air) {
      this.vy -= GRAVITY * h;
      this.y += this.vy * h;
      if (this.y <= 0 && this.vy < 0) this.land();
    }
    this.bounce(fx, fz);
    this.look(x0, z0);
  }

  land() {
    const hard = abs(this.error) > ROUGH_LANDING;
    if (hard) this.drift += sign(this.error) * WOBBLE;
    this.emit('land', { hard, speed: this.speed });
    Object.assign(this, { y: 0, vy: 0, air: false, hopReady: HOP_COOLDOWN });
    if (this.turnSnap) { this.heading = this.turnSnap.from + this.turnSnap.way * SNAP * DEG; this.turnSnap = null; this.settle = SNAP_SETTLE; }
    const wait = this.flickWait;
    this.flickWait = null;
    if (wait && this.time <= wait.until) { this.hopReady = 0; this.jumpTurn(wait.way); }
  }

  // Bounces off anything solid, arcade style.
  bounce(fx, fz) {
    let first = null;
    for (let i = 0; i < 4; i++) {
      const hit = collideCourse(this.x, this.z, RADIUS, this.y, this.course);
      if (!hit) break;
      first ??= hit;
      this.x += hit.nx * (hit.depth + 0.001);
      this.z += hit.nz * (hit.depth + 0.001);
    }
    if (!first) return;
    const { nx, nz } = first;
    // The way it was going, split into into-the-wall and along-it.
    const vx = fx * this.speed + this.push.x, vz = fz * this.speed + this.push.z;
    const into = vx * nx + vz * nz;
    if (into >= 0) return;
    const ox = vx - nx * into * (1 + BOUNCE), oz = vz - nz * into * (1 + BOUNCE);
    // The wheel only rolls along its heading: the rest becomes a slide.
    this.speed = ox * fx + oz * fz;
    this.push.x = ox - fx * this.speed;
    this.push.z = oz - fz * this.speed;
    const hard = -into > HARD_HIT;
    if (hard) this.drift += sign(fx * -nx + fz * -nz) * HIT_KICK;
    if (this.time - this.lastBump > 0.3 || hard) this.emit('bump', { x: this.x - nx * RADIUS, z: this.z - nz * RADIUS, what: first.what, hard, power: -into });
    this.lastBump = this.time;
  }

  // Stars and gates.
  look(x0, z0) {
    const { stars, slalom } = this.course;
    stars?.forEach((s, i) => {
      if (this.stars.has(i) || hypot(s.x - this.x, s.z - this.z) > STAR_REACH || s.y < this.y || s.y > this.y + REACH) return;
      this.stars.add(i);
      this.emit('star', { index: i, count: this.stars.size, total: stars.length });
    });
    const gate = slalom?.[this.nextGate];
    if (gate && throughGate(gate, x0, z0, this.x, this.z)) {
      this.emit('gate', { index: this.nextGate, count: this.nextGate + 1, total: slalom.length, time: this.time });
      if (++this.nextGate === slalom.length) this.emit('finish', { time: this.time });
    }
  }

  fall(forward) {
    const e = this.error / this.level.fall, s = this.sideError / this.level.sideFall;
    const most = max(abs(e), abs(s)) || 1;
    this.fallDir = { fwd: e / most, side: s / most };
    const dir = forward ? (this.error > 0 ? 'forward' : 'back') : (this.sideError > 0 ? 'right' : 'left');
    // The wheel rolls on by itself; the rider comes down here.
    this.loose = { x: this.x, z: this.z, y: this.y, vy: this.vy, heading: this.heading, speed: this.speed + (forward ? -sign(this.error) * 1.5 : 0), angle: this.wheelAngle };
    this.fallen = true;
    this.fallTime = 0;
    this.fallSpot = { x: this.x, z: this.z, heading: this.heading };
    this.fallSpeed = this.speed;
    Object.assign(this, { turnSnap: null, flickWait: null, remount: null, danger: 1, getUp: 0, push: { x: 0, z: 0 } });
    this.emit('fall', { dir, fwd: this.fallDir.fwd, side: this.fallDir.side });
  }

  // Lying on the ground: the rider slides to a stop and tips the rest of the way over.
  down(h, ease) {
    this.fallTime += h;
    const fx = sin(this.heading), fz = -cos(this.heading);
    this.speed -= sign(this.speed) * min(abs(this.speed), 14 * h);
    this.x += fx * this.speed * h;
    this.z += fz * this.speed * h;
    this.y = max(0, this.y - 3 * h);
    this.bounce(fx, fz);
    this.fallSpot.x = this.x;
    this.fallSpot.z = this.z;
    this.lean += (this.fallDir.fwd * 85 - this.lean) * ease(7);
    this.side += (this.fallDir.side * 85 - this.side) * ease(7);
    this.danger = max(0, this.danger - h);
    this.meter(this.level.fall, this.level.sideFall);
  }

  rollLoose(h) {
    const w = this.loose;
    const fx = sin(w.heading), fz = -cos(w.heading);
    w.speed -= sign(w.speed) * min(abs(w.speed), 2.5 * h);
    w.x += fx * w.speed * h;
    w.z += fz * w.speed * h;
    w.angle += (w.speed / WHEEL) * h;
    w.vy -= GRAVITY * h;
    w.y = max(0, w.y + w.vy * h);
    if (w.y === 0) w.vy = 0;
    const hit = collideCourse(w.x, w.z, 0.3, w.y, this.course);
    if (hit) {
      w.x += hit.nx * hit.depth;
      w.z += hit.nz * hit.depth;
      w.speed *= -BOUNCE;
    }
  }

  // A swoop: the rider leaps back onto the wheel and rides on. Onto the riderless
  // wheel if it's near, else onto a wheel right where the rider lies, along the
  // way they were going, and with a good part of the speed from before the fall.
  // Balance starts right for that speed with the phone held level: the drift
  // carries the lean that speed needs, then fades over the grace while gravity
  // comes back slowly, so from then on the speed follows the phone's lean.
  getBackOn() {
    const lie = this.fallSpot ?? this;
    const w = this.loose;
    const near = w && hypot(w.x - lie.x, w.z - lie.z) < REMOUNT_REACH;
    const spot = near ? w : lie;
    let v = REMOUNT_KEEP * this.fallSpeed;
    if (near && sign(w.speed) === sign(v) && abs(w.speed) > abs(v)) v = w.speed;
    v = Number.isFinite(v) ? clamp(v, -V_BACK, V_MAX) : 0;
    const need = steady(v);
    Object.assign(this, {
      x: spot.x, z: spot.z, y: 0, vy: 0, air: false, heading: spot.heading ?? this.heading, speed: v, accel: 0,
      wheelAngle: near ? w.angle : this.wheelAngle,
      fallen: false, loose: null, getUp: 0, graceLeft: GRACE, grace: 1, danger: 0, push: { x: 0, z: 0 },
      drift: need, sideDrift: 0, turning: 0, body: this.input.pitch, bodyRate: 0, sideBody: this.input.roll, sideRate: 0,
      hopReady: REMOUNT_TIME + HOP_COOLDOWN, quiet: max(this.quiet, (this.rollMs ?? 0) + 800),
      remount: { fromX: lie.x, fromZ: lie.z, t: 0, high: REMOUNT_HIGH },
    });
    this.need = need;
    this.lean = this.body + this.drift;
    this.side = this.sideBody;
    this.error = this.lean - need;
    this.sideNeed = 0;
    this.sideError = this.side;
    this.meter(this.level.fall + 40, this.level.sideFall + 40);
    this.emit('up', { remount: true, from: { x: lie.x, z: lie.z }, to: { x: this.x, z: this.z }, speed: v });
  }
}
