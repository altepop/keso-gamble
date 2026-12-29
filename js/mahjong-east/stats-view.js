// 成績表: the member's own numbers, counted by the table itself.
const n=x=>Number(x??0),pct=(a,b)=>b?(a*100/b).toFixed(1)+'%':'—',avg=(sum,count)=>count?Math.round(sum/count).toLocaleString('ja-JP'):'—';
const signed=x=>(x>0?'+':x<0?'−':'')+Math.abs(x).toLocaleString('ja-JP');
export function statsView(stats,escape){
 const kinds=[['east','東風'],['hanchan','半荘']].map(([key,name])=>({name,...(stats?.[key]??{})})).filter(k=>k.ranks?.some(Boolean)||k.hands);
 if(!kinds.length)return '';
 const matches=k=>k.ranks.reduce((a,b)=>a+n(b),0);
 const rows=[
  ['対局数',k=>matches(k)+'回'],
  ['平均順位',k=>matches(k)?(k.ranks.reduce((a,x,i)=>a+x*(i+1),0)/matches(k)).toFixed(2)+'位':'—'],
  ['1〜4位の回数',k=>k.ranks.map(n).join('・')],
  ['損得（KP）',k=>signed(n(k.net))],
  ['和了率',k=>pct(k.wins,k.hands)],
  ['放銃率',k=>pct(k.dealt,k.hands)],
  ['リーチ率',k=>pct(k.riichi,k.hands)],
  ['鳴いた率',k=>pct(k.called,k.hands)],
  ['平均打点',k=>avg(k.wonPoints,k.wins)+(k.wins?'点':'')],
  ['平均放銃',k=>avg(k.dealtPoints,k.dealt)+(k.dealt?'点':'')],
 ];
 const best=stats.best;
 return `<section class="asset-card mahjong-stats" aria-label="鬼神卓の成績"><h3>自分の成績</h3><table><thead><tr><th scope="col"></th>${kinds.map(k=>`<th scope="col">${k.name}</th>`).join('')}</tr></thead><tbody>${rows.map(([name,value])=>`<tr><th scope="row">${name}</th>${kinds.map(k=>`<td>${value(k)}</td>`).join('')}</tr>`).join('')}</tbody></table>
 <p>最高打点　<strong>${best?n(best.total).toLocaleString('ja-JP')+'点':'—'}</strong>${best?.yaku?.length?`<small>${best.yaku.map(escape).join('・')}</small>`:''}</p><p>1位の連続　<strong>最高${n(stats.bestStreak)}回</strong>${n(stats.streak)>1?`<small>今${n(stats.streak)}連続</small>`:''}</p>
 <p class="helper">和了率などの割合と最高記録は、${new Date(n(stats.since)).toLocaleDateString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric'})}以降の局から数えています。順位と、参加費の損得は、それより前の対局も入っています。遺物の増減は入りません。</p></section>`;
}
