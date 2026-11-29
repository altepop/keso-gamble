import {createLcdTimeline} from '../../pachinko/lcd-timeline.js';

const byId = id => document.getElementById(id);
const scenarios = {
  spin: {phase: 'idle', mode: 'normal'},
  miss: {phase: 'drawn', mode: 'normal', pending: {outcome: 'miss'}},
  jackpot: {phase: 'drawn', mode: 'normal', pending: {outcome: 'jackpot', enterRush: true}},
  round: {phase: 'round', mode: 'normal', pending: {outcome: 'jackpot'}, round: {number: 2, entries: 1}},
  rush: {phase: 'idle', mode: 'st', remaining: 4, lastResult: {outcome: 'jackpot'}},
};

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const panel = byId('display');
const skip = byId('skip');
const play = byId('play');
const targets = {display: panel, frame: byId('frame'), reels: byId('symbols')};
let catalogue;
let player;
let frame = 0;

function text(id, value) {
  const element = byId(id);
  if (element.textContent !== value) element.textContent = value;
}

function draw(state) {
  panel.dataset.status = state.status;
  text('symbols', state.symbols);
  const complete = state.status === 'complete' || state.status === 'cancelled';
  text('result', complete ? state.receipt.label : '図柄の変動中');
  text('detail', complete ? state.receipt.detail : '');
  skip.disabled = complete;
  for (const {target, property, value} of state.values) {
    targets[target].style.setProperty('--' + property, property === 'rotation' ? value / 1000 + 'deg' : value / 1000);
  }
}

function stop() {
  cancelAnimationFrame(frame);
  frame = 0;
}

function update(now) {
  const state = player.advance(now);
  draw(state);
  frame = state.status === 'playing' ? requestAnimationFrame(update) : 0;
}

function reset() {
  stop();
  player?.cancel();
  for (const target of Object.values(targets)) {
    for (const property of ['opacity', 'light', 'rotation']) target.style.removeProperty('--' + property);
  }
}

play.addEventListener('click', () => {
  reset();
  player = createLcdTimeline(catalogue, scenarios[byId('scene').value], {
    now: performance.now(), reduced: reduced.matches || byId('static').checked,
  });
  update(performance.now());
});

skip.addEventListener('click', showResult);
byId('static').addEventListener('change', () => {
  if (byId('static').checked) showResult();
});
reduced.addEventListener('change', () => {
  if (reduced.matches) showResult();
});

function showResult() {
  if (!player) return;
  stop();
  draw(player.skip());
}

document.addEventListener('visibilitychange', () => {
  if (!player) return;
  if (document.hidden) {
    stop();
    draw(player.pause(performance.now()));
  } else {
    resume();
  }
});
window.addEventListener('pagehide', event => {
  if (!player) return;
  stop();
  if (event.persisted) player.pause(performance.now());
  else player.cancel();
});
window.addEventListener('pageshow', event => {
  if (!event.persisted || !player || document.hidden) return;
  resume();
});

function resume() {
  stop();
  const now = performance.now();
  player.resume(now);
  update(now);
}

async function loadCatalogue() {
  try {
    const response = await fetch('../../pachinko/effects/first-prototype-lcd.json');
    if (!response.ok) throw new Error('Missing LCD catalogue');
    catalogue = await response.json();
    play.disabled = false;
  } catch (error) {
    text('result', '演出定義を読み込めませんでした。');
    console.error(error);
  }
}

loadCatalogue();
