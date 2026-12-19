import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSE, HEDGE, HOPPABLE, clearance, collide, throughGate } from '../public/screen/unicycle/course.js';
import { DIFFICULTY, FALL, GRACE, HOP_COOLDOWN, RADIUS, REMOUNT_KEEP, REMOUNT_TIME, Ride, SWOOP_AFTER, Swoop, V_BACK, V_MAX, pull, steady } from '../public/screen/unicycle/ride.js';

const DT = 1 / 60;
const DEG = Math.PI / 180;
const OPEN = { obstacles: [], stars: [], slalom: [], bounds: { half: 1e5 } };
const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const wrapDeg = (a) => Math.atan2(Math.sin(a * DEG), Math.cos(a * DEG)) / DEG;

const ride = (course = OPEN, difficulty, spot = { x: 0, z: 0, heading: 0 }) => new Ride(course, difficulty).reset(spot);

// Plays the ride: `control(ride, t, dt)` returns { pitch, roll, tap } for this frame.
// Stops at a fall if asked. Returns the time it stopped and every event on the way.
function play(r, seconds, control, { dt = () => DT, stopAtFall = false, t0 = 0 } = {}) {
  const events = [];
  let t = t0;
  while (t < t0 + seconds) {
    const h = dt();
    const c = control(r, t, h) ?? {};
    r.hand(c.pitch ?? 0, c.roll ?? 0, t * 1000);
    if (c.tap) r.tap();
    r.step(h);
    t += h;
    for (const k of ['x', 'z', 'y', 'heading', 'speed', 'lean', 'side', 'error', 'sideError', 'danger', 'wheelAngle']) assert.ok(Number.isFinite(r[k]), `${k} is ${r[k]} at ${t}`);
    events.push(...r.takeEvents().map((e) => ({ ...e, t })));
    if (stopAtFall && r.fallen) break;
  }
  return { t: t - t0, events, falls: events.filter((e) => e.type === 'fall') };
}

// A simple player: eases the phone toward the lean it wants (`lean(t)`, degrees
// forward: that's the throttle), and, a reaction time late, tips it against the
// error it sees on the balance meter. It doesn't know the physics.
function bot({ lean = () => 12, rate = 3, roll = () => 0, delay = 0.12, gain = 2, sideGain = 0, start = 0, sideStart = 0 } = {}) {
  const seen = [];
  let base = start, fix = 0, tilt = sideStart;
  return (r, t, dt) => {
    seen.push({ t, e: r.error, s: r.sideError });
    while (seen.length > 1 && seen[1].t <= t - delay) seen.shift();
    const late = seen[0];
    base += (lean(t) - base) * Math.min(1, rate * dt);
    const off = Math.sign(late.e) * Math.max(0, Math.abs(late.e) - 2); // a couple of degrees off looks fine
    fix += (-gain * off - fix) * dt;
    tilt -= sideGain * late.s * dt;
    return { pitch: base + fix, roll: roll(t) + tilt };
  };
}
const TOP = 14; // degrees of lean a player rides at near top speed

// --- Forward and back ---

test('standing still with a shaky hand never falls, and stays put', () => {
  const r = ride();
  const rnd = random(7);
  const { falls } = play(r, 20, () => ({ pitch: (rnd() - 0.5) * 5, roll: (rnd() - 0.5) * 3 }));
  assert.equal(falls.length, 0);
  assert.ok(Math.abs(r.speed) < 0.3, `wandered at ${r.speed} m/s`);
  assert.ok(Math.abs(r.z) < 2, `wandered ${r.z.toFixed(2)} m`);
  assert.ok(Math.abs(r.error) < 3 && Math.abs(r.sideError) < 5);
});

test('the pull of gravity is gentle in the middle and grows', () => {
  assert.equal(pull(0), 0);
  assert.ok(pull(1) < 0.3);
  assert.ok(pull(-10) === -pull(10));
  let last = 0;
  for (let e = 0.5; e < 60; e += 0.5) { const p = pull(e); assert.ok(p > last); last = p; }
});

