import test from 'node:test';
import assert from 'node:assert/strict';
import { BestTimes, BOARD, build, gate, GOAL, LiveWire, obstacleGap, obstacleLines, progress, START, wallGap } from '../public/screen/live-wire.js';
import { COURSES } from '../public/screen/live-wire-courses.js';

const DT = 1 / 60;
const STRAIGHT = { id: 'test', limit: 5, round: 0, path: [[200, 400, 50], [1400, 400, 50]] };
const types = (game) => game.takeEvents().map((e) => e.type);
const go = (game, x, y, dt = DT) => { game.move(x, y); game.update(dt); };
const wait = (game, seconds) => { for (let t = 0; t < seconds; t += DT) game.update(DT); };

// Puts the tip on the start area and takes it just outside, so the try is on.
function begin(course) {
  const game = new LiveWire();
  game.play(course);
  go(game, course.path[0][0], course.path[0][1]);
  return game;
}
function running(obstacles = [], extra = {}) {
  const game = begin({ ...STRAIGHT, ...extra, obstacles });
  go(game, 310, 400);
  assert.equal(game.state, 'running');
  game.takeEvents();
  return game;
}

test('a try begins only from the start area', () => {
  const game = new LiveWire();
  game.play(STRAIGHT);
  go(game, 800, 100);
  go(game, 800, 400);
  go(game, 1400, 400);
  assert.equal(game.state, 'ready', 'touching walls and the goal does nothing yet');
  go(game, 200, 400);
  assert.equal(game.state, 'armed');
  wait(game, 20);
  assert.equal(game.time, 0, 'the clock waits for the tip to leave');
  go(game, 320, 400);
  assert.equal(game.state, 'running');
  assert.deepEqual(types(game), ['armed', 'start']);
});

test('slipping off the start area the wrong way only switches the power off', () => {
  const game = begin(STRAIGHT);
  go(game, 200, 600);
  assert.equal(game.state, 'ready');
  go(game, 200, 400);
  assert.equal(game.state, 'armed');
  assert.ok(!types(game).includes('failed'));
});

test('touching a wall ends the try, and the next one starts by going back', () => {
  const game = running();
  go(game, 500, 440);
  assert.equal(game.state, 'running');
  go(game, 500, 444);
  assert.equal(game.state, 'over');
  const [close, failed] = game.takeEvents();
  assert.equal(close.type, 'close');
  assert.equal(failed.why, 'wall');
  assert.ok(Math.abs(failed.y - 450) < 1 && Math.abs(failed.x - 500) < 1, 'the spark is on the wall');
  assert.ok(Math.abs(failed.progress - 0.25) < 0.01);
  go(game, 200, 400);
  assert.equal(game.state, 'over', 'a short rest first');
  wait(game, 0.7);
  assert.equal(game.state, 'armed', 'no need to leave the start area and come back');
  assert.equal(game.time, 0);
});

test('a fast movement cannot jump through walls', () => {
  const bends = { ...STRAIGHT, path: [[200, 200, 50], [1400, 200, 50], [1400, 600, 50], [200, 600, 50]] };
  const game = begin(bends);
  go(game, 800, 200);
  go(game, 800, 600); // also safe, but the wall is in between
  assert.equal(game.state, 'over');
  assert.ok(game.tip.y > 235 && game.tip.y < 250, 'it stops at the wall');

  // The same places are fine when the tip went around, even within one frame.
  const around = begin(bends);
  for (const [x, y] of [[800, 200], [1400, 200], [1400, 600], [800, 600]]) around.move(x, y);
  around.update(DT);
  assert.equal(around.state, 'running');
});

test('a fast movement cannot jump over an obstacle', () => {
  const still = { type: 'ball', from: [700, 400], to: [700, 400], r: 4, period: 1 };
  const game = running([still]);
  go(game, 1300, 400);
  assert.equal(game.state, 'over');
  assert.equal(game.takeEvents().find((e) => e.type === 'failed').why, 'obstacle');
  assert.ok(game.tip.x > 680 && game.tip.x < 692);
});

test('obstacles also hit a tip that waits', () => {
  const ball = { type: 'ball', from: [600, 200], to: [600, 600], r: 20, period: 2 };
  const game = running([ball]);
  go(game, 520, 400);
  wait(game, 2);
  assert.equal(game.state, 'running', 'it passes by');
  const hit = running([ball]);
  go(hit, 600, 400);
  wait(hit, 1);
  assert.equal(hit.state, 'over');
});

test('a very fast obstacle cannot jump over the tip', () => {
  const game = running([{ type: 'ball', from: [600, 0], to: [600, 800], r: 5, period: 0.1 }]);
  go(game, 600, 400, 0);
  assert.equal(game.state, 'running');
  game.clock = 0;
  game.update(0.05); // the ball goes from top to bottom in this one step
  assert.equal(game.state, 'over');
});

