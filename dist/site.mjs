import {
  amount, cashOut, colorNames, crashMultiplier, describe, factor, gameIds, generateOutcome, minimumBet, newLedger,
  openRound, plinkoRates, roundDuration, settleRound, sideNames, startingBalance, startingBet, symbols, walletKey,
} from './engine.mjs';
import { drawStage } from './stage.mjs';

const games = {
  slots: { name: 'Слоты', caption: 'Три барабана', accent: '#ff8cb9', shade: '#35182f', limit: 'до ×24', action: 'Крутить барабаны', playing: 'Барабаны крутятся…', rules: 'Два одинаковых символа дают ×1,5. Три одинаковых дают коэффициент из таблицы.' },
  roulette: { name: 'Рулетка', caption: 'Красное или чёрное', accent: '#ffc279', shade: '#38261e', limit: 'до ×36', action: 'Крутить колесо', playing: 'Колесо крутится…', rules: 'Выберите цвет. У колеса 37 равновероятных ячеек. Красное и чёрное дают ×2, зелёное зеро — ×36.' },
  crash: { name: 'Краш', caption: 'Успей забрать', accent: '#ff8c9f', shade: '#381b2b', limit: 'до ×30', action: 'Запустить', playing: 'Множитель растёт…', rules: 'С момента запуска множитель растёт от ×1. Нажмите «Забрать» до краша, чтобы умножить ставку на текущий коэффициент. При краше ставка сгорает. Максимальная точка краша — ×30.' },
  plinko: { name: 'Плинко', caption: 'Шарик и 9 ячеек', accent: '#b5a5ff', shade: '#29214a', limit: 'до ×8', action: 'Бросить шарик', playing: 'Шарик падает…', rules: 'Шарик проходит восемь рядов штырьков. Ставка умножается на коэффициент ячейки, в которую он попадёт.' },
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
const marks = '<span class="brand-mark" aria-hidden="true">Ж</span>';
const choices = { roulette: 'red', coin: 'heads' };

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
    return updated;
  };
  ledger = navigator.locks ? await navigator.locks.request(walletKey, transaction) : transaction();
  refreshRound();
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
      <p class="breadcrumbs"><a href="#lobby">Лобби</a><span aria-hidden="true">/</span>${name}</p>
      <div class="game-heading">
        <div><h1 id="page-title" tabindex="-1">${name}</h1><p>${caption}</p></div>
        <button class="rule-button" type="button" data-rules>Как играть</button>
      </div>
      <div class="game-layout">
        <div class="game-board">
          <canvas id="stage" width="520" height="315" aria-label="Игровое поле: ${name}"></canvas>
          <div class="result" id="result" role="status"></div>
        </div>
        <form class="panel bet-panel" id="bet-form" novalidate>
          ${options(game)}
          <fieldset id="bet-fields"><legend><label for="bet">Ставка</label></legend>
            <div class="bet-input-wrap"><input type="text" inputmode="numeric" pattern="[0-9]*" maxlength="9" id="bet" aria-describedby="bet-help"><span aria-hidden="true">Ж</span></div>
            <div class="presets" aria-label="Быстрые ставки">
              ${[10, 25, 50, 100].map(value => `<button type="button" data-stake="${value}">${value}</button>`).join('')}
            </div>
          </fieldset>
          <button type="submit" class="primary bet-button" id="play"></button>
          <p class="bet-help" id="bet-help"></p>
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
  if (round) {
    const left = Math.max(0, round.at + roundDuration(round.outcome) - Date.now());
    timer = setTimeout(() => { void finish(round.id); }, left);
  }
  if (!gameIds.includes(page)) return;

  const active = round?.outcome.game === page;
  const last = ledger.history.find(entry => entry.outcome.game === page);
  const display = active ? round : last;
  const result = $('#result');
  const description = active ? games[page].playing : last ? describe(last.outcome) : 'Сделайте ставку для начала';
  const resultAmount = !active && last ? `<strong class="${last.outcome.payout >= last.stake ? 'gain' : 'loss'}">${last.outcome.payout ? `${amount(last.outcome.payout)} Ж` : '0 Ж'}</strong>` : '';
  const resultHtml = `<span>${description}</span>${resultAmount}`;
  if (result.innerHTML !== resultHtml) result.innerHTML = resultHtml;
  updateControls();
  const canvas = $('#stage');
  const animate = () => {
    const elapsed = active ? Math.max(0, Date.now() - round.at) : 0;
    const canAnimate = active && (!prefersReducedMotion.matches || page === 'crash');
    drawStage(canvas, page, canAnimate ? display : last, canAnimate, elapsed);
    if (active && page === 'crash') {
      const multiple = Math.min(crashMultiplier(elapsed), round.outcome.point);
      const label = `Забрать ${amount(Math.floor(round.stake * Math.round(multiple * 100) / 100))} Ж`;
      if ($('#play').textContent !== label) $('#play').textContent = label;
    }
    if (canAnimate) frame = requestAnimationFrame(animate);
  };
  animate();
}

