const byId = id => document.getElementById(id);
const gpuCanvas = byId('gpu');
const canvas = byId('fallback');
const staticCanvas = document.createElement('canvas');
const viewport = byId('viewport');
const mode = byId('mode');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let renderer, board, world, mesh, gpu, profile;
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
  const balls = renderer.ballMesh(world.snapshot().balls, board.physics.ballRadiusUm, profile.sides);
  if (gpu) {
    if (gpuCanvas.width !== size) gpuCanvas.width = gpuCanvas.height = size;
    gpu.draw(mesh, balls);
  } else {
    renderer.drawCanvas(canvas, mesh, balls, staticCanvas);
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
    world.advance(steps);
    draw();
  }
  if (world.snapshot().balls.length) animation = requestAnimationFrame(frame);
  else stopClock();
}

function resume() {
  stopClock();
  if (!document.hidden && !reduced.matches && world?.snapshot().balls.length) animation = requestAnimationFrame(frame);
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
document.addEventListener('visibilitychange', resume);
window.addEventListener('pagehide', event => {
  stopClock();
  if (!event.persisted) gpu?.dispose();
});
window.addEventListener('pageshow', resume);
reduced.addEventListener('change', resume);
new ResizeObserver(draw).observe(viewport);
mode.addEventListener('change', selectRenderer);

async function openPreview() {
  const button = byId('open');
  button.disabled = true;
  byId('status').textContent = '盤面を読み込んでいます。';
  try {
    const [drawModule, {createPhysicsProbe}, response] = await Promise.all([
      import('./renderer.js'),
      import('../../pachinko/physics-probe.js'),
      fetch('../../pachinko/boards/first-prototype.json'),
    ]);
    if (!response.ok) throw new Error('Board is unavailable');
    board = await response.json();
    renderer = drawModule;
    world = createPhysicsProbe(board);
    byId('controls').hidden = false;
    viewport.hidden = false;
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
  const route = byId('route').value;
  world.launch(route, route === 'left' ? 25 : 10);
  resume();
});
byId('step').addEventListener('click', () => {
  world.advance(8);
  draw();
});
