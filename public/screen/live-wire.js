// Live Wire rules, with no drawing: guide the tip of a rod along a path between
// electric walls. The courses and their units are in live-wire-courses.js.

export const BOARD = { w: 1600, h: 800 };
export const START = 95;     // radius of the round start area
export const GOAL = 80;      // and of the goal
export const TIP = 7;        // how close the tip's middle can get to a wall, a little less than it looks
export const GATE_WARNING = 0.7; // seconds before a gate closes that it warns

const PLACED = 0.75;         // part of the start area the tip must be in to switch the power on
const REST = 0.6;            // seconds after a try before the next one can begin
const GATE_SLIDE = 0.25;     // seconds a gate takes to open or close
const BAR = 9;               // half the thickness of bars and gates
const NEAR = { in: 10, out: 22 }; // distance to a wall that counts as a close call, and as safe again
const HURRY = 5;             // ticks for the last seconds

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const within = (spot, p, radius) => Math.hypot(p.x - spot.x, p.y - spot.y) <= radius;

// --- Courses ----------------------------------------------------------------

// Cuts the corners of a path and replaces them with bends.
function bend(points, round) {
  if (!round) return points;
  const mix = (a, b, t) => a.map((n, i) => lerp(n, b[i], t));
  const length = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const path = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [before, corner, after] = points.slice(i - 1, i + 2);
    const toward = (other) => mix(corner, other, Math.min(0.5, round / length(corner, other)));
    const [enter, leave] = [toward(before), toward(after)];
    for (let k = 0; k <= 14; k++) path.push(mix(mix(enter, corner, k / 14), mix(corner, leave, k / 14), k / 14));
  }
  return [...path, points.at(-1)];
}

// Where an obstacle is at a moment, as thick lines. `r` is half their thickness.
export function obstacleLines(o, time) {
  const turn = time / o.period + (o.phase ?? 0);
  if (o.type === 'ball') {
    const t = (1 - Math.cos(turn * 2 * Math.PI)) / 2;
    const [x, y] = [lerp(o.from[0], o.to[0], t), lerp(o.from[1], o.to[1], t)];
    return [{ x1: x, y1: y, x2: x, y2: y, r: o.r }];
  }
  const [x, y] = o.at;
  if (o.type === 'bar') {
    return Array.from({ length: o.arms }, (_, i) => {
      const angle = (turn + i / o.arms) * 2 * Math.PI;
      return { x1: x, y1: y, x2: x + Math.cos(angle) * o.length, y2: y + Math.sin(angle) * o.length, r: BAR };
    });
  }
  const out = o.half + BAR; // both halves are inside the wall when the gate is open
  const reach = out * (1 - gate(o, time).closed);
  const [dx, dy] = [Math.cos(o.across * Math.PI / 180), Math.sin(o.across * Math.PI / 180)];
  return [-1, 1].map((side) => ({ x1: x + dx * out * side, y1: y + dy * out * side, x2: x + dx * reach * side, y2: y + dy * reach * side, r: BAR }));
}

// How far closed a gate is, from 0 to 1, and how many seconds until it starts to close.
export function gate(o, time) {
  const at = (((time / o.period + (o.phase ?? 0)) % 1) + 1) % 1 * o.period;
  const closes = o.open * o.period;
  return {
    closed: at < closes ? 0 : clamp(Math.min((at - closes) / GATE_SLIDE, (o.period - at) / GATE_SLIDE), 0, 1),
    closesIn: Math.max(0, closes - at),
  };
}

// The fastest that any part of an obstacle moves, in units per second.
function topSpeed(o) {
  if (o.type === 'ball') return Math.hypot(o.to[0] - o.from[0], o.to[1] - o.from[1]) * Math.PI / o.period;
  if (o.type === 'bar') return 2 * Math.PI * o.length / Math.abs(o.period);
  return (o.half + BAR) / GATE_SLIDE;
}