test('the lean is the throttle: more lean, more speed, and top speed near 15°', () => {
  assert.equal(steady(0), 0);
  assert.ok(steady(V_MAX) > 14 && steady(V_MAX) < 16.5, `top speed at ${steady(V_MAX).toFixed(1)}°`);
  for (let v = -V_BACK; v < V_MAX; v += 0.25) assert.ok(steady(v + 0.25) > steady(v));
  // A small lean only creeps, and level stops again.
  const r = ride();
  play(r, 6, () => ({ pitch: 2 }));
  assert.ok(r.speed > 0.1 && r.speed < 0.5, `creeping at ${r.speed.toFixed(2)} m/s`);
  play(r, 3, () => ({ pitch: 0 }));
  assert.ok(Math.abs(r.speed) < 0.05, `still rolling at ${r.speed.toFixed(2)} m/s`);
});

test('easing forward to 12° gets going fast, and rides on steadily', () => {
  const r = ride();
  const b = bot();
  let most = 0, quick = null;
  const { falls } = play(r, 30, (r, t, dt) => {
    most = Math.max(most, Math.abs(r.error));
    if (quick === null && r.speed > 0.7 * V_MAX) quick = t;
    return b(r, t, dt);
  });
  assert.equal(falls.length, 0);
  assert.ok(quick !== null && quick < 2.3, `70% of top speed after ${quick?.toFixed(2)} s`);
  assert.ok(r.speed > 0.7 * V_MAX && r.speed < 0.85 * V_MAX, `riding at ${r.speed.toFixed(2)} m/s`);
  assert.ok(most < FALL * 0.25, `came within ${most.toFixed(1)}° of falling`);
});

test('snapping the phone far forward from a standstill goes over the front', () => {
  const r = ride();
  const { t, falls } = play(r, 5, () => ({ pitch: 35 }), { stopAtFall: true });
  assert.equal(falls[0]?.dir, 'forward');
  assert.ok(r.fallDir.fwd > 0.5);
  assert.ok(t < 1, `fell after ${t.toFixed(2)} s`);
  // A snap to top-speed lean is a fast, safe launch.
  const s = ride();
  const launch = play(s, 3, () => ({ pitch: 15 }));
  assert.equal(launch.falls.length, 0);
  assert.ok(s.speed > 0.95 * V_MAX);
});

test('leaning past top speed keeps speeding up to it, then goes over the front', () => {
  const r = ride();
  let fastest = 0;
  const { t, falls } = play(r, 10, (r, t) => { fastest = Math.max(fastest, r.speed); return { pitch: Math.min(25, 25 * t) }; }, { stopAtFall: true });
  assert.equal(falls[0]?.dir, 'forward');
  assert.ok(fastest > 0.95 * V_MAX && fastest <= V_MAX + 1e-9, `fastest ${fastest.toFixed(2)}`);
  assert.ok(t > 1.5 && t < 5, `fell after ${t.toFixed(2)} s`);
});

// Rides at top speed for a few seconds, steadily.
function atSpeed(seconds = 6) {
  const r = ride();
  const { falls } = play(r, seconds, bot({ lean: () => TOP }));
  assert.equal(falls.length, 0);
  assert.ok(r.speed > 0.85 * V_MAX, `only ${r.speed.toFixed(2)} m/s`);
  return r;
}

test('leaning back slows down and stops; yanking back at speed falls backward', () => {
  const r = atSpeed();
  const from = r.input.pitch;
  const { falls } = play(r, 6, (r, t) => ({ pitch: from * Math.max(0, 1 - (t - 6) / 1.5) }), { t0: 6 });
  assert.equal(falls.length, 0);
  assert.ok(Math.abs(r.speed) < 0.1, `still at ${r.speed.toFixed(2)} m/s`);
  assert.ok(Math.abs(r.lean) < 2);

  // Straight back to level is a hard stop, but it holds.
  const s = atSpeed();
  assert.equal(play(s, 4, () => ({ pitch: 0 }), { t0: 6 }).falls.length, 0);
  assert.ok(Math.abs(s.speed) < 0.3);

  const y = atSpeed();
  const yank = play(y, 3, () => ({ pitch: -25 }), { stopAtFall: true, t0: 6 });
  assert.equal(yank.falls[0]?.dir, 'back');
  assert.ok(yank.t < 1, `fell after ${yank.t.toFixed(2)} s`);
});

test('leaning back rides backward, more slowly, and too far back falls', () => {
  const r = ride();
  const b = bot({ lean: () => -7 });
  let slowest = 0;
  const { falls } = play(r, 12, (r, t, dt) => { slowest = Math.min(slowest, r.speed); return b(r, t, dt); });
  assert.equal(falls.length, 0);
  assert.ok(r.speed < -0.8 * V_BACK, `backing at ${r.speed.toFixed(2)}`);
  assert.ok(slowest >= -V_BACK - 1e-9);
  assert.ok(r.lean < -4);

  const s = ride();
  slowest = 0;
  const over = play(s, 15, (r) => { slowest = Math.min(slowest, r.speed); return { pitch: -14 }; }, { stopAtFall: true });
  assert.equal(over.falls[0]?.dir, 'back');
  assert.ok(slowest >= -V_BACK - 1e-9);
});

