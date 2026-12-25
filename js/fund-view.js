// クラウドファンディング: the open projects, what backing one gives, and the form that starts one. The same rules as
// /kurafan; the server checks everything again when KP moves.
import {homeIcon} from './home-icons.js?v=web-6c74319167296876';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kp=n=>Math.round(n).toLocaleString('ja-JP')+' KP';
const DAY=86400000,HOUR=3600000;
export const CHEER_MIN=1000,CHEER_MAX=1000000,GOAL_MIN=10000,GOAL_MAX=1000000;
/** What really came in: it keeps counting after the goal, because all of it goes to the owner. */
export const fundPercent=p=>Math.floor(p.raised*100/p.goal);
export const fundRate=p=>{const n=fundPercent(p);return n<1000?n+'%':(n/100).toFixed(n%100&&n<10000?1:0)+'倍';};
/** 「あと30,000 KP・あと1人」: the number of people only shows when more than one is needed. */
export function fundLeft(p){
 const people=p.need>1?p.need-p.backers:0;
 return p.funded?'目標達成！ 締切まで支援できる':[p.raised<p.goal?'あと'+kp(p.goal-p.raised):'',people>0?'あと'+people+'人':''].filter(Boolean).join('・')+'で達成';
}
export const fundUntil=(p,now)=>{const ms=Math.max(0,p.endsAt-now);return ms>=DAY?`あと${Math.floor(ms/DAY)}日`:ms>=HOUR?`あと${Math.floor(ms/HOUR)}時間`:'まもなく締切';};
export const fundBar=p=>`<div class="fund-bar" role="progressbar" aria-label="集まった割合" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100,fundPercent(p))}"><i style="width:${Math.min(100,fundPercent(p))}%"></i></div>`;
/** What the member pressed last has to be confirmed before KP moves. */
function confirmation(ui,data){
 const c=ui.confirm,item=c&&data.items.find(i=>i.id===c.item);
 if(!c)return '';
 const paid=c.item==='cheer'?c.amount:item.price*c.qty;
 return `<div class="fund-confirm" role="group" aria-label="支援の確認"><p><strong>${c.item==='cheer'?'応援だけ':`${esc(item.name)} ×${c.qty}`}</strong><b>${kp(paid)}</b></p><p class="helper">支援すると取り消せない。目標に届かなければ全額戻る。</p><div class="action-row"><button type="button" class="action-btn" data-action="fund-cancel">やめる</button><button type="button" class="action-btn primary" data-action="fund-approve">${kp(paid)}を支援する</button></div></div>`;
}
function rewards(p,data,ui){
 const items=data.items.filter(i=>i.cat===ui.cat);
 return `<div class="fund-rewards"><h3>お返しを選ぶ</h3><div class="fund-cats" role="group" aria-label="お返しの種類">${data.categories.map(c=>`<button type="button" data-action="fund-cat" data-cat="${c.id}" aria-pressed="${c.id===ui.cat}">${esc(c.name)}</button>`).join('')}</div>${
  items.map(i=>`<div class="fund-item" data-fund-item="${i.id}"><div><strong>${i.emoji} ${esc(i.name)}</strong><small>${esc(i.detail)}</small><span>${i.limited?'ここだけの限定品':`<s>${kp(i.base)}</s> ${i.off}%引き`}</span></div><div class="fund-buy"><b>${kp(i.price)}</b>${i.counts.map(n=>`<button type="button" data-action="fund-pick" data-item="${i.id}" data-qty="${n}" aria-label="${esc(i.name)}を${n}個">${n}個</button>`).join('')}</div>${ui.confirm?.item===i.id?confirmation(ui,data):''}</div>`).join('')}
  <h3>応援だけする</h3><p class="helper">お返しは無し。払った額がぜんぶ目標に入る（お返しつきは半分、株は入らない）。</p><div class="fund-cheer"><input id="fund-cheer" class="input" type="text" inputmode="numeric" placeholder="例 5000" aria-label="応援するKP" autocomplete="off"><button type="button" class="action-btn" data-action="fund-cheer">応援する</button></div>${ui.confirm?.item==='cheer'?confirmation(ui,data):''}</div>`;
}
const ART={horse:'race',relic:'relics',order:'directives',joke:'joke',ichigeki:'ichigeki',fame:'fame',goods:'goods',stock:'market',set:'set'};
/** One for a beginner, one for the next match, one for racing, one to show off. */
const PICKS=[['set-start','最初の1つに'],['ichigeki-goka','次の試合で勝負'],['horse-gold','愛馬をレースへ'],['goods-mayor','いちばん目立つ']];
const price=i=>`<span class="gift-price"><b>${kp(i.price)}</b>${i.limited?'<em>ここだけ</em>':`<em>${i.off}%引き</em><s>${kp(i.base)}</s>`}</span>`;
/** Everything a backer can get, also for someone who has nothing to back right now. */
function catalog(data,ui,readonly){
 if(!data.items.length)return '';
 const cat=data.categories.find(c=>c.id===ui.cat)??data.categories[0],most=Math.max(...data.items.map(i=>i.off)),can=!readonly&&data.projects.some(p=>!p.mine);
 const picks=PICKS.map(([id,why])=>({item:data.items.find(i=>i.id===id),why})).filter(x=>x.item);
 const tag=(i,body,cls)=>can?`<button type="button" class="${cls}" data-action="fund-want" data-item="${i.id}" aria-label="${esc(i.name)}で支援する">${body}</button>`:`<div class="${cls}">${body}</div>`;
 return `<section class="gifts" aria-labelledby="gifts-title"><h2 id="gifts-title">支援でもらえるお返し</h2><p class="helper">${most?`普通に買うより最大${most}%安い。`:''}${can?'押すと、それで支援できる。':readonly?'本番の口座をつなぐと支援できる。':'募集が出たら、ここから選んで支援できる。'}</p>
  ${picks.length?`<h3>おすすめ</h3><div class="gift-picks">${picks.map(({item:i,why})=>tag(i,`${homeIcon(ART[i.cat])}<small>${why}</small><strong>${esc(i.name)}</strong>${price(i)}`,`gift-pick gift-${i.cat}`)).join('')}</div>`:''}
  <h3>種類から選ぶ</h3><div class="gift-cats" role="group" aria-label="お返しの種類">${data.categories.map(c=>`<button type="button" data-action="fund-cat" data-cat="${c.id}" aria-pressed="${c.id===cat.id}">${homeIcon(ART[c.id])}<span>${esc(c.name)}</span></button>`).join('')}</div>
  <div class="gift-list">${data.items.filter(i=>i.cat===cat.id).map(i=>tag(i,`<span class="gift-name"><strong>${esc(i.name)}</strong><small>${esc(i.detail)}</small></span>${price(i)}`,'gift')).join('')}</div></section>`;
}
function projectCard(p,data,ui,{now,readonly,sample}){
 const open=ui.project===p.id;
 return `<article class="fund-card ${p.funded?'funded':''}" data-fund="${esc(p.id)}"><div class="board"><div class="board-top"><b>${esc(p.owner)}の募集${sample?'<em class="sample">見本</em>':''}</b><span>${fundUntil(p,now)}</span></div><h2>${esc(p.title)}</h2><p class="fund-sum"><strong class="led amber">${fundRate(p)}</strong><span>${p.funded?kp(p.raised):fundLeft(p)}<small>目標 ${kp(p.goal)}</small></span></p>${fundBar(p)}${p.funded?`<p class="fund-left">${fundLeft(p)}</p>`:''}<p class="fund-people">${p.supporters.length?`支援した人：${p.supporters.map(esc).join('、')}`:'まだ誰も支援していない。最初の1人になれる。'}</p></div>${
  p.mine?'<p class="helper">自分の募集は支援できない。達成した後は、Discordの <code>/kurafan list</code> から早めに締め切って受け取れる。</p>'
  :readonly?'<button type="button" class="hero-cta" disabled>本番の口座をつなぐと支援できる</button>'
  :`<button type="button" class="hero-cta" data-action="fund-open" data-project="${esc(p.id)}" aria-expanded="${open}">${open?'閉じる':'支援する'}</button>${open?rewards(p,data,ui):''}`}</article>`;
}
const RULES=[['1','支援する','お返しは馬・遺物・指名券など。普通に買うより安い'],['2','目標に届く','1人だけの支援でも達成。お返しは持ち物に届き、超えた分も募集した人が受け取れる'],['3','届かなければ','払ったKPは全額戻る']];
/** The page under the tabs. data: null until loaded. */
export function fundPanel(data,{ui={},loading=false,error='',readonly=false,sample=false,now=Date.now()}={}){
 if(!data)return `<div class="fund-empty">${homeIcon('fund')}<p>${error?esc(error):'募集を読み込み中…'}</p>${error?'<button type="button" class="action-btn" data-action="fund-reload">もう一度読み込む</button>':''}</div>`;
 const form=readonly?'':data.canStart?`<details class="panel fund-start"><summary class="card-body">自分の募集を始める</summary><div class="card-body"><label for="fund-title">タイトル（20文字まで）</label><input id="fund-title" class="input" maxlength="20" placeholder="例 新しい馬がほしい" autocomplete="off"><label for="fund-goal">目標のKP（1万〜100万）</label><input id="fund-goal" class="input" type="text" inputmode="numeric" placeholder="例 50000" autocomplete="off"><label for="fund-days">募集する日数</label><select id="fund-days" class="select">${[7,6,5,4,3,2,1].map(n=>`<option value="${n}">${n}日</option>`).join('')}</select><p class="helper">1人月1回。始めた後は変えられない。Discordの全員にお知らせが届く。</p><button type="button" class="action-btn primary" data-action="fund-start">募集を始める</button></div></details>`:'<p class="helper fund-note">今月はもう募集を始めた。次は来月から。</p>';
 return `<div class="fund-page" aria-busy="${loading}">${error?`<p class="helper fund-note" role="alert">${esc(error)}</p>`:''}${data.projects.length?data.projects.map(p=>projectCard(p,data,ui,{now,readonly,sample})).join(''):`<div class="fund-empty">${homeIcon('fund')}<p>いま募集は無い。${data.canStart&&!readonly?'最初の募集を始められる。':''}</p></div>`}${data.projects.some(p=>p.id===ui.project&&!p.mine)?'':catalog(data,ui,readonly)}${form}<ol class="fund-rules">${RULES.map(([n,title,text])=>`<li><b>${n}</b><span><strong>${title}</strong>${text}</span></li>`).join('')}</ol></div>`;
}
/** Free text from the KP boxes: 「5,000 KP」 and full-width digits are fine. */
export const kpNumber=text=>{const s=String(text??'').normalize('NFKC').replace(/[,\sKPkp]/g,'');return /^\d+$/.test(s)?Number(s):NaN;};
