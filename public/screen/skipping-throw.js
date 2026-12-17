// Reads a throw from how the phone turns, with no page code. All angles are in
// degrees and speeds in degrees per second.
//
// The phone is the stone: lying flat, screen up, top edge toward the lake. A throw
// goes in three steps, so that lifting the arm or handing the phone over isn't one:
//
//   settle   hold the phone flat and still for a moment
//   ready    the aim is set, and follows slow turns
//   away     the phone left the aim. Pulling back and flicking across is a throw

import { rotate } from '../shared/motion.js';

const DEG = Math.PI / 180;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const wrap = (a) => a - 360 * Math.round(a / 360);

export const AIM_LIMIT = 22;  // how far to the side a stone can be aimed

const FLAT = 24;              // tilted further than this isn't flat enough to get ready
const TIPPED = 58;            // tilted this far for a while, the phone is being put away
const STILL = 45;             // slower than this is still, for a living hand
const SPAN = 45;              // ms over which speed is measured
const START = 140;            // a movement this fast might become a throw
const THROW = 230;            // the gentlest throw
const DIRECT = 330;           // the gentlest throw with no pulling back first
const SWEEP = 20;             // a throw turns at least this far
const CROSS = 12;             // a throw that starts this far on the other side was pulled back
const UPRIGHT = 60;           // steeper than this the arm went up or down, not sideways
const CHANGE_MIND = 220;      // ms to wait whether a first movement was only pulling back
const TIME_TO_THROW = 3000;   // ms after the phone left the aim

export class ThrowReader {
  constructor() { this.reset(); }

  // `hold` is how many seconds to keep still. `hand` is which way this player
  // threw last time: -1 to the left, 1 to the right, 0 if unknown.
  reset({ hold = 0.7, hand = 0 } = {}) {
    Object.assign(this, { holdTime: hold, hand, past: [], tail: 0, level: { nose: 0, bank: 0 } });
    this.settle();
  }

  settle(problem = null) {
    this.state = 'settle';
    this.hold = 0;        // 0..1, how long it has been still
    this.problem = problem; // what is missing: 'flat', 'aim', 'still' or null
    this.aim = 0;
    this.sweep = this.maybe = this.tippedAt = this.calmAt = null;
    this.fastest = 0;
  }

  // Takes a reading, its time in ms and the direction of the middle of the screen
  // in radians. Returns { type: 'ready' }, { type: 'unready', why },
  // { type: 'throw', ... } or null.
  update(q, ms, center = 0) {
    const last = this.past.at(-1);
    if (last && ms >= last.ms && ms - last.ms < 4) return null; // bunched together
    const now = this.read(q, ms, center, last);
    // A long gap, or the phone's clock started again: start over.
    if (!last || ms < last.ms || ms - last.ms > 200) { this.past = [now]; this.settle(); return null; }
    this.past.push(now);
    while (this.past.length > 40) this.past.shift();
    const from = this.past.findLast((p) => ms - p.ms >= SPAN) ?? this.past[0];
    const time = (ms - from.ms) / 1000;
    now.side = (now.heading - from.heading) * Math.cos(now.pitch * DEG) / time;
    now.up = (now.pitch - from.pitch) / time;
    now.speed = Math.hypot(now.side, now.up);
    const dt = (ms - last.ms) / 1000;
    this.level = level(now.normal, 0);
    const event = this.state === 'settle' ? this.whileSettling(now, dt) : this.whileReady(now, dt);
    now.aim = this.aim;
    return event;
  }

  read(q, ms, center, last) {
    const tip = rotate(q, [0, 1, 0]);
    let heading = Math.atan2(tip[0], tip[1]) / DEG - center / DEG;
    heading = last ? last.heading + wrap(heading - last.heading) : wrap(heading);
    // The normal as [right, forward, up] seen toward the middle of the screen. A
    // stone has no top, so upside down is fine too.
    const n = rotate(q, [0, 0, 1]);
    const [s, c] = [Math.sin(center), Math.cos(center)];
    const flip = n[2] < 0 ? -1 : 1;
    const normal = [n[0] * c - n[1] * s, n[0] * s + n[1] * c, n[2]].map((v) => v * flip);
    return { ms, heading, pitch: Math.asin(clamp(tip[2], -1, 1)) / DEG, normal, side: 0, up: 0, speed: 0, aim: 0 };
  }

