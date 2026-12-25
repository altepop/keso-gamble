// 決闘 skill, shown like a sports game's results: one number per game. Pure markup from the server's own records.
import {DUEL_GAME_NAMES,DUEL_PICKUP_MULTIPLE,duelPickupGame} from './duel-bonus.js?v=web-6c74319167296876';
import {homeIcon} from './home-icons.js?v=web-6c74319167296876';
import {lampBar} from './page-board.js?v=web-6c74319167296876';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const count0=v=>Math.max(0,Math.floor(Number(v)||0));
/** Skill per game, the number in front. A game has one number for CPU matches and one for people; the higher one leads.
 *  The bar runs to the next hundred, and 1,000 is marked プロ. Display only: points come from the server's receipts. */
export const SKILL_PRO=1000;
/** sample: a made-up record for the demo, marked as one. */
export function duelSkillBoard({live=false,sample=null,progress=null,busy=false,error='',now=Date.now()}={}){
 if(!live&&sample)progress=sample;else sample=null;
 const loaded=(live||sample)&&Array.isArray(progress?.skills),pickup=duelPickupGame(now);
 const row=(mode,game)=>{const s=progress.skills.find(x=>x.mode===mode&&x.game===game);return {mode,points:count0(s?.points),games:count0(s?.verified_games),wins:count0(s?.wins)};};
 // Strongest first; the wide first place is the member's best game.
 const best=([game])=>loaded?Math.max(row('pve',game).points,row('pvp',game).points):0,games=Object.entries(DUEL_GAME_NAMES).sort((a,b)=>best(b)-best(a));
 const card=([game,label])=>{
  if(!loaded)return '<button type="button" class="skill-card" data-duel-skill="'+game+'">'+homeIcon(game)+'<b>'+esc(label)+'</b><strong class="led amber">--</strong></button>';
  const cpu=row('pve',game),people=row('pvp',game),top=people.points>cpu.points?people:cpu,other=top===cpu?people:cpu,next=(Math.floor(top.points/100)+1)*100,name=m=>m==='pve'?'CPU戦':'対人戦';
  return '<button type="button" class="skill-card" data-duel-skill="'+game+'" aria-label="'+esc(label)+' '+name(top.mode)+'の熟練度 '+top.points+'">'+homeIcon(game)+'<b>'+esc(label).replace(/カード|ブラフ/,'$&<wbr>')+(top.points>=SKILL_PRO?'<em>プロ</em>':'')+(game===games[0][0]&&top.points?'<em>得意</em>':'')+'</b><strong class="led amber">'+top.points.toLocaleString('ja-JP')+'</strong>'+
   lampBar(top.points%100,'次の'+next+'まで')+'<small>'+(top.points?name(top.mode)+' '+top.games+'戦'+top.wins+'勝・'+next.toLocaleString('ja-JP')+'まであと'+(next-top.points)+(other.points?'<br>'+name(other.mode)+' '+other.points:''):'最初の1勝を取りに行く')+'</small></button>';
 };
 return '<section class="skills" aria-labelledby="skills-title"><div class="skills-head"><h2 id="skills-title">種目ごとの熟練度'+(sample?'<em class="sample">見本</em>':'')+'</h2><p>'+(loaded?'勝つほど上がり、負けても下がらない。'+SKILL_PRO.toLocaleString('ja-JP')+'でプロ。':!live?'KP口座をつなぐと、自分の数字が出る。':busy?'読み込み中…':error?'読み込めなかった。モードを開くと遊べる。':'読み込み中…')+'</p></div>'+
  '<button type="button" class="skills-pickup" data-duel-skill="'+pickup+'" data-duel-skill-mode="pvp">'+homeIcon(pickup)+'<span><small>今週の対人戦</small><b>'+DUEL_GAME_NAMES[pickup]+'</b></span><strong class="led amber">ボーナス'+DUEL_PICKUP_MULTIPLE+'倍</strong></button>'+
  '<div class="skills-grid">'+games.map(card).join('')+'</div></section>';
}
/** After a match, like a results screen: the new number, what it rose by, and the hundred it passed. */
export function skillUp(game,summary){
 if(!summary)return '<p>熟練度：記録を取得できないため増減未確認</p>';
 const points=count0(summary.points),delta=summary.delta===null?null:Number(summary.delta),passed=delta>0&&Math.floor(points/100)>Math.floor((points-delta)/100)?Math.floor(points/100)*100:0;
 return '<div class="skill-up">'+homeIcon(game)+'<div><small>'+esc(DUEL_GAME_NAMES[game]??'')+'の熟練度</small><p><strong class="led amber">'+points.toLocaleString('ja-JP')+'</strong>'+(delta===null?'':'<em class="'+(delta>0?'up':'')+'">'+(delta>0?'+'+delta:'変わらず')+'</em>')+'</p>'+lampBar(points%100,'次の'+((Math.floor(points/100)+1)*100)+'まで')+(passed?'<b>'+(passed>=SKILL_PRO&&points-delta<SKILL_PRO?'1,000を突破。プロになった！':passed.toLocaleString('ja-JP')+'を突破！')+'</b>':'')+'</div></div>';
}
