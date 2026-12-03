import {
  amount, cashOut, colorNames, crashMultiplier, describe, factor, gameIds, generateOutcome, minimumBet, newLedger,
  openRound, parseAutoCashout, roundDuration, settlePlinko, settleRound, sideNames, slotLines, startingBalance, startingBet, symbols, walletKey,
} from './engine.mjs';
import { drawStage, lineColors } from './stage.mjs';
import { ballLabel, plinkoEdgeChance, plinkoRates, plinkoRisk, plinkoSizes, plinkoSpeeds } from './plinko.mjs';

const games = {
  slots: { name: 'Слоты', caption: '9 линий выплат', accent: '#ff8cb9', shade: '#35182f', limit: '3×5', action: 'Крутить барабаны', playing: 'Барабаны крутятся…', rules: 'На каждой линии считайте совпадающие символы подряд, начиная с левого барабана. Три и более совпадений дают выплату по таблице. Выплаты по всем выигрышным линиям суммируются.' },
  roulette: { name: 'Рулетка', caption: 'Красное или чёрное', accent: '#ffc279', shade: '#38261e', limit: 'до ×36', action: 'Крутить колесо', playing: 'Колесо крутится…', rules: 'Выберите цвет. У колеса 37 равновероятных ячеек. Красное и чёрное дают ×2, зелёное зеро — ×36.' },
  crash: { name: 'Краш', caption: 'Ручной вывод или автовывод', accent: '#ff8c9f', shade: '#381b2b', limit: 'до ×30', action: 'Запустить', playing: 'Множитель растёт…', rules: 'После запуска множитель растёт от ×1. Можно забрать выплату вручную в любой момент до краша или заранее указать множитель автовывода. Автовывод срабатывает, если краш произойдёт строго после выбранного множителя.' },
  plinko: { name: 'Плинко', caption: '8–16 ячеек · 3 сложности', accent: '#b5a5ff', shade: '#29214a', limit: 'до ×1000', action: 'Бросить шарик', playing: 'Шарик падает…', rules: 'Каждое нажатие «Бросить шарик» запускает один шарик со своей ставкой. На сложном уровне крайний множитель растёт от ×30 до ×1000 с увеличением числа ячеек. Попадания в крайние ячейки редки. Скорость влияет только на анимацию.' },
  coin: { name: 'Монетка', caption: 'Орёл или решка', accent: '#f3d87d', shade: '#362d20', limit: '×2', action: 'Подбросить', playing: 'Монетка летит…', rules: 'Обе стороны выпадают с одинаковой вероятностью. Если угадаете сторону, получите удвоенную ставку.' },
};

const nav = [
  { id: 'lobby', icon: '⌂', name: 'Лобби' },
  { id: 'history', icon: '◴', name: 'История' },
  { id: 'wallet', icon: 'Ж', name: 'Баланс' },
];

const $ = selector => document.querySelector(selector);
const main = $('#main');
const balance = $('#balance');
const dialog = $('#rules');
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const percentage = new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 3 });
const marks = '<span class="brand-mark" aria-hidden="true">Ж</span>';
const choices = { roulette: 'red', coin: 'heads' };
const plinko = { size: 8, risk: 'easy', speed: 1 };
let autoCashout = '';

let ledger = newLedger();
let storage = true;
let bet = String(startingBet);
let page = activePage();
let frame = 0;
let timer = 0;
let toastTimer = 0;
let changing = false;

function activePage() {
  const hash = window.location.hash.slice(1);
  return gameIds.includes(hash) || nav.some(tab => tab.id === hash) ? hash : 'lobby';
}

function readLedger() {
  if (!storage) return ledger;
  try {
    const stored = JSON.parse(localStorage.getItem(walletKey) ?? 'null');
    if (stored && Array.isArray(stored.history) && Number.isSafeInteger(stored.balance) && Number.isInteger(stored.nextId)) return stored;
  } catch (error) {
    if (error.name !== 'SyntaxError') storage = false;
  }
  return ledger;
}