// --- Sideways ---

test('leaning to the side turns that way, also riding backward', () => {
  for (const [forward, sideways] of [[TOP, 15], [TOP, -15], [-7, 12], [-7, -12]]) {
    const r = ride();
    play(r, 8, bot({ lean: () => forward }));
    const from = r.heading;
    const { falls } = play(r, 1.5, bot({ lean: () => forward, roll: () => sideways, start: r.input.pitch }), { t0: 8 });
    assert.equal(falls.length, 0, `fell at ${forward} ${sideways}`);
    const rate = wrapDeg((r.heading - from) / DEG) / 1.5;
    assert.ok(rate * Math.sign(sideways) > 25 && Math.abs(rate) < 120, `turned ${rate.toFixed(0)}°/s leaning ${sideways}° at ${forward}° forward`);
  }
  // On the spot, more slowly.
  const r = ride();
  play(r, 0.6, () => ({ roll: 12 }));
  assert.ok(r.heading / DEG > 8 && r.heading / DEG < 40, `turned ${(r.heading / DEG).toFixed(1)}° on the spot`);
});

test('a hard side lean falls standing still, but holds up in a turn at speed', () => {
  const still = ride();
  const { t, falls } = play(still, 4, () => ({ roll: 30 }), { stopAtFall: true });
  assert.equal(falls[0]?.dir, 'right');
  assert.ok(t < 2.5, `fell after ${t.toFixed(2)} s`);

  const fast = ride();
  play(fast, 8, bot({ lean: () => TOP }));
  const turning = play(fast, 4, bot({ lean: () => TOP, roll: () => 30, start: fast.input.pitch }), { t0: 8 });
  assert.equal(turning.falls.length, 0);
  assert.ok(Math.abs(fast.sideError) < 12, `side error ${fast.sideError.toFixed(1)}`);
  assert.ok(fast.speed > 6);
});

test('a big lean is too much even at speed', () => {
  const r = ride();
  play(r, 8, bot({ lean: () => TOP }));
  const { falls } = play(r, 4, bot({ lean: () => TOP, roll: () => 70, start: r.input.pitch }), { t0: 8, stopAtFall: true });
  assert.equal(falls.length, 1);
});

// --- Moves ---

const flick = (way, at) => (t) => {
  const u = t - at;
  if (u < 0 || u > 0.45) return 0;
  if (u < 0.15) return way * 35 * Math.sin((Math.PI / 2) * (u / 0.15));
  if (u < 0.3) return way * 35;
  return way * 35 * Math.cos((Math.PI / 2) * ((u - 0.3) / 0.15));
};

test('a flick of the wrist jumps a quarter turn that way, once', () => {
  for (const way of [1, -1]) {
    for (const forward of [0, 12]) {
      const r = ride();
      const lead = forward ? 6 : 1;
      play(r, lead, bot({ lean: () => forward }));
      const from = r.heading;
      const { events, falls } = play(r, 2, bot({ lean: () => forward, roll: flick(way, lead + 0.2), start: r.input.pitch }), { t0: lead });
      const turns = events.filter((e) => e.type === 'jumpTurn');
      assert.equal(turns.length, 1);
      assert.equal(turns[0].way, way);
      assert.equal(falls.length, 0);
      assert.ok(events.some((e) => e.type === 'land'));
      const turned = wrapDeg((r.heading - from) / DEG);
      assert.ok(Math.abs(turned - way * 90) < 12, `turned ${turned.toFixed(1)}°`);
    }
  }
});

test('slow tilts never jump', () => {
  const r = ride();
  const { events } = play(r, 10, bot({ lean: () => 7, roll: (t) => (t < 1 ? 40 * t : 25 * Math.sin(t * Math.PI)), sideGain: 0 }));
  assert.equal(events.filter((e) => e.type === 'jumpTurn').length, 0);
});

