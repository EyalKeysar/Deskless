import test from 'node:test';
import assert from 'node:assert/strict';
import { COURT, Tennis, WIN_SCORE } from '../public/screen/tennis.js';

const DT = 1 / 60;
const LAG = 0.05;
function until(game, done, limit = 60) {
  for (let t = 0; t < limit; t += DT) { if (done()) return; game.update(DT); }
  assert.fail('never happened');
}
const atHit = (game, offset = 0) => until(game, () => game.state === 'incoming' && game.timeToHit() <= -LAG - offset + DT / 2);

test('a well-timed swing returns the ball', () => {
  const game = new Tennis(() => 0.5);
  game.start();
  atHit(game);
  game.swing(0.5);
  assert.equal(game.state, 'outgoing');
  assert.ok(Math.abs(game.leg.to) < 1);
  assert.equal(game.rally, 1);
});

test('early goes left, late goes right, far too early misses', () => {
  for (const [offset, check] of [[-0.12, (x) => x < -1], [0.12, (x) => x > 1]]) {
    const game = new Tennis(() => 0.5);
    game.start();
    atHit(game, offset);
    game.swing(0.5);
    assert.ok(check(game.leg.to), `${offset} went to ${game.leg.to}`);
  }
  const game = new Tennis(() => 0.5);
  game.start();
  atHit(game, -0.35);
  game.swing(1);
  assert.equal(game.state, 'incoming');
  atHit(game);
  game.swing(1);
  assert.equal(game.state, 'incoming', 'only one swing per ball');
  until(game, () => game.score.cpu === 1);
});

test('the ball clears the net and bounces inside the court', () => {
  const game = new Tennis(() => 1);
  game.start();
  until(game, () => game.state === 'incoming');
  let previous = game.ball();
  while (game.state === 'incoming' && game.timeToHit() > 0) {
    game.update(DT);
    const ball = game.ball();
    if (previous.z < 0 && ball.z >= 0) assert.ok(ball.y > COURT.net + 0.3);
    previous = ball;
  }
  assert.ok(Math.abs(previous.x) < COURT.half);
});

test('a game ends at the winning score, both ways', () => {
  const lost = new Tennis();
  lost.start();
  until(lost, () => lost.state === 'over');
  assert.deepEqual(lost.score, { you: 0, cpu: WIN_SCORE });

  const won = new Tennis(() => 0.99); // the computer never returns
  won.start();
  while (won.state !== 'over') { atHit(won); won.swing(1); until(won, () => won.state !== 'outgoing'); }
  assert.deepEqual(won.score, { you: WIN_SCORE, cpu: 0 });
});
