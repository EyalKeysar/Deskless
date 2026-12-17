import test from 'node:test';
import assert from 'node:assert/strict';
import { BestScores, FullTray, STRIKES, TRAY } from '../public/screen/full-tray.js';
import { layWalk, LEVELS } from '../public/screen/full-tray-levels.js';
import { multiply } from '../public/shared/motion.js';

const DT = 1 / 60;
const seeded = (n) => () => { n = (n * 1664525 + 1013904223) % 4294967296; return n / 4294967296; };
const turn = (axis, degrees) => { const q = [0, 0, 0, Math.cos(degrees * Math.PI / 360)]; q[axis] = Math.sin(degrees * Math.PI / 360); return q; };
// A phone that goes down to the right and away from the player by these degrees.
const tipped = (right, away, heading = 0) => multiply(turn(2, heading), multiply(turn(0, -away), turn(1, right)));

// Plays a round. hand(game, time) gives how the phone is tipped. Returns what happened.
function round(level, hand, seed = 1) {
  const game = new FullTray(seeded(seed));
  const events = [];
  game.play(level);
  for (let t = 0; game.playing && t < 90; t += DT) {
    game.motion(tipped(...hand(game, t)), t * 1000);
    game.update(DT);
    events.push(...game.takeEvents());
  }
  return { game, events };
}

// A shaking hand that leans into turns and stops, a little late, and lifts the side
// where something gets close to the edge.
function carefulHand() {
  const seen = [];
  let x = 0;
  let y = 0;
  return (game, t) => {
    let toX = 0;
    let toY = 0;
    if (game.state === 'walk') {
      const calm = (n) => (Math.abs(n) > 3 ? 0 : n);
      seen.push({ push: game.push.map(calm), things: game.onTray.map((o) => ({ ...o })) });
      const { push } = seen[Math.max(0, seen.length - 4)];
      toX = -push[0] * 5.8;
      toY = -push[1] * 5.8;
      for (const o of seen[Math.max(0, seen.length - 10)].things) {
        const soonX = o.x + o.vx * 0.25;
        const soonY = o.y + o.vy * 0.25;
        const far = Math.hypot(soonX, soonY) || 1;
        const near = Math.max(0, far / (TRAY - o.r) - 0.72) * 18;
        toX -= soonX / far * near;
        toY -= soonY / far * near;
      }
      const most = Math.min(1, 12 / (Math.hypot(toX, toY) || 1));
      toX *= most;
      toY *= most;
    }
    x += (toX - x) * DT * 8;
    y += (toY - y) * DT * 8;
    return [x + 0.4 * Math.sin(t * 55) + 0.8 * Math.sin(t * 1.1), y + 0.4 * Math.sin(t * 61) + 0.8 * Math.sin(t * 0.8) - 8];
  };
}
const shakyHand = (_, t) => [1.2 * Math.sin(t * 55) + 3 * Math.sin(t * 1.1), 1.2 * Math.sin(t * 61) + 3 * Math.sin(t * 0.8)];

test('every level can be won by a careful hand, in under a minute', () => {
  for (const level of LEVELS) {
    const { game, events } = round(level, carefulHand());
    assert.equal(game.state, 'won', level.name);
    assert.ok(layWalk(level.walk).length / level.pace < 55, level.name);
    assert.equal(events.filter((e) => e.type === 'served').length, game.total - game.broken);
  }
});

test('a beginner with a shaky hand wins the first level', () => {
  for (let seed = 1; seed < 20; seed++) assert.equal(round(LEVELS[0], shakyHand, seed).game.state, 'won');
});

test('too much tilt breaks things, and three broken things end the round', () => {
  const { game, events } = round(LEVELS[0], (g) => (g.state === 'walk' ? [25, 0] : [0, 0]));
  assert.equal(game.state, 'lost');
  assert.ok(game.broken >= STRIKES);
  const fall = events.find((e) => e.type === 'fall');
  assert.ok(fall.thing.dx > 0.5, 'it falls off on the low side');
  assert.ok(game.tip < LEVELS[0].tip * 0.3);
});

test('things slide to the low side, whichever way the phone points', () => {
  for (const heading of [0, 70, 180]) {
    const game = new FullTray(() => 0.5);
    game.play(LEVELS[0]);
    for (let t = 0; t < 8 && game.state !== 'walk'; t += DT) { game.motion(tipped(0, 0, heading), t * 1000); game.update(DT); }
    const before = game.things[0].y; // starting to walk pulls them back a little
    for (let t = 8; t < 8.7; t += DT) { game.motion(tipped(0, 24, heading), t * 1000); game.update(DT); }
    assert.ok(game.things[0].y > before + 0.02, `heading ${heading}`);
    assert.ok(Math.abs(game.tilt.x) < 0.01);
  }
});

test('waits for a flat phone, and takes how it is held as level', () => {
  const game = new FullTray(() => 0.5);
  game.play(LEVELS[0]);
  let t = 0;
  const hold = (right, away, seconds) => { for (let s = 0; s < seconds; s += DT, t += DT) { game.motion(tipped(right, away), t * 1000); game.update(DT); } };
  hold(50, 0, 3);
  assert.equal(game.state, 'check');
  hold(8, -15, 6);
  assert.equal(game.state, 'walk');
  assert.ok(Math.hypot(game.tilt.x, game.tilt.y) < 0.01);

  const { went } = game;
  game.pause(); // the phone was away
  assert.equal(game.state, 'check');
  hold(0, 0, 4);
  assert.equal(game.state, 'walk');
  assert.ok(game.went >= went && game.went < went + 1);
});

test('the score is what arrived plus the tip', () => {
  const { game } = round(LEVELS[0], carefulHand());
  const prices = game.things.reduce((sum, t) => sum + t.price, 0);
  assert.equal(game.bill, prices);
  assert.equal(game.score, Math.round((prices + game.tip) * 100) / 100);
  assert.equal(game.stars, 3);
});

test('best scores are kept, also when the browser keeps nothing', () => {
  const kept = {};
  const storage = () => ({ getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } });
  const best = new BestScores(storage);
  assert.equal(best.add('a', 10, 2), true);
  assert.equal(best.add('a', 9, 1), false);
  assert.deepEqual(new BestScores(storage).get('a'), { score: 10, stars: 2 });
  assert.equal(best.add('a', 11, 1), true, 'a higher score with fewer stars');
  assert.equal(best.add('a', 8, 3), false, 'more stars, lower score');
  assert.deepEqual(new BestScores(storage).get('a'), { score: 11, stars: 3 });

  const blocked = new BestScores(() => { throw new Error('blocked'); });
  blocked.add('a', 5, 1);
  assert.equal(blocked.get('a').score, 5);
  assert.equal(new BestScores(() => ({ getItem: () => 'nonsense' })).get('a'), null);
});
