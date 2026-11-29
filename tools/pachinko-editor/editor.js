import {kinds, MAX_BOARD_BYTES, placeItem, readDraft, replaceItem, trialBoard, validateDraft} from './editor-model.js';
import {createPhysicsProbe} from '../../pachinko/physics-probe.js';

const $ = id => document.getElementById(id);
const kindsInFixture = ['machine', 'board', 'effects', 'assets'];
const stringify = value => JSON.stringify(value, null, 2);
const notify = message => { $('status').textContent = message; };
let board, template, frame = 0;
const canvas = $('board');
const ctx = canvas.getContext('2d');

function marker(x, y, radius, colour) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
}

function draw(snapshot) {
  const x = value => value * canvas.width / board.widthUm;
  const y = value => value * canvas.height / board.heightUm;
  const r = value => Math.max(2, Math.min(x(value), y(value)));
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const rail of board.rails) {
    ctx.beginPath();
    rail.points.forEach((p, i) => i ? ctx.lineTo(x(p.xUm), y(p.yUm)) : ctx.moveTo(x(p.xUm), y(p.yUm)));
    ctx.strokeStyle = '#8aa4bb';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  for (const pin of board.pins) marker(x(pin.center.xUm), y(pin.center.yUm), r(pin.radiusUm), '#dee7ee');
  for (const wheel of board.windmills) marker(x(wheel.center.xUm), y(wheel.center.yUm), r(wheel.radiusUm), '#b6a6e6');
  for (const pocket of board.pockets) {
    const colors = {starter:'#61e6b4', general:'#64bbff', attacker:'#ffb36c', drain:'#cbb3ba'};
    marker(x(pocket.center.xUm), y(pocket.center.yUm), r(board.physics.ballRadiusUm + 3000), colors[pocket.type]);
    ctx.fillStyle = '#fff';
    ctx.font = '13px system-ui';
    ctx.fillText(pocket.id, x(pocket.center.xUm) + 9, y(pocket.center.yUm) - 9);
  }
  for (const launch of Object.values(board.launch)) marker(x(launch.xUm), y(launch.yUm), 4, '#ffe689');
  for (const ball of snapshot?.balls ?? []) marker(x(ball.x), y(ball.y), r(board.physics.ballRadiusUm), '#fdda5f');
}

function stop() {
  cancelAnimationFrame(frame);
  frame = 0;
  $('shoot').disabled = false;
  $('stop').disabled = true;
}

function sample(kind) {
  const ids = new Set(kinds.flatMap(key => board[key].map(item => item.id)));
  let n = 1;
  while (ids.has('draft-' + n)) n++;
  const id = 'draft-' + n;
  const center = {xUm: Math.floor(board.widthUm / 2), yUm: Math.floor(board.heightUm / 2)};
  if (kind === 'rails') return {id, points:[center, {...center, xUm: Math.min(board.widthUm, center.xUm + 20000)}]};
  if (kind === 'pockets') return {id, type:'general', center, payoutBalls:0};
  if (kind === 'gates') return {id, pocketId:board.pockets[0].id, openMs:1000};
  return {id, center, radiusUm:1};
}

function syncObject() {
  const kind = $('kind').value;
  const index = Number($('item').value);
  $('object').value = stringify(board[kind][index] ?? sample(kind));
  $('remove').disabled = index === board[kind].length;
}

function refresh(index = 0) {
  const items = board[$('kind').value];
  $('item').replaceChildren(...items.map((item, id) => new Option(item.id, id)), new Option('新規追加', items.length));
  $('item').value = String(Math.min(index, items.length));
  $('json').value = stringify(board);
  $('power').max = board.physics.inputSteps - 1;
  $('power').value = Math.min(Number($('power').value), Number($('power').max));
  syncObject();
  draw();
}

function run(action) {
  return async (...args) => {
    try { await action(...args); }
    catch (error) { notify('入力または実行を確認してください。 ' + error.message); }
  };
}

function update(next, index) {
  stop();
  board = next;
  $('result').textContent = '';
  refresh(index);
  notify('定義を検証し、盤面に反映しました。');
}

