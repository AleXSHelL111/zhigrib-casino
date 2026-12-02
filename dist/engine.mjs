export const gameIds = ['slots', 'roulette', 'crash', 'plinko', 'coin'];
export const startingBalance = 1000;
export const minimumBet = 10;
export const startingBet = 25;
export const walletKey = 'zhigrib-wallet-v1';

export const symbols = [
  { icon: 'cherries', name: 'Вишни', color: '#ff5f92', payout: 4 },
  { icon: 'lemon', name: 'Лимоны', color: '#ffd56c', payout: 6 },
  { icon: 'sparkle', name: 'Звёзды', color: '#e894ff', payout: 8 },
  { icon: 'diamond', name: 'Бриллианты', color: '#76e5fa', payout: 12 },
  { icon: 'bell', name: 'Колокольчики', color: '#ffab77', payout: 16 },
  { icon: 'seven', name: 'Семёрки', color: '#ff77cb', payout: 24 },
];

export const rouletteWheel = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const colorNames = { red: 'Красное', black: 'Чёрное', green: 'Зеро' };
export const sideNames = { heads: 'Орёл', tails: 'Решка' };
export const plinkoRates = [8, 2, 1.4, 0.8, 0.4, 0.8, 1.4, 2, 8];
export const animationTime = { slots: 850, roulette: 1700, plinko: 1480, coin: 1000 };

export function rouletteColor(number) {
  if (number === 0) return 'green';
  return rouletteWheel.indexOf(number) % 2 === 1 ? 'red' : 'black';
}

function payout(bet, multiplier) {
  return Math.floor(bet * Math.round(multiplier * 100) / 100);
}

export function generateOutcome(game, bet, pick, random = Math.random) {
  switch (game) {
    case 'slots': {
      const reels = Array.from({ length: 3 }, () => Math.floor(random() * symbols.length));
      const [first, second, third] = reels;
      const triple = first === second && second === third;
      const pair = first === second || second === third || first === third;
      const multiplier = triple ? symbols[first].payout : pair ? 1.5 : 0;
      return { game, reels, payout: payout(bet, multiplier) };
    }
    case 'roulette': {
      const number = Math.floor(random() * 37);
      const multiplier = pick === rouletteColor(number) ? (pick === 'green' ? 36 : 2) : 0;
      return { game, number, pick, payout: payout(bet, multiplier) };
    }
    case 'crash': {
      const point = Math.min(30, Math.max(100, Math.floor(96 / (1 - random()))) / 100);
      return { game, point, payout: 0, cashout: null };
    }
    case 'plinko': {
      const path = Array.from({ length: 8 }, () => random() < 0.5 ? -1 : 1);
      const bucket = path.filter(step => step === 1).length;
      return { game, path, bucket, payout: payout(bet, plinkoRates[bucket]) };
    }
    case 'coin': {
      const side = random() < 0.5 ? 'heads' : 'tails';
      return { game, pick, side, payout: pick === side ? bet * 2 : 0 };
    }
    default: throw new Error('Неизвестная игра');
  }
}

export function crashMultiplier(elapsed) {
  return Math.floor(100 * Math.exp(Math.max(0, elapsed) / 3200)) / 100;
}

export function roundDuration(outcome) {
  return outcome.game === 'crash' ? Math.ceil(Math.log(outcome.point) * 3200) : animationTime[outcome.game];
}

export function cashOut(round, now) {
  const { outcome, at, stake } = round;
  if (outcome.game !== 'crash' || now - at >= roundDuration(outcome)) return outcome;
  const multiplier = crashMultiplier(now - at);
  return { ...outcome, cashout: multiplier, payout: payout(stake, multiplier) };
}

export function newLedger() {
  return { balance: startingBalance, nextId: 1, pending: null, history: [] };
}

export function openRound(ledger, stake, outcome, at = Date.now()) {
  if (ledger.pending || !Number.isSafeInteger(stake) || stake < minimumBet || stake > ledger.balance) return ledger;
  return {
    ...ledger,
    balance: ledger.balance - stake,
    nextId: ledger.nextId + 1,
    pending: { id: ledger.nextId, stake, at, outcome },
  };
}

export function settleRound(ledger, id, outcome) {
  if (ledger.pending?.id !== id) return ledger;
  const round = { ...ledger.pending, outcome: outcome ?? ledger.pending.outcome };
  return {
    ...ledger,
    balance: ledger.balance + round.outcome.payout,
    pending: null,
    history: [round, ...ledger.history].slice(0, 100),
  };
}

const amountFormat = new Intl.NumberFormat('ru-RU');
export const amount = value => amountFormat.format(value);
export const factor = multiplier => `×${String(multiplier).replace('.', ',')}`;

export function describe(outcome) {
  switch (outcome.game) {
    case 'slots': {
      const { reels: [first, second, third] } = outcome;
      if (first === second && second === third) return `${symbols[first].name} ${factor(symbols[first].payout)}`;
      return outcome.payout > 0 ? 'Пара символов ×1,5' : 'Без совпадений';
    }
    case 'roulette': return `${outcome.number} · ${colorNames[rouletteColor(outcome.number)]}`;
    case 'crash': return outcome.cashout === null ? `Краш на ${factor(outcome.point)}` : `Забрали на ${factor(outcome.cashout)}`;
    case 'plinko': return `Ячейка ${factor(plinkoRates[outcome.bucket])}`;
    case 'coin': return outcome.side === 'heads' ? 'Выпал орёл' : 'Выпала решка';
  }
}
