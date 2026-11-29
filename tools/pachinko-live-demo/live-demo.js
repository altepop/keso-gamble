import data from '../pachinko-demo/demo-data.js';
import {spec, effects} from './spec-data.js';
import {createPhysicsProbe} from '../../pachinko/physics-probe.js';
import {createLcdTimeline} from '../../pachinko/lcd-timeline.js';
import {filmFrame, paintFilm, FILM_DURATION_MS} from '../../pachinko/art/short-film.js';
import {createShotControl} from '../pachinko-preview/shot-control.js?v=astra-1';
import {renderProfile, boardMesh, createGpuRenderer, movingMesh, drawCanvas} from '../pachinko-preview/renderer.js';
import {createDemoGame, roundCount} from './game.js?v=astra-2';

import {fixedPower, createDisplayBoard, accentBoard, motionTrails} from './board-style.js?v=astra-1';
import {reelFaces} from './presentation.js?v=astra-2';
import {createAudio} from './audio.js?v=astra-1';

const byId = id => document.getElementById(id);
const board = createDisplayBoard(data.board);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const cabinet = byId('cabinet'), lcd = byId('lcd'), viewport = byId('viewport');
const gpuCanvas = byId('gpu'), fallback = byId('fallback'), film = byId('film');
const staticCanvas = document.createElement('canvas');
const start = byId('start'), stop = byId('stop');
const ceremony = byId('ceremony'), sound = byId('sound'), meter = byId('round-meter');
const holdLights = byId('hold-lights'), lamps = [...holdLights.children];
const audio = createAudio();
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
let current = model.snapshot(), timeline, filmAt = -Infinity, useRight = false, hasFired = false, previousShots = 0, dismissedDraw = null;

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
    mesh = accentBoard(boardMesh(board,next.sides));
    staticCanvas.width = 0;
    gpu?.load(mesh);
  }
  profile = next;
  const moving = movingMesh(snapshot.balls,board,profile.sides,fixedPower[route()]);
  if (!reduced.matches) moving.push(...motionTrails(snapshot.balls,board.physics.ballRadiusUm));
  if (gpu) gpu.draw(mesh,moving);
  else drawCanvas(fallback,mesh,moving,staticCanvas);
}

function changeRoute(value) {
  document.querySelector('[name="route"][value="'+value+'"]').checked = true;
  viewport.dataset.power = fixedPower[value];
}

