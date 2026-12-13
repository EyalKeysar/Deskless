// The lakes, the flight of a stone and the turns of Skipping Stones, with no
// drawing. Distances are in meters: x to the right, y up, z out over the lake.

import { faults } from './skipping-throw.js';

const DEG = Math.PI / 180;
const G = 9.8;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export const POINTS = { bounce: 10, meter: 1, lily: 20, bell: 40, lantern: 30, allLit: 100, duck: -20, shore: 100 };
export const PLAYERS = ['Red', 'Blue', 'Yellow', 'Green'];

const HAND = { y: 0.75, z: 0.6 };   // where the stone leaves the hand
const SPEED = { min: 6, more: 10.3 }; // a perfect flick gives both
const HOP = 8.6 * DEG;       // how steeply a stone leaves the water
const DYING = 5;             // slower than this it stops hopping
const SKIM = 0.95;           // seconds it slides on the water, about to sink
const LOW = 0.75;            // things on the water reach this high

// How close the stone has to come to something.
const REACH = { bell: 1.25, lantern: 1.2, duck: 0.75, rock: 0.95, near: 2 };

const lily = (x, z, r = 1.7) => ({ type: 'lily', x, z, r });
const bell = (x, z) => ({ type: 'bell', x, z });
const rock = (x, z) => ({ type: 'rock', x, z });
const lantern = (x, z) => ({ type: 'lantern', x, z });
const duck = (x, z, range, speed) => ({ type: 'duck', x, z, range, speed });

export const LAKES = [
  {
    id: 'mirror', name: 'Mirror Lake', text: 'Calm and open. Aim for the bells and the far shore.',
    shore: 58, half: 27,
    things: [bell(0, 27), bell(-9, 33), bell(9.5, 37), bell(3, 45), lily(-4.5, 21), lily(5, 24), lily(-5.5, 43, 2)],
  },
  {
    id: 'ducks', name: 'Duck Pond', text: 'The ducks were here first. Find a way between them.',
    shore: 60, half: 27,
    things: [
      duck(-1, 16, 4.5, 0.5), duck(3, 25, 6, -0.42), duck(-4, 36, 7, 0.36), duck(5, 46, 5, -0.5),
      bell(0, 31), bell(8, 34), bell(-9, 42), rock(-8.5, 22), rock(10, 27),
      lily(-3.5, 20.5, 1.9), lily(6.5, 18.5, 1.9), lily(1.5, 41, 2),
    ],
  },
  {
    id: 'lanterns', name: 'Lantern Bay', text: 'Night falls. Light every lantern before your stones run out.',
    shore: 62, half: 27,
    things: [
      lantern(-6.5, 19), lantern(-8.2, 27), lantern(0.5, 24), lantern(1, 36), lantern(8.5, 23), lantern(11.5, 32), lantern(-12, 37), lantern(4.5, 45),
      rock(4.6, 27), rock(-3.8, 31), lily(-3, 16.5, 1.8), lily(5, 17, 1.8), lily(-2, 45, 2),
    ],
  },
];

// Where something is now. Ducks swim to and fro.
export function placeOf(thing, time) {
  if (thing.type !== 'duck') return { x: thing.x, z: thing.z, heading: 0 };
  const at = time * thing.speed;
  return { x: thing.x + thing.range * Math.sin(at), z: thing.z + 0.8 * Math.sin(at * 1.7), heading: Math.sign(Math.cos(at) * thing.speed) };
}

