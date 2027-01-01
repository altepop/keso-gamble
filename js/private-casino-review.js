// Operator only: what the casino really took and paid.
import {escapeHTML} from './progression-views.js?v=web-ee5e5eec87f38480';
const kp=n=>Number(n).toLocaleString('ja-JP'),signed=n=>(n>0?'+':n<0?'−':'±')+kp(Math.abs(n));
const back=x=>x.bet?((x.bet+x.net)/x.bet*100).toFixed(1)+'%':'—';
const table=(head,rows)=>'<div class="review-scroll"><table><thead><tr>'+head.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(([first,...rest])=>'<tr><th scope="row">'+first+'</th>'+rest.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const sums=(title,list)=>'<h3>'+title+'</h3>'+table([title.replace('ごと',''),'回数','差し引き','戻り'],list.map(x=>[escapeHTML(x.name),kp(x.rounds),signed(x.net),back(x)]));
/** Three standard deviations: about one member in 700 gets there by luck alone. */
export const luckText=m=>m.sigma>=3?'確率より勝ちすぎ':m.sigma<=-3?'確率より負けすぎ':'運の範囲';
export const casinoReviewText=r=>'カジノ収支:'+JSON.stringify(r);
export function privateCasinoReview(review,note=''){
 const pick='<div class="action-row">'+[[1,'1日'],[7,'7日'],[30,'30日']].map(([d,l])=>'<button type="button" class="action-btn" data-action="private-casino-review" data-days="'+d+'" aria-pressed="'+(review?.days===d)+'">'+l+'</button>').join('')+'</div>';
 const body=!review?'':!review.games.length?'<p>この期間の記録はありません。</p>':
  sums('ゲームごと',review.games)+sums('メンバーごと',review.members)+
  (review.mines.length?'<h3>マインズの運</h3><p class="helper">開けたマスごとの確率から、地雷を何回踏むはずだったかを出しています。賭け方や降り方では変わりません。</p>'+
   table(['名前','判定','踏んだ／はず','回数','差し引き'],review.mines.map(m=>[escapeHTML(m.name),luckText(m),kp(m.hits)+'／'+m.expected,kp(m.rounds),signed(m.net)]))+
   (review.top.length?'<h3>マインズの大きな勝ち</h3>'+table(['名前','勝ち','賭け金','地雷・開けた'],review.top.map(t=>[escapeHTML(t.name),signed(t.net),kp(t.bet),t.mines+'個・'+t.opened+'マス'])):''):'')+
  (review.forced?'<p class="helper">裏モードの'+kp(review.forced.rounds)+'回（'+signed(review.forced.net)+' KP）は、上の数字に入れていません。</p>':'')+
  '<button type="button" class="action-btn" data-action="private-casino-review-copy">この数字をコピー</button>'+(note?'<p role="status">'+escapeHTML(note)+'</p><textarea readonly rows="3" aria-label="カジノの収支の数字">'+escapeHTML(casinoReviewText(review))+'</textarea>':'');
 return '<details class="asset-card private-casino-review"'+(review?' open':'')+'><summary>カジノの収支</summary>'+pick+body+'</details>';
}
