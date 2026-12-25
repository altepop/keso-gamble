// Movement on the home and the balance count-up. Presentation only: every amount shown was already settled.
import {countdownText} from './home-view.js?v=web-1c5ec8c0559c1c1e';
const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Fills countdowns, the song name and the ticker's place. Runs after each redraw and once a second; asks the server nothing. */
export function paintHome(root,now=Date.now()){
 for(const el of root.querySelectorAll('[data-home-countdown]')){
  const left=Number(el.dataset.homeCountdown)-now,text=countdownText(left);
  if(el.textContent!==text)el.textContent=text;
  el.classList.toggle('last-minute',left<=60000);
 }
 const strip=root.querySelector('.home-music'),player=document.getElementById('keso-music');
 if(strip){
  strip.hidden=!player;const playing=player?.dataset.playing==='1';
  strip.classList.toggle('playing',playing);
  const set=(selector,text)=>{const el=strip.querySelector(selector);if(el.textContent!==text)el.textContent=text;};
  set('[data-home-music]',player?.dataset.title||'KESO MUSIC');
  set('[data-home-music-state]',playing?'再生中':`音楽${player?.dataset.count?` 全${player.dataset.count}曲`:''}`);
  set('[data-music=play]',playing?'❚❚':'▶︎');strip.querySelector('[data-music=play]').setAttribute('aria-label',playing?'一時停止':'再生');
 }
}
/** The strip's keys press the player's own buttons, so there is one place that plays music. */
export function pressMusic(root,key){
 document.querySelector({play:'#music-play',next:'#music-next'}[key]??'#keso-music .music-open')?.click();
 setTimeout(()=>paintHome(root),200);
}
/** A redraw replaces the ticker element; starting it at the clock's phase keeps the line where it was. */
export function alignTicker(root,at=Date.now()){
 const track=root.querySelector('[data-home-ticker]');if(!track)return;
 const span=parseFloat(track.style.getPropertyValue('--ticker'))*1000;track.style.animationDelay=-(at%span)+'ms';
}
let shown=null,owner=null,frame=0;
/** Counts the balance pill from the last amount seen to the new one: gold up, red down. */
export function countBalance(root,who){
 const el=root.querySelector('[data-kp-balance]');
 cancelAnimationFrame(frame);
 if(!el){if(owner!==who){shown=null;owner=who;}return;}
 const target=Number(el.dataset.kpBalance),write=n=>{el.textContent=Math.round(n).toLocaleString('ja-JP')+' KP';};
 if(owner!==who||shown===null||calm()||shown===target){owner=who;shown=target;return;}
 const from=shown,started=performance.now();el.classList.add(target>from?'kp-up':'kp-down');
 const step=now=>{
  const x=Math.min(1,Math.max(0,(now-started)/700));shown=x<1?Math.round(from+(target-from)*(1-(1-x)**3)):target;
  if(!el.isConnected)return;
  write(shown);if(x<1)frame=requestAnimationFrame(step);
 };
 write(from);frame=requestAnimationFrame(step);
}