function plinkoSettings() {
  return ledger.inFlight?.[0]?.outcome ?? (ledger.pending?.outcome.game === 'plinko' && ledger.pending.outcome.size ? ledger.pending.outcome : plinko);
}

function writeLedger(next) {
  if (!storage) return;
  try {
    localStorage.setItem(walletKey, JSON.stringify(next));
  } catch {
    storage = false;
    toast('Браузер заблокировал сохранение баланса.');
  }
}

async function updateLedger(change) {
  const transaction = () => {
    const current = readLedger();
    const updated = change(current);
    if (updated !== current) writeLedger(updated);
    ledger = updated;
    refreshRound();
    return updated;
  };
  return navigator.locks ? navigator.locks.request(walletKey, transaction) : transaction();
}

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element.hidden = true; }, 2500);
}

function lobby() {
  return `
    <section class="hero" aria-labelledby="page-title">
      <img class="hero-art" src="./assets/hero.png" alt="" decoding="async" fetchpriority="high">
      <div class="hero-copy">
        <p class="eyebrow">НА ВИРТУАЛЬНЫЕ ЖИГРИБЫ</p>
        <h1 id="page-title" tabindex="-1">Сделай<br>свой ход<span>.</span></h1>
        <p class="hero-detail">Пять игр и один баланс.</p>
        <a class="primary hero-cta" href="#slots"><span class="play" aria-hidden="true"></span> Играть в слоты</a>
      </div>
    </section>
    <section class="game-list" aria-labelledby="games-title">
      <div class="section-heading"><h2 id="games-title">Все игры</h2><span>5 игр</span></div>
      <div class="grid">${gameIds.map((id, index) => {
        const { name, caption, accent, shade, limit } = games[id];
        return `<a class="card" href="#${id}" aria-label="${name}" style="--game-color:${accent};--game-shade:${shade}">
          <div class="card-art" aria-hidden="true" style="--atlas-x:${index % 3 * 50}%;--atlas-y:${Math.floor(index / 3) * 100}%"></div>
          <span class="limit">${limit}</span>
          <div class="card-copy"><h3>${name}</h3><span>${caption}</span></div>
        </a>`;
      }).join('')}</div>
    </section>
    <footer class="lobby-footer">${marks}<span>Жигрибы — внутриигровая валюта.</span></footer>`;
}

function renderWallet() {
  return `
    <section class="subpage" aria-labelledby="page-title">
      <h1 id="page-title" tabindex="-1">Баланс</h1>
      <div class="wallet-card">
        <img src="./assets/icon.png" alt="" width="84" height="84">
        <p>Доступно жигрибов</p>
        <strong>${amount(ledger.balance)} <span>Ж</span></strong>
        ${ledger.balance < minimumBet ? `<button class="primary" data-refill>Получить ${amount(startingBalance)} Ж</button>` : ''}
      </div>
      <p class="panel wallet-note">Жигрибы используются для виртуальных ставок. Когда баланс ниже ${minimumBet} Ж, можно бесплатно получить ещё ${amount(startingBalance)} Ж.</p>
    </section>`;
}

function renderHistory() {
  return `
    <section class="subpage" aria-labelledby="page-title">
      <h1 id="page-title" tabindex="-1">История игр</h1>
      ${ledger.history.length === 0 ? '<div class="panel empty"><p>Раундов пока нет</p><a class="primary" href="#lobby">Выбрать игру</a></div>' : `
        <ul class="round-list">${ledger.history.map(round => {
          const game = games[round.outcome.game];
          const net = round.outcome.payout - round.stake;
          return `<li>
            <div class="round-icon" style="--round-color:${game.accent};--round-shade:${game.shade}" aria-hidden="true">${game.name[0]}</div>
            <div><strong>${game.name}</strong><small>${describe(round.outcome)} · ${date.format(round.at)}</small></div>
            <div class="round-amount"><strong class="${net > 0 ? 'gain' : net < 0 ? 'loss' : ''}">${net > 0 ? '+' : net < 0 ? '−' : ''}${amount(Math.abs(net))} Ж</strong><small>Ставка ${amount(round.stake)} Ж</small></div>
          </li>`;
        }).join('')}</ul>`}
    </section>`;
}

