// Movement on the home and the balance count-up. Presentation only: every amount shown was already settled.
import {countdownText} from './home-view.js?v=web-43ae09fe8cc3567e';
let player=null,played=false;
const calm=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Fills countdowns, the song name and the ticker's place. Runs after each redraw and once a second; asks the server nothing. */
export function paintHome(root,now=Date.now()){
 for(const el of root.querySelectorAll('[data-home-countdown]')){
  const left=Number(el.dataset.homeCountdown)-now,text=countdownText(left);
  if(el.textContent!==text)el.textContent=text;
  el.classList.toggle('last-minute',left<=60000);
 }
 const strip=root.querySelector('.home-music');
 player=document.getElementById('keso-music')??player; // the player sits in the header, so a redraw takes it off the page for a moment
 if(strip){
  strip.hidden=!player;const playing=player?.dataset.playing==='1';
  strip.classList.toggle('playing',playing);
  const set=(selector,text)=>{const el=strip.querySelector(selector);if(el.textContent!==text)el.textContent=text;};
  set('[data-home-music]',player?.dataset.title||'KESO MUSIC');
  if(playing)played=true;
  set('[data-home-music-state]',playing?'再生中':played?'停止中':`音楽${player?.dataset.count?` 全${player.dataset.count}曲`:''}`);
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
// The board's pages: swipe, dots, or a slow turn that stops for three minutes once someone touches it. The page in view survives redraws.
const TURN_MS=9000,HOLD_MS=180000;
let heroKey='',turnAt=0,turned=false; // until something turns the board, news that arrives late still opens on the first page
const pagesOf=track=>[...track.children].filter(el=>!el.inert);
const pageAt=track=>Math.round(track.scrollLeft/Math.max(1,track.clientWidth));
export function showHero(root,index,smooth=!calm()){
 const track=root.querySelector('[data-home-hero]');if(!track)return;
 track.scrollTo({left:index*track.clientWidth,behavior:smooth?'smooth':'instant'});turned=true;turnAt=Date.now()+(smooth?TURN_MS:0);
}
export function holdHero(){turned=true;turnAt=Date.now()+HOLD_MS;}
export function alignHero(root){
 const track=root.querySelector('[data-home-hero]');if(!track)return;
 const pages=pagesOf(track),dots=[...root.querySelectorAll('.hero-dots button')];
 const mark=()=>{if(!track.isConnected||!track.clientWidth)return;const at=pageAt(track)%pages.length;heroKey=pages[at].dataset.heroKey;dots.forEach((dot,i)=>i===at?dot.setAttribute('aria-current','true'):dot.removeAttribute('aria-current'));};
 if(pages.length>1){
  // A copy of the first page after the last one, so turning on from the end never runs backwards through every page.
  const copy=pages[0].cloneNode(true);copy.inert=true;copy.setAttribute('aria-hidden','true');delete copy.dataset.heroKey;track.append(copy);
  let idle=0;track.addEventListener('scroll',()=>{mark();clearTimeout(idle);idle=setTimeout(()=>{if(pageAt(track)>=pages.length)track.scrollTo({left:0,behavior:'instant'});},120);},{passive:true});
  for(const type of ['pointerdown','touchstart','wheel','focusin'])track.addEventListener(type,holdHero,{passive:true});
 }
 const at=turned?Math.max(0,pages.findIndex(p=>p.dataset.heroKey===heroKey)):0;
 if(at)track.scrollTo({left:at*track.clientWidth,behavior:'instant'});
 mark();turnAt||=Date.now()+TURN_MS;
}
/** Called once a second; stays put while the member is reading, has stopped the lines, or prefers no movement. */
export function turnHero(root,stopped,now=Date.now()){
 const track=root.querySelector('[data-home-hero]');
 if(!track||stopped||calm()||now<turnAt||pagesOf(track).length<2)return;
 showHero(root,pageAt(track)+1);
}
/** Stop or restart without a redraw. */
export function setTicker(root,paused){
 const bar=root.querySelector('.home-ticker'),button=bar?.querySelector('button');if(!button)return;
 bar.classList.toggle('paused',paused);button.setAttribute('aria-pressed',String(paused));button.setAttribute('aria-label',paused?'流れを再開':'流れを止める');button.textContent=paused?'▶︎':'❚❚';
}
let shown=null,owner=null,frame=0;
/** The change itself, lifting off the balance. It lives outside the page, so a redraw does not cut it short. */
export const clearFloat=()=>document.querySelector('.kp-float')?.remove();
function floatChange(change){
 clearFloat();const from=document.querySelector('.screen')?.dataset.view;
 // The header's buttons settle a moment after a redraw; measure the balance where it ends up.
 setTimeout(()=>{
  const place=document.querySelector('[data-kp-balance]');if(!place||document.hidden||document.querySelector('.screen')?.dataset.view!==from)return;
  const box=place.getBoundingClientRect(),tip=document.createElement('div');
  tip.className='kp-float '+(change>0?'up':'down');tip.setAttribute('aria-hidden','true');tip.textContent=(change>0?'+':'−')+Math.abs(change).toLocaleString('ja-JP');
  tip.style.left=box.left+box.width/2+'px';tip.style.top=box.bottom+'px';tip.addEventListener('animationend',()=>tip.remove());document.body.append(tip);
 },180);
}
/** Counts the balance pill from the last amount seen to the new one: gold up, red down. quiet: a page was just opened, so nothing moves. */
export function countBalance(root,who,quiet=false){
 const el=root.querySelector('[data-kp-balance]');
 cancelAnimationFrame(frame);
 if(!el){if(owner!==who){shown=null;owner=who;}return;}
 const target=Number(el.dataset.kpBalance),write=n=>{el.textContent=Math.round(n).toLocaleString('ja-JP')+' KP';};
 if(owner!==who||shown===null||calm()||shown===target||quiet){owner=who;shown=target;return;}
 const from=shown,started=performance.now();floatChange(target-from);el.classList.add(target>from?'kp-up':'kp-down');
 const step=now=>{
  const x=Math.min(1,Math.max(0,(now-started)/700));shown=x<1?Math.round(from+(target-from)*(1-(1-x)**3)):target;
  if(!el.isConnected)return;
  write(shown);if(x<1)frame=requestAnimationFrame(step);
 };
 write(from);frame=requestAnimationFrame(step);
}