test('a tap hops, lands about half a second later, and waits a moment before the next', () => {
  const r = ride();
  let hopAt = null, top = 0;
  const { events } = play(r, 2, (r, t) => {
    top = Math.max(top, r.y);
    return { tap: t >= 0.5 && t < 0.52 };
  });
  hopAt = events.find((e) => e.type === 'hop')?.t;
  const landAt = events.find((e) => e.type === 'land')?.t;
  assert.ok(hopAt);
  const air = landAt - hopAt;
  assert.ok(air > 0.5 && air < 0.65, `in the air ${air.toFixed(2)} s`);
  assert.ok(top > HOPPABLE && top < 0.6, `hopped ${top.toFixed(2)} m`);

  // Tapping in the air and just after landing does nothing.
  assert.equal(r.tap(), true);
  const wait = (s) => { for (let t = 0; t < s; t += DT) r.step(DT); };
  wait(0.1);
  assert.equal(r.tap(), false);
  wait(0.5);
  assert.equal(r.air, false);
  assert.equal(r.tap(), false);
  wait(HOP_COOLDOWN);
  assert.equal(r.tap(), true);
});

// --- Falling and getting up ---

const axisTurn = (axis, deg) => { const s = Math.sin(deg * DEG / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(deg * DEG / 2)]; };
const randomAxis = (rnd) => { const a = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]; const d = Math.hypot(...a); return a.map((n) => n / d); };

const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
// The phone flat, screen up, pitched up by `pitch` degrees (top edge rising) and turned by `yaw`.
const held = (pitch = 0, yaw = 0, roll = 0) => mul(axisTurn([0, 0, 1], yaw), mul(axisTurn([1, 0, 0], pitch), axisTurn([0, 1, 0], roll)));
// One scoop of the wrist: the top edge comes up `deg` degrees over `long` seconds, fastest in the middle.
const scoop = (u, { deg = 57, long = 0.3 } = {}) => (u <= 0 ? 0 : u >= long ? deg : (deg / 2) * (1 - Math.cos(Math.PI * u / long)));
// Feeds a Swoop `seconds` of readings at 60 a second; returns when it went off (or null) and the fastest smoothed turn.
function watch(pose, seconds = 1.5, sw = new Swoop()) {
  let went = null, fastest = 0;
  for (let t = 0; t < seconds; t += DT) {
    if (sw.feed(pose(t), 1000 + t * 1000) && went === null) went = t;
    fastest = Math.max(fastest, sw.speed);
  }
  return { went, fastest };
}