  whileSettling(now, dt) {
    this.aim = clamp(wrap(now.heading), -AIM_LIMIT, AIM_LIMIT);
    const tilted = Math.acos(clamp(now.normal[2], -1, 1)) / DEG;
    this.problem = tilted > FLAT ? 'flat' : Math.abs(wrap(now.heading)) > AIM_LIMIT + 14 ? 'aim' : now.speed > STILL ? 'still' : null;
    this.hold = this.problem ? Math.max(0, this.hold - dt * 4) : this.hold + dt / this.holdTime;
    if (this.hold < 1) return null;
    this.hold = 1;
    now.heading = wrap(now.heading);
    this.past = [now];
    this.state = 'ready';
    return { type: 'ready' };
  }

  stop(why) {
    this.settle();
    return { type: 'unready', why };
  }

  whileReady(now, dt) {
    const { ms } = now;
    const off = now.heading - this.aim;

    // Tipped over for a while, not just during a flick.
    if (now.normal[2] < Math.cos(TIPPED * DEG)) {
      this.tippedAt ??= ms;
      if (ms - this.tippedAt > 350 && !this.sweep) return this.stop('flat');
    } else this.tippedAt = null;

    if (this.state === 'ready') {
      if (now.speed < STILL && Math.abs(off) < 10) {
        this.aim = clamp(this.aim + off * (1 - Math.exp(-dt * 6)), -AIM_LIMIT, AIM_LIMIT);
        return null;
      }
      if (Math.abs(off) < 4) return null; // a twitch
      this.state = 'away';
      this.awayAt = ms;
      this.fastest = 0;
      this.calmAt = null;
      // The aim from before the phone began to leave.
      this.aim = (this.past.findLast((p) => ms - p.ms >= 200) ?? this.past[0]).aim || this.aim;
    }

    const thrown = this.follow(now);
    if (thrown) return thrown;
    if (this.state !== 'away') return null; // follow() gave up on it

    // Back at the aim and calm again: still ready.
    if (now.speed < STILL && Math.abs(now.heading - this.aim) < 9 && !this.maybe) {
      this.calmAt ??= ms;
      if (ms - this.calmAt > 300) this.state = 'ready';
    } else this.calmAt = null;
    if (ms - this.awayAt > TIME_TO_THROW && !this.sweep) return this.stop(this.fastest > 110 ? 'soft' : 'still');
    return null;
  }

  // Follows fast movements, and tells pulling back and flicking apart.
  follow(now) {
    const { ms, speed } = now;
    this.fastest = Math.max(this.fastest, speed);
    const way = Math.sign(now.side);
    if (this.tail && (speed < START || way === -this.tail)) this.tail = 0;

    if (!this.sweep && !this.tail && speed > START) {
      const before = this.past.findLast((p) => ms - p.ms >= SPAN) ?? this.past[0];
      this.sweep = { from: before, points: [], peak: 0, way };
    }
    if (this.sweep) {
      const { sweep } = this;
      if (speed > sweep.peak) { sweep.peak = speed; sweep.way = way; }
      const turned = way === -sweep.way && Math.abs(now.side) > 80;
      if (!turned) sweep.points.push(now);
      if (turned || speed < sweep.peak * 0.7) {
        this.sweep = null;
        this.tail = turned ? 0 : sweep.way;
        return this.judge(this.measure(sweep), ms);
      }
    }
    if (this.maybe && !this.sweep && ms > this.maybe.until) return this.finish(this.maybe.found);
    return null;
  }

  // What a movement would do as a throw, from around its fastest moment.
  measure({ from, points, peak, way }) {
    const fast = points.filter((p) => p.speed >= peak * 0.8);
    const mean = (get) => fast.reduce((sum, p) => sum + get(p), 0) / fast.length;
    const normal = [0, 1, 2].map((i) => mean((p) => p.normal[i]));
    const { nose, bank } = level(normal, this.aim);
    const side = mean((p) => Math.abs(p.side));
    return {
      speed: peak, way, nose, bank,
      slope: Math.atan2(mean((p) => p.up), side) / DEG, // below 0 swung down at the water
      off: mean((p) => p.heading) - this.aim,
      turned: Math.hypot(points.at(-1).heading - from.heading, points.at(-1).pitch - from.pitch),
      crossed: way * (from.heading - this.aim) <= -CROSS,
    };
  }

