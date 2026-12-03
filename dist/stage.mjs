import { crashMultiplier, factor, rouletteColor, rouletteWheel, roundDuration, slotLines, slotStopTime, symbols } from './engine.mjs';
import { legacyPlinkoRates, plinkoBoard, plinkoFrameMs, plinkoRates, plinkoSpacing } from './plinko.mjs';

const width = 520;
const height = 315;
const tau = 2 * Math.PI;
const colors = { red: '#ab3556', black: '#2b203c', green: '#2f885e' };

function circle(ctx, x, y, radius, fill) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, tau);
  ctx.fillStyle = fill;
  ctx.fill();
}

function box(ctx, x, y, w, h, radius, fill) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

function line(ctx, points, width, color) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  points.slice(1).forEach(point => ctx.lineTo(...point));
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function text(ctx, value, x, y, size, color, weight = 800, maxWidth) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px Manrope, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (maxWidth === undefined) ctx.fillText(value, x, y);
  else ctx.fillText(value, x, y, maxWidth);
}

function slotIcon(ctx, id, x, y) {
  const { icon, color } = symbols[id];
  switch (icon) {
    case 'cherries':
      line(ctx, [[x - 14, y + 3], [x + 2, y - 25], [x + 15, y + 9]], 4, '#a8d89e');
      circle(ctx, x - 14, y + 10, 12, color);
      circle(ctx, x + 15, y + 14, 12, color);
      break;
    case 'lemon':
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.49);
      ctx.beginPath();
      ctx.ellipse(0, 0, 27, 16, 0, 0, tau);
      ctx.fillStyle = color;
      ctx.fill();
      circle(ctx, 25, 0, 4, color);
      circle(ctx, -25, 0, 4, color);
      ctx.restore();
      break;
    case 'bell':
      circle(ctx, x, y + 16, 10, color);
      box(ctx, x - 21, y + 6, 42, 9, 4, color);
      box(ctx, x - 17, y - 21, 34, 33, [17, 17, 4, 4], color);
      break;
    default:
      text(ctx, { sparkle: '✦', diamond: '♦', seven: '7' }[icon], x, y + 2, 61, color, 900);
  }
}

const idleGrid = [[2, 3, 0, 4, 1], [4, 5, 2, 5, 3], [1, 0, 4, 1, 2]];
export const lineColors = ['#ffbded', '#fde185', '#b0edff', '#deb3ff', '#a8f4b7', '#ffad86', '#b5c3ff', '#ffc3b1', '#ecb9fc'];