function options(game) {
  if (game === 'crash') {
    return `<fieldset id="choice-field"><legend><label for="auto-cashout">Автовывод</label></legend>
      <div class="bet-input-wrap"><input type="text" inputmode="decimal" maxlength="5" id="auto-cashout" placeholder="Например, 2,00" aria-describedby="auto-help"><span aria-hidden="true">×</span></div>
      <p class="option-help" id="auto-help">От ×1,01 до ×29,99. Пустое поле — ручной вывод.</p>
    </fieldset>`;
  }
  if (game === 'plinko') {
    return `<fieldset id="choice-field" class="plinko-fields"><legend>Поле</legend>
      <div class="plinko-selects">
        <label for="plinko-size">Ячейки<select id="plinko-size">${plinkoSizes.map(size => `<option value="${size}">${size}</option>`).join('')}</select></label>
        <label for="plinko-speed">Скорость<select id="plinko-speed">${plinkoSpeeds.map(speed => `<option value="${speed}">${factor(speed)}</option>`).join('')}</select></label>
      </div>
      <fieldset class="choice-field"><legend>Сложность</legend>
        <div class="options" role="group" aria-label="Сложность">${Object.entries(plinkoRisk).map(([id, risk]) => `<button class="option" type="button" data-risk="${id}" aria-pressed="${id === plinko.risk}">${risk.name}</button>`).join('')}</div>
      </fieldset>
    </fieldset>`;
  }
  if (game !== 'roulette' && game !== 'coin') return '';
  const labels = game === 'roulette' ? colorNames : sideNames;
  return `<fieldset class="choice-field" id="choice-field"><legend>${game === 'roulette' ? 'Цвет' : 'Сторона'}</legend>
    <div class="options" role="group" aria-label="${game === 'roulette' ? 'Цвет' : 'Сторона'}">
      ${Object.entries(labels).map(([id, label]) => `<button class="option" type="button" data-pick="${id}" aria-pressed="${choices[game] === id}"><span class="choice-dot ${id}" aria-hidden="true"></span>${label}</button>`).join('')}
    </div></fieldset>`;
}

function renderGame(game) {
  const { name, caption, accent, shade } = games[game];
  return `
    <section class="game-page" aria-labelledby="page-title" style="--game-color:${accent};--game-shade:${shade}">
      <a class="rule-button lobby-button" href="#lobby">В лобби</a>
      <div class="game-heading">
        <div><h1 id="page-title" tabindex="-1">${name}</h1><p>${caption}</p></div>
        <button class="rule-button" type="button" data-rules>Как играть</button>
      </div>
      <div class="game-layout">
        <div class="game-board">
          <canvas id="stage" width="520" height="315" aria-label="Игровое поле: ${name}"></canvas>
          <div class="board-actions">
            <button type="submit" form="bet-form" class="primary bet-button" id="play"></button>
            <p class="bet-help" id="bet-help"></p>
          </div>
          <div class="result" id="result" role="status"></div>
          ${game === 'slots' ? '<div class="win-details" id="win-details" hidden></div>' : ''}
          ${game === 'plinko' ? '<ol class="plinko-results" id="plinko-results" aria-label="Выплаты за шарики" hidden></ol>' : ''}
        </div>
        <form class="panel bet-panel" id="bet-form" novalidate>
          ${options(game)}
          <fieldset id="bet-fields"><legend><label for="bet">${game === 'plinko' ? 'Ставка за шарик' : 'Ставка'}</label></legend>
            <div class="bet-input-wrap"><input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="16" id="bet" aria-describedby="bet-help"><span aria-hidden="true">Ж</span></div>
            <div class="presets" aria-label="Быстрые ставки">
              ${[10, 25, 50, 100].map(value => `<button type="button" data-stake="${value}">${value}</button>`).join('')}
            </div>
            ${game === 'plinko' ? `<div class="presets bet-shortcuts" aria-label="Действия со ставкой">
              <button type="button" data-adjust="half">÷2</button>
              <button type="button" data-adjust="double">×2</button>
              <button type="button" data-adjust="all">Олл-ин</button>
            </div>` : ''}
          </fieldset>
        </form>
      </div>
    </section>`;
}

