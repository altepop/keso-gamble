import {pageBoard} from './page-board.js?v=web-195b1b8b7a986ed0';
import {escapeHTML} from './progression-views.js?v=web-195b1b8b7a986ed0';

const kp = value => Number(value).toLocaleString('ja-JP') + ' KP';
const signed = value => (value > 0 ? '+' : '') + kp(value);
const escape = value => escapeHTML(String(value ?? ''));
const odds = value => escape(value.numerator) + ' / ' + escape(value.denominator);
const disabled = value => value ? ' disabled' : '';

export function createPachinkoPanel({wallet, context, render, refreshWallet}) {
  let data;
  function current() {
    const {live, owner} = context();
    const identity = live && owner ? owner : null;
    if (!data || data.owner !== identity) {
      data = {owner: identity, busy: false, spec: null, session: null, items: [], pending: null, error: '', route: 'left', power: 25};
    }
    return data;
  }

  function display() {
    const ui = current();
    const {spec, session, busy, pending, items} = ui;
    const limits = spec?.limits;
    const canShoot = session?.status === 'open' && spec?.canStart && Date.now() < session.expiresAt && session.balls > 0;
    const button = (action, label, off = false) =>
      '<button type="button" class="action-btn" data-action="pachinko-' + action + '"' + disabled(busy || off) + '>' + label + '</button>';
    const controls = !ui.owner ? '<p class="helper">試し打ちはこのまま遊べる。KPを使う台は、本番の口座だけ。</p>' :
      '<div class="action-row">' + button('refresh', 'KPを使う台が開いているか見る', Boolean(pending)) + '</div>';
    const terms = spec && limits ? `<p>暫定スペック ／ 通常 ${odds(spec.lottery.normal)} ／ ST ${odds(spec.lottery.high)}</p>
      <p class="helper">支出上限 ${kp(limits.maxSpendKp)} ／ 時間上限 ${Math.ceil(limits.sessionTimeMs / 1000)}秒。追加貸出はありません。</p>` : '';
    const result = session?.lastResult ? (session.lastResult.outcome === 'jackpot' ? '大当たり' : 'はずれ') : '';
    const view = session?.status === 'open' ? `<p>持ち玉 ${escape(session.balls)}玉 ／ 盤の上 ${escape(session.inFlight)}玉 ／ 抽選待ち（保留） ${escape(session.holds.left)}・${escape(session.holds.right)}</p>
      <p class="helper">${escape(result)}</p>
      <div class="field"><label for="pachinko-route">発射側</label><select id="pachinko-route"><option value="left">左打ち</option><option value="right"${ui.route === 'right' ? ' selected' : ''}>右打ち</option></select></div>
      <div class="field"><label for="pachinko-power">強さ</label><input id="pachinko-power" class="input" type="number" min="0" max="${escape(spec.board.powerSteps - 1)}" value="${escape(ui.power)}"></div>
      <div class="action-row">${button('shoot','1玉発射',!canShoot || Boolean(pending))}${button('advance','結果を確認',Boolean(pending))}${button('settle','残玉を精算',Boolean(pending))}</div>` :
      session?.status === 'settled' ? `<p>精算済み ／ 交換 ${kp(session.exchangeKp)}</p>` : '';
    const start = spec?.canStart && limits && session?.status !== 'open' && !pending ? `<div class="action-row">${button('start',kp(limits.loanKp) + 'で開始')}</div>` : '';
    const retry = pending ? `<div class="action-row">${button('retry','同じ操作の結果を確認')}</div>` : '';
    const history = items.length ? '<h3 class="panel-title">最近の精算</h3><ul>' +
      items.map(item => '<li>確定収支 ' + signed(item.netKp) + ' ／ 発射 ' + escape(item.fired) + '玉</li>').join('') + '</ul>' : '';
    return `${session?.status==='open'?'':pageBoard({icon:'pachinko',label:'パチンコ初号機',title:'練習用の玉12個で試し打ち',note:'始動口に玉が入ると抽選、7が3つで大当たり。KPは減らない。',extra:'<a class="hero-cta" data-tool="試し打ち" href="./tools/pachinko-demo/" target="_blank" rel="noopener">試し打ちする</a>'})}<section class="asset-card pachinko-info" aria-label="パチンコ">
      ${controls}${terms}${view}${start}${retry}${history}
      <p><a class="quiet-btn" data-tool="暫定条件と精算例" href="./tools/pachinko-records/" target="_blank" rel="noopener">暫定条件と精算例</a></p>
      <p class="helper" role="status">${busy ? '確認中です。' : escape(ui.error)}</p>
    </section>`;
  }

  async function action(name, input = {}) {
    const ui = current();
    if (!ui.owner || ui.busy || !['refresh','start','shoot','advance','settle','retry'].includes(name)) return;
    if (ui.pending && name !== 'retry') return;
    if (name === 'retry' && !ui.pending) return;
    if (name !== 'refresh' && name !== 'retry' && !ui.spec) return;
    const prior = ui.session;
    if (['shoot','advance','settle'].includes(name) && prior?.status !== 'open') return;
    if (name === 'start' && (!ui.spec.canStart || prior?.status === 'open')) return;
    if (name === 'shoot' && (!ui.spec.canStart || prior.expiresAt <= Date.now() ||
      !['left','right'].includes(input.route) || !Number.isSafeInteger(input.power) ||
      input.power < 0 || input.power >= ui.spec.board.powerSteps)) {
      ui.error = '発射条件と強さを確認してください。';
      render();
      return;
    }
    if (name === 'shoot') Object.assign(ui, input);
    if (name !== 'refresh' && name !== 'retry') {
      const operationId = crypto.randomUUID();
      ui.pending = name === 'start' ? {action:'start',operationId} :
        {action:name === 'settle' ? 'settle' : 'play',operationId,sessionId:prior.sessionId,version:prior.version,
          ...(name === 'settle' ? {} : {shots:name === 'shoot' ? [input] : []})};
    }
    ui.busy = true;
    ui.error = '';
    render();
    try {
      if (name === 'refresh') {
        ui.spec = await wallet.pachinkoSpec();
        if (current() !== ui) return;
        const [active, history] = await Promise.all([wallet.pachinkoState(), wallet.pachinkoHistory()]);
        if (current() !== ui) return;
        ui.session = active.session;
        ui.items = history.items;
      } else {
        const action = ui.pending.action;
        const result = await wallet.pachinkoOperation(ui.pending);
        if (current() !== ui) return;
        ui.pending = null;
        ui.session = result.session;
        if (action === 'start' || action === 'settle' || result.session.status === 'settled') {
          const [, history] = await Promise.all([refreshWallet(), result.session.status === 'settled' ? wallet.pachinkoHistory() : null]);
          if (current() !== ui) return;
          if (history) ui.items = history.items;
        }
      }
    } catch (error) {
      if (current() !== ui) return;
      if (error.status === 404 && name === 'refresh') {
        ui.spec = null;
        ui.session = null;
        ui.items = [];
        ui.error = 'KPでのパチンコは準備中です。';
      } else {
        if (Number.isInteger(error.status) && error.status < 500) ui.pending = null;
        ui.error = ui.pending ? '通信結果が未確認です。同じ操作の結果を確認してください。' :
          error.status === 409 ? '状態が更新されました。利用状況を確認してください。' : String(error.message || '利用状況を確認できませんでした。');
      }
    } finally {
      ui.busy = false;
      if (current() === ui) render();
    }
  }

  return {display, action};
}
