import demoData from './demo-data.js';
import {readLcdReceipt} from '../../pachinko/lcd-timeline.js';
import {FILM_DURATION_MS, filmFrame, paintFilm} from '../../pachinko/art/short-film.js';
import {ballPath, drawBoard, pointOn} from './board-view.js';
import {createPachinkoDemo} from './model.js';
import {makeDemoStates} from './states.js';

const {machine, effects, assets, board, traces} = demoData;
const bundle = {machine: {...machine, board: traces.board}, effects, assets, board};
const byId = id => document.getElementById(id);
const power = byId('power');
const route = byId('route');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let scenarios;
const modes = {normal: '通常', st: 'RUSH／ST', 'time-short': '時短', residual: '残保留'};
const pocketNames = {starter: '始動口に入った。抽選が1回たまる', general: '入賞口に入った。玉が3個増える', attacker: 'アタッカーに入った。玉が5個増える', drain: '排出口へ落ちた'};
let flying = [], flight = 0;
const film = byId('film');
let demo;
let animation = 0;

function showBoard() {
  const canvas = byId('board');
  const width = Math.min(900, Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2)));
  if (width < 1) return;
  if (canvas.width !== width) { canvas.width = width; canvas.height = Math.round(width * board.heightUm / board.widthUm); }
  const now = performance.now();
  flying = flying.filter(ball => ball.stay || now < ball.until + (reduced.matches ? 0 : 250));
  drawBoard(canvas, board, flying.map(ball => pointOn(ball.path, ball.from + (ball.to - ball.from) * Math.min(1, 1 - (ball.until - now) / ball.ms))));
}

// A ball climbs the rail when shot and waits at the top; the next step drops it where the engine says it went.
function animate() {
  cancelAnimationFrame(flight);
  const frame = () => {
    showBoard();
    showPending();
    // Keep painting until every ball that went somewhere has been taken off the board.
    flight = flying.some(ball => !ball.stay || performance.now() < ball.until) ? requestAnimationFrame(frame) : 0;
  };
  frame();
}
function launch(seq, side) {
  const ms = reduced.matches ? 1 : 550;
  flying.push({seq, side, path: ballPath(board, null, side, seq), from: 0, to: 0.36, ms, until: performance.now() + ms, stay: true});
  animate();
}
function land(pocketId) {
  const ball = flying.find(item => item.stay);
  if (!ball) return;
  const ms = reduced.matches ? 1 : 900;
  Object.assign(ball, {path: ballPath(board, pocketId, ball.side, ball.seq), from: 0.36, to: 1, ms, until: performance.now() + ms, stay: false});
  animate();
}

// The number follows the picture: a ball still falling to its pocket counts until it is gone.
function showPending(session = demo.snapshot()) {
  const text = String(session.pending + flying.filter(ball => !ball.stay).length);
  if (byId('pending').textContent !== text) byId('pending').textContent = text;
}

function render(session = demo.snapshot()) {
  const {game, lifecycle} = session;
  const held = game.holds.left.length + game.holds.right.length;
  const shown = readLcdReceipt(game);
  const drawn = game.phase === 'drawn';
  byId('mode').textContent = modes[game.mode] + (game.remaining ? ' ／ 残り ' + game.remaining + '回' : '');
  byId('symbols').textContent = drawn ? '― ― ―' : shown.symbols;
  byId('result').textContent = drawn ? '図柄変動中' : [shown.label, shown.detail].filter(Boolean).join(' ／ ');
  byId('balls').textContent = session.balls;
  byId('fired').textContent = session.fired;
  showPending(session);
  byId('holds').textContent = game.holds.left.length + '・' + game.holds.right.length;
  const active = lifecycle === 'playing';
  const settling = lifecycle === 'settling';
  const ended = lifecycle === 'ended';
  const rightOpen = ['st', 'time-short'].includes(game.mode) || game.phase === 'round';
  route.options[1].disabled = !rightOpen;
  if (!rightOpen && route.value === 'right') route.value = 'left';
  byId('shoot').disabled = !session.canShoot;
  byId('step').disabled = (!active && !settling) || !session.canAdvance;
  byId('step').textContent = drawn ? '結果を見る' : held && game.phase === 'idle' ? '抽選する' : session.pending ? '玉の行き先を見る' : game.round ? 'ラウンドを進める' : '次へ';
  byId('pause').disabled = settling || ended;
  byId('pause').textContent = active ? '中断' : '続きから打つ';
  byId('end').disabled = settling || ended;
  byId('confirm').hidden = !settling;
  byId('summary').hidden = !ended;
  if (ended) {
    const delta = (session.difference > 0 ? '+' : '') + session.difference;
    byId('summary').textContent = 'デモ終了 ／ 発射 ' + session.fired + '玉 ／ デモ玉の差 ' + delta + '玉';
  }
  byId('notice').textContent = ended ? '終了' : settling ? '精算待ち。残りの玉の行き先を決めて終わる' : !active ? '中断中。続きから打てる' :
    session.pending ? '玉が盤の上にある。「' + byId('step').textContent + '」で進む' :
      session.balls === 0 ? '玉を使い切った' : session.lastArrival ?
        (pocketNames[session.lastArrival.pocketId] || 'どこにも入らず外へ出た') : '「1玉打つ」で始まる';
}

byId('start').addEventListener('click', () => {
  if (demo) return;
  demo = createPachinkoDemo(bundle, traces);
  byId('start').hidden = true;
  byId('session').hidden = false;
  render();
  showBoard();
});
byId('shoot').addEventListener('click', () => {
  const side = route.value, session = demo.shoot(side, power.valueAsNumber);
  launch(session.fired, side);
  render(session);
});
byId('step').addEventListener('click', () => {
  const before = demo.snapshot().pending, session = demo.step();
  if (session.pending < before) land(session.lastArrival?.pocketId);
  render(session);
});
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
// Inside KESO PLAY the page has its own way back.
byId('back').hidden = window.top !== window;
byId('mode').textContent = '始動口に入ると抽選';
byId('start').disabled = false;