// One stone, from the hand to the bottom of the lake.
export class Flight {
  constructor(lake, thrown, { random = Math.random, lit = new Set() } = {}) {
    Object.assign(this, { lake, thrown, random, lit, events: [], hit: new Set() });
    const fault = faults(thrown);
    const tilt = Math.max(fault.steep, fault.down, fault.high * 0.8, fault.back * 0.8);
    this.wobble = Math.max(tilt, fault.edge, fault.hard);
    this.ruined = Math.max(fault.steep, fault.down, fault.high, fault.back, fault.edge) >= 1;
    this.v = SPEED.min + SPEED.more * (1 - 0.65 * fault.soft) * (1 - 0.35 * fault.hard);
    this.keep = 0.93 - 0.17 * tilt - 0.1 * fault.edge - 0.05 * fault.hard - 0.02 * fault.soft;
    this.spin = 1 - Math.max(this.wobble, fault.soft); // what is left to save it at the end
    this.way = (thrown.aim + thrown.pull) * DEG;       // direction, clockwise from straight ahead
    this.curve = Math.sign(thrown.bank) * fault.edge * 2.2 * DEG; // per meter

    this.x = 0;
    this.y = HAND.y;
    this.z = HAND.z;
    this.vy = this.v * Math.tan(clamp(thrown.slope, -40, 50) * 0.45 * DEG);
    this.state = 'air'; // air -> skim -> air ... -> done
    this.bounces = 0;
    this.saves = 0;
    this.points = 0;
    this.time = 0;
    this.why = null;
  }

  get meters() { return Math.max(0, Math.hypot(this.x, this.z - HAND.z)); }

  emit(type, data = {}) { this.events.push({ type, x: this.x, z: this.z, ...data }); }

  earn(type) {
    this.points += POINTS[type];
    return POINTS[type];
  }

  // `clock` is the lake's own time, which moves the ducks.
  update(dt, clock) {
    for (let left = dt; left > 0 && this.state !== 'done'; left -= 1 / 240) this.step(Math.min(left, 1 / 240), clock);
  }

  step(dt, clock) {
    this.time += dt;
    if (this.state === 'skim') {
      this.left -= dt;
      this.v = Math.max(1, this.v - 4.2 * dt);
    } else {
      this.vy -= G * dt;
      this.y += this.vy * dt;
      this.way += this.curve * this.v * dt;
    }
    this.x += Math.sin(this.way) * this.v * dt;
    this.z += Math.cos(this.way) * this.v * dt;

    if (this.z >= this.lake.shore) { this.emit('shore', { points: this.earn('shore') }); this.end('shore'); return; }
    if (Math.abs(this.x) > this.lake.half - 1 || this.z < 0) { this.end('reeds'); return; }
    this.meet(clock);
    if (this.state === 'done') return;
    if (this.state === 'skim' && this.left <= 0) this.lastChance();
    if (this.state === 'air' && this.y <= 0 && this.vy < 0) this.touch();
  }

  // Things the stone runs into or only just misses.
  meet(clock) {
    if (this.y > LOW) return;
    for (const thing of this.lake.things) {
      if (thing.type === 'lily' || this.hit.has(thing)) continue;
      const at = placeOf(thing, clock);
      const gap = Math.hypot(at.x - this.x, at.z - this.z);
      if (thing.type === 'duck' && gap < REACH.near && !this.scared?.has(thing)) {
        (this.scared ??= new Set()).add(thing);
        this.emit('near', { thing });
      }
      if (gap > REACH[thing.type]) continue;
      this.hit.add(thing);
      if (thing.type === 'rock') { this.emit('rock', { thing }); this.end('rock'); return; }
      if (thing.type === 'bell') this.emit('bell', { thing, points: this.earn('bell') });
      if (thing.type === 'duck') {
        this.emit('duck', { thing, points: this.earn('duck') });
        this.v *= 0.7;
        this.way += (this.x < at.x ? -1 : 1) * 9 * DEG;
      }
      if (thing.type === 'lantern' && !this.lit.has(thing)) {
        this.lit.add(thing);
        this.emit('lantern', { thing, points: this.earn('lantern') });
        if (this.lake.things.every((t) => t.type !== 'lantern' || this.lit.has(t))) this.emit('allLit', { points: this.earn('allLit') });
      }
    }
  }

