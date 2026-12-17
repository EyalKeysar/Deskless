// The rules of Safe Hands, with no drawing: how far the phone is twisted, where the
// clicks are, the guard and the alarm. Angles are in degrees, clockwise as the
// player sees the dial, and 0 is how the phone was held when the round began.
import { multiply, rotate } from '../shared/motion.js';

// The safes, from easy to hard.
//
//   numbers  how many to find
//   limit    seconds
//   width    degrees on each side of a number where its click can be felt
//   faint    0 for a clear click, up to 3 for one that is hard to notice
//   fakes    false clicks on the way to each number
//   loud     turning faster than this, in degrees per second, makes noise
//   guard    away: between which seconds he stays away, warn: seconds from his first
//            step until his light reaches the dial, light: seconds it stays there,
//            back: how often he turns around and shines once more
export const SAFES = [
  { id: 'bakery', name: 'Corner Bakery', loot: 'the last cookie', numbers: 3, limit: 60, width: 6, faint: 0, fakes: 0, loud: 85, guard: { away: [7, 10], warn: 2.6, light: 2, back: 0 } },
  { id: 'jeweler', name: 'Jewelry Shop', loot: 'a very big diamond', numbers: 3, limit: 45, width: 5.4, faint: 1, fakes: 0, loud: 75, guard: { away: [4, 7], warn: 2.2, light: 2.2, back: 0 } },
  { id: 'museum', name: 'Old Museum', loot: 'the lost crown', numbers: 4, limit: 60, width: 5, faint: 2, fakes: 1, loud: 70, guard: { away: [4, 7], warn: 2, light: 2.4, back: 0.35 } },
  { id: 'bank', name: 'Night Bank', loot: 'the golden duck', numbers: 5, limit: 80, width: 4.6, faint: 3, fakes: 2, loud: 65, guard: { away: [3, 6], warn: 1.8, light: 2.6, back: 0.6 } },
];

export const STEP = 3.6;     // from one number on the dial to the next. It has 100
export const REACH = 54;     // no number is further than this, so wrists can get there
export const END = 62;       // turning past this means the player missed it
const FIRST = 18;            // the first number is at least this far away
const APART = 34;            // and each next one this far from the one before
const FAKE_APART = 16;       // false clicks keep this far from the right one
const LEAVE = 3;             // how far outside a spot still counts as in it, for a shaking hand
const CLICK_GAP = 0.25;      // seconds between two clicks of the same spot
const SET_TIME = 0.7;        // seconds to hold still on a number
const HOLD_TIME = 1;         // seconds to hold still before the round starts
const SLOW_HOLD = 4;         // the same, when the phone is not held as in the picture
const STEEP = 55;            // pitch above which gravity can't tell the twist well

const STILL = 11;            // degrees per second that still count as holding the dial still
const FROZEN = 17;           // the same for the whole phone in the light. Hands always shake a little
const GRACE = 0.35;          // seconds in the light before moving counts
const CAUGHT_IN = 0.55;      // seconds of moving in the light that raise the alarm
const NOISE = 0.9;           // alarm per second when turning at twice the loud speed
const CALM = 0.05;           // alarm that goes away per second
const WRONG = 0.3;           // alarm for holding still on a false click
const HEARD = 0.5;           // noise that brings the guard
const LEAVING = 1;           // seconds his light takes to leave

const DEG = Math.PI / 180;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (degrees) => degrees - 360 * Math.round(degrees / 360);
const between = ([x, y, z, w], q) => multiply([-x, -y, -z, w], q); // the turn from one to the other

export const numberAt = (angle) => ((Math.round(-angle / STEP) % 100) + 100) % 100;

