// The demo's board, drawn flat and large enough to read on a phone. Positions come from the board file; the way a
// ball travels is only a picture of a result the engine has already decided.
const NAMES = {starter: '始動口', general: '入賞口', attacker: 'アタッカー', drain: '排出口'};
const COLOURS = {starter: '#4df08a', general: '#5fe0ff', attacker: '#ff6257', drain: '#6d7b93'};

/** Up the left rail, over the top, then down between the pins to where the ball ended. */
export function ballPath(board, pocketId, route, seq) {
  const {widthUm: w, heightUm: h} = board;
  const end = board.pockets.find(pocket => pocket.id === pocketId)?.center
    ?? {xUm: w * (route === 'right' ? 0.72 : 0.36), yUm: h * 0.985};
  const side = route === 'right' ? 0.8 : 0.2;
  const points = [[0.02, 0.86], [0.02, 0.42], [0.09, 0.17], [0.27, 0.04], [side + 0.06, 0.06], [side, 0.3]]
    .map(([x, y]) => ({x: x * w, y: y * h}));
  const from = points.at(-1);
  for (let i = 1; i < 7; i++) {
    const t = i / 7, swing = Math.sin(seq * 2.1 + i * 2.4) * w * 0.045 * (1 - t * 0.6);
    points.push({x: from.x + (end.xUm - from.x) * t + swing, y: from.y + (end.yUm - from.y) * t});
  }
  return [...points, {x: end.xUm, y: end.yUm}];
}

export function pointOn(path, t) {
  const at = Math.min(1, Math.max(0, t)) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(at)), part = at - i;
  const a = path[i], b = path[i + 1];
  return {x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part};
}

function drop(ctx, x, y, r, colours) {
  const shine = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  colours.forEach((colour, i) => shine.addColorStop(i / (colours.length - 1), colour));
  ctx.fillStyle = shine;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

export function drawBoard(canvas, board, balls = []) {
  const ctx = canvas.getContext('2d'), k = canvas.width / board.widthUm;
  const at = ({xUm, yUm}) => [xUm * k, yUm * k];
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const field = ctx.createRadialGradient(canvas.width / 2, canvas.height * 0.4, 0, canvas.width / 2, canvas.height * 0.5, canvas.height * 0.72);
  field.addColorStop(0, '#24407e'); field.addColorStop(1, '#0a1330');
  ctx.fillStyle = field; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // The launch rail the ball climbs.
  ctx.strokeStyle = '#c3cede'; ctx.lineWidth = 3000 * k; ctx.beginPath();
  ctx.moveTo(18000 * k, 440000 * k); ctx.lineTo(18000 * k, 215000 * k); ctx.quadraticCurveTo(26000 * k, 30000 * k, 150000 * k, 11000 * k); ctx.stroke();
  ctx.strokeStyle = '#ffc93c'; ctx.lineWidth = 6000 * k;
  for (const {points} of board.rails) {
    ctx.beginPath(); points.forEach((point, i) => i ? ctx.lineTo(...at(point)) : ctx.moveTo(...at(point))); ctx.stroke();
  }
  for (const {center} of board.pins) {
    const [x, y] = at(center);
    ctx.fillStyle = '#0007'; ctx.beginPath(); ctx.arc(x + 1800 * k, y + 2800 * k, 4600 * k, 0, Math.PI * 2); ctx.fill();
    drop(ctx, x, y, 4600 * k, ['#fffbe6', '#e6b64a', '#7d5714']);
  }
  for (const {center, radiusUm} of board.windmills) {
    const [x, y] = at(center), r = radiusUm * 1.25 * k;
    ctx.fillStyle = '#ff6257';
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + 0.4;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      ctx.lineTo(x + Math.cos(a + 0.75) * r, y + Math.sin(a + 0.75) * r); ctx.closePath(); ctx.fill();
    }
    drop(ctx, x, y, r * 0.3, ['#fff', '#b9862c']);
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.font = '700 ' + Math.round(15500 * k) + 'px sans-serif';
  for (const {center, type} of board.pockets) {
    const [x, y] = at(center), r = 13500 * k;
    ctx.fillStyle = '#04070c'; ctx.strokeStyle = COLOURS[type]; ctx.lineWidth = 4500 * k;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 4000 * k; ctx.strokeStyle = '#0a1330'; ctx.fillStyle = COLOURS[type] === '#6d7b93' ? '#c3cede' : COLOURS[type];
    const ly = type === 'drain' ? y - 11000 * k : y + 33000 * k;
    ctx.strokeText(NAMES[type], x, ly); ctx.fillText(NAMES[type], x, ly);
  }
  for (const {x, y} of balls) drop(ctx, x * k, y * k, 9500 * k, ['#fff', '#dfe6f2', '#77839a']);
}
