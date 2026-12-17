import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCity, floorAt } from '../public/screen/city-wings/city.js';
import { CLIMB, TURN, steer, FULL_BANK, FULL_CLIMB } from '../public/screen/city-wings/flight.js';
import { DAMAGE, DOWN_TIME, Fighter, GUNS, Gunnery, Match, Pilot, forward, handFor, makeTargets, onPlane, spawnSpot } from '../public/screen/city-wings/combat.js';

const DT = 1 / 60;
const city = buildCity();
const near = (a, b, off = 0.01) => assert.ok(Math.abs(a - b) < off, `${a} is not close to ${b}`);
const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const LEVEL = { bank: 0, climb: 0 };

test('the guns are on the wings, ahead of the middle, whichever way the plane points', () => {
  const f = new Fighter(city, { name: 'a', side: 0 }).flight.begin({ x: 0, y: 200, z: 0, heading: 0 });
  const [left, right] = GUNS.map((g) => onPlane(f, g));
  near(left[0], -2.53); near(right[0], 2.53);
  assert.ok(left[2] < 0 && right[2] < 0, 'in front of the middle');
  f.heading = Math.PI / 2; // east
  const east = onPlane(f, GUNS[1]);
  near(east[2], 2.53); // the right wing now points south
  near(forward(f)[0], 1);
});

test('handFor undoes the steering of the hand', () => {
  for (const rate of [-1, -0.4, 0.3, 0.9]) near(steer(handFor(rate * TURN, 0).bank, FULL_BANK) * TURN, rate * TURN, 1e-6);
  for (const angle of [-0.7, 0.2, 0.6]) near(steer(handFor(0, angle * CLIMB).climb, FULL_CLIMB) * CLIMB, angle * CLIMB, 1e-6);
});

test('bullets fly straight ahead, hit a plane in their way, and hurt it', () => {
  const guns = new Gunnery(city);
  const a = new Fighter(city, { name: 'a', side: 0 });
  const b = new Fighter(city, { name: 'b', side: 1 });
  a.spawn({ x: 0, y: 250, z: 0, heading: 0 }, 0);
  b.spawn({ x: 0, y: 250, z: -150, heading: 0 }, 0);
  a.firing = true;
  for (let t = 0; t < 0.5; t += DT) { a.flight.update(DT, LEVEL); b.flight.update(DT, LEVEL); guns.update(DT, [a, b]); }
  const events = guns.takeEvents();
  assert.ok(events.some((e) => e.type === 'shot'));
  assert.ok(events.some((e) => e.type === 'hit' && e.to === b), 'the plane ahead is hit');
  assert.equal(b.health, 100 - DAMAGE * events.filter((e) => e.type === 'hit').length);
  assert.equal(a.hits, events.filter((e) => e.type === 'hit').length);
  assert.ok(a.shots >= 5);
});

test('a barrel roll and a fresh start let the bullets through', () => {
  const guns = new Gunnery(city);
  const a = new Fighter(city, { name: 'a', side: 0 });
  const b = new Fighter(city, { name: 'b', side: 1 });
  a.spawn({ x: 0, y: 250, z: 0, heading: 0 }, 0);
  b.spawn({ x: 0, y: 250, z: -150, heading: 0 }, 5);
  a.firing = true;
  for (let t = 0; t < 0.6; t += DT) { a.flight.update(DT, LEVEL); b.flight.update(DT, LEVEL); guns.update(DT, [a, b]); }
  assert.equal(b.health, 100);
  b.safe = 0;
  b.flight.barrelRoll(1);
  guns.takeEvents();
  for (let t = 0; t < 0.4; t += DT) { a.flight.update(DT, LEVEL); b.flight.update(DT, LEVEL); guns.update(DT, [a, b]); }
  assert.equal(b.health, 100);
  assert.ok(guns.takeEvents().some((e) => e.type === 'dodge'));
});

