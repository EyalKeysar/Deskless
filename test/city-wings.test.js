import test from 'node:test';
import assert from 'node:assert/strict';
import { multiply } from '../public/shared/motion.js';
import { BLOCK, BRIDGES, CEILING, EDGE, buildCity, carAt, flockAt, airshipAt, balloonY, floorAt, ground, shore, whaleAt } from '../public/screen/city-wings/city.js';
import { BOOST, CRUISE, DEAD, FINDS, FULL_BANK, FULL_CLIMB, Flight, Hand, SIZE, START, Settle, steer } from '../public/screen/city-wings/flight.js';

const DT = 1 / 60;
const DEG = Math.PI / 180;
const turn = (axis, deg) => { const q = [0, 0, 0, Math.cos(deg * DEG / 2)]; q[axis] = Math.sin(deg * DEG / 2); return q; };
// The phone: heading to the right, top edge up, and rolled clockwise seen from behind.
const hold = (heading, pitch, roll) => multiply(turn(2, -heading), multiply(turn(0, pitch), turn(1, roll)));
const near = (a, b, off = 0.5) => assert.ok(Math.abs(a - b) < off, `${a} is not close to ${b}`);
const city = buildCity();
const fly = (at) => { const f = new Flight(city); return f.begin({ ...START, ...at }); };
const go = (flight, seconds, hand, boost = false) => { for (let t = 0; t < seconds; t += DT) flight.update(DT, typeof hand === 'function' ? hand(flight, t) : hand, boost); };
const LEVEL = { bank: 0, climb: 0 };
const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// --- The hand ---

test('tilting the phone banks and climbs, from any way of holding it at the start', () => {
  for (const pitch of [-30, 0, 25, 45, 80]) {
    const hand = new Hand();
    const q = hold(40, pitch, 0);
    hand.level(q);
    hand.update(q, 0);
    near(hand.bank, 0);
    near(hand.climb, 0);
    // The same turns of the wrist, seen from a plane that flies level.
    const level = (p, r) => multiply(hold(0, p, r), turn(0, pitch));
    hand.update(level(0, 30), 100);
    near(hand.bank, 30);
    near(hand.climb, 0);
    hand.update(level(20, 0), 200);
    near(hand.climb, 20);
    near(hand.bank, 0);
  }
});

test('a phone that starts a bit crooked is level too', () => {
  const hand = new Hand();
  hand.level(hold(0, 15, 12));
  hand.update(hold(0, 15, 12), 0);
  near(hand.bank, 0);
  near(hand.climb, 0);
  hand.update(hold(0, 15, 42), 500);
  near(hand.bank, 30, 2);
});

test('climbing works both ways round', () => {
  for (const [flipped, way] of [[false, 1], [true, -1]]) {
    const hand = new Hand(flipped);
    hand.level(hold(0, 10, 0));
    hand.update(hold(0, 35, 0), 0);
    near(hand.climb, 25 * way);
    const f = fly({ y: 250, z: 0 });
    go(f, 2, hand);
    assert.ok((f.y - 250) * way > 30);
  }
});

test('turning around with the phone does nothing', () => {
  const hand = new Hand();
  hand.level(hold(0, 10, 0));
  for (let heading = 0; heading < 400; heading += 20) {
    hand.update(hold(heading, 10, 0), heading * 10);
    near(hand.bank, 0);
    near(hand.climb, 0);
  }
});

test('small tilts count as level, and steering grows smoothly to full', () => {
  assert.equal(steer(DEAD - 0.1, FULL_BANK), 0);
  assert.equal(Math.abs(steer(-DEAD, FULL_BANK)), 0);
  assert.equal(steer(FULL_BANK, FULL_BANK), 1);
  assert.equal(steer(-90, FULL_BANK), -1);
  let last = 0;
  for (let a = DEAD; a <= FULL_BANK; a++) { const s = steer(a, FULL_BANK); assert.ok(s >= last && s - last < 0.06); last = s; }
});

