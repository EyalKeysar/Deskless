import test from 'node:test';
import assert from 'node:assert/strict';
import { RemoteControl } from '../remote-control.js';

const DEG = Math.PI / 180;
// Heading to the right, then tilt up, as [x, y, z, w].
function pose(right, up = 0) {
  const [sh, ch, su, cu] = [Math.sin(-right * DEG / 2), Math.cos(right * DEG / 2), Math.sin(up * DEG / 2), Math.cos(up * DEG / 2)];
  return [ch * su, sh * su, sh * cu, ch * cu];
}

// Two 1920x1080 monitors side by side, and a clock the test moves forward.
function setup() {
  const log = [];
  const cursor = { x: 300, y: 300 };
  const screen = { level: 1, x: 0, y: 0 };
  const input = {
    mainScreen: () => ({ w: 1920, h: 1080 }),
    monitorAt: (x) => (x < 1920 ? { left: 0, top: 0, right: 1919, bottom: 1079 } : { left: 1920, top: 0, right: 3839, bottom: 1079 }),
    zoom: (level, x, y) => { Object.assign(screen, { level, x, y }); return true; },
    type: (text) => { if (text) log.push(`type ${text}`); },
    position: () => ({ ...cursor }),
    move: (x, y) => Object.assign(cursor, { x, y }),
    button: (name, down) => log.push(`${name} ${down ? 'down' : 'up'}`),
    scroll: (n) => log.push(`scroll ${n}`),
    tap: (key) => log.push(`tap ${key}`),
    back: () => log.push('back'),
    showWindows: () => log.push('show windows'),
  };
  let clock = 0;
  const remote = new RemoteControl(input, { now: () => clock });
  const point = (right, up = 0, ms = 1000) => { for (let t = 0; t < ms; t += 16) { clock += 16; remote.onMotion(pose(right, up), clock); } };
  const press = (key) => { remote.onButton(key, true); remote.onButton(key, false); };
  const zoomTo = (level) => { remote.onTouch(true); remote.onZoom(Math.log(level / remote.zoom.goal)); remote.onTouch(false); };
  const ready = () => { point(0); press('a'); point(0); };
  return { remote, cursor, screen, log, point, press, zoomTo, ready };
}

test('nothing moves or clicks until the phone is centered', () => {
  const { cursor, log, point, press, ready } = setup();
  point(10);
  press('b');
  assert.deepEqual(cursor, { x: 300, y: 300 });
  assert.deepEqual(log, []);
  ready();
  assert.deepEqual(cursor, { x: 960, y: 540 });
  assert.deepEqual(log, [], 'the centering press is not a click');
});

test('pointing moves the cursor, and past the edge reaches the second monitor', () => {
  const { cursor, point, ready } = setup();
  ready();
  point(9, 4);
  assert.ok(cursor.x > 1350 && cursor.x < 1500 && cursor.y < 400, JSON.stringify(cursor));
  point(30);
  assert.ok(cursor.x > 2500 && cursor.x < 3000, JSON.stringify(cursor));
  point(70);
  assert.equal(cursor.x, 3839);
});

test('buttons click, right-click and press keys', () => {
  const { log, press, ready } = setup();
  ready();
  for (const key of ['a', 'b', 'left', 'right', 'home']) press(key);
  assert.deepEqual(log, ['left down', 'left up', 'right down', 'right up', 'tap left', 'tap right', 'tap windows']);
});

test('a shaky double-click stays in one place, but a real drag moves', () => {
  const { remote, cursor, point, press, ready } = setup();
  ready();
  press('a');
  point(0.4, 0.3, 120);
  press('a');
  point(0.4, 0.3, 120);
  assert.deepEqual(cursor, { x: 960, y: 540 });
  point(0);
  remote.onButton('a', true);
  point(8);
  assert.ok(cursor.x > 1300);
});

test('the real mouse wins until the phone clearly moves', () => {
  const { cursor, point, ready } = setup();
  ready();
  Object.assign(cursor, { x: 100, y: 100 });
  point(0.5);
  assert.deepEqual(cursor, { x: 100, y: 100 });
  point(6);
  assert.ok(cursor.x > 1200, JSON.stringify(cursor));
});

test('pausing, playing and disconnecting let go of held buttons', () => {
  for (const stop of [(r) => r.onButton('pause', true), (r) => r.setPlaying(true), (r) => r.forget()]) {
    const { remote, log, ready } = setup();
    ready();
    remote.onButton('a', true);
    stop(remote);
    assert.deepEqual(log, ['left down', 'left up']);
  }
});

