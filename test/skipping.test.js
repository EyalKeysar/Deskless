import test from 'node:test';
import assert from 'node:assert/strict';
import { multiply } from '../public/shared/motion.js';
import { ThrowReader, advice, faults } from '../public/screen/skipping-throw.js';
import { Flight, LAKES, POINTS, SkippingGame, better, placeOf } from '../public/screen/skipping-lake.js';

// --- A pretend hand ---------------------------------------------------------

const DEG = Math.PI / 180;
const axis = (x, y, z, deg) => { const s = Math.sin(deg * DEG / 2); return [x * s, y * s, z * s, Math.cos(deg * DEG / 2)]; };
// heading to the right, top edge up, right edge down: all above 0.
const hold = ({ heading = 0, pitch = 0, roll = 0 }) => multiply(axis(0, 0, 1, -heading), multiply(axis(1, 0, 0, pitch), axis(0, 1, 0, roll)));
const ease = (u) => u - Math.sin(2 * Math.PI * u) / (2 * Math.PI);

// Plays a list of poses to reach, each with its time in ms, at 60 readings per
// second with a slightly shaking hand. Returns every event.
function act(reader, steps, { from = {}, center = 0, shake = 0.15, ms = reader.testClock ?? 1000, rate = 1000 / 60 } = {}) {
  let pose = { heading: 0, pitch: 0, roll: 0, ...from };
  const events = [];
  let seed = 7;
  const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 2 * shake; };
  for (const { time, ...to } of steps) {
    const goal = { ...pose, ...to };
    const begin = ms;
    for (; ms < begin + time; ms += rate) {
      const u = ease(Math.min(1, (ms - begin) / time));
      const now = Object.fromEntries(Object.keys(pose).map((k) => [k, pose[k] + (goal[k] - pose[k]) * u + noise()]));
      const event = reader.update(hold({ ...now, heading: now.heading + center / DEG }), ms, center);
      if (event) events.push(event);
    }
    pose = goal;
  }
  reader.testClock = ms;
  return events;
}
const still = { time: 1100 };
const types = (events) => events.map((e) => e.type);
// Pulls back to one side, then flicks across. way -1 is a right hand's throw.
const flick = (way, { back = 45, through = 40, time = 330, ...to } = {}) => [
  still, { heading: -way * back, time: 450 }, { heading: way * through, time, ...to }, { time: 500 },
];
function thrown(steps, options) {
  const events = act(new ThrowReader(), steps, options);
  assert.deepEqual(types(events), ['ready', 'throw']);
  return events[1];
}

// --- Reading throws ---------------------------------------------------------

test('a flat, gentle flick of either hand is a perfect throw', () => {
  for (const way of [-1, 1]) {
    for (const center of [0, 2, -3.1]) {
      const t = thrown(flick(way), { center });
      assert.equal(t.way, way);
      assert.ok(Math.abs(t.slope) < 6 && Math.abs(t.nose) < 8 && Math.abs(t.bank) < 8, JSON.stringify(t));
      assert.ok(Math.abs(t.aim) < 2 && t.pull === 0);
      assert.equal(advice(t).name, 'perfect');
    }
  }
});

test('it also works with no pulling back, with a shaky hand and with slow readings', () => {
  for (const way of [-1, 1]) {
    assert.equal(thrown([still, { heading: way * 75, time: 300 }, { time: 600 }]).way, way);
    // Springing back after the flick is not another throw.
    assert.equal(thrown([still, { heading: way * 75, time: 280 }, { heading: way * 20, time: 450 }, { time: 500 }]).way, way);
    assert.equal(advice(thrown(flick(way), { shake: 0.4 })).name, 'perfect');
    assert.equal(thrown(flick(way), { rate: 33 }).way, way);
  }
});

test('the stone goes where the phone pointed while it was still', () => {
  for (const aim of [-18, -6, 11, 20]) {
    const t = thrown([{ heading: aim, time: 500 }, still, { heading: aim + 40, time: 450 }, { heading: aim - 45, time: 330 }, { time: 500 }]);
    assert.ok(Math.abs(t.aim - aim) < 2, `${aim} became ${t.aim}`);
  }
});