// Measures how far the phone is twisted around its long axis, like a key.
//
// Gravity says how far it leans to a side, whichever way it points, so aiming a bit
// higher or to the left doesn't turn the dial. That stops working when the phone
// points almost straight up or down. There it follows the phone's own turning.
export class Twist {
  constructor() {
    this.q = null;
    this.angle = 0;   // since zero()
    this.roll = 0;    // 0 is the screen up, 90 the screen to the right
    this.pitch = 0;
    this.pace = 0;    // how fast the dial turns, in degrees per second
    this.sway = 0;    // how fast the whole phone turns, any way
    this.trail = null; // where the phone was a moment ago
    this.trailAngle = 0;
  }

  zero() {
    this.angle = this.trailAngle = 0;
  }

  read(q) {
    const side = rotate(q, [1, 0, 0]);
    const face = rotate(q, [0, 0, 1]);
    const roll = Math.atan2(-side[2], face[2]) / DEG;
    this.pitch = Math.asin(clamp(rotate(q, [0, 1, 0])[2], -1, 1)) / DEG;
    if (this.q) {
      const turn = between(this.q, q);
      this.angle += wrap(Math.abs(this.pitch) < STEEP ? roll - this.roll : 2 * Math.atan2(turn[1], turn[3]) / DEG);
    }
    this.roll = roll;
    this.q = q;
    this.trail ??= q;
  }

  // Speeds come from how far the phone is ahead of a copy that follows it slowly.
  // That hides the shaking from a buzz, and works when a still phone sends nothing.
  settle(dt) {
    if (!this.q) return;
    const FOLLOW = 0.25; // seconds
    const gain = 1 - Math.exp(-dt / FOLLOW);
    this.pace = Math.abs(this.angle - this.trailAngle) / FOLLOW;
    this.trailAngle += (this.angle - this.trailAngle) * gain;
    const turn = between(this.trail, this.q);
    this.sway = 2 * Math.atan2(Math.hypot(turn[0], turn[1], turn[2]), Math.abs(turn[3])) / DEG / FOLLOW;
    const sign = turn[3] < 0 ? -1 : 1;
    const next = this.trail.map((n, i) => lerp(n, this.q[i] * sign, gain));
    const length = Math.hypot(...next);
    this.trail = next.map((n) => n / length);
  }
}

// Places the numbers: the first to the right, the next to the left of it, and so on.
// Each comes with its false clicks, which are between it and the one before if they fit.
export function makeCombination({ numbers, fakes }, random = Math.random) {
  const pick = (from, to) => { // a whole number on the dial between two angles
    const first = Math.ceil(from / STEP);
    return (first + Math.floor(random() * (Math.floor(to / STEP) - first + 1))) * STEP;
  };
  const spots = [];
  let at = 0;
  for (let i = 0; i < numbers; i++) {
    const before = at;
    const right = i % 2 === 0;
    const gap = i === 0 ? FIRST : APART;
    // The middle is left free for the next number to have room on the other side.
    at = right ? pick(Math.max(before + gap, -REACH + APART + 6), REACH) : pick(-REACH, Math.min(before - gap, REACH - APART - 6));
    const wrong = [];
    for (let n = 0; n < fakes; n++) {
      const free = [];
      for (let k = Math.ceil(-REACH / STEP); k * STEP <= REACH; k++) {
        const a = k * STEP;
        if ((a - before) * (right ? 1 : -1) < 12 || Math.abs(a - at) < FAKE_APART) continue;
        if (wrong.every((other) => Math.abs(a - other) >= FAKE_APART)) free.push(a);
      }
      const onTheWay = free.filter((a) => (a < at) === right);
      const choice = onTheWay.length ? onTheWay : free;
      if (choice.length) wrong.push(choice[Math.floor(random() * choice.length)]);
    }
    spots.push({ at, fakes: wrong });
  }
  return spots;
}

// Walks past now and then. `phase` goes away -> coming -> light -> leaving -> away.
export class Guard {
  constructor(plan, random = Math.random) {
    Object.assign(this, { plan, random });
    this.dir = random() < 0.5 ? -1 : 1; // 1 is from left to right
    this.enter('away', 2.5 + plan.away[0] / 2);
  }