test('a quick flick is a barrel roll, slow banking and coming back are not', () => {
  const flicks = (angles, step) => {
    const hand = new Hand();
    hand.level(hold(0, 0, 0));
    const seen = [];
    angles.forEach((a, i) => { hand.update(hold(0, 0, a), i * step); const f = hand.takeFlick(); if (f) seen.push(f); });
    return seen;
  };
  const sweep = [...Array(15).keys()].map((i) => i * 5);
  assert.deepEqual(flicks(sweep, 16), [1]);
  assert.deepEqual(flicks(sweep.map((a) => -a), 16), [-1]);
  assert.deepEqual(flicks([...sweep, ...sweep.toReversed()], 16), [1]);
  assert.deepEqual(flicks(sweep, 50), []);
});

test('flying waits until the phone is held still', () => {
  const settle = new Settle();
  for (let t = 0; t < 3; t += DT) assert.ok(settle.update(hold(0, 40 * Math.sin(t * 4), 0), DT) < 1);
  let t = 0;
  while (settle.update(hold(0, 10, 0), DT) < 1) t += DT;
  assert.ok(t > 0.5 && t < 1.2, `${t} s`);
  const shaky = new Settle();
  for (t = 0; shaky.update(hold(0, 40 * Math.sin(t * 4), 0), DT) < 1; t += DT);
  assert.ok(t < 7, 'it starts anyway in the end');
});

// --- The plane ---

test('a level phone flies straight and level', () => {
  const f = fly({ y: 250 });
  go(f, 10, LEVEL);
  near(f.x, 0);
  near(f.y, 250);
  near(f.z, START.z - CRUISE * 10, 5);
});

test('banking right turns right, and full bank makes a tight circle', () => {
  const f = fly({ y: 250, z: 0 });
  go(f, 1, { bank: FULL_BANK, climb: 0 });
  assert.ok(f.heading > 0.5 && f.x > 0);
  let wide = 0;
  go(f, 8, (p) => { wide = Math.max(wide, Math.abs(p.x)); return { bank: FULL_BANK, climb: 0 }; });
  assert.ok(wide < 130, `${wide} m`);
  const left = fly({ y: 250, z: 0 });
  go(left, 1, { bank: -FULL_BANK, climb: 0 });
  assert.ok(left.heading < -0.5);
});

test('tipping up climbs, tipping down dives, and letting go levels out', () => {
  const f = fly({ y: 250, z: 0 });
  go(f, 2, { bank: 0, climb: 25 });
  assert.ok(f.y > 290);
  go(f, 1, LEVEL);
  const { y } = f;
  go(f, 2, LEVEL);
  near(f.y, y, 1);
  go(f, 2, { bank: 0, climb: -25 });
  assert.ok(f.y < y - 40);
});

test('boost is faster, and lets go again', () => {
  const f = fly({ y: 250 });
  go(f, 3, LEVEL, true);
  near(f.speed, BOOST, 3);
  go(f, 4, LEVEL);
  near(f.speed, CRUISE, 3);
});

// --- The edges of the world ---

test('the wind turns the plane back, whatever the hand does', () => {
  for (const bank of [-FULL_BANK, -15, 0, 15, FULL_BANK]) {
    for (const boost of [false, true]) {
      const f = fly({ x: 1500, z: 300, y: 200, heading: Math.PI / 2 });
      let far = 0, back = false;
      go(f, 60, (p) => { far = Math.max(far, Math.hypot(p.x, p.z)); if (far > EDGE && Math.hypot(p.x, p.z) < EDGE) back = true; return { bank, climb: 0 }; }, boost);
      assert.ok(far < EDGE + 420, `${far} m out with bank ${bank}`);
      if (far > EDGE) assert.ok(back);
    }
  }
});

test('the plane stays over the ground and the streets, and under the ceiling', () => {
  const f = fly({ z: 1000, y: 200 });
  go(f, 60, (p) => { assert.ok(p.y > floorAt(p.x, p.z) - 4.1 && p.y > ground(p.x, p.z) + 2, `at ${p.y}`); return { bank: 0, climb: -90 }; }, true);
  // Over a street, even a full dive ends well above the cars.
  const s = fly({ x: -300, z: 700, y: 200 });
  let low = 999;
  go(s, 12, (p) => { low = Math.min(low, p.y); return { bank: 0, climb: -90 }; }, true);
  assert.ok(low > 7.5, `${low} m`);
  go(f, 40, { bank: 0, climb: 60 }, true);
  assert.ok(f.y > CEILING - 60 && f.y <= CEILING + 20);
});

