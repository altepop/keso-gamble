import {formalEconomy} from '../../pachinko/economy-model.js';

const byId = id => document.getElementById(id);
const time = new Intl.DateTimeFormat('ja-JP', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tokyo'});
const signed = value => (value > 0 ? '+' : '') + value + ' KP';
const duration = ms => Math.floor(ms / 60000) + '分' + Math.floor(ms / 1000) % 60 + '秒';
const node = (name, text) => Object.assign(document.createElement(name), {textContent: text});
function metrics(id, rows) {
  byId(id).replaceChildren(...rows.flatMap(([name, value]) => [node('dt', name), node('dd', value)]));
}
const pages = [
  {settledAt: Date.UTC(2026, 10, 29, 10), netKp: -6, fired: 1, spins: 1, durationMs: 30000},
  {settledAt: Date.UTC(2026, 10, 29, 9), netKp: 3, fired: 3, spins: 2, durationMs: 60000},
];
let page = 0;
function showPage() {
  const item = pages[page++];
  byId('history').append(node('li', [time.format(item.settledAt), signed(item.netKp),
    '発射 ' + item.fired + '玉', '抽選 ' + item.spins + '回', duration(item.durationMs)].join(' ／ ')));
  byId('next').hidden = page === pages.length;
  byId('status').textContent = '表示中 ' + page + '件';
}
metrics('totals', [['確定純損益', signed(-3)], ['貸出合計', '20 KP'], ['交換合計', '17 KP'],
  ['精算済み', '2件'], ['発射', '4玉'], ['抽選', '3回'], ['遊技時間', duration(90000)]]);
byId('next').addEventListener('click', showPage);
showPage();

async function load(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('資料を取得できませんでした。');
  return response.json();
}

Promise.all([
  load('../../pachinko/economy-candidates.json'),
  load('../../pachinko/art/rights-ledger.json'),
]).then(([config, ledger]) => {
  const spec = formalEconomy(config);
  metrics('spec', [
    ['通常・時短の大当たり', '1 / ' + spec.normalDenominator],
    ['ST中の大当たり', '1 / ' + spec.stDenominator],
    ['初当たりからのST突入', spec.entryNumerator + '%'],
    ['時短 / ST', spec.shortSpins + '回 / ' + spec.stSpins + '回'],
    ['大当たり賞球', spec.jackpotBalls + '玉'],
    ['貸玉・支出上限', spec.loanKp + ' KP ／ ' + spec.loanBalls + '玉'],
    ['1回転の消費', spec.spinBalls + '玉'],
    ['残玉の交換', spec.exchangeBallDenominator + '玉につき ' + spec.exchangeKpNumerator + ' KP'],
    ['回転上限', spec.spinLimit + '回'],
    ['持ち玉上限', spec.maxBalls.toLocaleString('ja-JP') + '玉'],
  ]);
  byId('rights').replaceChildren(...ledger.assets.map(asset =>
    node('li', asset.assetId + ' ／ ' + asset.source + (asset.approvedAt ? '' : ' ／ 公開条件確認待ち'))));
}).catch(() => {
  byId('status').textContent = '正式スペックと素材情報を読み込めませんでした。';
});