test('bullets stop at buildings and the ground', () => {
  const guns = new Gunnery(city);
  const a = new Fighter(city, { name: 'a', side: 0 });
  a.spawn({ x: 0, y: 250, z: 0, heading: 0 }, 0);
  a.flight.climb = -0.9; // straight down at the city
  a.firing = true;
  for (let t = 0; t < 1.5; t += DT) guns.update(DT, [a]);
  assert.ok(guns.takeEvents().some((e) => e.type === 'spark'));
  for (const b of guns.bullets) assert.ok(b.y >= floorAt(b.x, b.z) - 1);
});

test('the computer pilot chases, shoots down a plane that flies straight, and the match counts it', () => {
  const match = new Match(city, { goal: 2, level: 'ace', random: random(7) });
  const [you, bot] = match.fighters;
  const seen = [];
  for (let t = 0; t < 120 && !match.winner; t += DT) {
    match.update(DT, [LEVEL]);
    seen.push(...match.takeEvents());
    match.takeFlightEvents();
    assert.ok(bot.flight.y > floorAt(bot.flight.x, bot.flight.z) - 5, 'the bot stays above the ground');
  }
  assert.equal(match.winner, bot, 'the bot wins against a plane that does nothing');
  assert.equal(bot.kills, 2);
  assert.equal(you.deaths, 2);
  assert.ok(seen.some((e) => e.type === 'down' && e.to === you));
  assert.ok(seen.some((e) => e.type === 'back' && e.to === you), 'a plane that was shot down flies again');
});

test('every level of computer pilot can land hits', () => {
  for (const level of ['easy', 'normal', 'ace']) {
    const match = new Match(city, { goal: 1, level, random: random(3) });
    for (let t = 0; t < 90 && !match.winner; t += DT) { match.update(DT, [LEVEL]); match.takeEvents(); match.takeFlightEvents(); }
    assert.ok(match.fighters[1].hits > 0, `${level} never hit`);
  }
});

test('a shot-down plane falls for a while, then starts far from the other one', () => {
  const match = new Match(city, { names: ['a', 'b'] });
  const [a, b] = match.fighters;
  match.gunnery.down(b, a);
  assert.equal(a.kills, 1);
  for (let t = 0; t < DOWN_TIME + 0.1; t += DT) match.update(DT, [LEVEL, LEVEL]);
  assert.ok(b.alive);
  assert.ok(b.safe > 0, 'safe for a moment');
  assert.ok(Math.hypot(a.flight.x - b.flight.x, a.flight.z - b.flight.z) > 500);
  assert.ok(spawnSpot([a]));
});

test('two people can fly a duel: nobody is flown by the computer', () => {
  const match = new Match(city, { names: ['Red', 'Blue'] });
  assert.equal(match.pilot, null);
  const [red, blue] = match.fighters;
  red.firing = true;
  for (let t = 0; t < 2; t += DT) match.update(DT, [LEVEL, LEVEL]);
  assert.ok(red.shots > 10);
  assert.equal(blue.shots, 0);
});

test('targets sit near the rings and can be shot', () => {
  const targets = makeTargets(city);
  assert.equal(targets.length, city.rings.length);
  const guns = new Gunnery(city);
  const a = new Fighter(city, { name: 'a', side: 0 });
  const t = targets[0];
  a.spawn({ x: t.x, y: t.y, z: t.z + 120, heading: 0 }, 0);
  a.firing = true;
  for (let s = 0; s < 0.5; s += DT) guns.update(DT, [a], targets);
  assert.equal(t.alive, false);
  assert.ok(guns.takeEvents().some((e) => e.type === 'target'));
});

test('the pilot keeps a steady hand: no sudden full bank from one frame to the next', () => {
  const pilot = new Pilot('ace', random(5));
  const me = new Fighter(city, { name: 'bot', side: 1 });
  const you = new Fighter(city, { name: 'you', side: 0 });
  me.spawn({ x: 0, y: 150, z: -300, heading: 0 }, 0);
  you.spawn({ x: 200, y: 150, z: 0, heading: Math.PI / 2 }, 0);
  let last = 0;
  for (let t = 0; t < 5; t += DT) {
    const hand = pilot.fly(me, you, city, DT);
    assert.ok(Math.abs(hand.bank - last) < 12);
    last = hand.bank;
    me.flight.update(DT, hand);
    you.flight.update(DT, LEVEL);
  }
});
