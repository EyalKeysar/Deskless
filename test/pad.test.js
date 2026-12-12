import test from 'node:test';
import assert from 'node:assert/strict';
import { Pad } from '../public/shared/pad.js';

function setup() {
  const log = [];
  const timers = new Map();
  let id = 0;
  const pad = new Pad({
    touch: (on) => log.push(on ? 'touch' : 'lift'), press: () => log.push('press'), release: () => log.push('release'),
    scroll: (by, sliding) => log.push([Math.round(by), sliding]), arrow: (name) => log.push(name),
  }, { later: (fn) => { timers.set(++id, fn); return id; }, cancel: (n) => timers.delete(n) });
  const tick = () => { const [[n, fn]] = timers; timers.delete(n); fn(); };
  return { pad, log, timers, tick };
}

test('a tap clicks, even with a slightly wobbly thumb', () => {
  const { pad, log, timers } = setup();
  pad.down(100, 100, 0); pad.move(107, 94, 50); pad.up(90);
  assert.deepEqual(log, ['touch', 'press', 'release', 'lift']);
  assert.equal(timers.size, 0);
});

test('holding presses until lifted, and sliding then does not scroll', () => {
  const { pad, log, tick } = setup();
  pad.down(100, 100, 0); tick(); pad.move(100, 200, 400); pad.up(500);
  assert.deepEqual(log, ['touch', 'press', 'release', 'lift']);
});

test('sliding up or down scrolls without clicking', () => {
  const { pad, log, timers } = setup();
  pad.down(100, 100, 0); pad.move(102, 120, 30); pad.move(160, 130, 100); pad.up(400);
  assert.deepEqual(log, ['touch', [0, true], [30, true], 'lift']);
  assert.equal(timers.size, 0, 'a thumb that paused before lifting does not keep scrolling');
});

test('a flick keeps scrolling and fades; touching again stops it', () => {
  const { pad, log, timers, tick } = setup();
  const flick = () => { pad.down(100, 300, 0); for (let i = 1; i <= 6; i++) pad.move(100, 300 - i * 25, i * 16); pad.up(100); };
  flick();
  log.length = 0;
  let steps = 0;
  while (timers.size) { tick(); steps++; assert.ok(steps < 300); }
  assert.ok(log[0][0] < -30 && Math.abs(log.at(-1)[0]) < 3 && log.every(([, sliding]) => !sliding));
  flick();
  tick();
  pad.down(100, 100, 500);
  assert.equal(timers.size, 1, 'only the hold timer is left');
});

test('sliding sideways presses arrow keys', () => {
  const { pad, log } = setup();
  pad.down(100, 100, 0); pad.move(115, 100, 30); pad.move(240, 110, 100); pad.move(170, 110, 200); pad.up(220);
  assert.deepEqual(log, ['touch', 'right', 'right', 'left', 'lift']);
});

test('a touch taken away by the system does not click, and lets go of a drag', () => {
  const a = setup();
  a.pad.down(1, 1, 0); a.pad.up(0, true);
  assert.deepEqual(a.log, ['touch', 'lift']);
  const b = setup();
  b.pad.down(1, 1, 0); b.tick(); b.pad.up(0, true); b.pad.up(0, true);
  assert.deepEqual(b.log, ['touch', 'press', 'release', 'lift']);
});
