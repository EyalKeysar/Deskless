import test from 'node:test';
import assert from 'node:assert/strict';
import { Aim, SwingDetector, multiply, rotate } from '../public/shared/motion.js';

const DEG = Math.PI / 180;
const axis = (x, y, z, deg) => { const s = Math.sin(deg * DEG / 2); return [x * s, y * s, z * s, Math.cos(deg * DEG / 2)]; };
// Turn right, then tilt up, then twist: the order a hand-held remote moves in.
const pose = ({ right = 0, up = 0, twist = 0 }) => multiply(axis(0, 0, 1, -right), multiply(axis(1, 0, 0, up), axis(0, 1, 0, twist)));
const near = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) < tol, `${a} is not close to ${b}`);

function settle(aim, q, from = 0) { for (let i = 1; i <= 120; i++) aim.update(q, from + i * 16); }

test('pointer is centered, then follows right and up', () => {
  for (const heading of [0, 90, 179, -120]) {
    const aim = new Aim(18);
    aim.update(pose({ right: heading, up: 10 }), 0);
    aim.center();
    near(aim.x, 0.5); near(aim.y, 0.5);
    settle(aim, pose({ right: heading + 18, up: 10 }));
    near(aim.x, 1); near(aim.y, 0.5);
    settle(aim, pose({ right: heading, up: 15 }), 5000);
    near(aim.x, 0.5); assert.ok(aim.y < 0.4);
  }
});

test('twisting the wrist rolls the pointer without moving it', () => {
  const aim = new Aim();
  aim.update(pose({ right: 30 }), 0);
  aim.center();
  settle(aim, pose({ right: 30, twist: 25 }));
  near(aim.x, 0.5); near(aim.y, 0.5);
  near(aim.roll, -25 * DEG);
});

test('the 3D remote points into the scene and turns with the phone', () => {
  const aim = new Aim();
  aim.update(pose({ right: 70 }), 0);
  aim.center();
  const tip = rotate(aim.sceneQuaternion(), [0, 1, 0]);
  near(tip[0], 0); near(tip[1], 0); near(tip[2], -1);
  const face = rotate(aim.sceneQuaternion(), [0, 0, 1]);
  near(face[1], 1);
  aim.update(pose({ right: 100, up: 0 }), 16);
  assert.ok(rotate(aim.sceneQuaternion(), [0, 1, 0])[0] > 0.4);
});

// A sweep whose speed rises and falls smoothly, like a real swing.
function sweep(detector, { degrees, ms, make }) {
  const hits = [];
  for (let t = 0; t <= ms + 400; t += 16.7) {
    const u = Math.min(1, t / ms);
    const hit = detector.update(make(degrees * (u - Math.sin(2 * Math.PI * u) / (2 * Math.PI))), 1000 + t);
    if (hit) hits.push({ ...hit, t });
  }
  return hits;
}

test('a swing is reported once, near its fastest moment, in any direction', () => {
  for (const make of [(a) => pose({ right: a }), (a) => pose({ right: -a }), (a) => pose({ up: 60 - a })]) {
    const hits = sweep(new SwingDetector(), { degrees: 120, ms: 300, make });
    assert.equal(hits.length, 1);
    assert.ok(hits[0].t > 120 && hits[0].t < 240, `reported at ${hits[0].t}`);
  }
});

test('harder swings are stronger; slow aiming and twisting are not swings', () => {
  const make = (a) => pose({ right: a });
  const [soft] = sweep(new SwingDetector(), { degrees: 90, ms: 400, make });
  const [hard] = sweep(new SwingDetector(), { degrees: 140, ms: 250, make });
  assert.ok(hard.strength > soft.strength + 0.2);
  assert.equal(sweep(new SwingDetector(), { degrees: 40, ms: 600, make }).length, 0);
  assert.equal(sweep(new SwingDetector(), { degrees: 150, ms: 250, make: (a) => pose({ twist: a }) }).length, 0);
});

test('slowed down, the pointer moves by part of the turn and never jumps', () => {
  const aim = new Aim(18);
  let ms = 0;
  let angle = 0;
  const turnTo = (to, speed = 60) => { // degrees, degrees per second
    const jumps = [];
    while (angle !== to) {
      angle = to > angle ? Math.min(to, angle + speed * 0.016) : Math.max(to, angle - speed * 0.016);
      const x = aim.x;
      aim.update(pose({ right: angle }), ms += 16);
      jumps.push(Math.abs(aim.x - x));
    }
    for (let i = 0; i < 60; i++) aim.update(pose({ right: angle }), ms += 16);
    return Math.max(...jumps);
  };
  aim.update(pose({}), 0);
  aim.center();

  aim.slow = 0.2;
  turnTo(10, 20);
  near(aim.right, 2, 0.01);
  aim.slow = 1;
  const x = aim.x;
  for (let i = 0; i < 60; i++) aim.update(pose({ right: 10 + (i % 2) * 0.05 }), ms += 16);
  near(aim.x, x, 2e-3); // neither speeding up again nor a shaking hand moves it

  assert.ok(turnTo(-10) < 0.06);
  turnTo(10);
  turnTo(0);
  near(aim.x, 0.5, 2e-3); // normal movements have made up for it
});