function drawSlots(ctx, outcome, progress, elapsed) {
  const grid = outcome?.grid ?? (outcome?.reels ? [idleGrid[0], [1, ...outcome.reels, 0], idleGrid[2]] : idleGrid);
  const xStart = 44;
  const yStart = 54;
  const pitchX = 88;
  const pitchY = 76;
  const center = (column, row) => [xStart + column * pitchX + 40, yStart + row * pitchY + 35];
  const wins = progress === 1 ? outcome?.wins ?? [] : [];
  box(ctx, 22, 24, 476, 274, 26, '#56315a');
  box(ctx, 27, 29, 466, 264, 22, '#241429');
  for (let i = 0; i < 9; i++) circle(ctx, 93 + 42 * i, 40, 3, i % 2 ? '#f861a8' : '#9261a4');

  for (let column = 0; column < 5; column++) {
    const x = xStart + column * pitchX;
    const fraction = progress === 1 ? 1 : Math.min(1, elapsed / slotStopTime(column));
    const distance = (13 + column * 4) * (1 - fraction) ** 2.45;
    const rolled = Math.floor(distance);
    const shift = (distance - rolled) * pitchY;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, yStart, 80, 222, 11);
    ctx.clip();
    for (let row = -1; row < 3; row++) {
      const index = row - rolled;
      const fallback = ((Math.abs(index * 31 + column * 17) ^ Math.abs(index * 13 + 19)) >>> 1) % symbols.length;
      const symbol = grid[index]?.[column] ?? fallback;
      const y = yStart + row * pitchY + shift;
      const winner = wins.find(win => column < win.count && slotLines[win.line][column] === row);
      box(ctx, x, y, 80, 70, 10, winner ? lineColors[winner.line] : '#693c68');
      box(ctx, x + 2, y + 2, 76, 66, 8, winner ? '#36203c' : '#1a1021');
      ctx.save();
      ctx.translate(x + 40, y + 35);
      ctx.scale(0.82, 0.82);
      slotIcon(ctx, symbol, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  for (const win of wins) {
    const points = slotLines[win.line].slice(0, win.count).map((row, column) => {
      const [x, y] = center(column, row);
      return [x, y + 26 + (win.line % 3 - 1) * 3];
    });
    line(ctx, points, 6, '#201124');
    line(ctx, points, 2.5, lineColors[win.line]);
    for (const [x, y] of points) circle(ctx, x, y, 3.2, lineColors[win.line]);
  }
}

let wheelLayer;
function drawRoulette(ctx, outcome, progress) {
  const step = tau / rouletteWheel.length;
  const angle = outcome ? -rouletteWheel.indexOf(outcome.number) * step : 0;
  const rotation = (tau * 5 + angle) * (1 - (1 - progress) ** 3);
  if (!wheelLayer) {
    wheelLayer = document.createElement('canvas');
    wheelLayer.width = wheelLayer.height = 600;
    const wheel = wheelLayer.getContext('2d');
    wheel.translate(300, 300);
    wheel.scale(2, 2);
    circle(wheel, 0, 0, 138, '#633a2c');
    circle(wheel, 0, 0, 132, '#eab467');
    rouletteWheel.forEach((number, index) => {
      const mid = index * step - Math.PI / 2;
      wheel.beginPath();
      wheel.moveTo(0, 0);
      wheel.arc(0, 0, 126, mid - step / 2 + 0.004, mid + step / 2 - 0.004);
      wheel.fillStyle = colors[rouletteColor(number)];
      wheel.fill();
      wheel.save();
      wheel.rotate(index * step);
      text(wheel, number, 0, -112, 12, '#fff3df');
      wheel.restore();
    });
    circle(wheel, 0, 0, 94, '#9b6240');
    circle(wheel, 0, 0, 90, '#352530');
    circle(wheel, 0, 0, 63, '#442c36');
    line(wheel, [[-58, 0], [58, 0]], 6, '#ae7652');
    line(wheel, [[0, -58], [0, 58]], 6, '#ae7652');
    circle(wheel, 0, 0, 11, '#eab467');
  }
  ctx.save();
  ctx.translate(260, 160);
  ctx.rotate(rotation);
  ctx.drawImage(wheelLayer, -150, -150, 300, 300);
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(249, 15);
  ctx.lineTo(271, 15);
  ctx.lineTo(260, 38);
  ctx.closePath();
  ctx.fillStyle = '#ffeead';
  ctx.fill();
  if (outcome && progress === 1) {
    circle(ctx, 260, 160, 43, '#1c1524');
    circle(ctx, 260, 160, 36, colors[rouletteColor(outcome.number)]);
    text(ctx, outcome.number, 260, 161, 33, '#fff3e1');
  }
}

function drawCrash(ctx, outcome, progress, elapsed) {
  const last = progress === 1 && outcome;
  const ended = last && outcome.cashout === null;
  const coefficient = last ? (outcome.cashout ?? outcome.point) : crashMultiplier(elapsed);
  const color = ended ? '#ff879b' : last ? '#b7ea9f' : '#ffa6bd';
  const xStart = 33;
  const xMax = 480;
  const yBase = 275;
  const end = outcome ? Math.min(1, Math.log(coefficient) / Math.log(8)) : 0;
  for (let x = xStart; x <= xMax; x += 55) line(ctx, [[x, 43], [x, yBase]], 1, '#3c293e');
  for (let y = 55; y <= yBase; y += 44) line(ctx, [[xStart, y], [xMax, y]], 1, '#3c293e');
  const samples = Array.from({ length: 25 }, (_, index) => {
    const unit = end * index / 24;
    return [xStart + (xMax - xStart) * unit, yBase - 181 * unit ** 1.65];
  });
  const tip = samples.at(-1);
  ctx.beginPath();
  ctx.moveTo(xStart, yBase);
  for (const point of samples) ctx.lineTo(...point);
  ctx.lineTo(tip[0], yBase);
  ctx.fillStyle = '#ff879b20';
  ctx.fill();
  line(ctx, samples, 4, color);
  circle(ctx, tip[0], tip[1], 6, color);
  text(ctx, factor(coefficient.toFixed(2)), 260, 133, 68, color);
  text(ctx, ended ? 'КРАШ' : last ? (outcome.auto ? 'АВТОВЫВОД' : 'ВЫПЛАТА') : outcome ? 'В ПОЛЁТЕ' : 'К СТАРТУ', 260, 191, 16, '#dac5e8');
}

function plinkoPosition(drop, elapsed) {
  const { frames, landing } = drop;
  if (!frames) return landing;
  const last = frames.length / 2 - 1;
  const index = Math.min(last, elapsed / plinkoFrameMs);
  const current = Math.floor(index) * 2;
  const next = Math.min(current + 2, last * 2);
  return [0, 1].map(axis => frames[current + axis] + (frames[next + axis] - frames[current + axis]) * (index % 1));
}

const ballColors = ['#f4e5ff', '#aff7fa', '#f8c3ff', '#ffe1a3', '#beeebc'];

function drawPlinko(ctx, outcome, progress, elapsed, settings, verticalScale, flights) {
  const field = flights[0]?.outcome ?? outcome;
  const size = field?.size ?? (field?.path ? 9 : settings.size);
  const rates = field?.rates ?? (field?.path ? legacyPlinkoRates : plinkoRates(size, field?.risk ?? settings.risk, Boolean(field)));
  const { left, right, slot, chuteY, landingY, ballRadius, pegRadius, pegs, rails } = plinkoBoard(size);
  const yPos = y => y * verticalScale;
  const center = index => left + (index + 0.5) * slot;
  const balls = [];
  const landings = new Map();
  const placeBall = (drop, colorIndex, time, finished) => {
    if (!finished && time < 0) return;
    const landed = drop.landing ?? [center(drop.bucket), landingY];
    const [x, y] = finished ? landed : plinkoPosition(drop, time) ?? landed;
    if (y >= landingY) landings.set(drop.bucket, (landings.get(drop.bucket) ?? 0) + 1);
    balls.push({ x, y, color: ballColors[colorIndex % ballColors.length] });
  };
  if (outcome) {
    (outcome.drops ?? [outcome]).forEach((drop, index) => {
      placeBall(drop, index, elapsed * (outcome.speed ?? 1) - index * plinkoSpacing, progress === 1);
    });
  }
  const now = Date.now();
  for (const flight of flights) placeBall(flight.outcome, flight.id, (now - flight.at) * flight.outcome.speed, false);
  if (!outcome && !flights.length) balls.push({ x: 260, y: 11, color: ballColors[0] });

  rails.forEach(points => line(ctx, points.map(([x, y]) => [x, yPos(y)]), 2, '#6d5997'));
  line(ctx, [[left, yPos(chuteY)], [left, yPos(landingY)]], 2, '#6d5997');
  line(ctx, [[right, yPos(chuteY)], [right, yPos(landingY)]], 2, '#6d5997');
  for (const [px, py] of pegs) {
    const touching = balls.some(({ x, y }) => Math.hypot(x - px, y - py) < 1.17 * (ballRadius + pegRadius));
    if (touching) circle(ctx, px, yPos(py), pegRadius + 3.5, '#826bb1');
    circle(ctx, px, yPos(py), pegRadius, touching ? '#f4e3ff' : '#bbaaef');
  }
  rates.forEach((multiplier, index) => {
    const hits = landings.get(index) ?? 0;
    const color = multiplier >= 2 ? '#f4b0fa' : multiplier >= 1 ? '#cac0ff' : '#afa1d0';
    const x = center(index);
    if (index > 0) line(ctx, [[x - slot / 2, yPos(chuteY)], [x - slot / 2, yPos(landingY)]], 1.5, '#6d5997');
    box(ctx, x - slot / 2 + 1.5, yPos(259), slot - 3, 24, 5, hits ? color : multiplier >= 1 ? '#463166' : '#30283f');
    text(ctx, factor(multiplier), x, yPos(259) + 12, size > 13 ? 9.5 : 12, hits ? '#211432' : color, 800, slot - 6);
    if (hits > 1) text(ctx, hits, x, yPos(248), 12, '#f4e5ff');
  });
  for (const { x, y, color } of balls) {
    circle(ctx, x, yPos(y), ballRadius + 2, '#a98bfb70');
    circle(ctx, x, yPos(y), ballRadius, color);
  }
}

function drawCoin(ctx, outcome, progress) {
  const jumps = Math.floor(progress * 12);
  const side = progress === 1 ? outcome?.side ?? 'heads' : jumps % 2 === 0 ? 'heads' : 'tails';
  const heads = side === 'heads';
  const face = heads ? '#f2cd71' : '#e1a0df';
  const height = 70 * 4 * progress * (1 - progress);
  const squash = Math.max(0.08, Math.abs(Math.cos(progress * tau * 6)));
  ctx.save();
  ctx.translate(260, 172 - height);
  ctx.scale(1, squash);
  circle(ctx, 0, 0, 94, face);
  circle(ctx, 0, 0, 83, '#1c1425');
  circle(ctx, 0, 0, 77, face);
  circle(ctx, 0, 0, 69, '#2b1d32');
  if (heads) {
    ctx.beginPath();
    ctx.arc(0, 1, 40, Math.PI, 0);
    ctx.fillStyle = face;
    ctx.fill();
    box(ctx, -12, 0, 24, 34, 9, face);
    circle(ctx, -12, -15, 7, '#2b1d32');
    circle(ctx, 15, -20, 6, '#2b1d32');
  } else {
    text(ctx, 'Ж', 0, -1, 75, face);
  }
  ctx.restore();
}

const drawers = { slots: drawSlots, roulette: drawRoulette, crash: drawCrash, plinko: drawPlinko, coin: drawCoin };

const mobileViews = {
  slots: { x: 13, y: 11, width: 494, height: 296 },
  roulette: { x: 103, y: 0, width: 314, height: 315 },
  crash: { x: 19, y: 25, width: 482, height: 273 },
  plinko: { x: 14, y: 0, width: 492, height: 377, verticalScale: 1.22 },
  coin: { x: 100, y: 0, width: 320, height: 294 },
};
const wideView = { x: 0, y: 0, width, height };

export function drawStage(canvas, game, round, active, elapsed, settings, flights = []) {
  const view = window.innerWidth <= 650 ? mobileViews[game] : wideView;
  const pixels = (canvas.clientWidth || view.width) * Math.min(2, window.devicePixelRatio || 1);
  const scale = pixels / view.width;
  const scaledWidth = Math.round(pixels);
  const scaledHeight = Math.round(view.height * scale);
  if (canvas.width !== scaledWidth || canvas.height !== scaledHeight) {
    canvas.width = scaledWidth;
    canvas.height = scaledHeight;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, -view.x * scale, -view.y * scale);
  ctx.clearRect(view.x, view.y, view.width + 1, view.height + 1);
  const outcome = round?.outcome;
  const duration = outcome ? roundDuration(outcome) : 0;
  let progress = 1;
  if (active && duration > 0) progress = Math.min(elapsed / duration, 1);
  if (!round && game === 'plinko') progress = 0;
  drawers[game](ctx, outcome, progress, elapsed, settings, view.verticalScale ?? 1, flights);
}