function render() {
  $('#tabs').innerHTML = nav.map(item => {
    const current = (gameIds.includes(page) ? 'lobby' : page) === item.id;
    return `<a href="#${item.id}" ${current ? 'aria-current="page"' : ''}><span aria-hidden="true">${item.icon}</span>${item.name}</a>`;
  }).join('');
  if (page === 'lobby') main.innerHTML = lobby();
  else if (page === 'wallet') main.innerHTML = renderWallet();
  else if (page === 'history') main.innerHTML = renderHistory();
  else {
    main.innerHTML = renderGame(page);
    $('#bet').value = bet;
    if (page === 'crash') $('#auto-cashout').value = autoCashout;
  }
  refreshRound();
}

function refreshRound() {
  const formatted = amount(ledger.balance);
  balance.innerHTML = `${marks}<span><small>БАЛАНС</small><strong>${formatted} Ж</strong></span>`;
  balance.setAttribute('aria-label', `Баланс: ${formatted} жигрибов`);
  clearTimeout(timer);
  cancelAnimationFrame(frame);
  const round = ledger.pending;
  const flights = ledger.inFlight ?? [];
  const fixedEnd = round ? round.at + roundDuration(round.outcome) : Infinity;
  const flightEnd = flights.reduce((earliest, entry) => Math.min(earliest, entry.at + roundDuration(entry.outcome)), Infinity);
  const deadline = Math.min(fixedEnd, flightEnd);
  if (Number.isFinite(deadline)) {
    timer = setTimeout(() => { void finish(fixedEnd <= flightEnd ? round.id : null); }, Math.max(0, deadline - Date.now()));
  }
  if (!gameIds.includes(page)) return;

  const active = round?.outcome.game === page;
  const flying = page === 'plinko' ? flights : [];
  const settings = plinkoSettings();
  if (flying.length) {
    plinko.size = settings.size;
    plinko.risk = settings.risk;
    plinko.speed = settings.speed;
  }
  const last = ledger.history.find(({ outcome }) => outcome.game === page && (page !== 'plinko' || (
    (outcome.size ?? 9) === plinko.size && (outcome.risk ?? 'easy') === plinko.risk
  )));
  const display = active ? round : last;
  const result = $('#result');
  let description = active ? games[page].playing : last ? describe(last.outcome) : 'Сделайте ставку для начала';
  if (active && page === 'plinko' && round.outcome.drops?.length > 1) description = `В игре ${ballLabel(round.outcome.drops.length)}`;
  if (flying.length) description = `В полёте ${ballLabel(flying.length)}`;
  if (active && page === 'crash' && round.outcome.target) description += ` Автовывод ${factor(round.outcome.target)}`;
  const lastLandedDuringFlight = flying.length && last && last.at + roundDuration(last.outcome) >= flying[0].at;
  const resultAmount = !active && last && (!flying.length || lastLandedDuringFlight) ? `<strong class="${last.outcome.payout >= last.stake ? 'gain' : 'loss'}">${amount(last.outcome.payout)} Ж</strong>` : '';
  const resultHtml = `<span>${description}</span>${resultAmount}`;
  if (result.innerHTML !== resultHtml) result.innerHTML = resultHtml;
  if (page === 'slots') {
    const details = $('#win-details');
    const wins = !active ? last?.outcome.wins : null;
    details.hidden = !wins?.length;
    details.innerHTML = wins?.map(win => `<span style="--line-color:${lineColors[win.line]}">Линия ${win.line + 1} · ${factor(win.multiplier)}</span>`).join('') ?? '';
  }
  if (page === 'plinko') {
    const list = $('#plinko-results');
    const drops = active || flying.length ? null : last?.outcome.drops;
    list.hidden = !(drops?.length > 1);
    list.innerHTML = drops?.length > 1 ? drops.map((drop, index) => `<li aria-label="Шарик ${index + 1}, ячейка ${drop.bucket + 1}"><small>№${index + 1} · ${factor(drop.multiplier)}</small><strong>${amount(drop.payout)} Ж</strong></li>`).join('') : '';
  }
  updateControls();
  const canvas = $('#stage');
  const animate = () => {
    const elapsed = active ? Math.max(0, Date.now() - round.at) : 0;
    const canAnimate = active && (!prefersReducedMotion.matches || page === 'crash');
    const visibleFlights = prefersReducedMotion.matches ? [] : flying;
    const showLast = (!flying.length || lastLandedDuringFlight) && (page !== 'plinko' || last?.outcome.rates);
    const visibleResult = showLast ? last : null;
    drawStage(canvas, page, canAnimate ? display : visibleResult, canAnimate, elapsed, settings, visibleFlights);
    if (active && page === 'crash') {
      const multiple = Math.min(crashMultiplier(elapsed), round.outcome.point);
      const label = `Забрать ${amount(Math.floor(round.stake * Math.round(multiple * 100) / 100))} Ж`;
      if ($('#play').textContent !== label) $('#play').textContent = label;
    }
    if (canAnimate || visibleFlights.length) frame = requestAnimationFrame(animate);
  };
  animate();
}

