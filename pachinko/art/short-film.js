export const FILM_DURATION_MS = 6000;
const WIDTH = 640;
const HEIGHT = 360;
const cuts = [
  {endMs: 2000, title: '工房の灯', paint: workshop},
  {endMs: 4100, title: '機関が動く', paint: generator},
  {endMs: FILM_DURATION_MS, title: '街に灯が戻る', paint: town},
];

const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };

export function filmFrame(timeMs, reduced = false) {
  if (!Number.isFinite(timeMs)) throw new RangeError('Invalid film clock');
  const elapsed = reduced ? FILM_DURATION_MS : Math.min(FILM_DURATION_MS, Math.max(0, timeMs));
  const index = cuts.findIndex(cut => elapsed < cut.endMs);
  const cut = index === -1 ? cuts.at(-1) : cuts[index];
  const start = cuts[cuts.indexOf(cut) - 1]?.endMs ?? 0;
  const progress = (elapsed - start) / (cut.endMs - start);
  return {cut, elapsed, progress, opening: smooth(elapsed / 1300), complete: elapsed === FILM_DURATION_MS};
}

function panel(context, x, y, w, h, colour) {
  context.fillStyle = colour;
  context.fillRect(x, y, w, h);
}

function sky(context, top, bottom) {
  const gradient = context.createLinearGradient(0, 0, 0, HEIGHT);
  gradient.addColorStop(0, top);
  gradient.addColorStop(1, bottom);
  panel(context, 0, 0, WIDTH, HEIGHT, gradient);
}

function silhouette(context, points, colour) {
  context.fillStyle = colour;
  context.beginPath();
  for (const [x, y] of points) context.lineTo(x, y);
  context.closePath();
  context.fill();
}

function workshop(context, t) {
  sky(context, '#101e2a', '#314349');
  for (const x of [34, 515]) {
    panel(context, x - 16, 0, 32, HEIGHT, '#131f25');
    panel(context, x, 0, 5, HEIGHT, '#667272');
  }
  silhouette(context, [[128, 285], [128, 70], [168, 40], [480, 40], [512, 70], [512, 285]], '#526265');
  silhouette(context, [[150, 285], [150, 80], [178, 58], [463, 58], [490, 80], [490, 285]], '#10191f');
  panel(context, 174, 174, 292, 102, '#223237');
  const width = 244 * smooth((t - 0.12) * 1.5);
  panel(context, 320 - width / 2, 181, width, 6, '#d99b60');
  silhouette(context, [[0, 360], [0, 300], [160, 270], [480, 270], [640, 300], [640, 360]], '#18252c');
  silhouette(context, [[202, 360], [258, 270], [382, 270], [438, 360]], '#37464a');
  panel(context, 270, 109, 100, 30, '#786650');
  panel(context, 278, 114, 84, 19, '#c8965d');
}

function generator(context, t) {
  sky(context, '#111e26', '#283c43');
  const centreX = WIDTH / 2, centreY = 175;
  context.save();
  context.translate(centreX, centreY);
  for (const [radius, colour] of [[149, '#142027'], [129, '#667478'], [111, '#20343a'], [89, '#68746e'], [73, '#13262d']]) {
    context.fillStyle = colour;
    context.beginPath();
    context.arc(0, 0, radius, 0, Math.PI * 2);
    context.fill();
  }
  context.rotate(smooth(t) * Math.PI * 0.4);
  for (let blade = 0; blade < 8; blade++) {
    context.rotate(Math.PI / 4);
    silhouette(context, [[18, 14], [42, 31], [78, 10], [67, -20], [39, -25]], '#af7f51');
    silhouette(context, [[33, 9], [55, 15], [67, 8], [55, -8]], '#e2ab70');
  }
  context.restore();
  panel(context, centreX - 16, centreY - 16, 32, 32, '#f4d798');
  panel(context, 42, 288, 82, 6, '#c4985d');
  panel(context, 516, 288, 82, 6, '#c4985d');
}

const houses = [[24, 56, 86], [97, 72, 81], [191, 48, 101], [259, 88, 121],
  [365, 78, 74], [466, 56, 100], [542, 65, 111]];

function town(context, t) {
  sky(context, '#182730', '#796b5b');
  silhouette(context, [[0, 222], [110, 110], [218, 218], [348, 114], [520, 200], [640, 135], [640, 360], [0, 360]], '#394c4d');
  silhouette(context, [[0, 262], [130, 200], [235, 231], [373, 175], [508, 238], [640, 207], [640, 360], [0, 360]], '#23373b');
  for (const [i, [x, w, h]] of houses.entries()) {
    const y = 308 - h;
    panel(context, x, y, w, h, '#182328');
    silhouette(context, [[x - 5, y + 2], [x + w / 2, y - 22], [x + w + 5, y + 2]], '#23292c');
    const light = smooth((t - i * 0.075) * 3);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 2; col++) {
        panel(context, x + 11 + col * (w / 2 - 3), y + 18 + row * 23, 11, 12,
          'rgba(247, 196, 117, ' + light * 0.85 + ')');
      }
    }
  }
  panel(context, 0, 308, WIDTH, HEIGHT - 308, '#152226');
  silhouette(context, [[128, 360], [270, 308], [381, 308], [514, 360]], '#344043');
}

export function paintFilm(canvas, frame, dim = false) {
  const context = canvas.getContext('2d');
  context.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
  frame.cut.paint(context, frame.progress);
  const vignette = context.createRadialGradient(320, 175, 60, 320, 175, 350);
  vignette.addColorStop(0, 'rgba(5, 10, 13, 0)');
  vignette.addColorStop(1, 'rgba(5, 10, 13, 0.57)');
  panel(context, 0, 0, WIDTH, HEIGHT, vignette);
  if (dim) panel(context, 0, 0, WIDTH, HEIGHT, 'rgba(5, 10, 13, 0.2)');
}