test('one quick scoop of the phone is a swoop; tilting, a shaky hand and slow turns never are', () => {
  // 57° in 0.3 s peaks near 300°/s: always counts, quickly, and only once.
  for (const way of [1, -1]) {
    const sw = new Swoop();
    let count = 0, first = null;
    for (let t = 0; t < 2; t += DT) if (sw.feed(held(scoop(t - 0.5) * way), t * 1000)) { count++; first ??= t; }
    if (way > 0) { assert.equal(count, 1); assert.ok(first > 0.5 && first < 0.75, `went at ${first}`); }
    else assert.ok(count <= 1); // a fast scoop down is still a fast turn; fine either way, but never twice
  }
  // From a phone held at an angle too, and scooping up while rolling the wrist.
  assert.ok(watch((t) => held(-25 + scoop(t - 0.3), 40, 15)).went !== null);
  assert.ok(watch((t) => held(scoop(t - 0.3), 0, scoop(t - 0.3, { deg: 20 }))).went !== null);
  // A smaller, quicker flick works as well: 35° in 0.18 s.
  assert.ok(watch((t) => held(scoop(t - 0.3, { deg: 35, long: 0.18 }))).went !== null);

  // Tipping and tilting about for ten seconds.
  const rnd = random(3);
  const tilts = watch((t) => held(35 * Math.sin(2 * Math.PI * 0.4 * t), 10 * Math.sin(t), 30 * Math.sin(2 * Math.PI * 0.3 * t) + (rnd() - 0.5)), 10);
  assert.equal(tilts.went, null, `tilting went off (fastest ${tilts.fastest.toFixed(0)}°/s)`);
  // A shaky hand: a 10 Hz tremor of a couple of degrees, and sensor noise.
  const shaky = watch((t) => held(2 * Math.sin(2 * Math.PI * 10 * t) + (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6, 2 * Math.sin(2 * Math.PI * 9 * t + 1) + (rnd() - 0.5) * 0.6), 10);
  assert.equal(shaky.went, null, `a shaky hand went off (fastest ${shaky.fastest.toFixed(0)}°/s)`);
  // Turning the phone a quarter turn at 60°/s: around, and up on end.
  assert.equal(watch((t) => held(0, Math.min(90, 60 * t)), 3).went, null);
  assert.equal(watch((t) => held(Math.min(90, 60 * t)), 3).went, null);
  // Setting it down on a table, gently.
  assert.equal(watch((t) => held(-Math.min(40, 80 * t) + 40), 2).went, null);
});

// Rides at top speed, then leans on past it: a fall forward, at speed.
function fallAtSpeed() {
  const r = atSpeed();
  const { falls } = play(r, 10, () => ({ pitch: 25 }), { stopAtFall: true, t0: 6 });
  assert.equal(falls.length, 1);
  return r;
}
// Lies on the ground `wait` seconds with the phone level, then scoops. Returns the 'up' event.
function swoopUp(r, { wait = 0.7, ms = 50000 } = {}) {
  let up = null;
  for (let t = 0; t < wait + 1 && !up; t += DT) {
    r.swoop(held(scoop(t - wait)), ms + t * 1000);
    r.hand(0, 0, ms + t * 1000);
    r.step(DT);
    up = r.takeEvents().find((e) => e.type === 'up') ?? null;
  }
  return up;
}

test('after a fall, one swoop up leaps back onto the wheel and rides on', () => {
  const r = fallAtSpeed();
  const fellAt = r.fallSpeed;
  assert.ok(fellAt > 4, `fell at ${fellAt.toFixed(1)} m/s`);
  const up = swoopUp(r);
  const lay = r.fallSpot; // where the rider slid to a stop
  assert.ok(up?.remount, 'no remount');
  assert.equal(r.fallen, false);
  assert.ok(r.remount && r.remount.t < 1);
  assert.ok(Math.hypot(up.from.x - lay.x, up.from.z - lay.z) < 0.01);
  // Onto the riderless wheel if it's near, else right where the rider lay; never far.
  assert.ok(Math.hypot(r.x - lay.x, r.z - lay.z) < 3.2, `${Math.hypot(r.x - lay.x, r.z - lay.z).toFixed(2)} m away`);
  assert.equal(r.loose, null);
  assert.ok(up.speed >= REMOUNT_KEEP * fellAt - 1e-9 && r.speed > REMOUNT_KEEP * fellAt - 0.1, `riding on at ${r.speed.toFixed(2)} of ${fellAt.toFixed(2)}`);
  assert.ok(r.grace > 0.9);
  // Balanced for that speed with the phone held level.
  assert.ok(Math.abs(r.error) < 0.5 && Math.abs(r.targetLean) < 0.5 && r.need > 4, `error ${r.error}, target ${r.targetLean}, need ${r.need}`);

  // The leap lands, then the player leans and rides on without stopping or falling.
  const { events, falls } = play(r, 12, bot({ lean: () => TOP }), { t0: 30 });
  const land = events.find((e) => e.type === 'land' && e.remount);
  assert.ok(land && Math.abs(land.t - 30 - REMOUNT_TIME) < 0.05, `landed at ${land?.t}`);
  assert.equal(falls.length, 0);
  assert.equal(r.grace, 0);
  assert.ok(r.speed > 0.85 * V_MAX);
});

test('back on with the phone still tipped from the swoop, a player can catch it', () => {
  const r = fallAtSpeed();
  assert.ok(swoopUp(r));
  // The phone is still 30° back (top edge up) and 8° over: the player brings it in.
  const { falls } = play(r, 8, bot({ lean: () => 8, start: -30, sideStart: 8, sideGain: 4 }), { t0: 30 });
  assert.equal(falls.length, 0);
  assert.ok(Math.abs(r.error) < 4);
});

test('a swoop counts only after half a second on the ground, and never while riding', () => {
  const r = ride();
  for (let t = 0; t < 2; t += DT) { r.swoop(held(scoop(t - 0.5)), t * 1000); r.step(DT); }
  assert.equal(r.getUp, 0);
  assert.equal(r.takeEvents().some((e) => e.type === 'up'), false);

  // Fallen: a scoop straight away does nothing, and doesn't count later either.
  play(r, 5, () => ({ pitch: 35 }), { stopAtFall: true, t0: 2 });
  assert.ok(r.fallen);
  for (let t = 0; t < 3; t += DT) {
    r.swoop(held(scoop(t - 0.1)), 10000 + t * 1000);
    r.step(DT);
    assert.equal(r.takeEvents().some((e) => e.type === 'up'), false, `up at ${t.toFixed(2)}`);
  }
  assert.ok(r.fallen && r.fallTime > SWOOP_AFTER);
  // Another one does.
  assert.ok(swoopUp(r, { wait: 0.2, ms: 20000 }));
});

test('back on, the kept speed fades unless the player leans into it', () => {
  // Phone held level: the wheel rolls on, then slows to a stop as the phone takes over.
  const r = fallAtSpeed();
  assert.ok(swoopUp(r));
  const v0 = r.speed;
  play(r, 0.5, () => ({}), { t0: 30 });
  assert.ok(r.speed > 0.6 * v0, `slowed to ${r.speed.toFixed(2)} from ${v0.toFixed(2)} at once`);
  const { falls } = play(r, 5, () => ({}), { t0: 30.5 });
  assert.equal(falls.length, 0);
  assert.ok(Math.abs(r.speed) < 0.3, `still rolling at ${r.speed.toFixed(2)}`);
  assert.ok(Math.abs(r.drift) < 0.5);

  // Leaning in as it lands: the speed carries on into the ride.
  const s = fallAtSpeed();
  assert.ok(swoopUp(s));
  let slowest = Infinity;
  const on = play(s, 4, (r, t) => { slowest = Math.min(slowest, r.speed); return { pitch: Math.min(10, 20 * (t - 30)) }; }, { t0: 30 });
  assert.equal(on.falls.length, 0);
  assert.ok(slowest > 0.7 * REMOUNT_KEEP * s.fallSpeed, `dipped to ${slowest.toFixed(2)}`);
  assert.ok((s.speed > 5 && s.speed < 6.2), `riding at ${s.speed.toFixed(2)}`);
});

test('the balance meter fields: phone, target and fall lines agree with the error', () => {
  const r = ride();
  const b = bot({ lean: (t) => (t < 6 ? 12 : 6), roll: (t) => 12 * Math.sin(t), sideGain: 3 });
  let checked = 0;
  play(r, 12, (r, t, dt) => {
    if (t > 0.1 && !r.turnSnap && !r.settle) {
      for (const k of ['phoneLean', 'phoneSide', 'targetLean', 'targetSide', 'speedLean', 'fallLean', 'fallSide']) assert.ok(Number.isFinite(r[k]), k);
      assert.ok(Math.abs(r.speedLean - (steady(r.speed) - r.drift)) < 1e-9);
      assert.ok(Math.abs(r.phoneLean - r.targetLean - r.error) < 1e-9);
      assert.ok(Math.abs(r.phoneSide - r.targetSide - r.sideError) < 1e-9);
      assert.ok(Math.abs(r.phoneLean + r.drift - r.need - r.error) < 0.3); // the drift moved on a hair since
      assert.equal(r.phoneLean, r.body);
      assert.equal(r.fallLean, DIFFICULTY.normal.fall);
      checked++;
    }
    return b(r, t, dt);
  });
  assert.ok(checked > 600);
  assert.ok(r.speed > 2 && r.targetLean > 5, 'riding along, the target leans forward');
  // Steady: the phone, the target and the speed's lean all agree.
  assert.ok(Math.abs(r.targetLean - r.phoneLean) < 1 && Math.abs(r.speedLean - r.phoneLean) < 1);
  // Just after getting back on, there's more room before a fall.
  const s = fallAtSpeed();
  swoopUp(s);
  play(s, 0.1, () => ({}));
  assert.ok(s.fallLean > DIFFICULTY.normal.fall + 30 && s.fallSide > DIFFICULTY.normal.sideFall + 30);
  play(s, GRACE, bot({ lean: () => 0 }));
  assert.equal(s.fallLean, DIFFICULTY.normal.fall);
});

// --- Bumps, stars and gates ---

test('riding into the fountain bounces off it', () => {
  const r = ride(COURSE, 'normal', { x: 0, z: 34, heading: 0 });
  const b = bot({ lean: () => 10 });
  let before = 0;
  const { events } = play(r, 8, (r, t, dt) => { before = Math.max(before, r.speed); return b(r, t, dt); });
  const bump = events.find((e) => e.type === 'bump');
  assert.ok(bump, 'no bump');
  assert.equal(bump.what, 'fountain');
  assert.ok(bump.power > 3);
  assert.ok(before > 4);
  for (let t = 0; t < 3; t += DT) { r.step(DT); assert.ok(Math.hypot(r.x, r.z) > 6.5 + RADIUS - 0.05); }
});

test('a straight bounce sends the wheel back', () => {
  const wall = { obstacles: [{ kind: 'kiosk', x: 0, z: -25, r: 1, h: 3, w: 6, d: 2, angle: 0 }], stars: [], slalom: [], bounds: { half: 1e5 } };
  const r = ride(wall);
  const go = bot({ lean: () => TOP });
  let fastest = 0, back = 0;
  const { events } = play(r, 5, (r, t, dt) => { fastest = Math.max(fastest, r.speed); back = Math.min(back, r.speed); return go(r, t, dt); });
  const bump = events.find((e) => e.type === 'bump');
  assert.equal(bump?.what, 'kiosk');
  assert.ok(bump.hard);
  assert.ok(back < -0.25 * fastest && back > -0.5 * fastest, `bounced back at ${back.toFixed(2)} from ${fastest.toFixed(2)}`);
  assert.ok(r.z > -25 + 1 + RADIUS - 0.01);
});

test('stars are grabbed once; high ones need a hop', () => {
  const course = { ...OPEN, stars: [{ x: 0, z: -12, y: 0.6 }, { x: 0.3, z: -40, y: 1.6 }] };
  const ride0 = ride(course);
  const { events } = play(ride0, 12, bot({ lean: () => 9 }));
  assert.deepEqual(events.filter((e) => e.type === 'star').map((e) => e.index), [0]);

  // A player who hops just before the high star, timed to be at the top over it.
  const r = ride(course);
  const b = bot({ lean: () => 9 });
  let hopped = false;
  const out = play(r, 12, (r, t, dt) => {
    const tap = !hopped && r.z - -40 < r.speed * 0.28;
    hopped ||= tap;
    return { ...b(r, t, dt), tap };
  });
  assert.deepEqual(out.events.filter((e) => e.type === 'star').map((e) => e.index), [0, 1]);
  assert.equal(out.falls.length, 0);
});

test('gates count in order, and the last one finishes', () => {
  const gate = (z) => ({ x: 0, z, angle: 0, width: 6 });
  const r = ride({ ...OPEN, slalom: [gate(-10), gate(-25), gate(-40)] });
  const { events } = play(r, 12, bot({ lean: () => 10 }));
  assert.deepEqual(events.filter((e) => e.type === 'gate').map((e) => e.index), [0, 1, 2]);
  assert.equal(events.filter((e) => e.type === 'finish').length, 1);

  const backwards = ride({ ...OPEN, slalom: [gate(-25), gate(-10)] });
  const out = play(backwards, 12, bot({ lean: () => 10 }));
  assert.deepEqual(out.events.filter((e) => e.type === 'gate').map((e) => e.index), [0]);
  assert.equal(out.events.filter((e) => e.type === 'finish').length, 0);
  assert.equal(throughGate(gate(0), 4, 1, 4, -1), false);
});

// --- Difficulty and robustness ---

test('help with balance changes how forgiving it is', () => {
  assert.ok(DIFFICULTY.easy.fall > DIFFICULTY.normal.fall && DIFFICULTY.normal.fall > DIFFICULTY.wild.fall);
  assert.ok(DIFFICULTY.easy.grav < DIFFICULTY.normal.grav && DIFFICULTY.normal.grav < DIFFICULTY.wild.grav);
  // Snapping well past top-speed lean from a standstill, and holding it: how long until the fall.
  const times = ['easy', 'normal', 'wild'].map((d) => play(ride(OPEN, d), 10, () => ({ pitch: 22 }), { stopAtFall: true }).t);
  assert.ok(times[0] > times[1] * 1.2 && times[1] > times[2] * 1.2, `fell after ${times.map((t) => t.toFixed(2))}`);
  const sides = ['easy', 'normal', 'wild'].map((d) => play(ride(OPEN, d), 10, () => ({ roll: 15 }), { stopAtFall: true }).t);
  assert.ok(sides[0] > sides[1] && sides[1] > sides[2], `fell sideways after ${sides.map((t) => t.toFixed(2))}`);
});

test('uneven frame times ride the same', () => {
  const rnd = random(19);
  const jitter = () => 1 / 240 + rnd() * (1 / 20 - 1 / 240);
  const a = ride(), b = ride();
  const ra = play(a, 12, bot());
  const rb = play(b, 12, bot(), { dt: jitter });
  assert.equal(ra.falls.length + rb.falls.length, 0);
  assert.ok(Math.abs(a.speed - b.speed) < 0.5);
  assert.ok(Math.abs(a.z - b.z) < Math.abs(a.z) * 0.05);

  const fa = play(ride(), 5, () => ({ pitch: 25 }), { stopAtFall: true });
  const fb = play(ride(), 5, () => ({ pitch: 25 }), { stopAtFall: true, dt: jitter });
  assert.ok(Math.abs(fa.t - fb.t) < 0.25, `${fa.t} vs ${fb.t}`);
});

test('nothing breaks, whatever the player does', () => {
  const rnd = random(23);
  const r = ride(COURSE, 'wild', COURSE.start.free);
  for (let t = 0; t < 90; t += DT) {
    const wild = rnd() < 0.02;
    r.hand(wild ? NaN : (rnd() - 0.5) * 200, (rnd() - 0.5) * 200, t * 1000 + (rnd() < 0.01 ? -500 : 0));
    if (rnd() < 0.05) r.tap();
    r.swoop(axisTurn(randomAxis(rnd), rnd() * 90), t * 1000);
    r.step(rnd() < 0.01 ? 0.5 : rnd() / 20);
    for (const k of ['x', 'z', 'y', 'heading', 'speed', 'lean', 'side', 'error', 'sideError', 'danger', 'getUp', 'grace', 'wheelAngle', 'phoneLean', 'phoneSide', 'targetLean', 'targetSide', 'fallLean', 'fallSide']) assert.ok(Number.isFinite(r[k]), `${k} is ${r[k]}`);
    assert.ok(Math.abs(r.x) <= HEDGE && Math.abs(r.z) <= HEDGE);
    r.takeEvents();
  }
});

// --- The plaza ---

test('the plaza has what it needs, and the slalom is clear', () => {
  assert.ok(COURSE.stars.length >= 22 && COURSE.stars.length <= 26);
  assert.ok(COURSE.stars.filter((s) => s.y > 1.2).length >= 3);
  assert.ok(COURSE.slalom.length >= 12 && COURSE.slalom.length <= 16);
  for (const kind of ['tree', 'bench', 'fountain', 'lamp', 'planter', 'kiosk', 'curb', 'cone']) assert.ok(COURSE.obstacles.some((o) => o.kind === kind), kind);
  for (const o of COURSE.obstacles) assert.ok(Math.abs(o.x) + o.r < HEDGE && Math.abs(o.z) + o.r < HEDGE);
  // Low stars are out in the open, high ones may hang over something hoppable.
  for (const s of COURSE.stars) {
    const room = clearance(s.x, s.z);
    if (room < 1) assert.ok(s.y > 1.2 && collide(s.x, s.z, 0.1, HOPPABLE) === null, `star at ${s.x.toFixed(1)}, ${s.z.toFixed(1)} is stuck`);
  }
  // From each gate to the next, the line is clear of everything.
  COURSE.slalom.forEach((g, i) => {
    const n = COURSE.slalom[(i + 1) % COURSE.slalom.length];
    for (let t = 0; t <= 1; t += 0.02) assert.ok(clearance(g.x + (n.x - g.x) * t, g.z + (n.z - g.z) * t) > 2, `gate ${i} to ${i + 1}`);
  });
  for (const spot of Object.values(COURSE.start)) assert.ok(clearance(spot.x, spot.z) > 3);
});

test('the slalom can be ridden all the way round', () => {
  const r = ride(COURSE, 'normal', COURSE.start.slalom);
  // Steer toward the next gate by leaning, and keep balanced.
  const pitchBot = bot({ lean: () => 12 });
  let tilt = 0;
  const { events, falls } = play(r, 90, (r, t, dt) => {
    const g = COURSE.slalom[Math.min(r.nextGate, COURSE.slalom.length - 1)];
    const want = Math.atan2(g.x - r.x, -(g.z - r.z));
    const off = wrapDeg((want - r.heading) / DEG);
    tilt += ((Math.max(-25, Math.min(25, off * 0.8)) - r.sideError * 0.5) - tilt) * Math.min(1, dt * 8);
    return { ...pitchBot(r, t, dt), roll: tilt };
  });
  const finish = events.filter((e) => e.type === 'finish');
  assert.equal(finish.length, 1);
  assert.equal(falls.filter((e) => e.t <= finish[0].t).length, 0); // after it, the bot just rides on into things
  assert.equal(events.filter((e) => e.type === 'gate').length, COURSE.slalom.length);
});
