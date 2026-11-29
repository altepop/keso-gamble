import data from '../pachinko-demo/demo-data.js';
import config from '../../pachinko/economy-candidates.json' with {type:'json'};
import effects from '../../pachinko/effects/first-prototype-lcd.json' with {type:'json'};
import {formalEconomy} from '../../pachinko/economy-model.js';
import {createPhysicsProbe} from '../../pachinko/physics-probe.js';
import {createLcdTimeline} from '../../pachinko/lcd-timeline.js';
import {filmFrame, paintFilm, FILM_DURATION_MS} from '../../pachinko/art/short-film.js';
import {createShotControl} from '../pachinko-preview/shot-control.js';
import {renderProfile, boardMesh, createGpuRenderer, movingMesh, drawCanvas} from '../pachinko-preview/renderer.js';
import {createDemoGame, roundCount} from './game.js';

const byId = id => document.getElementById(id);
const board = data.board;
const spec = formalEconomy(config);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const cabinet = byId('cabinet'), lcd = byId('lcd'), viewport = byId('viewport');
const gpuCanvas = byId('gpu'), fallback = byId('fallback'), film = byId('film');
const filmContext = film.getContext('2d'), staticCanvas = document.createElement('canvas');
const start = byId('start'), stop = byId('stop'), power = byId('power'), powerValue = byId('power-value');
const reels = [...lcd.querySelectorAll('.reels span')];
const modes = {normal:'通常',st:'RUSH ／ ST', 'time-short':'時短', residual:'残保留'};
const sample = domain => {
  const values = new Uint32Array(1), limit = 4294967296 - 4294967296 % domain;
  do { crypto.getRandomValues(values); } while (values[0] >= limit);
  return values[0] % domain;
};
const model = createDemoGame(data, spec, sample);
const world = createPhysicsProbe(board);
const firing = createShotControl(world, board.physics);
const route = () => document.querySelector('[name="route"]:checked').value;
const stepMs = board.physics.stepUs / 1000;
let frameId, lastFrame, clock = 0, carry = 0, gpu, mesh, profile, previousPockets = {};
let current = model.snapshot(), timeline, filmAt = -Infinity, useRight = false, hasFired = false;

function graphics(enable) {
  gpu?.dispose();
  gpu = null;
  if (enable) {
    try { gpu = createGpuRenderer(gpuCanvas); }
    catch { /* Canvas is the supported WebKit fallback. */ }
  }
  gpuCanvas.hidden = !gpu;
  fallback.hidden = Boolean(gpu);
  viewport.dataset.renderer = gpu ? 'webgl' : 'canvas';
  mesh = null;
  draw();
}

function draw(snapshot = world.snapshot()) {
  const width = Math.min(viewport.clientWidth, viewport.clientHeight);
  if (!width || document.hidden) return;
  const next = renderProfile({width,dpr:devicePixelRatio,compact:reduced.matches});
  const size = Math.max(1,Math.round(width*next.scale));
  const canvas = gpu ? gpuCanvas : fallback;
  if (canvas.width !== size) canvas.width = canvas.height = size;
  if (!mesh || next.sides !== profile.sides) {
    mesh = boardMesh(board,next.sides);
    staticCanvas.width = 0;
    gpu?.load(mesh);
  }
  profile = next;
  const moving = movingMesh(snapshot.balls,board,profile.sides,power.valueAsNumber);
  if (gpu) gpu.draw(mesh,moving);
  else drawCanvas(fallback,mesh,moving,staticCanvas);
}

function changeRoute(value) {
  document.querySelector('[name="route"][value="'+value+'"]').checked = true;
  power.value = value === 'right' ? 10 : 25;
  powerValue.value = power.value;
}

