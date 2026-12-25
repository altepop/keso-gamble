// 稼ぐ: linking ポケモンユナイト and what every Pokémon pays. Markup only; the Worker reads the games and decides the KP.
import {UNITE_POKEMON,UNITE_POKEMON_KP,UNITE_ROLES,uniteMark} from './unite-bonus.js?v=web-a722120e12d8a6ea';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const plus=n=>'+'+n.toLocaleString('ja-JP');
const problem=error=>error==='private_profile'?'プロフィールが非公開で読めません。ゲーム内の設定で戦績を公開してください。'
 :error==='owner_mismatch'?'このプロフィールは別の人の記録と重なっています。管理者に連絡してください。'
 :error==='history_gap'?'読めなかった期間があるため、今の試合から数え直しています。'
 :error?'成績サイトを読めていません。自動でもう一度読みます。':'';
function status(u){
 if(!u.linked)return '';
 const streak=u.wins?u.wins+'連勝中':u.losses?u.losses+'連敗中':'';
 return `<p class="unite-linked"><strong>✅ ${esc(u.name||'プロフィール')} で登録済み</strong>${streak?`<br>${streak}`:''}</p>`+
  (problem(u.error)?`<p class="helper" role="status">${problem(u.error)}</p>`:u.waiting?'<p class="helper">次に終わったランクマからKPが入る。成績サイトに試合が出るまで待つことがある。</p>':'');
}
export function unitePanel(state,drafts={},busy=false){
 const u=state.unite;if(!u)return '';
 const {win,mark,great}=UNITE_POKEMON_KP;
 const form=u.linked?'':`<div class="field"><label for="unite-trainer">トレーナーID（プロフィールカードの英数字）</label><input class="input" id="unite-trainer" maxlength="11" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="例 AB12CD3" value="${esc(drafts['unite-trainer'])}"></div><button type="button" class="action-btn" data-action="unite-link"${busy?' disabled':''}>${busy?'探しています…':'このIDで登録する'}</button>`;
 const roles=Object.entries(UNITE_ROLES).map(([role,name])=>{
  const list=UNITE_POKEMON.filter(p=>p.role===role).sort((a,b)=>a.name.localeCompare(b.name,'ja'));
  return `<details class="rules unite-role"><summary>${name}（${list.length}種）</summary>${list.map(p=>`<div class="asset-line unite-pokemon"><span><b>${esc(p.name)}</b><br><small>${esc(p.title)}</small></span><span class="unite-marks">${uniteMark(p)}<br><small>大成功 ${uniteMark(p,p.great)}</small></span></div>`).join('')}</details>`;
 }).join('');
 return `<div class="panel unite-panel" id="unite"><div class="card-body"><h2 class="panel-title">🎮 ポケモンユナイト</h2>${status(u)}<p class="helper">ランクマの勝ちで 4,000〜8,000 KP（連勝で増える）＋使ったポケモンのボーナス。負けは100〜500 KP減る。</p>${form}<h3 class="unite-title">ポケモン別ボーナス</h3><div class="asset-line"><span>勝つだけ</span><strong>${plus(win)} KP</strong></div><div class="asset-line"><span>勝って条件を達成</span><strong>${plus(mark)} KP</strong></div><div class="asset-line"><span>勝って大成功（条件の1.5倍）</span><strong>${plus(great)} KP</strong></div>${roles}</div></div>`;
}