function updateControls() {
  const round = ledger.pending;
  const cashout = round?.outcome.game === 'crash' && page === 'crash';
  const fields = $('#bet-fields');
  const button = $('#play');
  const pick = $('#choice-field');
  const flying = Boolean(ledger.inFlight?.length);
  const locked = Boolean(round) || changing || (flying && page !== 'plinko');
  const stake = Number(bet);
  fields.disabled = locked;
  if (pick) pick.disabled = locked || flying;
  if (page === 'plinko') {
    const selected = plinkoSettings();
    $('#plinko-size').value = selected.size;
    $('#plinko-speed').value = selected.speed ?? 1;
    document.querySelectorAll('[data-risk]').forEach(item => item.setAttribute('aria-pressed', item.dataset.risk === selected.risk));
    $('#stage').setAttribute('aria-label', `Игровое поле: Плинко, ячеек ${selected.size}`);
  }
  if (page === 'crash') {
    $('#auto-cashout').value = cashout ? String(round.outcome.target ?? '').replace('.', ',') : autoCashout;
  }
  button.disabled = locked && !cashout;
  if (!cashout) button.textContent = locked ? 'Раунд идёт…' : games[page].action;
  const help = $('#bet-help');
  if (!round && !flying && ledger.balance < minimumBet) {
    help.innerHTML = '<a href="#wallet">Получить жигрибы</a>';
  } else {
    help.textContent = round ? 'Ставка принята' : stake > ledger.balance ? 'Ставка превышает баланс' : `Минимальная ставка ${minimumBet} Ж${page === 'plinko' ? ' за шарик' : ''}`;
  }
  document.querySelectorAll('[data-stake]').forEach(item => {
    item.setAttribute('aria-pressed', Number(item.dataset.stake) === Number(bet));
    item.disabled = Number(item.dataset.stake) > ledger.balance;
  });
  document.querySelectorAll('[data-adjust]').forEach(item => {
    item.disabled = ledger.balance < minimumBet;
  });
}