function setText(id, value) {
  const element = byId(id);
  if (element.textContent !== String(value)) element.textContent = value;
}
function present(state) {
  const {game,stage} = state;
  const idleView = {...game,phase:'idle',mode:'normal',lastResult:null};
  if (stage === 'jackpot') filmAt = state.stageAt;
  const view = ['idle','spin','reach','short'].includes(stage) ? idleView : game;
  timeline = createLcdTimeline(effects,view,{now:state.stageAt,reduced:reduced.matches});
  lcd.dataset.stage = stage;
}
function paint(time) {
  const {game,stage,chain} = current;
  const at = Math.max(0,time-current.stageAt);
  const fx = timeline.advance(time);
  const value = property => fx.values.find(track => track.property === property)?.value ?? 0;
  const light = reduced.matches ? 0 : value('light') / 1000;
  lcd.style.setProperty('--light',Math.min(.8,light));
  lcd.style.setProperty('--reel',reduced.matches ? '0deg' : value('rotation') / 1000+'deg');
  const roll = reduced.matches ? 0 : Math.floor(time / 90);
  const numbers = {
    idle:['―','―','―'], spin:reels.map((_,i)=>((roll + i*3) % 9)+1),
    reach:[7,(roll % 9)+1,7], miss:[2,5,8], jackpot:[7,7,7], round:[7,7,7],
    rush:['S','T','!'], short:['時','短','！'],
  }[stage];
  reels.forEach((reel,i)=>{if(reel.textContent!==String(numbers[i]))reel.textContent=numbers[i];});
  setText('mode',modes[game.mode]+(game.remaining ? ' ／ 残り '+game.remaining+'回' : ''));
  const messages = {
    idle:!hasFired ? '発射を押してください' : firing.firing ? '入賞で図柄が回ります' : '発射停止中',
    spin:'図柄変動中',reach:'リーチ',miss:'はずれ',
    jackpot:chain > 1 ? '大当たり ／ '+chain+'連チャン！' : '大当たり ／ '+spec.jackpotBalls+'玉',
    round:game.round ? 'ラウンド '+game.round.number+' / '+roundCount : '',
    rush:(chain > 1 ? 'ST継続' : 'RUSH突入')+' ／ ST '+spec.stSpins+'回',short:'時短 '+spec.shortSpins+'回',
  };
  setText('notice',messages[stage]);
  setText('holds',game.holds.left.length+game.holds.right.length);
  setText('spins',game.resolvedSpins);
  setText('chain',chain);
  setText('award',game.awardedBalls);
  const filmTime = time-filmAt;
  film.hidden = !filmContext || filmTime >= FILM_DURATION_MS;
  if (!film.hidden) {
    const image = filmFrame(filmTime,{still:reduced.matches});
    paintFilm(filmContext,image);
    cabinet.style.setProperty('--open',Math.min(86,filmTime/7)+'deg');
    cabinet.toggleAttribute('data-opened',reduced.matches || filmTime>650);
  } else cabinet.setAttribute('data-opened','');
}
function wake() {
  if (!frameId && !document.hidden) frameId = requestAnimationFrame(frame);
}
function frame(now) {
  frameId = 0;
  if (document.hidden) return;
  if (lastFrame !== undefined) {
    const elapsed = Math.min(80,now-lastFrame);
    clock += elapsed;
    carry += elapsed;
  }
  lastFrame = now;
  const ticks = Math.floor(carry / stepMs);
  if (ticks) {
    carry -= ticks * stepMs;
    firing.advance(ticks,route(),power.valueAsNumber);
  }
  const view = world.snapshot();
  const arrivals = Object.fromEntries(['starter','attacker'].map(id=>[id,view.pockets[id]-(previousPockets[id]??0)]));
  previousPockets = view.pockets;
  const next = model.advance(Math.floor(clock),arrivals);
  const autoRight = next.game.phase==='round' || next.game.mode==='st' || next.game.mode==='time-short';
  if (autoRight !== useRight) changeRoute(autoRight ? 'right' : 'left');
  useRight = autoRight;
  if (next.stage!==current.stage || next.stageAt!==current.stageAt) present(next);
  current = next;
  paint(clock);
  if (ticks) draw(view);
  if (firing.firing || view.balls.length || current.stage!=='idle' ||
      current.game.holds.left.length || current.game.holds.right.length || !film.hidden) wake();
  else lastFrame = undefined;
}
function stopFiring() {
  firing.stop();
  start.disabled = false;
  stop.disabled = true;
  wake();
}
function suspend() {
  firing.stop();
  start.disabled = false;
  stop.disabled = true;
  cancelAnimationFrame(frameId);
  frameId = 0;
  lastFrame = undefined;
}
start.addEventListener('click',()=>{
  hasFired = true;
  firing.start(route(),power.valueAsNumber);
  start.disabled = true;
  stop.disabled = false;
  wake();
});
stop.addEventListener('click',stopFiring);
byId('direction').addEventListener('change',()=>{changeRoute(route());draw();});
power.addEventListener('input',()=>{powerValue.value=power.value;draw();});
gpuCanvas.addEventListener('webglcontextlost',event=>{event.preventDefault();graphics(false);});
gpuCanvas.addEventListener('webglcontextrestored',()=>graphics(true));
document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();else wake();});
window.addEventListener('pagehide',event=>{suspend();if(!event.persisted)gpu?.dispose();});
window.addEventListener('pageshow',wake);
reduced.addEventListener('change',()=>{present(current);paint(clock);draw();});
new ResizeObserver(()=>draw()).observe(viewport);

byId('rules').textContent = '通常・時短 1/'+spec.normalDenominator+' ／ ST 1/'+spec.stDenominator+
  '・'+spec.stSpins+'回 ／ 突入 '+spec.entryNumerator+'% ／ 時短 '+spec.shortSpins+'回 ／ 大当たり '+spec.jackpotBalls+'玉';
power.max = board.physics.inputSteps-1;
present(current);
graphics(true);
paint(0);
start.disabled = false;
