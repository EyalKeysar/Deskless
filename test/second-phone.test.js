import test from 'node:test';
import assert from 'node:assert/strict';
import { SECOND, fromGuest, guestState, seatOf } from '../second-phone.js';

const isToken = (t) => t === 'abc123';

test('the pairing token is the remote, the token with the ending is the second player', () => {
  assert.equal(seatOf('abc123', isToken), 1);
  assert.equal(seatOf('abc123' + SECOND, isToken), 2);
  assert.equal(seatOf('nope', isToken), 0);
  assert.equal(seatOf('nope' + SECOND, isToken), 0);
  assert.equal(seatOf(undefined, isToken), 0);
  assert.equal(seatOf({}, isToken), 0);
});

test('the second phone always shows its game pad, with short words', () => {
  const waiting = guestState(null);
  assert.equal(waiting.playing, true);
  assert.equal(waiting.paused, false);
  assert.ok(waiting.ref);
  assert.equal(waiting.game.pad, true);
  const fire = guestState({ title: 'Fire', help: 'x'.repeat(500), pad: true, extra: 'dropped' });
  assert.deepEqual(Object.keys(fire.game).sort(), ['help', 'pad', 'title']);
  assert.equal(fire.game.help.length, 120);
});

test('only tilt and buttons from the second phone get through, marked as player 2', () => {
  assert.deepEqual(fromGuest({ t: 'm', q: [0, 0, 0, 1], s: 5 }), { t: 'm', q: [0, 0, 0, 1], s: 5, p: 2 });
  assert.deepEqual(fromGuest({ t: 'b', k: 'a', d: true }), { t: 'b', k: 'a', d: 1, p: 2 });
  assert.equal(fromGuest({ t: 'm', q: [0, 0, 0, 2], s: 5 }), null);
  assert.equal(fromGuest({ t: 'b', k: '<script>', d: 1 }), null);
  for (const t of ['text', 'touch', 'zoom', 'scroll', 'hello', 'playing']) assert.equal(fromGuest({ t, del: 1, add: 'x', on: true, by: 3 }), null, t);
});
