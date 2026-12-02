import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cashOut, generateOutcome, newLedger, openRound, rouletteColor, rouletteWheel,
  roundDuration, settleRound,
} from './dist/engine.mjs';

test('virtual balance survives reloading a pending round and settles exactly once', () => {
  const start = newLedger();
  const outcome = generateOutcome('coin', 25, 'heads', () => 0.1);
  assert.equal(openRound(start, 5, outcome), start);
  assert.equal(openRound(start, 1001, outcome), start);

  const started = openRound(start, 25, outcome);
  assert.equal(started.balance, 975);
  assert.equal(openRound(started, 25, outcome), started);

  const reopened = JSON.parse(JSON.stringify(started));
  const settled = settleRound(reopened, 1);
  assert.equal(settled.balance, 1025);
  assert.equal(settled.history.length, 1);
  assert.equal(settleRound(settled, 1), settled);
});

test('crash pays a timely cashout and rejects one at the deadline', () => {
  const result = generateOutcome('crash', 100, undefined, () => 0.76);
  const { pending } = openRound(newLedger(), 100, result, 1000);
  assert.equal(result.point, 4);
  assert.equal(cashOut(pending, 2600).payout, 164);
  assert.equal(cashOut(pending, 1000 + roundDuration(result)).payout, 0);
});

test('slot combinations, roulette colors and Plinko path determine the displayed payout', () => {
  let rolls = [0, 0.1, 0.5];
  assert.equal(generateOutcome('slots', 25, undefined, () => rolls.shift()).payout, 37);
  assert.equal(generateOutcome('slots', 25, undefined, () => 0.95).payout, 600);
  assert.equal(rouletteWheel.filter(value => rouletteColor(value) === 'red').length, 18);
  assert.equal(rouletteWheel.filter(value => rouletteColor(value) === 'black').length, 18);
  assert.equal(generateOutcome('roulette', 25, 'green', () => 0).payout, 900);

  const plinko = generateOutcome('plinko', 25, undefined, () => 0.6);
  assert.equal(plinko.bucket, 8);
  assert.equal(plinko.payout, 200);
});
