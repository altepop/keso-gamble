// Operator only: how a member plays at 鬼神卓, and their latest finished match as text.
import {escapeHTML} from './progression-views.js?v=web-334f553a81a472aa';
import {habitView} from './mahjong-east/habit-view.js?v=web-334f553a81a472aa';
import {statsView} from './mahjong-east/stats-view.js?v=web-334f553a81a472aa';
export const reviewText=r=>[r.record,'傾向:'+JSON.stringify(r.stats)].filter(Boolean).join('\n');
export function privateMahjongPanel(list,review,note=''){
 const day=at=>new Date(at).toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
 const rows=list?list.map(m=>'<button type="button" class="action-btn" data-action="private-mahjong-member" data-member="'+escapeHTML(m.user)+'">'+escapeHTML(m.name)+'　'+m.matches+'試合　最後 '+day(m.at)+'</button>').join('')||'<p>まだ対局がありません。</p>':'';
 const shown=review?'<h2>'+escapeHTML(review.member.name)+'</h2>'+(review.stats?statsView(review.stats,escapeHTML)+habitView(review.stats,escapeHTML,{shared:false}):'<p>成績はまだありません。</p>')+'<h3>直近の牌譜と傾向</h3><p class="helper">'+(review.record?'下の文字に、最後に終わった1試合と傾向の数字が入っています。':'牌譜は残っていません。傾向の数字だけです。')+'</p><button type="button" class="action-btn primary" data-action="private-mahjong-copy">コピー</button>'+(note?'<p role="status">'+escapeHTML(note)+'</p>':'')+'<textarea class="mahjong-record" readonly rows="4" aria-label="直近の牌譜と傾向">'+escapeHTML(reviewText(review))+'</textarea>':'';
 return '<details class="asset-card private-mahjong"'+(list?' open':'')+'><summary>みんなの鬼神卓</summary><button type="button" class="action-btn" data-action="private-mahjong">'+(list?'一覧を更新':'一覧を開く')+'</button>'+rows+shown+'</details>';
}
