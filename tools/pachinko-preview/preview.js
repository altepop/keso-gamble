const byId = id => document.getElementById(id);
const gpuCanvas = byId('gpu');
const canvas = byId('fallback');
const staticCanvas = document.createElement('canvas');
const viewport = byId('viewport');
const mode = byId('mode');
const power = byId('power');
const route = byId('route');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let renderer, board, world, firing, mesh, gpu, profile;
let graphicsUnavailable = false;
let animation = 0, last, elapsed = 0;

function stopClock() {
  cancelAnimationFrame(animation);
  animation = 0;
  elapsed = 0;
  last = undefined;
}

function draw() {
  if (!board || document.hidden) return;
  const width = viewport.clientWidth;
  if (!width) return;
  const selected = mode.value;
  const next = renderer.renderProfile({width, dpr: devicePixelRatio, compact: selected !== 'auto'});
  const size = Math.max(1, Math.round(width * next.scale));
  if (canvas.width !== size) canvas.width = canvas.height = size;
  if (!mesh || profile.sides !== next.sides) {
    mesh = renderer.boardMesh(board, next.sides);
    staticCanvas.width = 0;
    gpu?.load(mesh);
  }
  profile = next;
  const state = world.snapshot();
  const moving = renderer.movingMesh(state.balls, board, profile.sides, power.valueAsNumber);
  byId('launched').textContent = state.counts.launched;
  byId('on-board').textContent = state.balls.length;
  byId('starter').textContent = state.pockets.starter;
  byId('general').textContent = state.pockets.general;
  byId('attacker').textContent = state.pockets.attacker;
  if (gpu) {
    if (gpuCanvas.width !== size) gpuCanvas.width = gpuCanvas.height = size;
    gpu.draw(mesh, moving);
  } else {
    renderer.drawCanvas(canvas, mesh, moving, staticCanvas);
  }
  viewport.dataset.detail = profile.sides === 8 ? 'compact' : 'standard';
}

function selectRenderer() {
  if (!board) return;
  gpu?.dispose();
  gpu = null;
  if (mode.value !== 'canvas' && !graphicsUnavailable) {
    try {
      gpu = renderer.createGpuRenderer(gpuCanvas);
    } catch (error) {
      console.warn('3D preview unavailable', error);
    }
    if (!gpu) graphicsUnavailable = true;
  }
  gpuCanvas.hidden = !gpu;
  canvas.hidden = Boolean(gpu);
  viewport.dataset.renderer = gpu ? 'webgl' : 'canvas';
  byId('status').textContent = gpu ? '3D表示' : '2D表示';
  mesh = null;
  draw();
}

function frame(now) {
  animation = 0;
  if (document.hidden || reduced.matches) return;
  const step = board.physics.stepUs / 1000;
  if (last !== undefined) elapsed += Math.min(now - last, step * 8);
  last = now;
  const steps = Math.floor(elapsed / step);
  if (steps) {
    elapsed -= steps * step;
    firing.advance(steps, route.value, power.valueAsNumber);
    draw();
  }
  if (firing.firing || world.snapshot().balls.length) animation = requestAnimationFrame(frame);
  else stopClock();
}

function resume() {
  stopClock();
  if (!document.hidden && !reduced.matches && (firing?.firing || world?.snapshot().balls.length)) animation = requestAnimationFrame(frame);
  draw();
}

gpuCanvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  graphicsUnavailable = true;
  selectRenderer();
});
gpuCanvas.addEventListener('webglcontextrestored', () => {
  graphicsUnavailable = false;
  selectRenderer();
});
function updateControls() {
  byId('start').disabled = reduced.matches || firing.firing;
  byId('stop').disabled = !firing.firing;
  byId('step').disabled = firing.firing;
  const status = firing.firing ? '連続発射中' : '連続発射は停止中';
  if (byId('firing').textContent !== status) byId('firing').textContent = status;
  byId('motion-help').hidden = !reduced.matches;
}

function stopFiring() {
  if (!firing) return;
  firing.stop();
  updateControls();
  resume();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopFiring();
  else resume();
});
window.addEventListener('blur', stopFiring);
window.addEventListener('pagehide', event => {
  stopFiring();
  stopClock();
  if (!event.persisted) gpu?.dispose();
});
window.addEventListener('pageshow', resume);
reduced.addEventListener('change', stopFiring);
new ResizeObserver(draw).observe(viewport);
mode.addEventListener('change', selectRenderer);

async function openPreview() {
  const button = byId('open');
  button.disabled = true;
  byId('status').textContent = '盤面を読み込んでいます。';
  try {
    const [drawModule, {createShotControl}, {createPhysicsProbe}, response] = await Promise.all([
      import('./renderer.js'),
      import('./shot-control.js'),
      import('../../pachinko/physics-probe.js'),
      fetch('../../pachinko/boards/first-prototype.json'),
    ]);
    if (!response.ok) throw new Error('Board is unavailable');
    board = await response.json();
    renderer = drawModule;
    world = createPhysicsProbe(board);
    firing = createShotControl(world, board.physics);
    power.max = board.physics.inputSteps - 1;
    updateControls();
    byId('cabinet').hidden = false;
    button.hidden = true;
    selectRenderer();
  } catch (error) {
    console.error(error);
    byId('status').textContent = '盤面を読み込めませんでした。';
    button.disabled = false;
  }
}

byId('open').addEventListener('click', openPreview);
byId('launch').addEventListener('click', () => {
  world.launch(route.value, power.valueAsNumber);
  resume();
});
byId('start').addEventListener('click', () => {
  if (reduced.matches || document.hidden) return;
  firing.start(route.value, power.valueAsNumber);
  updateControls();
  resume();
});
byId('stop').addEventListener('click', stopFiring);
byId('step').addEventListener('click', () => {
  if (firing.firing) return;
  world.advance(8);
  draw();
});
power.addEventListener('input', () => {
  byId('power-value').value = power.value;
  draw();
});