test('while paused or playing the PC is left alone', () => {
  const { remote, cursor, log, point, press, ready } = setup();
  ready();
  press('pause');
  point(10);
  press('a');
  assert.deepEqual([cursor.x, log.length], [960, 0]);
  press('pause');
  point(10);
  assert.ok(cursor.x > 1400);
  remote.setPlaying(true);
  point(0);
  press('a');
  assert.ok(cursor.x > 1400 && log.length === 0);
});

test('a game can say what the phone shows, until it ends', () => {
  const { remote, log, press, ready } = setup();
  ready();
  const game = { title: 'Boost', help: 'Hold to fly faster', pad: true };
  remote.setPlaying(true, game);
  assert.deepEqual(remote.state.game, game);
  press('a');
  assert.equal(log.length, 0, 'the pad does not click');
  remote.setPlaying(true, { ...game, title: 'Land' });
  assert.equal(remote.state.game.title, 'Land');
  remote.setPlaying(false, game);
  assert.equal(remote.state.game, null);
  remote.setPlaying(true, { title: 'x'.repeat(500), help: 7, pad: 'yes', extra: {} });
  assert.deepEqual(remote.state.game, { title: 'x'.repeat(120), help: undefined, pad: false }, 'only short words and a real switch pass');
});

// Where the cursor is seen on the physical monitors.
const seen = (cursor, screen) => ({ x: (cursor.x - screen.x) * screen.level, y: (cursor.y - screen.y) * screen.level });

test('zooming in keeps the spot under the cursor, then points more finely', () => {
  const { cursor, screen, point, zoomTo, ready } = setup();
  ready();
  point(6, 3);
  const spot = { ...cursor };
  zoomTo(3);
  point(6, 3, 1500);
  assert.ok(Math.abs(screen.level - 3) < 1e-9);
  assert.ok(Math.abs(cursor.x - spot.x) <= 2 && Math.abs(cursor.y - spot.y) <= 2, JSON.stringify([spot, cursor]));
  const at = seen(cursor, screen);
  assert.ok(Math.abs(at.x - spot.x) < 8 && Math.abs(at.y - spot.y) < 8, 'the cursor still appears where the phone points');

  point(7, 3);
  const moved = cursor.x - spot.x;
  assert.ok(moved > 12 && moved < 24, `one degree moved ${moved} pixels instead of about 55`);
});

test('while zoomed, pushing an edge slides the view, and turning back frees the cursor', () => {
  const { cursor, screen, point, zoomTo, ready } = setup();
  ready();
  zoomTo(2);
  point(0, 0, 1500);
  turn(point, [0, 0], [50, 0]);
  point(50, 0, 600);
  assert.ok(Math.abs(cursor.x - 1919) <= 1, JSON.stringify(cursor));
  assert.ok(Math.abs(screen.x - 960) <= 1, JSON.stringify(screen));
  turn(point, [50, 0], [45, 0]);
  point(45, 0, 500);
  assert.ok(cursor.x < 1860);
  turn(point, [45, 0], [-60, 0]);
  point(-60, 0, 600);
  assert.equal(cursor.x, 0);
  assert.equal(screen.x, 0);
});

test('zooming works on the second monitor', () => {
  const { cursor, screen, point, zoomTo, ready } = setup();
  ready();
  point(40);
  const before = { ...cursor };
  zoomTo(2);
  point(40, 0, 1500);
  assert.ok(Math.abs(cursor.x - before.x) <= 2);
  assert.ok(Math.abs(seen(cursor, screen).x - before.x) < 8);
});

test('zooming out, pausing, playing or losing the phone restores the screen', () => {
  for (const stop of [
    (s) => { s.zoomTo(1); s.point(0, 0, 1500); },
    (s) => s.press('pause'), (s) => s.remote.setPlaying(true), (s) => s.remote.letGo(),
  ]) {
    const s = setup();
    s.ready();
    s.zoomTo(2);
    s.point(0);
    assert.equal(s.screen.level, 2);
    stop(s);
    assert.deepEqual(s.screen, { level: 1, x: 0, y: 0 });
    assert.equal(s.remote.state.zoom, 1);
  }
});

