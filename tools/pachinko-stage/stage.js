import {filmFrame, FILM_DURATION_MS, paintFilm} from '../../pachinko/art/short-film.js';

const byId = id => document.getElementById(id);
const cabinet = byId('cabinet');
const canvas = byId('film');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const progress = byId('progress');
const still = byId('still');
const dim = byId('dim');
const skip = byId('skip');
let request = 0;
let last;
let elapsed = 0;
let playing = false;

const staticMode = () => reduced.matches || still.checked;

function draw() {
  const cssWidth = canvas.clientWidth;
  if (!cssWidth) return;
  const width = Math.min(1280, Math.round(cssWidth * Math.min(devicePixelRatio, 2)));
  if (canvas.width !== width) {
    canvas.width = width;
    canvas.height = Math.round(width * 9 / 16);
  }
  const frame = filmFrame(elapsed, staticMode());
  paintFilm(canvas, frame, dim.checked);
  cabinet.style.setProperty('--open', frame.opening * 90 + 'deg');
  cabinet.toggleAttribute('data-opened', frame.opening === 1);
  cabinet.toggleAttribute('data-dim', dim.checked);
  cabinet.dataset.scene = frame.cut.title;
  cabinet.dataset.status = frame.complete ? 'complete' : playing ? 'playing' : 'ready';
  const scene = byId('scene');
  if (scene.textContent !== frame.cut.title) {
    scene.textContent = frame.cut.title;
    canvas.setAttribute('aria-label', frame.cut.title);
  }
  progress.value = frame.elapsed;
  skip.disabled = !playing || frame.complete;
}

function pauseClock() {
  cancelAnimationFrame(request);
  request = 0;
  last = undefined;
}

function tick(now) {
  request = 0;
  if (!playing || document.hidden) return;
  if (last !== undefined) elapsed = Math.min(FILM_DURATION_MS, elapsed + Math.max(0, now - last));
  last = now;
  playing = elapsed < FILM_DURATION_MS;
  draw();
  resumeClock();
}

function resumeClock() {
  if (playing && !document.hidden && !request) request = requestAnimationFrame(tick);
}

function finish() {
  pauseClock();
  playing = false;
  elapsed = FILM_DURATION_MS;
  draw();
}

byId('play').addEventListener('click', () => {
  if (staticMode()) {
    finish();
    return;
  }
  pauseClock();
  elapsed = 0;
  playing = true;
  draw();
  resumeClock();
});
skip.addEventListener('click', finish);
dim.addEventListener('change', draw);
function motionChanged() {
  if (staticMode() && playing) finish();
  else draw();
}
still.addEventListener('change', motionChanged);
reduced.addEventListener('change', motionChanged);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseClock();
  else resumeClock();
});
window.addEventListener('pagehide', pauseClock);
window.addEventListener('pageshow', resumeClock);
new ResizeObserver(draw).observe(canvas);
draw();
