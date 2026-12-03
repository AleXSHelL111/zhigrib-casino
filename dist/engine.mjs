import { ballLabel, legacyPlinkoRates, plinkoRates, plinkoRisk, plinkoSizes, plinkoSpeeds, simulatePlinko } from './plinko.mjs';

export const gameIds = ['slots', 'roulette', 'crash', 'plinko', 'coin'];
export const startingBalance = 1000;
export const minimumBet = 10;
export const startingBet = 25;
export const walletKey = 'zhigrib-wallet-v1';

export const symbols = [
  { icon: 'cherries', name: 'Вишни', color: '#ff5f92', payout: [1.25, 4, 12], legacy: 4 },
  { icon: 'lemon', name: 'Лимоны', color: '#ffd56c', payout: [1.5, 5, 16], legacy: 6 },
  { icon: 'sparkle', name: 'Звёзды', color: '#e894ff', payout: [1.75, 6, 24], legacy: 8 },
  { icon: 'diamond', name: 'Бриллианты', color: '#76e5fa', payout: [2, 8, 32], legacy: 12 },
  { icon: 'bell', name: 'Колокольчики', color: '#ffab77', payout: [2.5, 10, 45], legacy: 16 },
  { icon: 'seven', name: 'Семёрки', color: '#ff77cb', payout: [3.5, 15, 80], legacy: 24 },
];

// Each line lists the row index to use on the five successive reels.
export const slotLines = [
  [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2],
  [0, 1, 2, 1, 0], [2, 1, 0, 1, 2], [0, 0, 1, 2, 2],
  [2, 2, 1, 0, 0], [1, 0, 1, 0, 1], [1, 2, 1, 2, 1],
];
export const slotStopTime = column => 820 + column * 175;
export const rouletteWheel = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const colorNames = { red: 'Красное', black: 'Чёрное', green: 'Зеро' };
export const sideNames = { heads: 'Орёл', tails: 'Решка' };
export const animationTime = { slots: slotStopTime(4) + 150, roulette: 1700, plinko: 1480, coin: 1000 };

export function rouletteColor(number) {
  if (number === 0) return 'green';
  return rouletteWheel.indexOf(number) % 2 === 1 ? 'red' : 'black';
}

function payout(bet, multiplier) {
  const cents = Math.round(multiplier * 100);
  const product = bet * cents;
  if (Number.isSafeInteger(product)) return Math.floor(product / 100);
  const exact = BigInt(bet) * BigInt(cents) / 100n;
  const limit = BigInt(Number.MAX_SAFE_INTEGER);
  return Number(exact > limit ? limit : exact);
}

export function scoreSlots(grid) {
  const wins = [];
  slotLines.forEach((rows, line) => {
    const symbol = grid[rows[0]][0];
    let count = 1;
    while (count < rows.length && grid[rows[count]][count] === symbol) count++;
    if (count < 3) return;
    wins.push({ line, symbol, count, multiplier: symbols[symbol].payout[count - 3] });
  });
  return wins;
}

export function parseAutoCashout(value) {
  const normalized = value.trim().replace(',', '.');
  if (!normalized) return null;
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(normalized)) return NaN;
  const number = Number(normalized);
  return number >= 1.01 && number < 30 ? number : NaN;
}

export function generateOutcome(game, bet, pick, random = Math.random) {
  switch (game) {
    case 'slots': {
      const grid = Array.from({ length: 3 }, () => Array.from({ length: 5 }, () => Math.floor(random() * symbols.length)));
      const wins = scoreSlots(grid);
      return { game, grid, wins, payout: payout(bet, wins.reduce((sum, win) => sum + win.multiplier, 0)) };
    }
    case 'roulette': {
      const number = Math.floor(random() * 37);
      const multiplier = pick === rouletteColor(number) ? (pick === 'green' ? 36 : 2) : 0;
      return { game, number, pick, payout: payout(bet, multiplier) };
    }
    case 'crash': {
      const point = Math.min(30, Math.max(100, Math.floor(96 / (1 - random()))) / 100);
      return { game, point, payout: 0, cashout: null, target: pick ?? null };
    }
    case 'plinko': {
      const size = plinkoSizes.includes(pick?.size) ? pick.size : 8;
      const risk = Object.hasOwn(plinkoRisk, pick?.risk) ? pick.risk : 'easy';
      const speed = plinkoSpeeds.includes(pick?.speed) ? pick.speed : 1;
      const drop = simulatePlinko(size, random);
      const rates = plinkoRates(size, risk);
      const multiplier = rates[drop.bucket];
      return { ...drop, game, size, risk, speed, rates, multiplier, duration: Math.ceil(drop.duration / speed), payout: payout(bet, multiplier) };
    }
    case 'coin': {
      const side = random() < 0.5 ? 'heads' : 'tails';
      return { game, pick, side, payout: pick === side ? payout(bet, 2) : 0 };
    }
    default: throw new Error('Неизвестная игра');
  }
}