test('bars turn and gates open and close', () => {
  const bar = { type: 'bar', at: [700, 400], length: 100, arms: 1, period: 4 };
  const [quarter] = obstacleLines(bar, 1);
  assert.ok(Math.abs(quarter.x2 - 700) < 1e-6 && Math.abs(quarter.y2 - 500) < 1e-6);
  assert.equal(obstacleLines({ ...bar, arms: 2 }, 0).length, 2);

  const door = { type: 'gate', at: [700, 400], across: 90, half: 50, period: 4, open: 0.5 };
  const course = build({ ...STRAIGHT, obstacles: [door] });
  assert.equal(gate(door, 1).closed, 0);
  assert.equal(gate(door, 1).closesIn, 1);
  assert.equal(gate(door, 3).closed, 1);
  for (let y = 358; y <= 442; y += 4) {
    assert.ok(obstacleGap(course, { x: 700, y }, 1).size > 0, 'an open gate is out of the way');
    assert.ok(obstacleGap(course, { x: 700, y }, 3).size < 0, 'a closed one has no holes');
  }
});

test('running out of time ends the try, after a warning', () => {
  const game = running();
  wait(game, 5);
  assert.equal(game.state, 'over');
  assert.equal(game.left, 0);
  const events = game.takeEvents();
  assert.equal(events.filter((e) => e.type === 'tick').length, 4);
  assert.equal(events.at(-1).why, 'time');
});

test('reaching the goal wins, with the time it took', () => {
  const game = running();
  const before = game.time;
  for (let x = 310; game.state === 'running'; x += 10) go(game, x, 400);
  const won = game.takeEvents().at(-1);
  assert.equal(won.type, 'won');
  assert.ok(Math.abs(game.tip.x - (1400 - GOAL)) < 11);
  assert.ok(Math.abs(won.time - before - (1010 / 10 + 1) * DT) < 2 * DT);
  go(game, 800, 10);
  assert.equal(game.state, 'won', 'nothing can go wrong anymore');
});

test('losing the cursor stops the try without a spark', () => {
  const game = running();
  go(game, 500, 400);
  game.lift('left');
  game.update(DT);
  assert.equal(game.state, 'ready');
  assert.equal(game.tip, null);
  assert.deepEqual(game.takeEvents(), [{ type: 'lost', why: 'left' }]);
  go(game, 900, 400);
  assert.equal(game.state, 'ready', 'coming back further along does not count');

  const flick = running();
  flick.move(500, -300);
  flick.lift('left');
  flick.update(DT);
  assert.equal(flick.takeEvents().at(-1).why, 'wall', 'leaving through a wall does');
});

test('best times are kept, also without storage', () => {
  const store = {};
  const storage = () => ({ getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } });
  const best = new BestTimes(storage);
  assert.equal(best.get('a'), null);
  assert.equal(best.add('a', 12.5), true);
  assert.equal(best.add('a', 13), false);
  assert.equal(best.add('a', 11), true);
  assert.equal(new BestTimes(storage).get('a'), 11);

  const other = new BestTimes(storage); // the page is open twice
  other.add('b', 20);
  best.add('c', 30);
  assert.deepEqual(['a', 'b', 'c'].map((id) => new BestTimes(storage).get(id)), [11, 20, 30]);

  const blocked = new BestTimes(() => { throw new Error('SecurityError'); });
  assert.equal(blocked.add('a', 9), true);
  assert.equal(blocked.get('a'), 9);
  for (const broken of ['{"a":"fast"}', 'null', 'oops']) {
    assert.equal(new BestTimes(() => ({ getItem: () => broken })).get('a'), null);
  }
});

// --- Courses ----------------------------------------------------------------

test('courses have their own names and fit on the board', () => {
  assert.equal(new Set(COURSES.map((c) => c.id)).size, COURSES.length);
  for (const course of COURSES) {
    const { shapes, start, obstacles } = build(course);
    for (const { a, b, ra, rb } of shapes) {
      for (const [p, r] of [[a, ra], [b, rb]]) {
        assert.ok(p.x - r >= 0 && p.x + r <= BOARD.w && p.y - r >= 0 && p.y + r <= BOARD.h, `${course.id}: ${p.x}, ${p.y}`);
      }
    }
    for (let t = 0; t < 60; t += 0.05) {
      if (obstacles.length) assert.ok(obstacleGap(build(course), start, t).size > START, `${course.id} has a safe start`);
    }
  }
});

