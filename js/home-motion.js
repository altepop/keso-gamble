// Movement on the home and the balance count-up. Presentation only: every amount shown was already settled.
import {countdownText,flashView} from './home-view.js?v=web-8e7af63ebd92b0bf';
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
  const text=playing?'再生中：'+player.dataset.title:'♫ 音楽を流す'+(player?.dataset.count?`（全${player.dataset.count}曲）`:''),label=strip.querySelector('[data-home-music]');
  if(label.textContent!==text)label.textContent=text;
 }
}
/** A redraw replaces the ticker element; starting it at the clock's phase keeps the line where it was. */
export function alignTicker(root,at=Date.now()){
 const track=root.querySelector('[data-home-ticker]');if(!track)return;
 const span=parseFloat(track.style.getPropertyValue('--ticker'))*1000;track.style.animationDelay=-(at%span)+'ms';
}
/** 速報 across the middle of the screen, once. It never takes a tap and leaves by itself. */
export function flashWin(win,sample){
 document.querySelector('.home-flash')?.remove();
 const el=document.createElement('div');el.className='home-flash';el.setAttribute('role','status');el.innerHTML=flashView(win,sample);
 document.body.append(el);setTimeout(()=>el.remove(),calm()?4000:7000);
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
