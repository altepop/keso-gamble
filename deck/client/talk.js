// 住民のひとこと。届いた記録から場面を見つけて、その人の名前の下に吹き出しを出すだけ。勝負には関係しない。
import {resident} from '../shared/residents.js';
const box=document.getElementById('talk');let used=new Set(),turn='',timer=null,wait=null;
export function hush(){used=new Set();turn='';clearTimeout(timer);clearTimeout(wait);box.hidden=true;}
/** 終わった時の言葉。 */
export const last=(who,won)=>resident(who)?.say[won?3:4]??'';
function show(seat,text){
 const li=document.querySelector(`.foes [data-seat="${seat}"]`);if(!li)return;const r=li.getBoundingClientRect(),c=r.left+r.width/2;
 box.textContent=text;box.hidden=false;const w=box.offsetWidth,x=Math.max(8,Math.min(innerWidth-w-8,c-w/2));Object.assign(box.style,{left:x+'px',top:r.bottom+7+'px'});box.style.setProperty('--tip',Math.max(12,Math.min(w-12,c-x))+'px');
 box.classList.remove('pop');void box.offsetWidth;box.classList.add('pop');clearTimeout(timer);timer=setTimeout(()=>{box.hidden=true;},2600);
}
/** [席, 場面]。0＝長い番、1＝いい買い物か大当たり、2＝やられた。後に見つけたものほど目立つ。 */
function scene(view,fresh,log){
 let hit=null,cur=view.turn.seat;const at=log.findLastIndex(e=>e.k==='turn'),now=log.slice(at+1);
 for(const e of fresh){
  if(e.k==='turn'){cur=e.s;continue;}
  if(e.k==='play'&&!e.again&&e.s===view.turn.seat&&now.filter(x=>x.k==='play'&&!x.again&&x.s===e.s).length>=4)hit??=[e.s,0];
  if(e.k==='spin'&&e.n===5||e.k==='buy'&&(e.c[0]==='town'||e.c[0]==='taba'))hit=[e.s,1];
  if(e.k==='bust')hit=[e.s,2];if(e.k==='push')hit=[e.to,2];
  if(e.s!==cur&&(e.k==='gain'&&e.c?.[0]==='shaku'||e.k==='trash'||e.k==='discard'))hit=[e.s,2];
 }return hit;
}
export function bark(view,fresh,members){
 if(view.over){clearTimeout(wait);box.hidden=true;return;}
 const hit=scene(view,fresh,view.log);if(!hit)return;const [seat,kind]=hit,who=members[seat]?.who,key=view.turn.no+':'+view.turn.seat;if(!who||turn===key)return;
 const text=resident(who)?.say[kind].split('|').find(t=>!used.has(who+t));if(!text)return;used.add(who+text);turn=key;
 // ルーレットが回っている間は、止まるまで待つ。
 clearTimeout(wait);wait=setTimeout(()=>show(seat,text),fresh.some(e=>e.k==='spin')?1700:120);
}