export function crashMultiplier(elapsed) {
  return Math.floor(100 * Math.exp(Math.max(0, elapsed) / 3200)) / 100;
}

function hitsAutoTarget(outcome) {
  return typeof outcome.target === 'number' && outcome.target >= 1.01 && outcome.target < outcome.point;
}

export function roundDuration(outcome) {
  if (outcome.game === 'crash') {
    const limit = hitsAutoTarget(outcome) ? outcome.target : outcome.point;
    return Math.ceil(Math.log(limit) * 3200);
  }
  return outcome.duration ?? animationTime[outcome.game];
}

export function completedOutcome(round) {
  const { outcome, stake } = round;
  if (outcome.game !== 'crash' || !hitsAutoTarget(outcome)) return outcome;
  return { ...outcome, cashout: outcome.target, auto: true, payout: payout(stake, outcome.target) };
}

export function cashOut(round, now) {
  const { outcome, at, stake } = round;
  if (outcome.game !== 'crash') return outcome;
  if (now - at >= roundDuration(outcome)) return completedOutcome(round);
  const multiplier = crashMultiplier(now - at);
  return { ...outcome, cashout: multiplier, payout: payout(stake, multiplier) };
}

export function newLedger() {
  return { balance: startingBalance, nextId: 1, pending: null, inFlight: [], history: [] };
}

export function openRound(ledger, stake, outcome, at = Date.now()) {
  if (ledger.pending || !Number.isSafeInteger(stake) || stake < minimumBet || stake > ledger.balance) return ledger;
  const flights = ledger.inFlight ?? [];
  const round = { id: ledger.nextId, stake, at, outcome };
  const account = { ...ledger, balance: ledger.balance - stake, nextId: ledger.nextId + 1 };
  if (outcome.game === 'plinko') return { ...account, inFlight: [...flights, round] };
  return flights.length ? ledger : { ...account, pending: round };
}

function compactRound(round, outcome = completedOutcome(round)) {
  const { frames, ...record } = outcome;
  if (record.drops) record.drops = record.drops.map(({ frames, ...drop }) => drop);
  return { ...round, outcome: record };
}

export function settleRound(ledger, id, outcome) {
  if (ledger.pending?.id !== id) return ledger;
  const round = compactRound(ledger.pending, outcome);
  return {
    ...ledger,
    balance: Math.min(Number.MAX_SAFE_INTEGER, ledger.balance + round.outcome.payout),
    pending: null,
    history: [round, ...ledger.history].slice(0, 100),
  };
}

export function settlePlinko(ledger, now = Date.now()) {
  const flying = [];
  const landed = [];
  for (const round of ledger.inFlight ?? []) {
    const deadline = round.at + roundDuration(round.outcome);
    if (deadline <= now) landed.push({ round, deadline });
    else flying.push(round);
  }
  if (!landed.length) return ledger;
  landed.sort((a, b) => b.deadline - a.deadline || b.round.id - a.round.id);
  const history = landed.map(({ round }) => compactRound(round));
  return {
    ...ledger,
    inFlight: flying,
    balance: history.reduce((balance, round) => Math.min(Number.MAX_SAFE_INTEGER, balance + round.outcome.payout), ledger.balance),
    history: [...history, ...ledger.history].slice(0, 100),
  };
}

const amountFormat = new Intl.NumberFormat('ru-RU');
export const amount = value => amountFormat.format(value);
export const factor = multiplier => `×${String(multiplier).replace('.', ',')}`;

export function describe(outcome) {
  switch (outcome.game) {
    case 'slots': {
      if (outcome.wins) {
        const n = outcome.wins.length;
        if (n === 0) return 'Без выигрышных линий';
        if (n === 1) return '1 выигрышная линия';
        return `${n} выигрышных ${n <= 4 ? 'линии' : 'линий'}`;
      }
      const { reels: [first, second, third] } = outcome;
      if (first === second && second === third) return `${symbols[first].name} ${factor(symbols[first].legacy)}`;
      return outcome.payout > 0 ? 'Пара символов ×1,5' : 'Без совпадений';
    }
    case 'roulette': return `${outcome.number} · ${colorNames[rouletteColor(outcome.number)]}`;
    case 'crash': return outcome.cashout === null ? `Краш на ${factor(outcome.point)}` : `${outcome.auto ? 'Автовывод' : 'Забрали на'} ${factor(outcome.cashout)}`;
    case 'plinko': {
      if (outcome.drops?.length > 1) return `Выплата за ${ballLabel(outcome.drops.length)}`;
      const drop = outcome.drops?.[0] ?? outcome;
      return `Ячейка ${factor(drop.multiplier ?? legacyPlinkoRates[drop.bucket])}`;
    }
    case 'coin': return outcome.side === 'heads' ? 'Выпал орёл' : 'Выпала решка';
  }
}