// Turns a course into shapes: the tip is safe inside any of them. Each is a line
// from a to b that is `ra` wide to either side at a and `rb` at b.
export function build(course) {
  const points = bend(course.path, course.round).map(([x, y, r]) => ({ x, y, r }));
  const round = ({ x, y }, r) => ({ a: { x, y }, b: { x, y }, ra: r, rb: r });
  const [start, goal] = [points[0], points.at(-1)];
  let length = 0;
  const legs = points.slice(1).map((b, i) => {
    const a = points[i];
    const from = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
    return { a, b, ra: a.r, rb: b.r, from, to: length };
  });
  const rooms = (course.rooms ?? []).map(([x, y, r]) => round({ x, y }, r));
  const obstacles = course.obstacles ?? [];
  return {
    ...course, points, legs, length, start, goal, obstacles,
    shapes: [...legs, ...rooms, round(start, START), round(goal, GOAL)],
    speed: Math.max(0, ...obstacles.map(topSpeed)),
  };
}

// The closest point on the line from a to b, and how far along it is.
function project(a, b, p) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return { x: a.x + dx * t, y: a.y + dy * t, t };
}

// How far the tip is from the nearest wall: { size, x, y }, where x and y are a
// point on that wall. Zero or less touches it.
export function wallGap(course, p) {
  let best = { size: -Infinity };
  for (const shape of course.shapes) {
    const on = project(shape.a, shape.b, p);
    const radius = lerp(shape.ra, shape.rb, on.t);
    const away = Math.hypot(p.x - on.x, p.y - on.y);
    const size = radius - away - TIP;
    if (size > best.size) best = { size, on, radius, away };
  }
  const { on, radius, away, size } = best;
  const [dx, dy] = away ? [(p.x - on.x) / away, (p.y - on.y) / away] : [0, -1];
  return { size, x: on.x + dx * radius, y: on.y + dy * radius };
}

// The same for the nearest obstacle.
export function obstacleGap(course, p, time) {
  let best = { size: Infinity };
  for (const line of course.obstacles.flatMap((o) => obstacleLines(o, time))) {
    const on = project({ x: line.x1, y: line.y1 }, { x: line.x2, y: line.y2 }, p);
    const away = Math.hypot(p.x - on.x, p.y - on.y);
    const size = away - line.r - TIP;
    if (size < best.size) best = { size, x: on.x, y: on.y };
  }
  return best;
}

// Part of the way to the goal, from 0 to 1.
export function progress(course, p) {
  let best = { away: Infinity };
  for (const leg of course.legs) {
    const on = project(leg.a, leg.b, p);
    const away = Math.hypot(p.x - on.x, p.y - on.y);
    if (away < best.away) best = { away, at: lerp(leg.from, leg.to, on.t) };
  }
  return best.at / course.length;
}

// --- Game -------------------------------------------------------------------

export class LiveWire {
  constructor() {
    this.events = [];
    this.clock = 0;  // moves the obstacles, also between tries
    this.quit();
  }

  // Back to no course at all.
  quit() {
    this.state = 'off'; // off, or: ready -> armed (power on) -> running -> over -> ready ... -> won
    this.course = null;
    this.tip = null;    // { x, y }, or null while the cursor is away
    this.queue = [];    // places the tip went since the last update
    this.time = 0;      // seconds this try has taken
  }