test('pulling back fast is not the throw, the flick after it is', () => {
  for (const way of [-1, 1]) {
    const t = thrown([still, { heading: -way * 60, time: 260 }, { heading: way * 50, time: 260 }, { time: 500 }]);
    assert.equal(t.way, way);
  }
  // Once the hand is known, a pause after pulling back is fine too.
  const reader = new ThrowReader();
  reader.reset({ hand: -1 });
  const events = act(reader, [still, { heading: 60, time: 260 }, { time: 500 }, { heading: -50, time: 260 }, still]);
  assert.deepEqual(types(events).slice(0, 2), ['ready', 'throw']);
  assert.equal(events[1].way, -1);
});

test('movements that are not throws are ignored', () => {
  const never = (name, steps, from) => {
    const events = act(new ThrowReader(), steps, { from });
    assert.ok(!types(events).includes('throw'), `${name}: ${JSON.stringify(events)}`);
    return events;
  };
  never('no holding still first', [{ heading: 45, time: 400 }, { heading: -45, time: 300 }, { heading: 30, time: 300 }]);
  never('slow aiming', [still, { heading: 20, time: 700 }, { heading: -20, time: 900 }, { heading: 0, time: 700 }]);
  never('raising the arm', [still, { pitch: 80, time: 350 }, { time: 600 }]);
  never('lowering the arm', [still, { pitch: -80, time: 350 }, { time: 600 }]);
  never('twisting the wrist', [still, { roll: 100, time: 250 }, { roll: 0, time: 250 }, { time: 400 }]);
  never('handing it over', [still, { heading: 70, pitch: -40, roll: 50, time: 900 }, { time: 600 }, { heading: 0, pitch: 0, roll: 0, time: 1200 }]);
  never('on its side', [{ time: 3000 }], { roll: 70 });
  const lazy = never('a slow swing', [still, { heading: 45, time: 900 }, { heading: -45, time: 1000 }, { time: 2500 }]);
  assert.equal(lazy.find((e) => e.type === 'unready').why, 'soft');
});

test('changing your mind and coming back keeps the stone ready', () => {
  const events = act(new ThrowReader(), [still, { heading: 30, time: 700 }, { heading: 0, time: 700 }, still, ...flick(-1).slice(1)]);
  assert.deepEqual(types(events), ['ready', 'throw']);
});

test('a long gap in the readings starts over', () => {
  const reader = new ThrowReader();
  act(reader, [still]);
  assert.equal(reader.state, 'ready');
  reader.testClock += 2000;
  act(reader, [{ time: 50 }]);
  assert.equal(reader.state, 'settle');
});

test('a phone clock that starts again starts over, and keeps listening', () => {
  const reader = new ThrowReader();
  act(reader, [still]);
  reader.testClock = 200; // the phone page was reloaded
  assert.deepEqual(types(act(reader, flick(1))), ['ready', 'throw']);
});

test('bad throws are explained in plain words', () => {
  const says = (steps, name) => assert.equal(advice(thrown(steps)).name, name);
  const chop = (pitch) => [still, { heading: 45, pitch: -pitch / 2, time: 450 }, { heading: -40, pitch: pitch / 2, time: 330 }, { time: 500 }];
  for (const way of [-1, 1]) {
    says(flick(way, { time: 200 }), 'perfect');
    says(flick(way, { back: 60, through: 60, time: 170 }), 'hard');
    says(flick(way, { back: 35, through: 35, time: 480 }), 'soft');
    for (const roll of [1, -1]) {
      const t = thrown([still, { heading: -way * 45, roll: roll * 28, time: 450 }, { heading: way * 40, time: 330 }, { time: 500 }]);
      assert.equal(advice(t).name, 'edge');
      assert.match(advice(t).text, roll > 0 ? /right/ : /left/);
      assert.equal(Math.sign(t.bank), Math.sign(roll));
    }
  }
  says(chop(-70), 'steep');
  says(chop(70), 'high');
});

