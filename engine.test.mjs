import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cashOut, describe, generateOutcome, newLedger, openRound, parseAutoCashout, rouletteColor, rouletteWheel,
  roundDuration, scoreSlots, settlePlinko, settleRound,
} from './dist/engine.mjs';
import { plinkoBoard, plinkoEdgeChance, plinkoHardEdge, plinkoRates, plinkoSizes } from './dist/plinko.mjs';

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

test('auto cashout settles at its exact target even after reload and loses a tie', () => {
  assert.equal(parseAutoCashout(''), null);
  assert.equal(parseAutoCashout('2,15'), 2.15);
  assert.ok(Number.isNaN(parseAutoCashout('30')));
  assert.ok(Number.isNaN(parseAutoCashout('1,015')));
  const outcome = generateOutcome('crash', 100, 2.15, () => 0.76);
  const ledger = JSON.parse(JSON.stringify(openRound(newLedger(), 100, outcome, 1000)));
  const { pending } = ledger;
  assert.equal(cashOut(pending, 1500).auto, undefined);
  assert.equal(cashOut(pending, 1000 + roundDuration(outcome)).cashout, 2.15);
  const settled = settleRound(ledger, pending.id);
  assert.equal(settled.balance, 1115);
  assert.equal(settled.history[0].outcome.auto, true);
  assert.equal(settleRound(settled, pending.id), settled);
  const reserve = openRound(newLedger(), 100, { ...outcome, target: outcome.point });
  assert.equal(settleRound(reserve, reserve.pending.id).history[0].outcome.payout, 0);
});

test('slots use five reels, nine lines and consecutive matches from the first reel', () => {
  const grid = [[0, 0, 0, 1, 0], [1, 2, 1, 1, 1], [2, 1, 2, 3, 4]];
  assert.deepEqual(scoreSlots(grid), [
    { line: 1, symbol: 0, count: 3, multiplier: 1.25 },
    { line: 8, symbol: 1, count: 3, multiplier: 1.5 },
  ]);
  const outcome = generateOutcome('slots', 25, undefined, () => 0.95);
  assert.deepEqual(outcome.grid.map(row => row.length), [5, 5, 5]);
  assert.equal(outcome.wins.length, 9);
  assert.equal(outcome.payout, 25 * 80 * 9);
  assert.equal(describe({ game: 'slots', reels: [5, 5, 5] }), 'Семёрки ×24');
});

test('roulette colors retain their payouts', () => {
  assert.equal(rouletteWheel.filter(value => rouletteColor(value) === 'red').length, 18);
  assert.equal(rouletteWheel.filter(value => rouletteColor(value) === 'black').length, 18);
  assert.equal(generateOutcome('roulette', 25, 'green', () => 0).payout, 900);

});

test('Plinko pays the physical landing pocket and stores a compact history', () => {
  let seed = 891233;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (const size of plinkoSizes) {
    const profiles = ['easy', 'medium', 'hard'].map(risk => plinkoRates(size, risk));
    const wins = profiles.map(rates => rates.filter(rate => rate > 1).length);
    assert.ok(wins[0] > wins[1] && wins[1] > wins[2]);
    assert.deepEqual(profiles.map(rates => Math.max(...rates)), [4, 12, plinkoHardEdge(size)]);
    for (const rates of profiles) assert.deepEqual(rates, rates.slice().reverse());

    const outcome = generateOutcome('plinko', 25, { size, risk: 'hard' }, random);
    const drop = outcome;
    const { left, slot, landingY } = plinkoBoard(size);
    assert.equal(drop.bucket, Math.floor((drop.landing[0] - left) / slot));
    assert.ok(drop.landing[1] >= landingY);
    assert.ok(drop.frames.some((value, index, frames) => index > 1 && index % 2 && value < frames[index - 2]));
    assert.equal(outcome.payout, Math.floor(25 * Math.round(profiles[2][drop.bucket] * 100) / 100));
    const ledger = openRound(newLedger(), 25, outcome, 0);
    assert.equal(settlePlinko(ledger, outcome.duration).history[0].outcome.frames, undefined);
  }
  assert.equal(describe({ game: 'plinko', path: [], bucket: 4 }), 'Ячейка ×0,4');
});

test('Plinko jackpots grow with size, and the edge selection matches the physical landing', () => {
  assert.deepEqual(plinkoSizes.map(plinkoHardEdge), [30, 47, 72, 112, 173, 268, 416, 645, 1000]);
  for (const size of plinkoSizes) assert.equal(plinkoEdgeChance(size) * plinkoHardEdge(size), 0.5);
  for (const selection of [0, 0.9]) {
    let seed = 891233;
    let first = true;
    const random = () => {
      if (first) {
        first = false;
        return selection;
      }
      return (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    };
    const outcome = generateOutcome('plinko', 25, { size: 16, risk: 'hard' }, random);
    const { left, slot } = plinkoBoard(16);
    assert.equal(outcome.bucket, Math.floor((outcome.landing[0] - left) / slot));
    assert.equal([0, 15].includes(outcome.bucket), selection === 0);
    if (selection === 0) assert.equal(outcome.payout, 25000);
  }
});

test('Plinko speed preserves the trajectory and payout', () => {
  function run(speed) {
    let seed = 891233;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    return generateOutcome('plinko', 25, { size: 16, risk: 'hard', speed }, random);
  }
  const normal = run(1);
  const fast = run(3);
  assert.deepEqual(normal.frames, fast.frames);
  assert.equal(normal.bucket, fast.bucket);
  assert.equal(normal.payout, fast.payout);
  assert.equal(roundDuration(fast), Math.ceil(roundDuration(normal) / 3));
});

test('rapid Plinko throws each charge and settle once, including after reload', () => {
  const first = { game: 'plinko', payout: 15, duration: 600, frames: [260, 11] };
  const second = { ...first, payout: 60, duration: 160 };
  const initial = openRound(newLedger(), 25, first, 1000);
  const pending = openRound(initial, 25, second, 1100);
  assert.equal(pending.balance, 950);
  assert.equal(pending.inFlight.length, 2);
  assert.equal(openRound(pending, 1000, second, 1150), pending);
  assert.equal(openRound(pending, 25, generateOutcome('coin', 25, 'heads'), 1150), pending);
  assert.equal(settlePlinko(pending, 1259), pending);
  const midway = settlePlinko(JSON.parse(JSON.stringify(pending)), 1260);
  assert.equal(midway.balance, 1010);
  assert.deepEqual(midway.inFlight.map(round => round.id), [1]);
  assert.deepEqual(midway.history.map(round => round.id), [2]);
  const settled = settlePlinko(midway, 1600);
  assert.equal(settled.balance, 1025);
  assert.equal(settled.inFlight.length, 0);
  assert.deepEqual(settled.history.map(round => round.id), [1, 2]);
  assert.ok(settled.history.every(round => !round.outcome.frames));
  assert.equal(settlePlinko(settled, 1700), settled);
});

test('the previous version’s in-progress batch still pays out', () => {
  const outcome = { game: 'plinko', payout: 75, drops: [{ multiplier: 3, frames: [260, 11] }] };
  const legacy = { balance: 975, nextId: 2, history: [], pending: { id: 1, stake: 25, at: 0, outcome } };
  const settled = settleRound(legacy, 1);
  assert.equal(settled.balance, 1050);
  assert.equal(settled.history[0].outcome.drops[0].frames, undefined);
});