// --- Bumping into things ---

const free = (f) => { const hit = city.solids.touch(f.x, f.y, f.z, SIZE - 0.2); assert.ok(!hit, `inside a ${hit?.solid.type} at ${f.x}, ${f.y}, ${f.z}`); };

test('flying into a wall at full boost bounces off it and goes on', () => {
  const tall = city.boxes.filter((b) => b.y === 0 && b.h > 60 && b.w > 30).slice(0, 25);
  assert.ok(tall.length > 10);
  for (const b of tall) {
    for (const heading of [0, 0.7, Math.PI / 2, Math.PI, -2.2]) {
      const f = fly({ x: b.x - Math.sin(heading) * 75, z: b.z + Math.cos(heading) * 75, y: 45, heading });
      for (let i = 0; i < 300 && city.solids.touch(f.x, f.y, f.z, SIZE); i++) f.y++;
      f.boost = 1;
      f.speed = BOOST;
      let bumps = 0;
      go(f, 8, (p) => { free(p); bumps += p.takeEvents().filter((e) => e.type === 'bump').length; return LEVEL; }, true);
      assert.ok(Math.hypot(f.x - b.x, f.z - b.z) > 100, 'it left');
      assert.ok(bumps < 14, `${bumps} bumps`);
    }
  }
});

test('long wild flights never get stuck or end up inside anything', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const roll = random(seed * 7919);
    const f = fly({ x: 225, z: 225, y: 60 });
    let hand = LEVEL, boost = false, next = 0, spot = { x: f.x, z: f.z }, checked = 0;
    go(f, 180, (p, t) => {
      free(p);
      assert.ok(Math.hypot(p.x, p.z) < EDGE + 450);
      if (t > next) { next = t + roll() * 3; hand = { bank: (roll() - 0.5) * 120, climb: (roll() - 0.55) * 70 }; boost = roll() < 0.5; if (roll() < 0.1) p.barrelRoll(roll() < 0.5 ? 1 : -1); }
      spot.far = Math.max(spot.far ?? 0, Math.hypot(p.x - spot.x, p.z - spot.z));
      if (t - checked > 8) { assert.ok(spot.far > 25, `stuck at ${p.x}, ${p.y}, ${p.z}`); spot = { x: p.x, z: p.z }; checked = t; }
      return hand;
    }, seed % 2 === 0);
  }
});

test('leaning into a wall all the time still gets along', () => {
  for (const bank of [-FULL_BANK, -20, 20, FULL_BANK]) {
    const f = fly({ x: 225, z: 300, y: 40 });
    const seen = new Set();
    go(f, 30, (p) => { free(p); seen.add(`${Math.round(p.x / 30)},${Math.round(p.z / 30)}`); return { bank, climb: -10 }; }, true);
    assert.ok(seen.size > 12);
  }
});

// --- Things to find ---

// Steers like a person would: towards a spot, with the same hand limits.
const towards = (f, p) => {
  const to = Math.atan2(p.x - f.x, -(p.z - f.z));
  const off = Math.atan2(Math.sin(to - f.heading), Math.cos(to - f.heading));
  const rise = Math.atan2(p.y - f.y, Math.hypot(p.x - f.x, p.z - f.z));
  return { bank: Math.max(-40, Math.min(40, (off / DEG) * 1.6)), climb: Math.max(-32, Math.min(32, (rise / DEG) * 1.5)) };
};

test('every ring can be flown through without a bump', () => {
  city.rings.forEach((ring, i) => {
    const a = ring.way * DEG;
    const f = fly({ x: ring.x - Math.sin(a) * 90, y: ring.y + 4, z: ring.z + Math.cos(a) * 90, heading: a });
    for (let t = 0; t < 3 && !f.rings.has(i); t += DT) f.update(DT, towards(f, ring));
    assert.ok(f.rings.has(i), `ring ${i}`);
    go(f, 0.5, LEVEL);
    assert.ok(!f.takeEvents().some((e) => e.type === 'bump'), `ring ${i} has something in the way`);
  });
});

