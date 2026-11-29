import machine from '../../tests/fixtures/pachinko/machine.json' with {type: 'json'};
import effects from '../../tests/fixtures/pachinko/effects.json' with {type: 'json'};
import assets from '../../tests/fixtures/pachinko/assets.json' with {type: 'json'};
import board from '../../pachinko/boards/first-prototype.json' with {type: 'json'};
import traces from '../../pachinko/boards/first-prototype-traces.json' with {type: 'json'};
import {readLcdReceipt} from '../../pachinko/lcd-timeline.js';
import {FILM_DURATION_MS, filmFrame, paintFilm} from '../../pachinko/art/short-film.js';
import {boardMesh, movingMesh, drawCanvas} from '../pachinko-preview/renderer.js';
import {createPachinkoDemo} from './model.js';
import {makeDemoStates} from './states.js';

const bundle = {machine: {...machine, board: traces.board}, effects, assets, board};
const byId = id => document.getElementById(id);
const power = byId('power');
const route = byId('route');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let scenarios;
const modes = {normal: '通常', st: 'RUSH／ST', 'time-short': '時短', residual: '残保留'};
const pocketNames = {starter: '始動口', general: '一般入賞口', attacker: 'アタッカー', drain: '排出口'};
const mesh = boardMesh(board, 8);
const background = document.createElement('canvas');
const film = byId('film');
let demo;
let animation = 0;

function showBoard() {
  const canvas = byId('board');
  const size = Math.min(720, Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2)));
  if (size < 1) return;
  if (canvas.width !== size) canvas.width = canvas.height = size;
  drawCanvas(canvas, mesh, movingMesh([], board, 8, power.valueAsNumber), background);
}

function render(session = demo.snapshot()) {
  const {game, lifecycle} = session;
  const shown = readLcdReceipt(game);
  const drawn = game.phase === 'drawn';
  byId('mode').textContent = modes[game.mode] + (game.remaining ? ' ／ 残り ' + game.remaining + '回' : '');
  byId('symbols').textContent = drawn ? '― ― ―' : shown.symbols;
  byId('result').textContent = drawn ? '図柄変動中' : [shown.label, shown.detail].filter(Boolean).join(' ／ ');
  byId('balls').textContent = session.balls;
  byId('fired').textContent = session.fired;
  byId('pending').textContent = session.pending;
  byId('holds').textContent = game.holds.left.length + '・' + game.holds.right.length;
  const active = lifecycle === 'playing';
  const settling = lifecycle === 'settling';
  const ended = lifecycle === 'ended';
  const rightOpen = ['st', 'time-short'].includes(game.mode) || game.phase === 'round';
  route.options[1].disabled = !rightOpen;
  if (!rightOpen && route.value === 'right') route.value = 'left';
  byId('shoot').disabled = !session.canShoot;
  byId('step').disabled = (!active && !settling) || !session.canAdvance;
  byId('pause').disabled = settling || ended;
  byId('pause').textContent = active ? '中断' : '再開';
  byId('end').disabled = settling || ended;
  byId('confirm').hidden = !settling;
  byId('summary').hidden = !ended;
  if (ended) {
    const delta = (session.difference > 0 ? '+' : '') + session.difference;
    byId('summary').textContent = 'デモ終了 ／ 発射 ' + session.fired + '玉 ／ デモ玉の差 ' + delta + '玉';
  }
  byId('notice').textContent = ended ? '終了' : settling ? '精算待ち（デモ玉）' : !active ? '中断中' :
    session.balls === 0 ? '玉切れ' : session.lastArrival ?
      '直近の到達 ' + (pocketNames[session.lastArrival.pocketId] || '盤外・寿命終了') : '';
}

byId('start').addEventListener('click', () => {
  if (demo) return;
  demo = createPachinkoDemo(bundle, traces);
  byId('start').hidden = true;
  byId('session').hidden = false;
  render();
  showBoard();
});
byId('shoot').addEventListener('click', () => render(demo.shoot(route.value, power.valueAsNumber)));
byId('step').addEventListener('click', () => render(demo.step()));
byId('pause').addEventListener('click', () => render(demo.setPaused(demo.snapshot().lifecycle === 'playing')));
byId('end').addEventListener('click', () => render(demo.requestEnd()));
byId('confirm').addEventListener('click', () => render(demo.finish()));
power.addEventListener('input', () => {
  byId('power-value').value = power.value;
  showBoard();
});
new ResizeObserver(showBoard).observe(byId('board'));

const select = byId('scenario');
function openScenarios() {
  if (!scenarios) {
    scenarios = makeDemoStates(bundle);
    select.append(...scenarios.map(({id, label}) => new Option(label, id)));
  }
  showScenario();
}
function showScenario() {
  const {id, label, game, balls} = scenarios[select.selectedIndex];
  const receipt = readLcdReceipt(game);
  byId('state-label').textContent = label;
  byId('state-symbols').textContent = ['spin', 'reach'].includes(id) ? '― ― ―' : receipt.symbols;
  byId('state-detail').textContent = [modes[game.mode], receipt.detail, 'デモ玉 ' + balls,
    '左保留 ' + game.holds.left.length, '右保留 ' + game.holds.right.length].filter(Boolean).join(' ／ ');
}
select.addEventListener('change', showScenario);

function drawFilm(elapsed, still = false) {
  const current = filmFrame(elapsed, still);
  const width = Math.min(1280, Math.round(film.clientWidth * Math.min(devicePixelRatio, 2)));
  if (width < 1) return;
  if (film.width !== width) {
    film.width = width;
    film.height = Math.round(width * 9 / 16);
  }
  paintFilm(film, current);
  if (byId('film-scene').textContent !== current.cut.title) byId('film-scene').textContent = current.cut.title;
}

function stopFilm() {
  cancelAnimationFrame(animation);
  animation = 0;
}

const buttons = [...document.querySelectorAll('[data-view]')];
for (const button of buttons) {
  button.addEventListener('click', () => {
    stopFilm();
    for (const control of buttons) {
      const selected = control === button;
      control.setAttribute('aria-pressed', String(selected));
      byId(control.dataset.view + '-view').hidden = !selected;
    }
    if (button.dataset.view === 'states') openScenarios();
    if (button.dataset.view === 'gallery') drawFilm(0, reduced.matches);
    if (button.dataset.view === 'play' && demo) showBoard();
  });
}

function showLastFrame() {
  stopFilm();
  drawFilm(FILM_DURATION_MS, true);
}

byId('film-play').addEventListener('click', () => {
  stopFilm();
  if (reduced.matches) {
    showLastFrame();
    return;
  }
  const started = performance.now();
  function frame(now) {
    const elapsed = Math.max(0, now - started);
    drawFilm(elapsed);
    animation = elapsed < FILM_DURATION_MS ? requestAnimationFrame(frame) : 0;
  }
  animation = requestAnimationFrame(frame);
});
byId('film-skip').addEventListener('click', showLastFrame);
reduced.addEventListener('change', () => {
  if (reduced.matches && !byId('gallery-view').hidden) showLastFrame();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopFilm();
});
window.addEventListener('pagehide', stopFilm);
byId('start').disabled = false;