$('kind').onchange = () => refresh();
$('item').onchange = syncObject;
$('apply').onclick = run(() => {
  const index = Number($('item').value);
  const text = $('object').value;
  if (text.length > MAX_BOARD_BYTES) throw Error('要素の入力は256 KiBまでです。');
  const item = JSON.parse(text);
  if (item === null || typeof item !== 'object' || Array.isArray(item)) throw Error('要素はJSONオブジェクトで入力してください。');
  update(replaceItem(board, $('kind').value, index, item, template), index);
});
$('remove').onclick = run(() => {
  const index = Number($('item').value);
  update(replaceItem(board, $('kind').value, index, null, template), index);
});
$('apply-board').onclick = run(() => update(readDraft($('json').value, template)));
$('import').onchange = run(async () => {
  const input = $('import');
  const file = input.files[0];
  if (!file) return;
  try {
    if (file.size > MAX_BOARD_BYTES) throw Error('JSONは256 KiBまでです。');
    update(readDraft(await file.text(), template));
  } finally { input.value = ''; }
});
$('save').onclick = run(() => {
  const text = stringify(board) + '\n';
  readDraft(text, template);
  const url = URL.createObjectURL(new Blob([text], {type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = board.id + '-v' + board.version + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notify('反映済みの盤面をJSONで保存しました。');
});
canvas.addEventListener('click', run(event => {
  if (!board) return;
  const rect = canvas.getBoundingClientRect();
  const point = {
    xUm: Math.round(Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * board.widthUm),
    yUm: Math.round(Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) * board.heightUm),
  };
  const item = JSON.parse($('object').value);
  const placed = placeItem(item, point);
  if (placed === item) { notify('ゲートは入賞口IDで位置を指定します。'); return; }
  $('object').value = stringify(placed);
  notify('編集欄に座標を設定しました。反映すると盤面が変わります。');
}));

$('stop').onclick = () => { stop(); notify('試射を停止しました。'); };
$('shoot').onclick = run(() => {
  const valid = trialBoard(board, template);
  const count = Number($('balls').value);
  const power = Number($('power').value);
  if (!$('balls').value || !Number.isInteger(count) || count < 1 || count > valid.physics.maxActiveBalls) throw Error('玉数は1〜盤面の同時玉数上限までです。');
  if (!$('power').value) throw Error('発射の強さを入力してください。');
  const probe = createPhysicsProbe(valid);
  for (let i = 0; i < count; i++) probe.launch($('route').value, power);
  stop();
  $('shoot').disabled = true;
  $('stop').disabled = false;
  notify('反映済みの盤面で試射しています。');
  let ticks = 0;
  const render = () => {
    try {
      probe.advance(3);
      ticks += 3;
      const state = probe.snapshot();
      draw(state);
      const fields = ['試射 ' + state.counts.launched + '玉・' + state.tick + ' tick',
        '残り ' + state.balls.length + '玉／盤外 ' + state.counts.out + '玉／寿命 ' + state.counts.expired + '玉',
        '衝突 釘 ' + state.counts.pins + '／風車軸 ' + state.counts.wheels + '／レール ' + state.counts.rails,
        ...valid.pockets.map(p => p.id + ' (' + p.type + ') ' + state.pockets[p.id] + '玉')];
      $('result').textContent = fields.join('\n');
      if (ticks < 600 && state.balls.length) frame = requestAnimationFrame(render);
      else { stop(); notify(state.balls.length ? '600 tickで試射を終了しました。残り玉は集計に表示しています。' : '試射が終了しました。'); }
    } catch (error) { stop(); notify('試射を中断しました。 ' + error.message); }
  };
  frame = requestAnimationFrame(render);
});

try {
  const entries = await Promise.all(kindsInFixture.map(async kind => {
    const r = await fetch('../../tests/fixtures/pachinko/' + kind + '.json');
    if (!r.ok) throw Error('試験盤を取得できません。');
    return [kind, await r.json()];
  }));
  template = Object.fromEntries(entries);
  board = validateDraft({...template.board, id:'editor-draft'}, template);
  refresh();
  $('editor').disabled = false;
  $('trial').disabled = false;
  $('stop').disabled = true;
  notify('試験盤を読み込みました。');
} catch (error) { notify(error.message); }