function updateControls() {
  const round = ledger.pending;
  const cashout = round?.outcome.game === 'crash' && page === 'crash';
  const fields = $('#bet-fields');
  const button = $('#play');
  const pick = $('#choice-field');
  fields.disabled = Boolean(round);
  if (pick) pick.disabled = Boolean(round);
  button.disabled = changing || Boolean(round && !cashout);
  if (!cashout) button.textContent = round ? 'Раунд идёт…' : games[page].action;
  const help = $('#bet-help');
  if (!round && ledger.balance < minimumBet) {
    help.innerHTML = '<a href="#wallet">Получить жигрибы</a>';
  } else {
    const stake = Number(bet);
    help.textContent = round ? 'Ставка принята' : stake > ledger.balance ? 'Ставка превышает баланс' : `Минимальная ставка ${minimumBet} Ж`;
  }
  document.querySelectorAll('[data-stake]').forEach(item => {
    item.setAttribute('aria-pressed', Number(item.dataset.stake) === Number(bet));
    item.disabled = Number(item.dataset.stake) > ledger.balance;
  });
}

async function finish(id, take = false) {
  const clickedAt = Date.now();
  await updateLedger(current => {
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
  if (page === 'slots') payouts = `<ul class="odds">${symbols.map(symbol => `<li>${symbol.name}<strong>${factor(symbol.payout)}</strong></li>`).join('')}</ul>`;
  if (page === 'plinko') payouts = `<p class="multipliers">${[...new Set(plinkoRates)].map(factor).join(' · ')}</p>`;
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
    void updateLedger(current => !current.pending && current.balance < minimumBet ? { ...current, balance: current.balance + startingBalance } : current).then(render);
  }
  if (target.dataset.stake) {
    $('#bet').value = bet = target.dataset.stake;
    $('#bet').removeAttribute('aria-invalid');
    updateControls();
  }
  if (target.dataset.pick) {
    choices[page] = target.dataset.pick;
    document.querySelectorAll('[data-pick]').forEach(option => option.setAttribute('aria-pressed', option === target));
  }
});

document.addEventListener('input', event => {
  if (event.target.id !== 'bet') return;
  bet = event.target.value.replace(/\D/g, '');
  if (event.target.value !== bet) event.target.value = bet;
  event.target.removeAttribute('aria-invalid');
  updateControls();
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
  if (stake < minimumBet || stake > ledger.balance) {
    $('#bet').setAttribute('aria-invalid', 'true');
    $('#bet').focus();
    $('#bet-help').textContent = stake < minimumBet ? `Введите ставку от ${minimumBet} Ж` : 'Недостаточно жигрибов для ставки';
    return;
  }
  changing = true;
  updateControls();
  const pick = choices[game];
  try {
    await updateLedger(current => openRound(current, stake, generateOutcome(game, stake, pick)));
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

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshRound();
});

ledger = readLedger();
render();
if (!storage) toast('Браузер заблокировал сохранение баланса.');