test('the zoomed picture follows the real mouse', () => {
  const { cursor, screen, point, zoomTo, ready } = setup();
  ready();
  zoomTo(2);
  point(0);
  Object.assign(cursor, { x: 1900, y: 1000 });
  point(0);
  assert.deepEqual(cursor, { x: 1900, y: 1000 });
  const at = seen(cursor, screen);
  assert.ok(at.x >= 0 && at.x < 1920 && at.y >= 0 && at.y < 1080, JSON.stringify(at));
});

test('typing sends backspaces, text and Enter, and shaking does not move the cursor', () => {
  const { remote, cursor, log, point, press, ready } = setup();
  ready();
  for (let i = 0; i < 5; i++) {
    remote.onText(i ? 0 : 2, i ? 'x' : 'h\u00e9\nyo');
    point(i % 2 ? 4 : -4, 2, 300);
  }
  press('tab');
  assert.deepEqual(log, ['tap backspace', 'tap backspace', 'type h\u00e9', 'tap enter', 'type yo', 'type x', 'type x', 'type x', 'type x', 'tap tab']);
  point(3, 0, 1400);
  assert.deepEqual(cursor, { x: 960, y: 540 });
  point(3, 0, 400);
  point(9);
  assert.ok(cursor.x > 1350, 'the phone points again once typing stops');
  press('pause');
  log.length = 0;
  remote.onText(1, 'no');
  press('enter');
  assert.deepEqual(log, []);
});

// Turns the phone gradually, a frame at a time, at about 60 degrees a second.
function turn(point, from, to) {
  const steps = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
  for (let i = 0; i <= steps; i++) point(from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps, 16);
}

test('outer edges work like a mouse: the cursor leaves as soon as the phone turns back', () => {
  for (const [name, out, back, left] of [
    ['right', [80, 0], [75, 0], (c) => c.x < 3839 - 100],
    ['left', [-55, 0], [-50, 0], (c) => c.x > 180],
    ['top', [0, 35], [0, 30], (c) => c.y > 180],
    ['bottom', [0, -35], [0, -30], (c) => c.y < 1079 - 180],
  ]) {
    const { cursor, point, ready } = setup();
    ready();
    turn(point, [0, 0], out);
    point(...out, 600);
    const stuck = { ...cursor };
    assert.ok([0, 3839].includes(stuck.x) || [0, 1079].includes(stuck.y), `${name} reaches the edge: ${JSON.stringify(stuck)}`);
    turn(point, out, back);
    point(...back, 500);
    assert.ok(left(cursor), `${name}: ${JSON.stringify(cursor)}`);
  }
});

test('an unsteady hand against the edge does not creep', () => {
  const { remote, point, ready } = setup();
  ready();
  turn(point, [0, 0], [-25, 0]);
  const heading = remote.aim.ref.heading;
  for (let i = 0; i < 300; i++) point(-25 + (i % 2 ? 0.15 : -0.15), 0, 16);
  assert.ok(Math.abs(remote.aim.ref.heading - heading) / DEG < 0.2);
});

test('lowering the phone to the lap and lifting it again keeps the alignment', () => {
  for (const speed of [1, 0.2]) {
    const { remote, cursor, point, ready } = setup();
    ready();
    for (let a = 0; a <= 60; a += speed) point(0.1 * (Math.round(a / speed) % 2), -a, 16);
    point(0, -60, 3000);
    for (let a = 60; a >= 0; a -= speed) point(0, -a, 16);
    point(0);
    assert.ok(Math.abs(remote.aim.ref.pitch / DEG) < 0.01, `moved ${remote.aim.ref.pitch / DEG}`);
    assert.ok(Math.abs(cursor.x - 960) <= 2 && Math.abs(cursor.y - 540) <= 2);
  }
});

test('sliding zooms smoothly, stays in range and holds the cursor still', () => {
  const { remote, cursor, screen, point, ready } = setup();
  ready();
  const levels = [];
  remote.onTouch(true);
  for (let i = 0; i < 60; i++) {
    remote.onZoom(0.05);
    point(i % 2 ? 2 : -2, 1, 16);
    levels.push(screen.level);
  }
  point(0, 0, 600);
  assert.equal(screen.level, 6);
  assert.deepEqual(cursor, { x: 960, y: 540 });
  assert.ok(levels.every((l, i) => !i || (l >= levels[i - 1] && l - levels[i - 1] < 0.5)), 'no jumps');
  for (let i = 0; i < 34; i++) remote.onZoom(-0.05);
  remote.onTouch(false); // 6 * e^-1.7 is about 1.1, which is as good as no zoom
  point(0, 0, 1500);
  assert.deepEqual(screen, { level: 1, x: 0, y: 0 });
});

