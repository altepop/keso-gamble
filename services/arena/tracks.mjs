// 人が動かしたキャラの動きを、1試合1行の数字にまとめる。強さの調整だけに使う。
// 名前・ID・席・時刻は残さない（日付だけ）。ここで失敗しても、試合と支払いには影響させない。
import {MAPS,TICK,RULE_VERSION} from '../../arena/shared/config.js';
const r1=v=>Math.round(v*10)/10,r2=v=>Math.round(v*100)/100;
export function createTracks({save,log=()=>{},today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10)}){
 const seen=new WeakMap();
 const fresh=p=>({x:p.x,y:p.y,alive:0,move:0,still:0,ahead:0,near:0,shots:0,landed:0,hits:0,far:0,sup:0,gad:0,ball:0,lv5:0,burst:0,open:false});
 /** 1コマ進むたびに呼ぶ。 */
 function watch(room){
  const s=room.match;let all=seen.get(s);if(!all)seen.set(s,all=new Map(s.players.filter(p=>!p.cpu).map(p=>[p.id,fresh(p)])));
  for(const e of s.events){const a=all.get(e.type==='hit'?e.by:e.id);if(!a)continue;
   if(e.type==='fire'){a.shots++;a.open=true;if(e.z)a.burst++;}else if(e.type==='super')a.sup++;else if(e.type==='gadget')a.gad++;
   else if(e.type==='hit'){const by=s.players.find(p=>p.id===e.by);a.hits++;a.far+=Math.hypot(by.x-e.x,by.y-e.y);if(a.open){a.landed++;a.open=false;}}}
  const spawn=MAPS[s.mapId].spawn;
  for(const p of s.players){const a=all.get(p.id);if(!a)continue;const d=Math.hypot(p.x-a.x,p.y-a.y);a.x=p.x;a.y=p.y;if(!p.alive||s.tick<=s.hold)continue;
   a.alive++;if(d<1.5)a.move+=d;if(d<.01)a.still++;a.ahead+=(p.y-spawn[p.team].y)/(spawn[1-p.team].y-spawn[p.team].y);
   a.near+=Math.min(20,...s.players.filter(q=>q.alive&&q.team!==p.team).map(q=>Math.hypot(q.x-p.x,q.y-p.y)));if(s.ball?.owner===p.id)a.ball++;if(p.level===5)a.lv5++;}
 }
 /** 試合が終わった時、その人の1行を残す。 */
 function finish(room,id,outcome,foe){
  const s=room.match,p=s.players.find(q=>q.id===id),a=seen.get(s)?.get(id);if(!p||p.cpu||!a||!a.alive)return;const k=p.stats,n=a.alive;
  save({d:today(),v:RULE_VERSION,char:p.char,mode:s.mode,map:s.mapId,foe,outcome,sec:Math.round(s.tick/TICK),alive:r2(n/Math.max(1,s.tick)),move:r1(a.move/n*TICK),still:r2(a.still/n),ahead:r2(a.ahead/n),near:r1(a.near/n),
   shots:a.shots,landed:a.landed,far:a.hits?r1(a.far/a.hits):0,sup:a.sup,gad:a.gad,ball:r2(a.ball/n),lv5:r2(a.lv5/n),burst:a.burst,kills:k.kills,deaths:k.deaths,assist:k.assist,damage:Math.round(k.damage),heal:Math.round(k.heal),goal:k.goal,safe:Math.round(k.safe)});
 }
 const calm=(name,f)=>(...x)=>{try{f(...x);}catch(e){log('tracks failed',name,e.message);}};
 return {watch:calm('watch',watch),finish:calm('finish',finish)};
}