  judge(found, ms) {
    const { maybe } = this;
    const fastEnough = found.speed >= THROW && found.turned >= SWEEP;
    if (maybe) {
      this.maybe = null;
      const better = fastEnough && found.way === -maybe.found.way && found.speed >= maybe.found.speed * 0.7;
      return this.finish(better ? found : maybe.found);
    }
    if (!fastEnough) return null;
    if (Math.abs(found.slope) > UPRIGHT) return this.stop('sideways');
    if (found.crossed || found.way === this.hand) return this.finish(found);
    // It started at the aim and went away from it. With this player's other way
    // known, that's pulling back. Otherwise wait and see.
    if (!this.hand && found.speed >= DIRECT) this.maybe = { found, until: ms + CHANGE_MIND };
    return null;
  }

  finish({ speed, slope, nose, bank, off, way }) {
    if (Math.abs(slope) > UPRIGHT) return this.stop('sideways');
    const { aim } = this;
    this.hand = way;
    this.settle();
    // Only a flick that ends far off to one side pulls the stone along.
    const pull = clamp((off - clamp(off, -38, 38)) * 0.3, -12, 12);
    return { type: 'throw', speed, slope, nose, bank, aim, pull, way };
  }
}

// How a stone with this normal lies when it flies toward `aim`. nose is above 0
// with the front edge up, bank is above 0 with the right edge down.
function level([right, forward, up], aim) {
  const [s, c] = [Math.sin(aim * DEG), Math.cos(aim * DEG)];
  return {
    nose: Math.atan2(-(right * s + forward * c), up) / DEG,
    bank: Math.atan2(right * c - forward * s, up) / DEG,
  };
}

// --- How good a throw is ----------------------------------------------------

// Each of these is fine up to the first number and ruins the throw at the second.
const FAULTS = {
  steep: { get: (t) => -t.slope, fine: 15, bad: 40 },
  high: { get: (t) => t.slope, fine: 18, bad: 48 },
  down: { get: (t) => -t.nose, fine: 14, bad: 38 },
  back: { get: (t) => t.nose, fine: 24, bad: 52 },
  edge: { get: (t) => Math.abs(t.bank), fine: 14, bad: 50 },
  soft: { get: (t) => -t.speed, fine: -360, bad: -200 },
  hard: { get: (t) => t.speed, fine: 780, bad: 1300 }, // a gentle flick is all it takes
  pull: { get: (t) => Math.abs(t.pull), fine: 3, bad: 14 },
};

// Returns how bad each fault is, from 0 (none) to 1 (ruined).
export function faults(thrown) {
  return Object.fromEntries(Object.entries(FAULTS).map(([name, { get, fine, bad }]) => [name, clamp((get(thrown) - fine) / (bad - fine), 0, 1)]));
}

const ADVICE = {
  steep: () => 'Too steep. Swing level with the water.',
  high: () => 'Too high. Swing level, not upward.',
  down: () => 'The front pointed down. Keep the phone flat.',
  back: () => 'Tipped too far back. Keep the phone flat.',
  edge: ({ bank }) => `Tilted ${bank > 0 ? 'right' : 'left'}, so it curved away. Keep the phone flat.`,
  soft: () => 'A bit too slow. Flick a little quicker.',
  hard: () => 'Too hard, so it wobbled. A gentle flick goes further.',
  pull: ({ pull }) => `Pulled to the ${pull > 0 ? 'right' : 'left'}. Flick across the middle.`,
};

// What to tell the player: the worst thing about the throw, in plain words.
export function advice(thrown) {
  const [name, worst] = Object.entries(faults(thrown)).sort((a, b) => b[1] - a[1])[0];
  if (worst < 0.04) return { name: 'perfect', text: 'Perfect throw!' };
  if (worst < 0.12) return { name: 'good', text: 'Great throw!' };
  return { name, text: name === 'edge' && worst === 1 ? 'On its edge, so it cut into the water. Keep the screen facing up.' : ADVICE[name](thrown) };
}