test('there are walls between the parts of a path, so no course has a short cut', () => {
  for (const course of COURSES) {
    const built = build(course);
    // Everywhere the tip can be, a small step never gets it much further along.
    for (let x = 0; x < BOARD.w; x += 8) {
      for (let y = 0; y < BOARD.h; y += 8) {
        if (wallGap(built, { x, y }).size <= 0) continue;
        for (const next of [{ x: x + 8, y }, { x, y: y + 8 }]) {
          if (wallGap(built, next).size <= 0) continue;
          const skipped = Math.abs(progress(built, next) - progress(built, { x, y })) * built.length;
          assert.ok(skipped < 330, `${course.id} skips ${Math.round(skipped)} at ${x}, ${y}`);
        }
      }
    }
  }
});

test('a beginner with a shaky hand can win the first course', () => {
  const [course] = COURSES;
  const { points, length } = build(course);
  for (const phase of [0, 1, 2, 3, 4, 5]) {
    const game = begin(course);
    // Slowly along the middle, up to 45 units off to any side: almost a degree.
    for (let t = 0, at = 0; game.state !== 'won' && t < 60; t += DT, at += 110 * DT) {
      const spot = along(points, Math.min(at, length));
      game.move(spot.x + 32 * Math.sin(t * 9 + phase) + 13 * Math.sin(t * 31), spot.y + 32 * Math.cos(t * 7 + phase) + 13 * Math.cos(t * 37));
      game.update(DT);
      assert.notEqual(game.state, 'over');
    }
    assert.equal(game.state, 'won');
    assert.ok(game.left > 8, 'with time to spare');
  }
});

function along(points, at) {
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (at <= length) return { x: a.x + (b.x - a.x) * at / length, y: a.y + (b.y - a.y) * at / length };
    at -= length;
  }
  return points.at(-1);
}

// Finds a way to the goal that keeps `room` away from everything and never goes
// faster than `speed`: which spots of a grid can be reached after each step?
const CELL = 12;
const STEP = 0.1;
function solve(course, { room, speed }) {
  const built = build(course);
  const [columns, rows] = [Math.ceil(BOARD.w / CELL), Math.ceil(BOARD.h / CELL)];
  const spot = (cell) => ({ x: (cell % columns) * CELL, y: Math.floor(cell / columns) * CELL });
  const safe = Array.from({ length: columns * rows }, (_, cell) => wallGap(built, spot(cell)).size >= room);
  const far = Math.floor(speed * STEP / CELL);
  const moves = [];
  for (let dy = -far; dy <= far; dy++) {
    for (let dx = -far; dx <= far; dx++) if (Math.hypot(dx, dy) <= far) moves.push(dx + dy * columns);
  }
  const first = Math.round(built.start.y / CELL) * columns + Math.round(built.start.x / CELL);
  let reached = new Set([first]);
  const trail = []; // per step: which spot each reached spot came from
  for (let i = 1; i * STEP < course.limit - 1; i++) {
    const from = new Map();
    for (const cell of reached) {
      for (const move of moves) {
        const next = cell + move;
        if (!safe[next] || from.has(next)) continue;
        if (obstacleGap(built, spot(next), i * STEP).size < room) continue;
        from.set(next, cell);
      }
    }
    trail.push(from);
    reached = new Set(from.keys());
    const done = [...reached].find((cell) => Math.hypot(spot(cell).x - built.goal.x, spot(cell).y - built.goal.y) < GOAL);
    if (done === undefined) continue;
    const cells = [done];
    for (const step of trail.toReversed()) cells.unshift(step.get(cells[0]));
    return cells.map(spot);
  }
  return null;
}

// How much room the best way through leaves on every side, and at what speed.
// 10 units are about 0.2 degrees, on top of what the wall check already allows.
const EASY_ENOUGH = {
  'warm-up': { room: 55, speed: 250 },
  sawtooth: { room: 36, speed: 250 },
  crossfire: { room: 26, speed: 250 },
  turnstiles: { room: 22, speed: 250 },
  'last-fuse': { room: 18, speed: 250 },
};

for (const course of COURSES) {
  test(`${course.name} can be finished`, () => {
    const way = solve(course, EASY_ENOUGH[course.id]);
    assert.ok(way, 'there is a way through');
    const game = new LiveWire();
    game.play(course);
    go(game, way[0].x, way[0].y, 1e-9);
    const frames = 6;
    for (let i = 1; i < way.length && game.state !== 'won'; i++) {
      for (let k = 1; k <= frames; k++) {
        go(game, way[i - 1].x + (way[i].x - way[i - 1].x) * k / frames, way[i - 1].y + (way[i].y - way[i - 1].y) * k / frames, STEP / frames);
      }
      assert.notEqual(game.state, 'over', `touched something at ${game.tip.x}, ${game.tip.y}`);
    }
    assert.equal(game.state, 'won');
  });
}