test('swinging harder than a gentle flick never helps', () => {
  const t = { slope: 0, nose: 0, bank: 0, aim: 0, pull: 0, way: -1 };
  const open = { ...LAKES[0], things: [], shore: 999 };
  const far = (speed) => { const f = new Flight(open, { ...t, speed }, { random: () => 0.5 }); f.update(60, 0); return f.meters; };
  assert.equal(faults({ ...t, speed: 400 }).soft, 0);
  assert.equal(far(400), far(750));
  assert.ok(far(250) < far(330) && far(330) < far(400));
  assert.ok(far(1000) < far(750) * 0.8 && far(1400) < far(1000));
});

// --- The stone --------------------------------------------------------------

const PERFECT = { speed: 450, slope: 0, nose: 0, bank: 0, aim: 0, pull: 0, way: -1 };
const OPEN = { ...LAKES[0], things: [], shore: 999 };
const WORN = () => 0.5;
function fly(lake, thrown, { random = WORN, lit, clock = 0 } = {}) {
  const flight = new Flight(lake, { ...PERFECT, ...thrown }, { random, lit });
  for (let t = 0; t < 40 && flight.state !== 'done'; t += 1 / 60) flight.update(1 / 60, clock);
  assert.equal(flight.state, 'done');
  return flight;
}
const seen = (flight, type) => flight.events.filter((e) => e.type === type);

test('a perfect stone hops many times, quicker and quicker', () => {
  const flight = new Flight(OPEN, PERFECT, { random: WORN });
  const times = [];
  for (let t = 0; flight.state === 'air'; t += 1 / 240) {
    flight.update(1 / 240, 0);
    if (flight.events.splice(0).some((e) => e.type === 'bounce')) times.push(t);
    assert.ok(flight.y < 1.2);
  }
  assert.ok(times.length >= 13, `${times.length} bounces`);
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i] < gaps[i - 1] + 0.005);
  assert.ok(gaps[0] > 2.5 * gaps.at(-1));
  assert.equal(flight.state, 'skim');
});

test('a dying stone may hop once more, but not for ever', () => {
  const lucky = fly(OPEN, {}, { random: () => 0 });
  assert.equal(seen(lucky, 'save').length, 3);
  const unlucky = fly(OPEN, {}, { random: () => 0.99 });
  assert.equal(seen(unlucky, 'save').length, 0);
  assert.equal(unlucky.why, 'sink');
});

test('too steep or on its edge sinks at the first touch', () => {
  for (const bad of [{ slope: -45 }, { nose: -40 }, { bank: 55 }, { bank: -55 }, { slope: 50 }]) {
    const flight = fly(OPEN, bad);
    assert.equal(flight.why, 'plop');
    assert.equal(flight.bounces, 0);
  }
  const better = fly(OPEN, {});
  for (const worse of [{ slope: -28 }, { slope: 34 }, { nose: 40 }, { bank: 30 }]) {
    const flight = fly(OPEN, worse);
    assert.ok(flight.bounces > 2 && flight.bounces < better.bounces, `${JSON.stringify(worse)} ${flight.bounces}`);
  }
});

test('a tilted stone curves to that side', () => {
  assert.ok(fly(OPEN, { bank: 30 }).x > 4);
  assert.ok(fly(OPEN, { bank: -30 }).x < -4);
  assert.ok(Math.abs(fly(OPEN, { bank: 10 }).x) < 0.01);
  assert.equal(fly({ ...OPEN, half: 12 }, { aim: 20 }).why, 'reeds');
});