test('everything on the list can be found', () => {
  const found = new Set();
  const trip = (at, hand, seconds, boost) => {
    const f = fly(at);
    f.time = at.time ?? 0;
    go(f, seconds, hand, boost);
    for (const id of f.found) found.add(id);
    return f;
  };
  // Up the whole river, under every bridge.
  const river = trip({ z: 900, y: 20 }, (f) => {
    const next = city.rings.slice(0, 7).find((r) => r.z < f.z - 30) ?? { x: 0, y: 10, z: f.z - 200 };
    return towards(f, { ...next, y: 8 });
  }, 36);
  assert.equal(river.under.size, BRIDGES.length);
  assert.ok(river.found.has('bridges') && river.found.has('river'));
  trip({ x: 375, z: 120, y: 40 }, (f) => towards(f, { x: 375, y: 40, z: f.z - 60 }), 5);
  trip({ x: 600, z: -440, y: 75 }, (f) => towards(f, { x: 600, y: f.z > -530 ? 60 : 12, z: f.z - 50 }), 4);
  for (const spot of [city.clock, city.lighthouse]) trip({ x: spot.x - 75, z: spot.z, y: 95 }, (f) => {
    const a = Math.atan2(f.z - spot.z, f.x - spot.x) + 0.5;
    return towards(f, { x: spot.x + Math.cos(a) * 75, z: spot.z + Math.sin(a) * 75, y: 95 });
  }, 14);
  trip({ x: 600, z: 450, y: 125 }, LEVEL, 3);
  trip({ z: 0, y: 250 }, { bank: 20, climb: 20 }, 12);
  trip({ x: -60, z: 1000, y: 60 }, (f) => towards(f, flockAt(city.birds[0], f.time)), 30);
  trip({ x: -520, z: 560, y: 170 }, (f) => towards(f, { ...city.balloons[0], y: balloonY(city.balloons[0], f.time) }), 4);
  trip({ z: 0, y: 238 }, (f) => towards(f, airshipAt(f.time)), 40, true);
  trip({ x: -800, z: 900, y: 60 }, (f) => towards(f, { ...whaleAt(city.whale, f.time), y: 30 }), 40);
  const roll = fly({ y: 250 });
  roll.barrelRoll(1);
  found.add([...roll.found][0]);
  assert.deepEqual(FINDS.map((f) => f.id).filter((id) => !found.has(id)), []);
});

test('a find counts once, and is remembered from an earlier flight', () => {
  const f = new Flight(city, ['roll', 'nonsense']);
  f.barrelRoll(1);
  assert.equal(f.takeEvents().filter((e) => e.type === 'find').length, 0);
  assert.deepEqual([...f.found], ['roll']);
});

// --- The city ---

test('cars never meet at a crossing, and stay on dry streets', () => {
  for (let time = 0; time < 24; time += 0.5) {
    const crossing = new Map();
    for (const car of city.cars) {
      const at = carAt(car, time);
      if (at.size < 0.2) continue;
      if (!car.road.bridge) assert.ok(shore(at.x, at.z) > 5);
      const cx = Math.round(at.x / BLOCK), cz = Math.round(at.z / BLOCK);
      if (Math.abs(at.x - cx * BLOCK) > 10 || Math.abs(at.z - cz * BLOCK) > 10) continue;
      const key = `${cx},${cz}`;
      assert.ok((crossing.get(key) ?? car.road.along) === car.road.along, `cars cross at ${key}`);
      crossing.set(key, car.road.along);
    }
  }
});

test('buildings stand on land, next to the streets', () => {
  for (const b of city.boxes) {
    if (b.y !== 0 || b.h < 5) continue;
    assert.ok(shore(b.x, b.z) > 0, `a building in the water at ${b.x}, ${b.z}`);
  }
});
