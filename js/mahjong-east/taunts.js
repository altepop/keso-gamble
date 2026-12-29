// What the three opponents say, twenty lines each, text only: seat 1 from the distance meme, seat 2 from the song 元ダイヤ, seat 3 from コメ天.
export const TAUNTS=[null,
 {riichi:['良かったこの距離で','この距離やったら、もう逃げられへんねぇ','やめろ！そこは…リーチや','兄さん、その距離はあかーん！','クイヤ。リーチや'],
  ron:['兄さん…あかーん！','そこはあかんゆーとるやろ','最後の餃子、もろときますわ','やめろ！そこは…当たりや！','ええ距離で切ってくれましたねぇ'],
  win:['良かったこの距離で。ほんまに','うおw　引けてもうた','クイヤ！　もろたで','続きまして、次の局行ってみましょか'],
  lost:['しばくぞ！','うおwやめてね','兄さん…今のは近すぎますって','やめろ！そこは…僕の点棒！'],
  top:['良かった、このトップの距離で','じゃああの、次の卓行ってみましょか']},
 {riichi:['V！　D！　K！　リーチ！','爆盛り！　爆盛り！','ダイヤに戻るだけ','あの日の輝きを、まだ覚えてる','もっ　もっ　もっ　もっ'],
  ron:['元ダイヤイヤイヤイヤ！','プラチナチナチナチナ！','爆盛り！　でもまだプラチナ！','V！　D！　K！　ロン！','一度は触れたな、その牌に'],
  win:['ダイヤイヤイヤイヤ！','昨日も！　今日も！　明日もアガる！','ダイヤに戻るだけ。いつ？　今！','プラ！　プラ！　プラ！　プラス！'],
  lost:['チナチナチナチナ……','昨日も！　今日も！　プラチナ！','今は届かない……','ダイヤは寝ます'],
  top:['V！　D！　K！　今日だけダイヤ！','ダイヤは寝ます。トップのまま']},
 {riichi:['お待たせしました、復帰します','そこはオリだろ、You, ya geek','お口は魂天！　おててはリーチ！','押しても裏目、オリても裏目だぞ','あれ切れ、これ切れ、当たり切れ'],
  ron:['そこはオリだろ','テレビは全部、見えてんだ','おまえのはミス、俺のは実力','なんでそれ切る　You, ya geek','いつものお席、空いてます'],
  win:['絶好調の、コメ天様','コメ天昇段、おめでとう','引退、日帰りだったわ','お口は魂天！　おてても魂天！'],
  lost:['降段したので、引退します','俺のは裏目なんだよ','なんで鳴く。今のは事情がある','組織に、狙われている'],
  top:['ラスの予約は、してねえよ','おかえり！　トップのコメ天です']}];
/** The table is redrawn all the time: one moment keeps its line, and a line is not repeated until the others were used. */
export function taunt(state,seat,kind,moment){
 const lines=TAUNTS[seat]?.[kind];if(!lines)return '';
 const said=state.said??={},key=seat+kind+':'+moment;
 if(said[key])return said[key];
 const used=said[seat+kind]??=[];if(used.length>=lines.length)used.length=0;
 const free=lines.filter(x=>!used.includes(x)),line=free[Math.abs(Math.trunc(moment))%free.length];
 used.push(line);return said[key]=line;
}
/** Who speaks when a hand ends: the winner, or whoever the member just beat. Null after a draw. */
export function endTaunt(state,r){
 if(r.tenpai||!Number.isInteger(r.winner))return null;
 const seat=r.winner||r.loser||1+r.number%3,kind=!r.winner?'lost':r.loser===0?'ron':'win';
 const line=taunt(state,seat,kind,r.number*7+Math.abs(r.delta[0])/100);
 return line?{seat,line,clip:clipOf(seat,line)}:null;
}
/** The opponent that finished first, on the final result. */
export function topTaunt(state,scores){
 const seat=scores.reduce((a,x,i)=>x>scores[a]?i:a,0),line=taunt(state,seat,'top',scores[seat]/100);
 return line?{seat,line,clip:clipOf(seat,line)}:null;
}
/** The recording of a line is named after its place, such as riichi-0. */
export function clipOf(seat,line){
 for(const [kind,lines] of Object.entries(TAUNTS[seat]??{}))if(lines.includes(line))return kind+'-'+lines.indexOf(line);
 return '';
}