test('Back and Switch window work, and switching shows the whole screen', () => {
  const { remote, log, screen, point, press, zoomTo, ready } = setup();
  ready();
  zoomTo(3);
  point(0, 0, 1000);
  press('back');
  assert.equal(remote.state.zoom, 3);
  press('windows');
  point(0, 0, 1500);
  assert.equal(screen.level, 1);
  press('pause');
  press('back');
  press('windows');
  assert.deepEqual(log, ['back', 'show windows']);
});

test('sliding from a bottom button never lets the cursor wander', () => {
  const { remote, cursor, point, ready } = setup();
  ready();
  remote.onTouch(true, true);
  point(4, 3, 400);
  assert.deepEqual(cursor, { x: 960, y: 540 });
  remote.onTouch(false);
  point(4, 3, 1500);
  assert.notDeepEqual(cursor, { x: 960, y: 540 });
});

test('the speed can be changed while pointing, while paused and before centering', () => {
  const { remote, press, ready } = setup();
  press('plus');
  assert.equal(remote.state.spread, 16);
  ready();
  press('minus');
  assert.equal(remote.state.spread, 18);
  press('pause');
  press('minus');
  assert.equal(remote.state.spread, 20);
  assert.ok(remote.state.paused);
});

test('the Slow button slows the cursor down until the next click', () => {
  const { remote, cursor, point, press, log, ready } = setup();
  ready();
  press('slow');
  assert.ok(remote.state.slow);
  point(4);
  const slow = cursor.x - 960;
  assert.ok(slow > 20 && slow < 70, `${slow}`);
  remote.onTouch(true); remote.onTouch(false);
  press('b');
  assert.ok(remote.state.slow, 'only the main click turns it off');
  remote.onTouch(true);
  remote.onButton('a', true);
  assert.ok(remote.state.slow, 'slow during a drag');
  remote.onButton('a', false);
  remote.onTouch(false);
  assert.ok(!remote.state.slow);
  assert.deepEqual(log, ['right down', 'right up', 'left down', 'left up']);
  point(4, 0, 1000);
  const from = cursor.x;
  assert.ok(Math.abs(from - 960 - slow) < 25, 'back to normal without a jump');
  point(8);
  assert.ok(cursor.x - from > 180, `${cursor.x - from}`);
});

test('the Slow button turns off by hand, and does nothing while paused', () => {
  const { remote, press, ready } = setup();
  press('slow');
  assert.ok(!remote.state.slow, 'not before centering');
  ready();
  press('slow');
  press('slow');
  assert.ok(!remote.state.slow);
  press('slow');
  press('pause');
  assert.ok(!remote.state.slow);
  press('slow');
  assert.ok(!remote.state.slow);
});

test('volume and media buttons work without centering, but not while paused', () => {
  const { log, press, ready } = setup();
  for (const key of ['volumeup', 'mute', 'volumedown', 'previous', 'play', 'next']) press(key);
  assert.deepEqual(log.splice(0), ['tap volumeup', 'tap mute', 'tap volumedown', 'tap previous', 'tap play', 'tap next']);
  ready();
  press('pause');
  press('volumeup');
  press('play');
  assert.deepEqual(log, []);
});

test('another phone taking over lets go of buttons and keeps its own center', async () => {
  const { remote, log, point, ready } = setup();
  const { Aim } = await import('../public/shared/motion.js');
  ready();
  remote.onButton('a', true);
  const other = new Aim();
  remote.useAim(other);
  assert.equal(remote.aim, other);
  assert.equal(log.at(-1), 'left up');
  assert.equal(remote.active, false, 'the new phone has not been centered yet');
  point(0);
  remote.onButton('a', true);
  remote.onButton('a', false);
  assert.equal(remote.active, true);
});

test('holding Right-click still frees the cursor for a right-drag', () => {
  const { remote, cursor, log, point, ready } = setup();
  ready();
  remote.onTouch(true, true); // the thumb lands on the button, which pins the cursor
  point(5);
  assert.deepEqual(cursor, { x: 960, y: 540 }, 'pinned while the thumb might slide');
  remote.onTouch(false);      // held still: the phone lets go of the cursor...
  remote.onButton('b', true); // ...and holds the right button
  point(8);
  assert.ok(cursor.x > 1300, JSON.stringify(cursor));
  remote.onButton('b', false);
  assert.deepEqual(log, ['right down', 'right up']);
});