async function finish(id, take = false) {
  const clickedAt = Date.now();
  await updateLedger(current => {
    if (id === null) return settlePlinko(current);
    if (current.pending?.id !== id) return current;
    const round = current.pending;
    if (take) return settleRound(current, id, cashOut(round, clickedAt));
    if (Date.now() - round.at < roundDuration(round.outcome)) return current;
    return settleRound(current, id);
  });
  if (page === 'history' || page === 'wallet') render();
}

function showRules() {
  const game = games[page];
  let payouts = '';
  if (page === 'slots') {
    const names = ['верхний', 'средний', 'нижний'];
    const diagrams = slotLines.map((rows, index) => `<li style="--line-color:${lineColors[index]}" aria-label="Линия ${index + 1}: ${rows.map(row => names[row]).join(', ')}">
      <span>${index + 1}</span><div class="mini-line" aria-hidden="true">${Array.from({ length: 15 }, (_, cell) =>
        `<i ${rows[cell % 5] === Math.floor(cell / 5) ? 'class="marked"' : ''}></i>`).join('')}</div></li>`).join('');
    payouts = `<table class="slot-payouts"><thead><tr><th>Символ</th><th>3</th><th>4</th><th>5</th></tr></thead><tbody>${symbols.map(symbol =>
      `<tr><th scope="row">${symbol.name}</th>${symbol.payout.map(value => `<td>${factor(value)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <h3>Линии выплат</h3><ol class="line-diagrams">${diagrams}</ol>`;
  }
  if (page === 'plinko') {
    const selected = plinkoSettings();
    const rates = selected.rates ?? plinkoRates(selected.size, selected.risk, selected.game === 'plinko');
    const odds = selected.game === 'plinko' && !selected.rates ? '' : `<p>Шанс попасть в любую из двух крайних ячеек — ${percentage.format(plinkoEdgeChance(selected.size))}.</p>`;
    payouts = `${odds}<h3>Множители ячеек · ${plinkoRisk[selected.risk].name}</h3><ol class="payout-grid">${rates.map((value, index) =>
      `<li><small>№ ${index + 1}</small><strong>${factor(value)}</strong></li>`).join('')}</ol>`;
  }
  dialog.innerHTML = `<h2 id="rules-title">${game.name} · правила</h2><p>${game.rules}</p>${payouts}<p>Ставка списывается при старте. Дробные выплаты округляются вниз до целого жигриба.</p><form method="dialog"><button class="primary">Понятно</button></form>`;
  dialog.showModal();
}

document.addEventListener('click', event => {
  const target = event.target.closest('button, a[href^="#"]');
  if (!target) return;
  if (target.hash && ledger.pending && target.hash !== window.location.hash) {
    event.preventDefault();
    toast('Дождитесь окончания раунда.');
  }
  if (target.hasAttribute('data-rules')) showRules();
  if (target.hasAttribute('data-refill')) {
    void updateLedger(current => !current.pending && !current.inFlight?.length && current.balance < minimumBet ? { ...current, balance: current.balance + startingBalance } : current).then(render);
  }
  if (target.dataset.stake || target.dataset.adjust) {
    const stake = Math.min(ledger.balance, Number(bet));
    const adjusted = { half: Math.floor(stake / 2), double: stake * 2, all: ledger.balance };
    const value = target.dataset.stake ?? Math.min(ledger.balance, Math.max(minimumBet, adjusted[target.dataset.adjust]));
    $('#bet').value = bet = String(value);
    $('#bet').removeAttribute('aria-invalid');
    updateControls();
  }
  if (target.dataset.pick) {
    choices[page] = target.dataset.pick;
    document.querySelectorAll('[data-pick]').forEach(option => option.setAttribute('aria-pressed', option === target));
  }
  if (target.dataset.risk) {
    plinko.risk = target.dataset.risk;
    refreshRound();
  }
});

document.addEventListener('input', event => {
  if (event.target.id === 'auto-cashout') {
    autoCashout = event.target.value;
    event.target.removeAttribute('aria-invalid');
    $('#auto-help').textContent = 'От ×1,01 до ×29,99. Пустое поле — ручной вывод.';
    return;
  }
  if (event.target.id !== 'bet') return;
  bet = event.target.value.replace(/\D/g, '');
  if (event.target.value !== bet) event.target.value = bet;
  event.target.removeAttribute('aria-invalid');
  updateControls();
});

document.addEventListener('change', event => {
  const field = { 'plinko-size': 'size', 'plinko-speed': 'speed' }[event.target.id];
  if (!field) return;
  plinko[field] = Number(event.target.value);
  $('#bet').removeAttribute('aria-invalid');
  refreshRound();
});

document.addEventListener('submit', async event => {
  if (event.target.id !== 'bet-form') return;
  event.preventDefault();
  if (changing) return;
  const game = page;
  const round = ledger.pending;
  if (round) {
    if (game === 'crash' && round.outcome.game === game) await finish(round.id, true);
    return;
  }
  const stake = Number(bet);
  if (!Number.isSafeInteger(stake) || stake < minimumBet || stake > ledger.balance) {
    $('#bet').setAttribute('aria-invalid', 'true');
    $('#bet').focus();
    $('#bet-help').textContent = stake < minimumBet ? `Введите ставку от ${minimumBet} Ж` : 'Недостаточно жигрибов для ставки';
    return;
  }
  if (game === 'plinko') {
    const selection = { ...plinko };
    try {
      await updateLedger(ledger => {
        const current = settlePlinko(ledger);
        if (current.pending) return current;
        if (stake > current.balance) {
          toast('Недостаточно жигрибов для следующего шарика.');
          return current;
        }
        const settings = current.inFlight?.[0]?.outcome ?? selection;
        return openRound(current, stake, generateOutcome(game, stake, settings));
      });
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  const target = game === 'crash' ? parseAutoCashout(autoCashout) : null;
  if (Number.isNaN(target)) {
    $('#auto-cashout').setAttribute('aria-invalid', 'true');
    $('#auto-cashout').focus();
    $('#auto-help').textContent = 'Введите число от 1,01 до 29,99 (до двух знаков после запятой).';
    return;
  }
  changing = true;
  updateControls();
  const pick = game === 'crash' ? target : choices[game];
  try {
    await updateLedger(current => {
      if (current.pending || current.inFlight?.length || stake > current.balance) return current;
      return openRound(current, stake, generateOutcome(game, stake, pick));
    });
  } catch {
    toast('Раунд не запустился. Попробуйте ещё раз.');
  } finally {
    changing = false;
    if (gameIds.includes(page)) updateControls();
  }
});

window.addEventListener('hashchange', () => {
  page = activePage();
  if (dialog.open) dialog.close();
  render();
  window.scrollTo(0, 0);
  $('#page-title').focus({ preventScroll: true });
});

window.addEventListener('storage', event => {
  if (event.key !== walletKey && event.key !== null) return;
  ledger = event.newValue ? readLedger() : newLedger();
  if (page === 'history' || page === 'wallet') render();
  else refreshRound();
});

window.addEventListener('resize', () => {
  if (gameIds.includes(page)) refreshRound();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshRound();
});

ledger = readLedger();
const recentCrash = [ledger.pending, ...ledger.history].find(round => round?.outcome.game === 'crash');
autoCashout = String(recentCrash?.outcome.target ?? '').replace('.', ',');
const recentPlinko = [ledger.inFlight?.[0], ledger.pending, ...ledger.history].find(round => round?.outcome.game === 'plinko' && round.outcome.size);
if (recentPlinko) {
  plinko.size = recentPlinko.outcome.size;
  plinko.risk = recentPlinko.outcome.risk;
  plinko.speed = recentPlinko.outcome.speed ?? 1;
}
render();
if (!storage) toast('Браузер заблокировал сохранение баланса.');