function setText(id, value) {
  const element = byId(id);
  if (element.textContent !== String(value)) element.textContent = value;
}
function present(state, audible = false) {
  const {game,stage,show} = state;
  const idleView = {...game,phase:'idle',mode:'normal',lastResult:null};
  if (stage === 'jackpot') filmAt = state.stageAt;
  const view = ['idle','preview','spin','reach','super','short'].includes(stage) ? idleView : game;
  timeline = createLcdTimeline(effects,view,{now:state.stageAt,reduced:reduced.matches});
  lcd.dataset.stage = stage;
  lcd.dataset.cue = show?.cue ?? 'plain';
  lcd.dataset.tier = show?.tier ?? 0;
  if (audible) audio.play(stage === 'preview' ? 'signal' : stage);
}
function paint(time) {
  const {game,stage,chain} = current;
  const at = Math.max(0,time-current.stageAt);
  const fx = timeline.advance(time);
  const value = property => fx.values.find(track => track.property === property)?.value ?? 0;
  const light = reduced.matches ? 0 : value('light') / 1000;
  lcd.style.setProperty('--light',Math.min(.8,light));
  lcd.style.setProperty('--reel',reduced.matches ? '0deg' : value('rotation') / 1000+'deg');
  lcd.dataset.mode = game.mode;
  audio.setMode(game.mode === 'st');
  const numbers = reelFaces(current.show,stage,at,reduced.matches);
  reels.forEach((reel,i)=>{
    const face = numbers[i] ?? '◆';
    if (reel.textContent!==String(face)) {
      reel.textContent=face;
      reel.dataset.face=face;
    }
  });
  const cue = ['preview','spin','reach','super'].includes(stage) ? current.show?.cue : 'plain';
  holdLights.dataset.cue = cue ?? 'plain';
  lamps.forEach((lamp,i)=>{
    lamp.toggleAttribute('data-lit',i < game.holds.left.length+game.holds.right.length);
    lamp.toggleAttribute('data-active',i === 0 && Boolean(cue && cue !== 'plain'));
  });
  setText('mode',modes[game.mode]+(game.remaining ? ' ／ 残り '+game.remaining+'回' : ''));
  const messages = {
    idle:!hasFired ? '発射を押してください' : firing.firing ? '入賞で図柄が回ります' : '発射停止中',
    preview:current.show?.cue==='flare' ? '星環予告' : '観測予告',
    spin:'図柄変動中',reach:at >= current.show?.reachMs*.55 ? 'リーチ ／ 中図柄が減速' : 'リーチ ／ 外側停止',
    super:'発展 ／ 星環解放',miss:'はずれ',
    jackpot:chain > 1 ? '大当たり ／ '+chain+'連チャン！' : '大当たり ／ '+spec.jackpotBalls+'玉',
    round:game.round ? 'ラウンド '+game.round.number+' / '+roundCount : '',
    rush:(chain > 1 ? 'ST継続' : 'RUSH突入')+' ／ ST '+spec.stSpins+'回',short:'時短 '+spec.shortSpins+'回',
  };
  setText('notice',messages[stage]);
  setText('holds',game.holds.left.length+game.holds.right.length);
  setText('spins',game.resolvedSpins);
  setText('chain',chain);
  setText('award',game.awardedBalls);
  paintCeremony(stage,game,chain,at);
  const filmTime = time-filmAt;
  film.hidden = filmTime >= FILM_DURATION_MS;
  if (!film.hidden) {
    const image = filmFrame(filmTime,reduced.matches);
    paintFilm(film,image);
    cabinet.style.setProperty('--open',image.opening * 90+'deg');
    cabinet.toggleAttribute('data-opened',image.opening === 1);
  } else cabinet.setAttribute('data-opened','');
}
function paintCeremony(stage,game,chain,at) {
  const draw = game.pending?.holdId ?? game.lastResult?.holdId;
  const visible = ['super','jackpot','round','rush','short'].includes(stage);
  ceremony.hidden = !visible || dismissedDraw === draw;
  if (ceremony.hidden) return;
  ceremony.dataset.stage = stage;
  const tier = current.show?.tier ?? 0;
  const beat = stage==='super' ? Math.min(tier,Math.floor(at/current.show.superMs*(tier+1))) : 0;
  ceremony.dataset.tier = tier;
  ceremony.dataset.beat = beat;
  const headlines = {
    super:['スーパーリーチ','星環解放',['中図柄が減速','星環が起動','光が収束','最終図柄へ'][beat]],
    jackpot:[chain > 1 ? chain+'連チャン' : '星環解放','大当たり','大当たり賞球 '+spec.jackpotBalls+'玉'],
    round:['大当たり','ラウンド '+(game.round?.number ?? 1)+' / '+roundCount,'賞球 '+game.awardedBalls+'玉'],
    rush:[chain > 1 ? chain+'連チャン' : '大当たり',chain > 1 ? 'ST 継続' : 'RUSH 突入','ST 残り '+game.remaining+'回'],
    short:['大当たり','時短へ','残り '+game.remaining+'回'],
  };
  const [kicker,title,detail] = headlines[stage];
  setText('ceremony-kicker',kicker);
  setText('ceremony-title',title);
  setText('ceremony-detail',detail);
  meter.hidden = stage!=='round';
  if (!meter.hidden) {
    const duration = game.round.closesAtMs - current.stageAt;
    meter.style.setProperty('--progress',Math.min(100,100*at/duration)+'%');
  }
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
    firing.advance(ticks,route(),fixedPower[route()]);
  }
  const view = world.snapshot();
  if (view.counts.launched > previousShots) audio.play('launch');
  previousShots = view.counts.launched;
  const arrivals = Object.fromEntries(['starter','attacker'].map(id=>[id,view.pockets[id]-(previousPockets[id]??0)]));
  previousPockets = view.pockets;
  if (arrivals.starter || arrivals.attacker) audio.play('entry');
  viewport.dataset.activeBalls = view.balls.length;
  const next = model.advance(Math.floor(clock),arrivals);
  const autoRight = next.game.phase==='round' || next.game.mode==='st' || next.game.mode==='time-short';
  if (autoRight !== useRight) changeRoute(autoRight ? 'right' : 'left');
  useRight = autoRight;
  if (next.stage!==current.stage || next.stageAt!==current.stageAt) present(next,true);
  current = next;
  paint(clock);
  if (ticks) draw(view);
  if (firing.firing || view.balls.length || current.stage!=='idle' ||
      current.game.holds.left.length || current.game.holds.right.length || !film.hidden) wake();
  else { lastFrame = undefined; audio.stop(); }
}
function stopFiring() {
  firing.stop();
  start.disabled = false;
  stop.disabled = true;
  wake();
}
function suspend() {
  firing.stop();
  audio.stop();
  start.disabled = false;
  stop.disabled = true;
  cancelAnimationFrame(frameId);
  frameId = 0;
  lastFrame = undefined;
}
start.addEventListener('click',()=>{
  hasFired = true;
  void audio.start().catch(()=>{});
  firing.start(route(),fixedPower[route()]);
  start.disabled = true;
  stop.disabled = false;
  wake();
});
stop.addEventListener('click',stopFiring);
byId('direction').addEventListener('change',()=>{changeRoute(route());draw();});
sound.addEventListener('click',()=>{
  const enabled = sound.getAttribute('aria-pressed') !== 'true';
  sound.setAttribute('aria-pressed',String(enabled));
  sound.textContent = enabled ? '音あり' : '音なし';
  audio.setMuted(!enabled);
  if (enabled && firing.firing) void audio.start().catch(()=>{});
});
byId('dismiss').addEventListener('click',()=>{
  dismissedDraw = current.game.pending?.holdId ?? current.game.lastResult?.holdId;
  ceremony.hidden = true;
  (firing.firing ? stop : start).focus({preventScroll:true});
});
gpuCanvas.addEventListener('webglcontextlost',event=>{event.preventDefault();graphics(false);});
gpuCanvas.addEventListener('webglcontextrestored',()=>graphics(true));
document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend();else wake();});
window.addEventListener('pagehide',event=>{suspend();if(!event.persisted)gpu?.dispose();});
window.addEventListener('pageshow',wake);
reduced.addEventListener('change',()=>{present(current);paint(clock);draw();});
new ResizeObserver(()=>draw()).observe(viewport);

byId('rules').textContent = '通常・時短 1/'+spec.normalDenominator+' ／ ST 1/'+spec.stDenominator+
  '・'+spec.stSpins+'回 ／ 突入 '+spec.entryNumerator+'% ／ 時短 '+spec.shortSpins+'回 ／ 大当たり '+spec.jackpotBalls+'玉';
changeRoute('left');
present(current);
graphics(true);
paint(0);
start.disabled = false;
