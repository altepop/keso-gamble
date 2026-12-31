// 打ち方の傾向 on the screen: the style's name, five numbers, the member's ways of discarding, and the yaku they win with.
import {pageBoard,lampBar} from '../page-board.js?v=web-45139c74beec3f43';
import {readHabit,AXES,HABIT_HANDS,HABIT_SETTLED} from './habit.js?v=web-45139c74beec3f43';
const MEANING=[['攻め','リーチの多さと、リーチを受けても押す割合'],['速さ','テンパイの早さと、テンパイした局の多さ'],['打点','上がった時の点数と、ドラを残す割合'],['鳴き','ポン・チーをした局の多さ'],['守り','振り込みの少なさと、安全な牌を選ぶ割合']];
const at=(i,r)=>{const a=-Math.PI/2+i*2*Math.PI/5;return [150+Math.cos(a)*r,122+Math.sin(a)*r].map(n=>n.toFixed(1)).join(',');};
function chart(axes){
 const ring=r=>'<polygon points="'+AXES.map((_,i)=>at(i,r)).join(' ')+'"/>',tip=k=>Math.max(4,axes[k]*.84);
 const spots=[[150,14],[238,78],[214,214],[86,214],[62,78]],anchor=['middle','start','start','end','end'];
 return '<svg class="habit-chart" viewBox="0 -8 300 230" role="img" aria-label="'+AXES.map(([k,n])=>n+axes[k]).join('、')+'"><g fill="none" stroke="#31466b">'+[21,42,63].map(ring).join('')+'<g stroke-width="2.5">'+ring(84)+'</g>'+AXES.map((_,i)=>'<path d="M150 122L'+at(i,84).replace(',',' ')+'"/>').join('')+'</g><polygon points="'+AXES.map(([k],i)=>at(i,tip(k))).join(' ')+'" fill="#ffae1a" fill-opacity=".32" stroke="#ffc53d" stroke-width="3" stroke-linejoin="round"/>'+
  AXES.map(([k],i)=>{const [x,y]=at(i,tip(k)).split(',');return '<circle cx="'+x+'" cy="'+y+'" r="4" fill="#ffc53d"/>';}).join('')+
  AXES.map(([k,n],i)=>'<text x="'+spots[i][0]+'" y="'+spots[i][1]+'" text-anchor="'+anchor[i]+'" fill="#c3cede" font-size="13" font-weight="700">'+n+'<tspan dx="5" fill="#ffc53d" font-size="21" font-weight="900">'+axes[k]+'</tspan></text>').join('')+'</svg>';
}
const yakuBoard=(yaku,escape)=>yaku.length?'<section class="habit-block" aria-label="上がった役"><h3>上がった役<span>'+yaku.length+'種類</span></h3><ul class="habit-yaku">'+yaku.map(([n,c])=>'<li><b>'+escape(n)+'</b>'+lampBar(Math.round(c/yaku[0][1]*100),escape(n)+' '+c+'回')+'<strong>'+c+'回</strong></li>').join('')+'</ul></section>':'';
export function habitView(stats,escape,{busy=false,note='',shared=true}={}){
 if(!stats)return '';
 const h=readHabit(stats.habit),board=x=>pageBoard({icon:'mahjong',label:'打ち方の傾向',...x});
 if(!h?.ready){
  const hands=h?.hands??0;
  return '<section class="mahjong-habit" aria-label="打ち方の傾向">'+board({title:'あなたの型が出るまで',value:'あと'+(HABIT_HANDS-hands)+'局',note:'鬼神卓で打つと、型の名前と打ち方のくせが分かる。'+(hands?'':'次の局から数える。'),extra:lampBar(Math.floor(hands/HABIT_HANDS*100),HABIT_HANDS+'局のうち'+hands+'局')})+yakuBoard(h?.yaku??[],escape)+'</section>';
 }
 return '<section class="mahjong-habit" aria-label="打ち方の傾向"><section class="page-board habit-board"><div class="board-top"><b>打ち方の傾向</b><span>'+h.hands.toLocaleString('ja-JP')+'局の記録'+(h.settled?'':'・仮の型')+'</span></div><div class="habit-main"><div class="habit-type"><h2><span class="led amber">'+h.name+'</span></h2><p>'+h.line+(h.settled?'':'<br>あと'+(HABIT_SETTLED-h.hands)+'局で「仮」が取れる。それまでは変わりやすい。')+'</p></div>'+chart(h.axes)+'</div>'+
  (shared?'<button type="button" class="hero-cta" data-action="mahjong-habit-share"'+(busy?' disabled':'')+'>Discordに貼る</button><p class="habit-note" role="status">'+escape(note||'稼ぎchに、型と数字が載る。通知は飛ばない。')+'</p>':'')+'</section>'+
  (h.notes.length?'<section class="habit-block" aria-label="打牌のくせ"><h3>打牌のくせ</h3><div class="habit-facts">'+h.notes.map(x=>'<div><b>'+x.label+'</b><strong class="led amber">'+x.value+'</strong>'+(x.bar===null?'':lampBar(Math.round(x.bar*100),x.label+' '+x.value))+'<small>'+x.hint+'</small></div>').join('')+'</div></section>':'')+yakuBoard(h.yaku,escape)+
  '<details class="habit-help"><summary>5つの数字の見方</summary><dl>'+MEANING.map(([n,t])=>'<dt>'+n+'</dt><dd>'+t+'</dd>').join('')+'</dl><p>高いほど、その打ち方が多い。上手さの点数ではない。</p></details></section>';
}
