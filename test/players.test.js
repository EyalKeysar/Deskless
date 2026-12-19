import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Players, COLORS, MAX_PLAYERS } from '../players.js';

test('phones get the lowest free number and its color', () => {
  const players = new Players();
  const a = players.join('a');
  const b = players.join('b');
  assert.deepEqual([a.n, b.n], [1, 2]);
  assert.deepEqual([a.color, b.color], [COLORS[0], COLORS[1]]);
  assert.equal(players.main, a);
});

test('the same phone keeps its player', () => {
  const players = new Players();
  const a = players.join('a');
  assert.equal(players.join('a'), a);
  assert.equal(players.slots.size, 1);
});

test('the next player takes the cursor when the main one leaves, and gives it back', () => {
  const players = new Players();
  const a = players.join('a');
  const b = players.join('b');
  players.leave(a);
  assert.equal(players.main, b);
  const back = players.join('a');
  assert.equal(back.n, 1);
  assert.equal(players.main, back);
});

test('a phone that comes back gets its old number if it is free', () => {
  const players = new Players();
  players.join('a');
  const b = players.join('b');
  players.join('c');
  players.leave(b);
  players.join('d'); // takes 2
  players.leave(players.byDevice('d'));
  assert.equal(players.join('b').n, 2);
});

test('the console is full at four', () => {
  const players = new Players();
  for (let i = 0; i < MAX_PLAYERS; i++) assert.ok(players.join(`p${i}`));
  assert.equal(players.join('late'), null);
});

test('the summary marks the main player and pings', () => {
  const players = new Players({ spread: 20 });
  const a = players.join('a');
  players.join('b');
  a.ping = 23;
  assert.equal(a.aim.spread, 20);
  assert.deepEqual(players.summary().map(({ n, main, ping, centered }) => ({ n, main, ping, centered })), [
    { n: 1, main: true, ping: 23, centered: false },
    { n: 2, main: false, ping: null, centered: false },
  ]);
});