  enter(phase, seconds) {
    this.phase = phase;
    this.seconds = this.left = seconds;
  }

  // Returns the phase if it just began.
  update(dt) {
    this.left -= dt;
    if (this.left > 0) return null;
    const { away, warn, light, back } = this.plan;
    if (this.phase === 'away') {
      this.returned = false;
      this.enter('coming', warn);
    } else if (this.phase === 'coming') {
      this.enter('light', light);
    } else if (this.phase === 'light') {
      this.enter('leaving', LEAVING);
    } else if (!this.returned && this.random() < back) {
      this.returned = true;
      this.dir = -this.dir;
      this.enter('coming', LEAVING * 1.2);
    } else {
      this.dir = this.random() < 0.5 ? -1 : 1;
      this.enter('away', lerp(...away, this.random()));
    }
    return this.phase;
  }

  // He heard something and comes to look.
  hurry() {
    if (this.phase === 'away') this.left = Math.min(this.left, 0.6);
  }

  // Where his light is: -1 to 1 is on the dial, and -2 and 2 are out of sight.
  get x() {
    const t = 1 - this.left / this.seconds;
    const from = { away: -2, coming: -2, light: -1, leaving: 1 }[this.phase];
    const to = { away: -2, coming: -1, light: 1, leaving: 2 }[this.phase];
    return this.dir * lerp(from, to, clamp(t, 0, 1));
  }
}

export class SafeHands {
  constructor(random = Math.random) {
    this.random = random;
    this.events = [];
    this.twist = new Twist();
    this.safe = SAFES[0];
    this.state = 'menu'; // -> hold -> crack -> open or caught
    this.reset();
  }

