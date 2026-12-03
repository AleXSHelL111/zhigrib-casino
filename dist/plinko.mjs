import { Box, Circle, Vec2, World } from './planck.mjs';

export const plinkoSizes = Array.from({ length: 9 }, (_, index) => 8 + index);
export const plinkoSpeeds = [1, 1.5, 2, 3];
// Used when replaying a round saved by the old batch selector.
export const plinkoSpacing = 170;
export const plinkoRisk = {
  easy: { name: 'Легко', floor: [0.8], firstWin: 1.15, max: 4 },
  medium: { name: 'Средне', floor: [0.55, 0.85], firstWin: 1.45, max: 12 },
  hard: { name: 'Сложно', floor: [0.2, 0.45, 0.75], firstWin: 2, max: 30 },
};
export const legacyPlinkoRates = [8, 2, 1.4, 0.8, 0.4, 0.8, 1.4, 2, 8];
const ballPlural = new Intl.PluralRules('ru');

export function ballLabel(count) {
  return `${count} ${{ one: 'шарик', few: 'шарика' }[ballPlural.select(count)] ?? 'шариков'}`;
}

export function plinkoHardEdge(size) {
  return Math.round(30 * (1000 / 30) ** ((size - 8) / 8));
}

export function plinkoEdgeChance(size) {
  return 0.5 / plinkoHardEdge(size);
}

export function plinkoRates(size, risk, previous = false) {
  const { floor, firstWin, max } = plinkoRisk[risk];
  const outer = Math.floor((size - 1) / 2);
  const extra = risk === 'hard' ? Math.floor((size - 8) / 4) : risk === 'medium' ? Math.floor((size - 8) / 8) : 0;
  const lossRanks = floor.length + extra;
  return Array.from({ length: size }, (_, index) => {
    const rank = outer - Math.min(index, size - 1 - index);
    if (rank === outer) return risk === 'hard' && !previous ? plinkoHardEdge(size) : max;
    if (rank < lossRanks) return floor[Math.floor(rank * floor.length / lossRanks)];
    const distance = (rank - lossRanks) / (outer - lossRanks);
    return Math.round(100 * (firstWin + (max - firstWin) * distance ** 2.4)) / 100;
  });
}

const boards = new Map();

export function plinkoBoard(size) {
  if (boards.has(size)) return boards.get(size);
  const left = 30;
  const right = 490;
  const slot = (right - left) / size;
  const gap = 190 / (size - 2);
  const chuteY = 250;
  const landingY = 291;
  const ballRadius = Math.min(7.5, 0.18 * slot, 0.36 * gap);
  const pegRadius = Math.min(4.5, 0.11 * slot, 0.22 * gap);
  const pegs = Array.from({ length: size - 1 }, (_, row) =>
    Array.from({ length: row + 1 }, (_, column) => [260 + (column - row / 2) * slot, 42 + row * gap])
  ).flat();
  const rails = [-1, 1].map(side => [[260 + side * slot * 0.67, 13], [260 + side * 228, 237]]);
  const board = { left, right, slot, chuteY, landingY, ballRadius, pegRadius, pegs, rails };
  boards.set(size, board);
  return board;
}

export const plinkoFrameMs = 1000 / 72;
const pixelsPerMeter = 35;
const sample = value => Math.round(value * 10) / 10;

export function simulatePlinko(size, random = Math.random) {
  // Choose the landing group once, then use an actual physics trajectory from that group.
  const wantsEdge = random() < plinkoEdgeChance(size);
  for (let attempt = 0; attempt < 160; attempt++) {
    const drop = simulateDrop(size, random);
    const atEdge = drop.bucket === 0 || drop.bucket === size - 1;
    if (atEdge === wantsEdge) return drop;
  }
  throw new Error('Не удалось запустить шарик. Попробуйте ещё раз.');
}

function simulateDrop(size, random) {
  const { left, right, slot, chuteY, landingY, ballRadius, pegRadius, pegs, rails } = plinkoBoard(size);
  const toWorld = (x, y) => Vec2(x / pixelsPerMeter, y / pixelsPerMeter);

  for (let attempt = 0; attempt < 4; attempt++) {
    const world = new World(Vec2(0, 15));
    const board = world.createBody();
    const offset = (random() - 0.5) * slot * 0.54;
    const ball = world.createDynamicBody({ position: toWorld(260 + offset, 11), bullet: true, linearDamping: 0.07, angularDamping: 0.3 });
    ball.createFixture(Circle(ballRadius / pixelsPerMeter), { density: 1, friction: 0.06, restitution: 0.48 });
    ball.setLinearVelocity(Vec2((random() - 0.5) * 0.65, 1));
    for (const [x, y] of pegs) {
      board.createFixture(Circle(toWorld(x, y), pegRadius / pixelsPerMeter), { friction: 0.08, restitution: 0.45 });
    }
    const wall = (x, y, w, h) => board.createFixture(Box(w / 2 / pixelsPerMeter, h / 2 / pixelsPerMeter, toWorld(x, y)), { friction: 0.02, restitution: 0.24 });
    wall(left - 2, 156, 4, 312);
    wall(right + 2, 156, 4, 312);
    for (let i = 1; i < size; i++) wall(left + slot * i, (landingY + chuteY) / 2, 2.5, landingY - chuteY);
    for (const [[x1, y1], [x2, y2]] of rails) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const shape = Box(Math.hypot(dx, dy) / 2 / pixelsPerMeter, 1.25 / pixelsPerMeter, toWorld((x1 + x2) / 2, (y1 + y2) / 2), Math.atan2(dy, dx));
      board.createFixture(shape, { friction: 0.03, restitution: 0.24 });
    }

    const frames = [sample(ball.getPosition().x * pixelsPerMeter), 11];
    let stillSteps = 0;
    for (let step = 1; step <= 720; step++) {
      world.step(1 / 120);
      const { x, y } = ball.getPosition();
      const px = x * pixelsPerMeter;
      const py = y * pixelsPerMeter;
      if (step % 2 === 0) frames.push(sample(px), sample(py));
      if (py >= landingY) {
        const landing = [sample(px), sample(py)];
        const bucket = Math.max(0, Math.min(size - 1, Math.floor((landing[0] - left) / slot)));
        if (step % 2 !== 0) frames.push(...landing);
        return { frames, landing, bucket, duration: Math.ceil((frames.length / 2 - 1) * plinkoFrameMs) + 180 };
      }

      // A tiny sideways impulse frees a ball that comes to rest on a pin or divider.
      if (ball.getLinearVelocity().lengthSquared() < 0.095) stillSteps++;
      else stillSteps = 0;
      if (stillSteps >= 24) {
        const direction = random() < 0.5 ? -1 : 1;
        ball.applyLinearImpulse(Vec2(ball.getMass() * direction * 0.48, 0), ball.getWorldCenter(), true);
        stillSteps = 0;
      }
    }
  }
  throw new Error('Шарик застрял. Попробуйте ещё раз.');
}