test('bells, lanterns, ducks, lilies, rocks and the shore', () => {
  const lakeWith = (...things) => ({ ...OPEN, things });
  const plain = fly(OPEN, {});
  assert.equal(plain.points, plain.bounces * POINTS.bounce + Math.floor(plain.meters));

  const bell = fly(lakeWith({ type: 'bell', x: 0, z: 20 }), {});
  assert.equal(bell.points, plain.points + POINTS.bell);

  const lamps = [{ type: 'lantern', x: 0, z: 15 }, { type: 'lantern', x: 0, z: 25 }];
  const lit = new Set();
  const first = fly(lakeWith(...lamps), {}, { lit });
  assert.equal(seen(first, 'allLit').length, 1);
  assert.equal(seen(fly(lakeWith(...lamps), {}, { lit }), 'lantern').length, 0, 'a lit lantern counts once');

  const duck = fly(lakeWith({ type: 'duck', x: 0.3, z: 20, range: 0, speed: 0 }), {});
  assert.equal(seen(duck, 'duck').length, 1);
  assert.ok(duck.x < -0.5 && duck.points < plain.points);
  const missed = fly(lakeWith({ type: 'duck', x: 1.5, z: 20, range: 0, speed: 0 }), {});
  assert.equal(seen(missed, 'near').length, 1);
  assert.equal(missed.points, plain.points);

  const spot = seen(plain, 'bounce')[3];
  const lily = fly(lakeWith({ type: 'lily', x: 0, z: spot.z, r: 1 }), {});
  assert.equal(seen(lily, 'lily').length, 1);
  assert.ok(lily.meters > plain.meters);

  assert.equal(fly(lakeWith({ type: 'rock', x: 0, z: 20 }), {}).why, 'rock');
  const across = fly({ ...OPEN, shore: 30 }, {});
  assert.equal(across.why, 'shore');
  assert.ok(across.points > POINTS.shore);
});

test('a perfect throw gets close to every far shore, and no thing is out of reach', () => {
  for (const lake of LAKES) {
    const flight = fly({ ...lake, things: [], shore: 999 }, {}, { random: () => 0.9 });
    assert.ok(flight.meters > lake.shore - 9, `${lake.id}: ${flight.meters}`);
    for (const thing of lake.things) {
      const { x, z } = placeOf(thing, 3);
      assert.ok(z < lake.shore - 4 && Math.abs(x) < lake.half - 4);
      assert.ok(Math.abs(Math.atan2(x, z)) < 22 * DEG);
    }
  }
});

// --- Turns ------------------------------------------------------------------

function playOut(game, thrown = {}) {
  assert.ok(game.throw({ ...PERFECT, ...thrown }));
  assert.equal(game.throw(PERFECT), false, 'one stone at a time');
  while (game.state === 'fly') game.update(1 / 60);
  while (game.state === 'result') game.update(1 / 60);
}

test('one player throws five stones and keeps the best', () => {
  const game = new SkippingGame(WORN);
  game.start(LAKES[0], 1);
  for (let i = 0; i < 5; i++) playOut(game, { slope: i === 2 ? 0 : -30 });
  assert.equal(game.state, 'over');
  const [player] = game.players;
  assert.equal(player.throws.length, 5);
  assert.equal(player.points, player.throws.reduce((sum, t) => sum + t.points, 0));
  assert.equal(game.best, player.throws[2]);
});

test('friends take turns and the most points win', () => {
  const game = new SkippingGame(WORN);
  game.start(LAKES[1], 3);
  const order = [];
  while (game.state !== 'over') {
    order.push(game.player.name);
    playOut(game, { aim: 15, slope: game.player.name === 'Blue' ? 0 : -28 });
  }
  assert.deepEqual(order, ['Red', 'Blue', 'Yellow', 'Red', 'Blue', 'Yellow', 'Red', 'Blue', 'Yellow']);
  assert.equal(game.ranking[0].name, 'Blue');
  const turns = game.takeEvents().filter((e) => e.type === 'turn');
  assert.ok(turns.slice(1).every((e) => e.pass));
});

test('each player lights their own lanterns', () => {
  const game = new SkippingGame(WORN);
  game.start(LAKES[2], 2);
  playOut(game, { aim: 1.4 });
  assert.equal(game.players[0].lit.size, 2);
  assert.equal(game.players[1].lit.size, 0);
});

test('more bounces are better, then more meters', () => {
  assert.ok(better({ bounces: 3, meters: 9 }, null));
  assert.ok(better({ bounces: 4, meters: 9 }, { bounces: 3, meters: 20 }));
  assert.ok(better({ bounces: 4, meters: 9 }, { bounces: 4, meters: 8 }));
  assert.ok(!better({ bounces: 4, meters: 8 }, { bounces: 4, meters: 8 }));
});