  // The stone touches the water.
  touch() {
    this.y = 0;
    if (this.ruined) { this.end('plop'); return; }
    const pad = this.lake.things.find((t) => t.type === 'lily' && Math.hypot(t.x - this.x, t.z - this.z) < t.r);
    if (pad) {
      this.bounce(1.04, 13 * DEG);
      this.emit('lily', { thing: pad, points: this.earn('lily') });
      return;
    }
    // Coming down steeply costs more. The first touch has the most to lose.
    const steep = Math.atan2(-this.vy, this.v) / DEG;
    const keep = this.keep * (1 - clamp((steep - 14) * 0.012, 0, 0.35));
    this.bounce(keep * (0.985 + 0.03 * this.random()), HOP * (0.92 + 0.16 * this.random()));
    if (this.v < DYING) this.skim();
  }

  bounce(keep, angle) {
    this.v *= keep;
    this.vy = this.v * Math.tan(angle);
    this.bounces++;
    this.earn('bounce');
    this.emit('bounce', { n: this.bounces, speed: this.v });
  }

  // Nearly dead: it slides along the water. It may still hop once more.
  skim() {
    this.state = 'skim';
    this.y = 0;
    this.vy = 0;
    this.left = SKIM * (0.8 + 0.4 * this.random());
    this.emit('skim');
  }

  lastChance() {
    const chance = [0.2 + 0.5 * this.spin, 0.1 + 0.35 * this.spin, 0.15 * this.spin][this.saves] ?? 0;
    if (this.random() >= chance) { this.end('sink'); return; }
    this.saves++;
    this.state = 'air';
    this.v = 3.6;
    this.bounce(1, 24 * DEG);
    this.emit('save');
  }

  end(why) {
    this.state = 'done';
    this.why = why;
    this.points += Math.floor(this.meters) * POINTS.meter;
    this.emit('end', { why });
  }
}

const RESULT = 3.4; // seconds to look at a result

// Whose turn it is and who has how many points.
export class SkippingGame {
  constructor(random = Math.random) {
    this.random = random;
    this.events = [];
    this.time = 0;
    this.lake = LAKES[0];
    this.state = 'menu'; // menu -> aim -> fly -> result -> aim ... -> over
    this.players = [];
    this.flight = null;
  }

  start(lake, players = 1) {
    this.lake = lake;
    this.each = players === 1 ? 5 : 3; // stones per player
    this.players = Array.from({ length: players }, (_, i) => ({ name: PLAYERS[i], points: 0, throws: [], lit: new Set(), hand: 0 }));
    this.now = 0;
    this.flight = null;
    this.state = 'aim';
    this.emit('turn', { first: true });
  }

  get player() { return this.players[this.now]; }

  // The most bounces, then the furthest, of all throws in this game.
  get best() { return this.players.flatMap((p) => p.throws).reduce((a, b) => (better(b, a) ? b : a), null); }

  // The players from most to fewest points.
  get ranking() { return [...this.players].sort((a, b) => b.points - a.points); }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  takeEvents() { return this.events.splice(0); }

  throw(thrown) {
    if (this.state !== 'aim') return false;
    this.player.hand = thrown.way;
    this.flight = new Flight(this.lake, thrown, { random: this.random, lit: this.player.lit });
    this.state = 'fly';
    this.emit('throw', { thrown });
    return true;
  }

  update(dt) {
    this.time += dt;
    if (this.state === 'fly') {
      this.flight.update(dt, this.time);
      this.events.push(...this.flight.events.splice(0));
      if (this.flight.state === 'done') this.score();
    } else if (this.state === 'result') {
      this.timer -= dt;
      if (this.timer <= 0) this.next();
    }
  }

  score() {
    const { bounces, meters, points, why, thrown } = this.flight;
    const result = { bounces, meters: Math.floor(meters), points: Math.max(0, points), why, thrown };
    this.player.throws.push(result);
    this.player.points += result.points;
    this.state = 'result';
    this.timer = RESULT;
    this.emit('result', { result });
  }

  next() {
    const before = this.now;
    this.now = (this.now + 1) % this.players.length;
    this.flight = null;
    if (this.player.throws.length >= this.each) {
      this.state = 'over';
      this.emit('over');
      return;
    }
    this.state = 'aim';
    this.emit('turn', { first: false, pass: this.now !== before });
  }
}

export const better = (a, b) => !b || a.bounces > b.bounces || (a.bounces === b.bounces && a.meters > b.meters);
