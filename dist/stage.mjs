import { crashMultiplier, factor, plinkoRates, rouletteColor, rouletteWheel, roundDuration, symbols } from './engine.mjs';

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

function text(ctx, value, x, y, size, color, weight = 800) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px Manrope, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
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

function drawSlots(ctx, outcome, progress, elapsed) {
  box(ctx, 51, 49, 418, 216, 32, '#4b2353');
  box(ctx, 60, 58, 400, 198, 25, '#251529');
  box(ctx, 77, 78, 366, 25, 10, '#301a39');
  for (let i = 0; i < 9; i++) circle(ctx, 100 + 40 * i, 90, 4, i % 2 ? '#f861a8' : '#9a62bc');
  const reels = outcome?.reels ?? [5, 2, 5];
  line(ctx, [[27, 169], [491, 169]], 2, '#694067');
  [0, 1, 2].forEach(index => {
    const phase = progress < 0.62 + index * 0.13;
    const id = phase ? (Math.floor(elapsed / 65) + index * 2) % symbols.length : reels[index];
    const x = 81 + index * 123;
    box(ctx, x, 114, 112, 111, 14, '#55305a');
    box(ctx, x + 4, 118, 104, 103, 11, '#1a1021');
    slotIcon(ctx, id, x + 56, 170);
  });
  circle(ctx, 260, 242, 4, '#f861a8');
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
  text(ctx, ended ? 'КРАШ' : last ? 'ВЫПЛАТА' : outcome ? 'В ПОЛЁТЕ' : 'К СТАРТУ', 260, 191, 16, '#dac5e8');
}

function drawPlinko(ctx, outcome, progress) {
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column <= row; column++) {
      circle(ctx, 260 + (column - row / 2) * 47, 42 + 27 * row, 5, '#ab94ed');
    }
  }
  plinkoRates.forEach((multiplier, index) => {
    const landed = progress === 1 && outcome?.bucket === index;
    const color = multiplier >= 2 ? '#d99aff' : multiplier >= 1 ? '#a999f5' : '#8b86ce';
    const x = 260 + (index - 4) * 47;
    box(ctx, x - 21, 251, 42, 32, 7, landed ? color : '#392957');
    text(ctx, factor(multiplier), x, 267, 13, landed ? '#1d1327' : color);
  });
  const path = outcome?.path ?? [];
  const position = progress === 1 ? path.length : progress * 8;
  const steps = Math.floor(position);
  const traveled = path.slice(0, steps).reduce((sum, step) => sum + step, 0);
  const between = (path[steps] ?? 0) * (position - steps);
  circle(ctx, 260 + (traveled + between) * 23.5, 20 + 27 * position, 8, '#f2e7ff');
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

export function drawStage(canvas, game, round, active, elapsed) {
  const scale = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== width * scale || canvas.height !== height * scale) {
    canvas.width = width * scale;
    canvas.height = height * scale;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const outcome = round?.outcome;
  const duration = outcome ? roundDuration(outcome) : 0;
  let progress = 1;
  if (active && duration > 0) progress = Math.min(elapsed / duration, 1);
  if (!round && game === 'plinko') progress = 0;
  drawers[game](ctx, outcome, progress, elapsed);
}