  reset() {
    this.time = 0;
    this.alarm = 0;       // 1 is the end
    this.heard = false;
    this.found = [];      // numbers that are set
    this.combination = [];
    this.zones = [];
    this.held = 0;        // how much of the holding still is done, 0 to 1
    this.reason = null;
    this.tooFar = 0;      // -1 or 1 when turned past the end
    this.step = 0;
    this.guard = new Guard(this.safe.guard, this.random);
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  takeEvents() { return this.events.splice(0); }

  get on() { return this.state === 'hold' || this.state === 'crack'; }
  get left() { return Math.max(0, this.safe.limit - this.time); }
  get direction() { return this.found.length % 2 ? -1 : 1; } // 1 is to the right
  get inLight() { return this.state === 'crack' && this.guard.phase === 'light'; }

  start(safe) {
    this.safe = safe;
    this.reset();
    this.combination = makeCombination(safe, this.random);
    this.aimAtNext();
    this.state = 'hold';
  }

  stop() { this.state = 'menu'; }

  // After a break, the phone may be held in a new way, so begin again from 0 but
  // keep the numbers, the time and the alarm. The guard gives some time too.
  pause() {
    if (!this.on) return;
    this.state = 'hold';
    this.held = 0;
    if (this.guard.phase !== 'away' || this.guard.left < 4) this.guard.enter('away', 4);
  }

  aimAtNext() {
    const spot = this.combination[this.found.length];
    this.zones = [
      { at: spot.at, fake: false },
      ...spot.fakes.map((at) => ({ at, fake: true })),
    ].map((zone) => ({ ...zone, inside: false, held: 0, quiet: 0, spent: false }));
  }

  // A new reading of how the phone is held.
  turn(q) {
    const from = this.twist.angle;
    this.twist.read(q);
    if (this.state !== 'crack') return;
    const to = this.twist.angle;

    const step = Math.round(to / STEP);
    if (Math.abs(to / STEP - this.step) > 0.7) { this.step = step; this.emit('step'); }

    for (const zone of this.zones) {
      // Looks at the whole way turned, in case readings came late.
      const { width } = this.safe;
      const touched = Math.min(from, to) < zone.at + width && Math.max(from, to) > zone.at - width;
      if (touched && !zone.inside && zone.quiet <= 0) {
        zone.quiet = CLICK_GAP;
        zone.held = 0;
        zone.spent = false;
        this.emit('click', { fake: zone.fake });
      }
      zone.inside = Math.abs(to - zone.at) < width + (zone.inside || touched ? LEAVE : 0);
    }

    const side = Math.abs(to) > END ? Math.sign(to) : Math.abs(to) < END - 4 ? 0 : this.tooFar;
    if (side && side !== this.tooFar) this.emit('end');
    this.tooFar = side;
  }

  update(dt) {
    this.twist.settle(dt);
    if (this.state === 'hold') this.waitForHold(dt);
    else if (this.state === 'crack') this.crack(dt);
  }

  waitForHold(dt) {
    const { q, sway, pitch, roll } = this.twist;
    const ok = q && sway < FROZEN && Math.abs(pitch) < STEEP - 5;
    const onEdge = Math.abs(Math.sin(roll * DEG)) > 0.75;
    this.held = clamp(this.held + (ok ? dt / (onEdge ? HOLD_TIME : SLOW_HOLD) : -2 * dt), 0, 1);
    if (this.held < 1) return;
    this.twist.zero();
    this.step = this.tooFar = 0;
    for (const zone of this.zones) zone.inside = false;
    this.state = 'crack';
    this.emit('go');
  }

  crack(dt) {
    const { twist, safe } = this;
    this.time += dt;

    const phase = this.guard.update(dt);
    if (phase) this.emit('guard', { phase });

    if (this.inLight) {
      const since = this.guard.seconds - this.guard.left;
      this.moving = twist.sway > FROZEN && since > GRACE;
      if (this.moving) this.raise(dt / CAUGHT_IN, 'moved');
    } else {
      this.moving = false;
    }

    this.noisy = twist.pace > safe.loud;
    if (this.noisy) {
      this.raise(dt * Math.min(1.6, 0.15 + (twist.pace / safe.loud - 1) * NOISE), 'loud');
      if (this.alarm > HEARD && !this.heard) { this.heard = true; this.guard.hurry(); this.emit('heard'); }
    } else if (!this.moving) {
      this.alarm = Math.max(0, this.alarm - CALM * dt);
      if (this.alarm < HEARD - 0.2) this.heard = false;
    }
    if (this.state !== 'crack') return;

    for (const zone of this.zones) {
      zone.quiet -= dt;
      const still = zone.inside && twist.pace < STILL;
      // Standing still on a false click because of the light is not a mistake.
      if (!still) zone.held = Math.max(0, zone.held - dt / SET_TIME);
      else if (!zone.spent && (!zone.fake || this.guard.phase === 'away')) zone.held += dt / SET_TIME;
      if (zone.held < 1) continue;
      if (!zone.fake) { this.set(zone); return; }
      zone.held = 0;
      zone.spent = true; // only once, until it is found again
      this.emit('wrong');
      this.raise(WRONG, 'wrong');
    }
    if (this.state === 'crack' && this.left <= 0) this.lose('time');
  }

  raise(by, reason) {
    this.alarm = Math.min(1, this.alarm + by);
    if (this.alarm >= 1) this.lose(reason);
  }

  lose(reason) {
    if (this.state !== 'crack') return;
    this.state = 'caught';
    this.reason = reason;
    this.emit('caught', { reason });
  }

  set(zone) {
    this.found.push(numberAt(zone.at));
    if (this.found.length === this.safe.numbers) {
      this.state = 'open';
      this.emit('open', { time: this.time });
    } else {
      this.aimAtNext();
      this.emit('set');
    }
  }

  // What the "show clicks" setting may tell. Only for people who asked for it.
  get hint() {
    const zone = this.zones.find((z) => z.inside);
    return this.state === 'crack' && zone ? { fake: zone.fake, held: clamp(zone.held, 0, 1) } : null;
  }
}