  play(course) {
    this.quit();
    this.course = build(course);
    this.state = 'ready';
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  takeEvents() { return this.events.splice(0); }

  get powered() { return this.state === 'armed' || this.state === 'running'; }
  get left() { return this.course ? Math.max(0, this.course.limit - this.time) : 0; }

  move(x, y) { if (this.course) this.queue.push({ x, y }); }

  // The cursor is gone, or jumps in a way that isn't the player's fault. Ends a
  // try without a spark. First it must survive the way it already went.
  lift(why) { if (this.course) this.queue.push({ why }); }

  update(dt) {
    if (!this.course) return;
    const steps = this.queue.length ? this.queue.splice(0) : [this.tip];
    for (const to of steps) {
      if (to?.why) this.drop(to.why); else this.step(to, dt / steps.length);
      this.clock += dt / steps.length;
    }
  }

  drop(why) {
    if (this.state === 'running') this.emit('lost', { why });
    if (this.powered) { this.state = 'ready'; this.time = 0; }
    if (this.state !== 'won') this.tip = null;
  }

  step(to, dt) {
    if (this.state === 'won') return;
    const from = this.tip ?? to;
    this.tip = to;
    if (this.state === 'over') {
      this.rest -= dt;
      if (this.rest > 0) return;
      this.state = 'ready';
      this.time = 0;
    }
    if (!to) return;
    const { start } = this.course;
    if (this.state === 'ready' && within(start, to, START * PLACED)) {
      this.state = 'armed';
      this.emit('armed');
      return;
    }
    if (this.state === 'armed' && !within(start, to, START)) {
      // Slipping off the start area the wrong way just switches the power off.
      const slipped = this.travel(from, to, dt).what;
      this.state = slipped === 'wall' || slipped === 'obstacle' ? 'ready' : 'running';
      this.time = 0;
      this.close = false;
      if (this.state === 'running') this.emit('start');
    }
    if (this.state === 'running') this.run(from, to, dt);
  }

  // Goes from one point to another while the obstacles move, and stops at the
  // first thing that happens. A step is never longer than the space around the
  // tip, so even a very fast movement can't jump through a wall.
  travel(from, to, dt) {
    const { course } = this;
    const total = Math.hypot(to.x - from.x, to.y - from.y) + course.speed * dt;
    for (let gone = 0; ;) {
      const part = total ? Math.min(1, gone / total) : 1;
      const at = { x: lerp(from.x, to.x, part), y: lerp(from.y, to.y, part) };
      const wall = wallGap(course, at);
      const obstacle = obstacleGap(course, at, this.clock + dt * part);
      const what = wall.size <= 0 ? 'wall' : obstacle.size <= 0 ? 'obstacle' : within(course.goal, at, GOAL) ? 'goal' : null;
      const gap = wall.size < obstacle.size ? wall : obstacle;
      if (what || part === 1) return { what, at, part, gap };
      gone += Math.max(1, gap.size / 2);
    }
  }

  run(from, to, dt) {
    const { what, at, part, gap } = this.travel(from, to, dt);
    const before = this.left;
    this.time += dt * part;
    this.tip = at;
    if (this.left === 0) { this.fail('time'); return; }
    if (what === 'goal') {
      this.state = 'won';
      this.emit('won', { time: this.time });
      return;
    }
    if (what) { this.fail(what, gap); return; }

    if (this.left <= HURRY && Math.ceil(this.left) < Math.ceil(before)) this.emit('tick');
    if (!this.close && gap.size < NEAR.in) { this.close = true; this.emit('close'); }
    if (gap.size > NEAR.out) this.close = false;
  }

  fail(why, at = this.tip) {
    this.state = 'over';
    this.rest = REST;
    this.emit('failed', { why, x: at.x, y: at.y, progress: progress(this.course, this.tip) });
  }
}

// --- Best times -------------------------------------------------------------

const SAVED = 'live-wire-best';

// Remembers the best time of each course, in seconds. `storage` returns the
// browser's localStorage. If that's blocked or full, times last until the page closes.
export class BestTimes {
  constructor(storage) {
    this.storage = storage;
    this.times = {};
  }

  // Reads them again every time, because the page can be open twice.
  get(id) {
    try {
      for (const [key, time] of Object.entries(JSON.parse(this.storage().getItem(SAVED)) ?? {})) {
        if (Number.isFinite(time) && time > 0) this.times[key] = Math.min(time, this.times[key] ?? Infinity);
      }
    } catch { /* only what's in memory */ }
    return this.times[id] ?? null;
  }

  // Returns whether this time is the best so far.
  add(id, time) {
    const best = this.get(id);
    if (best !== null && time >= best) return false;
    this.times[id] = time;
    try { this.storage().setItem(SAVED, JSON.stringify(this.times)); } catch { /* keep it in memory */ }
    return true;
  }
}
