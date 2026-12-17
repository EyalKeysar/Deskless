import test from 'node:test';
import assert from 'node:assert/strict';
import { multiply } from '../public/shared/motion.js';
import { END, Guard, makeCombination, numberAt, REACH, SafeHands, SAFES, STEP, Twist } from '../public/screen/safe-hands.js';

const DT = 1 / 60;
const turnAround = (axis, degrees) => {
  const h = degrees * Math.PI / 360;
  const q = [0, 0, 0, Math.cos(h)];
  q[axis] = Math.sin(h);
  return q;
};
// How the phone is held. Roll is clockwise as the player sees it.
const hold = ({ heading = 0, pitch = 0, roll = 0 }) => multiply(turnAround(2, -heading), multiply(turnAround(0, pitch), turnAround(1, roll)));

// The same random numbers every time.
function seeded(seed) {
  let n = seed;
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A game with a hand that holds the phone on its edge and turns it from there.
function play(safe, random = seeded(1)) {
  const game = new SafeHands(random);
  const events = [];
  let angle = 0;
  const me = {
    game,
    events,
    get angle() { return angle; },
    count: (type) => events.filter((e) => e.type === type).length,
    // One picture's time, with the phone turned to an angle and maybe shaken or moved.
    step(to = angle, pose = {}) {
      angle = to;
      game.turn(hold({ pitch: 5, ...pose, roll: -90 + to + (pose.roll ?? 0) }));
      game.update(DT);
      const fresh = game.takeEvents();
      events.push(...fresh);
      return fresh;
    },
    wait(seconds, pose) { for (let t = 0; t < seconds; t += DT) me.step(angle, pose); },
    go(to, speed = 30) {
      while (angle !== to && game.on) me.step(Math.abs(to - angle) <= speed * DT ? to : angle + Math.sign(to - angle) * speed * DT);
    },
  };
  game.start(safe);
  while (game.state === 'hold') me.step();
  return me;
}
const quiet = (me) => { me.game.guard.enter('away', 1000); return me; };
const next = (me) => me.game.combination[me.game.found.length];

// --- Measuring the twist ----------------------------------------------------

test('the dial turns exactly as far as the phone, whichever way it points', () => {
  for (const pose of [{}, { pitch: 30 }, { pitch: -40, heading: 70 }, { heading: 170 }]) {
    const twist = new Twist();
    twist.read(hold({ ...pose, roll: -90 }));
    twist.zero();
    for (let roll = -90; roll <= -30; roll++) twist.read(hold({ ...pose, roll }));
    assert.ok(Math.abs(twist.angle - 60) < 0.01, `${twist.angle} with ${JSON.stringify(pose)}`);
    for (let roll = -30; roll >= -150; roll--) twist.read(hold({ ...pose, roll }));
    assert.ok(Math.abs(twist.angle + 60) < 0.01);
  }
});

test('aiming elsewhere doesn’t turn the dial, level or not', () => {
  const twist = new Twist();
  twist.read(hold({ pitch: 20, roll: -60 }));
  twist.zero();
  for (let t = 0; t < 12; t += DT) {
    twist.read(hold({ heading: 35 * Math.sin(t), pitch: 20 + 25 * Math.sin(t * 1.7), roll: -60 }));
    assert.ok(Math.abs(twist.angle) < 0.01, `${twist.angle}`);
  }
});

test('turning past upside down goes on counting', () => {
  const twist = new Twist();
  twist.read(hold({ roll: 150 }));
  twist.zero();
  for (let roll = 150; roll <= 400; roll += 2) twist.read(hold({ roll }));
  assert.ok(Math.abs(twist.angle - 250) < 0.01);
});

test('a phone that points straight up still twists steadily', () => {
  const twist = new Twist();
  twist.read(hold({ pitch: 88, heading: 10 }));
  twist.zero();
  let furthest = 0;
  for (let t = 0; t < 3; t += DT) {
    const before = twist.angle;
    twist.read(hold({ pitch: 89 + 2 * Math.sin(t * 5), heading: 10, roll: 20 * t }));
    furthest = Math.max(furthest, Math.abs(twist.angle - before));
  }
  assert.ok(furthest < 2, `jumped ${furthest}`);
  assert.ok(Math.abs(twist.angle - 60) < 3, `${twist.angle}`);
});

test('a buzz that shakes the phone doesn’t count as moving', () => {
  const twist = new Twist();
  const shake = seeded(3);
  for (let i = 0; i < 200; i++) {
    twist.read(hold({ roll: (shake() - 0.5) * 2.5, pitch: (shake() - 0.5) * 2, heading: (shake() - 0.5) * 2 }));
    twist.settle(DT);
    assert.ok(twist.pace < 11 && twist.sway < 17, `${twist.pace} ${twist.sway}`);
  }
});

test('a phone that sends nothing while it lies still has stopped', () => {
  const twist = new Twist();
  for (let roll = 0; roll < 40; roll++) { twist.read(hold({ roll })); twist.settle(DT); }
  assert.ok(twist.pace > 40);
  for (let t = 0; t < 1; t += DT) twist.settle(DT);
  assert.ok(twist.pace < 2);
});

// --- The combination --------------------------------------------------------

test('numbers alternate sides, stay in reach and keep apart', () => {
  const random = seeded(5);
  for (let i = 0; i < 4000; i++) {
    const safe = SAFES[i % SAFES.length];
    let before = 0;
    const spots = makeCombination(safe, random);
    assert.equal(spots.length, safe.numbers);
    spots.forEach(({ at, fakes }, n) => {
      assert.ok(Math.abs(at) <= REACH, `${at}`);
      assert.ok(Math.abs(at / STEP - Math.round(at / STEP)) < 1e-9, 'on a number');
      assert.ok((at - before) * (n % 2 ? -1 : 1) >= (n ? 34 : 18) - 1e-9, `${before} to ${at}`);
      assert.ok(fakes.length >= Math.min(1, safe.fakes));
      for (const fake of fakes) {
        assert.ok(Math.abs(fake) <= REACH && Math.abs(fake - at) >= 16, `${fake} next to ${at}`);
        assert.ok(Math.abs(fake - before) > safe.width + 2, 'not where the dial already is');
      }
      before = at;
    });
  }
  assert.ok(REACH + SAFES[0].width < END);
});

test('the dial shows 100 numbers and goes down when turned to the right', () => {
  assert.deepEqual([0, STEP, -STEP, 36, -36, 360].map(numberAt), [0, 99, 1, 90, 10, 0]);
});

// --- Clicks -----------------------------------------------------------------

test('the number clicks when the dial gets there and sets after holding still', () => {
  const me = quiet(play(SAFES[0]));
  const { at } = next(me);
  me.go(at - SAFES[0].width - 2);
  assert.equal(me.count('click'), 0);
  me.go(at - 2);
  assert.equal(me.count('click'), 1);
  assert.deepEqual(me.game.found, []);
  me.wait(1.2);
  assert.deepEqual(me.game.found, [numberAt(at)]);
  assert.equal(me.count('set'), 1);
  assert.ok(next(me).at < at, 'the next one is to the left');
});

test('turning past a number clicks but doesn’t set it, and it clicks again on the way back', () => {
  const me = quiet(play(SAFES[0]));
  const { at } = next(me);
  me.go(at + 11);
  me.wait(2);
  assert.deepEqual([me.count('click'), me.game.found.length], [1, 0]);
  me.go(at);
  me.wait(1.2);
  assert.deepEqual([me.count('click'), me.game.found.length], [2, 1]);
});

test('a hand shaking on the edge of a number gets one click and can set it', () => {
  const me = quiet(play(SAFES[3]));
  const { at } = next(me);
  const edge = at - SAFES[3].width - 0.4;
  while (!me.events.some((e) => e.type === 'click' && !e.fake)) me.step(me.angle + 0.3);
  me.events.length = 0;
  for (let t = 0; t < 1.5 && !me.game.found.length; t += DT) me.step(edge + Math.sin(t * 40) * 1.5);
  assert.equal(me.count('click'), 0);
  assert.equal(me.game.found.length, 1);
});

test('late readings that jump over a number still click', () => {
  const me = quiet(play(SAFES[0]));
  const { at } = next(me);
  me.go(at - 10);
  me.step(at + 10);
  assert.equal(me.count('click'), 1);
});

test('holding still anywhere else does nothing, and gives nothing away', () => {
  const me = quiet(play(SAFES[0]));
  for (let a = 0; a < next(me).at - 8; a += 4) { me.go(a); me.wait(1); }
  assert.deepEqual(me.events.filter((e) => !['go', 'step', 'guard'].includes(e.type)), []);
  assert.equal(me.game.alarm, 0);
  assert.equal(me.game.hint, null);
});

test('a false click feels different, and trusting it costs alarm, once', () => {
  const me = quiet(play(SAFES[2]));
  const fake = next(me).fakes[0];
  me.go(fake);
  assert.ok(me.events.some((e) => e.type === 'click' && e.fake));
  me.wait(3);
  assert.equal(me.count('wrong'), 1);
  assert.ok(me.game.alarm > 0.1 && me.game.alarm < 0.35);
  assert.deepEqual(me.game.found, []);
});

test('turning past the end says so once, and clicks there never happen', () => {
  const me = quiet(play(SAFES[0]));
  me.go(END + 3);
  me.wait(0.5);
  assert.equal(me.count('end'), 1);
  assert.equal(me.game.tooFar, 1);
  me.go(40);
  assert.equal(me.game.tooFar, 0);
});

test('the click hint shows only what the phone already told', () => {
  const me = quiet(play(SAFES[2]));
  const { at, fakes } = next(me);
  const side = Math.sign(at);
  me.go(at - side * (SAFES[2].width + 0.5));
  assert.equal(me.game.hint, null, 'nothing before the click');
  me.go(at - side * (SAFES[2].width - 1), 20);
  assert.ok(me.events.some((e) => e.type === 'click' && !e.fake));
  assert.deepEqual(me.game.hint, { fake: false, held: me.game.hint.held });
  me.wait(0.45);
  assert.ok(me.game.hint.held > 0.2 && me.game.hint.held < 1, `${me.game.hint.held}`);
  me.go(at + side * 20, 40);
  assert.equal(me.game.hint, null, 'gone once past it');

  const fake = quiet(play(SAFES[2]));
  fake.go(next(fake).fakes[0]);
  assert.equal(fake.game.hint.fake, true);
  assert.ok(fakes.length);
});

// --- Noise, the guard, winning and losing -----------------------------------

test('turning slowly is silent, too fast raises the alarm and brings the guard', () => {
  for (const safe of SAFES) {
    const me = quiet(play(safe));
    me.go(50, safe.loud - 10);
    me.go(-50, safe.loud - 10);
    assert.equal(me.game.alarm, 0);
    for (let i = 0; i < 40 && me.game.on; i++) me.go(i % 2 ? 50 : -50, 300);
    assert.equal(me.game.state, 'caught');
    assert.equal(me.game.reason, 'loud');
    assert.equal(me.count('heard'), 1);
    assert.equal(me.count('caught'), 1);
  }
  const me = quiet(play(SAFES[0]));
  while (!me.count('heard')) me.step(me.angle + 4 * (Math.floor(me.game.time * 3) % 2 ? -1 : 1));
  me.wait(1);
  assert.equal(me.game.guard.phase, 'coming');
});

test('the guard warns first, and his light moves across without jumping', () => {
  for (const safe of SAFES) {
    const guard = new Guard(safe.guard, seeded(9));
    let before = guard.x;
    let warned = 0;
    let visits = 0;
    for (let t = 0; t < 300; t += DT) {
      const was = guard.phase;
      const now = guard.update(DT);
      if (guard.phase === 'coming') warned += DT;
      if (now === 'light') {
        assert.ok(warned > 1.1, `only ${warned}`);
        warned = 0;
        visits++;
      }
      if (was !== 'away' && guard.phase !== 'away') assert.ok(Math.abs(guard.x - before) < 0.05);
      if (guard.phase === 'light') assert.ok(Math.abs(guard.x) <= 1);
      before = guard.x;
    }
    assert.ok(visits > 15, `${visits} visits`);
  }
});

test('moving in his light raises the alarm, a steady hand doesn’t', () => {
  const steady = play(SAFES[1]);
  steady.game.guard.enter('light', 4);
  for (let t = 0; t < 4; t += DT) steady.step(0, { heading: Math.sin(t * 9), pitch: 5 + Math.sin(t * 7), roll: Math.sin(t * 8) });
  assert.equal(steady.game.alarm, 0);

  const stops = play(SAFES[1]); // was still turning when the light came
  stops.go(10, 40);
  stops.game.guard.enter('light', 4);
  stops.go(15, 40);
  stops.wait(3);
  assert.equal(stops.game.alarm, 0);

  const moves = play(SAFES[1]);
  moves.game.guard.enter('light', 4);
  moves.go(60, 30);
  assert.equal(moves.game.state, 'caught');
  assert.equal(moves.game.reason, 'moved');

  const waves = play(SAFES[1]); // without turning the dial
  waves.game.guard.enter('light', 4);
  for (let t = 0; t < 3 && waves.game.on; t += DT) waves.step(0, { heading: t * 40 });
  assert.equal(waves.game.reason, 'moved');
});

test('freezing on a false click because of the light is not a mistake', () => {
  const me = quiet(play(SAFES[2]));
  const fake = next(me).fakes[0];
  me.go(fake - Math.sign(fake) * 3);
  me.game.guard.enter('light', 3);
  me.wait(2.9);
  assert.equal(me.count('wrong'), 0);
  assert.equal(me.game.state, 'crack');
});

test('time runs out', () => {
  const me = quiet(play(SAFES[0]));
  me.wait(SAFES[0].limit + 1);
  assert.equal(me.game.reason, 'time');
  assert.equal(me.game.left, 0);
});

test('a round begins only with a steady phone, and where it is held is 0', () => {
  const game = new SafeHands(seeded(2));
  game.start(SAFES[0]);
  for (let t = 0; t < 6; t += DT) { game.turn(hold({ roll: 80 * Math.sin(t * 3) })); game.update(DT); }
  assert.equal(game.state, 'hold');
  const seconds = (roll) => {
    game.start(SAFES[0]);
    let t = 0;
    for (; game.state === 'hold' && t < 20; t += DT) { game.turn(hold({ roll, pitch: 10 })); game.update(DT); }
    assert.equal(game.twist.angle, 0);
    return t;
  };
  assert.ok(seconds(-90) < 2, 'on its edge');
  assert.ok(seconds(90) < 2, 'on the other edge');
  assert.ok(seconds(0) > 3.5, 'lying flat there is time to read how to hold it');
});

test('a break keeps the numbers and the time, and starts again from 0', () => {
  const me = quiet(play(SAFES[1]));
  me.go(next(me).at);
  me.wait(1.2);
  const { time } = me.game;
  assert.equal(me.game.found.length, 1);
  me.game.guard.enter('light', 3);
  me.game.pause();
  assert.equal(me.game.state, 'hold');
  for (let t = 0; me.game.state === 'hold'; t += DT) { assert.ok(t < 3); me.step(20); }
  assert.deepEqual([me.game.found.length, me.game.twist.angle, me.game.guard.phase], [1, 0, 'away']);
  assert.ok(me.game.time - time < 0.1);
});

// A careful player who knows only what a person would: what the phone does, a
// little late, the direction on the screen and the light.
function careful(me, { speed = 32, late = 0.2, shake = 0.8, patience = 1.6 } = {}) {
  const { game } = me;
  const news = []; // clicks on their way to the player
  let clock = 0;
  let way = 1;
  let pace = speed;
  let waitUntil = 0;
  let numbers = 0;
  let real = 0;
  while (game.on && clock < 300) {
    clock += DT;
    if (game.found.length !== numbers) { numbers = game.found.length; way = game.direction; pace = speed; waitUntil = clock + 0.4; news.length = 0; real = 0; }
    while (news.length && news[0].at <= clock) {
      if (!news.shift().fake) { waitUntil = clock + patience; real = clock; }
    }
    if (real && clock > waitUntil) { real = 0; way = -way; pace = 14; } // stopped too late, so go back slowly
    if (Math.abs(me.angle) > 58) { way = -Math.sign(me.angle); }
    const light = game.guard.phase === 'light' || (game.guard.phase === 'coming' && game.guard.left < 0.6);
    const to = me.angle + (light || clock < waitUntil ? 0 : way * pace * DT);
    for (const e of me.step(to, { roll: Math.sin(clock * 40) * shake, heading: Math.sin(clock) * 4 })) {
      if (e.type === 'click') news.push({ at: clock + late, fake: e.fake });
    }
  }
}

test('a careful hand opens every safe, with time to spare', () => {
  for (const safe of SAFES) {
    const times = [];
    for (let seed = 0; seed < 60; seed++) {
      const me = play(safe, seeded(seed));
      careful(me);
      assert.equal(me.game.state, 'open', `${safe.name}, seed ${seed}: ${me.game.reason}`);
      assert.equal(me.game.found.length, safe.numbers);
      times.push(me.game.time);
    }
    times.sort((a, b) => a - b);
    assert.ok(times[30] < safe.limit * 0.65, `${safe.name} takes ${times[30]} s`);
    if (process.env.TIMES) console.log(safe.name, times[0].toFixed(1), times[30].toFixed(1), times.at(-1).toFixed(1), 'of', safe.limit);
  }
});

test('a slow beginner with late reactions opens the first safe', () => {
  for (let seed = 0; seed < 60; seed++) {
    const me = play(SAFES[0], seeded(seed));
    careful(me, { speed: 18, late: 0.4, shake: 1.2, patience: 2 });
    assert.equal(me.game.state, 'open', `seed ${seed}: ${me.game.reason}`);
  }
});

test('someone who ignores the light gets caught', () => {
  const me = play(SAFES[0]);
  for (let way = 1; me.game.on; way = -way) { me.go(50 * way); }
  assert.equal(me.game.reason, 'moved');
});
