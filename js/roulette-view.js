import {roulettePayout} from './engine.js?v=web-f752f613cf676d55';
export const wheelOrder=[0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];
export const redNumbers=new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
export const covered=(type,choice,n)=>roulettePayout(type,choice,n,100)>0;
export const outcomeAngle=n=>(360-wheelOrder.indexOf(n)*360/37)%360;
/** The rendered wheel has its numbers painted on; this lays the bet's pockets over it (radii follow scripts/roulette-wheel.py). */
export function wheelView(type,choice,numbers=[]){
 const point=(angle,r)=>{const a=(angle-90)*Math.PI/180;return [160+Math.cos(a)*r,160+Math.sin(a)*r].map(v=>v.toFixed(2));};
 return `<svg viewBox="0 0 320 320" role="img" aria-label="0から36のルーレット盤">${wheelOrder.map((n,i)=>{
  const from=(i-.5)*360/37,to=(i+.5)*360/37,selected=type==='numbers'?numbers.includes(n):covered(type,choice,n);
  return `<path data-pocket="${n}" class="wheel-pocket ${selected?'selected':''}" d="M${point(from,95)} L${point(from,136.3)} A136.3 136.3 0 0 1 ${point(to,136.3)} L${point(to,95)} A95 95 0 0 0 ${point(from,95)} Z"/>`;
 }).join('')}</svg>`;
}
/** The ball: on the track before the first spin, in the winning pocket (always at the top) after one. */
export const BALL_TRACK='5.8%',BALL_POCKET='17%';
export const ballView=landed=>`<div class="ball-orbit" aria-hidden="true"><i class="roulette-ball" style="top:${landed?BALL_POCKET:BALL_TRACK}"></i></div>`;
/** It runs against the wheel, falls off the track and bounces into the pocket as the wheel stops. */
export function rollBall(root,duration){
 const orbit=root?.querySelector('.ball-orbit'),ball=orbit?.firstElementChild;if(!ball?.animate)return;
 ball.style.top=BALL_POCKET;
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 orbit.animate([{transform:'rotate(0)'},{transform:'rotate(-1440deg)'}],{duration,easing:'cubic-bezier(.2,.62,.3,1)'});
 ball.animate([{top:BALL_TRACK},{top:BALL_TRACK,offset:.52,easing:'ease-in'},{top:'15.5%',offset:.68,easing:'ease-out'},{top:'11%',offset:.76,easing:'ease-in'},{top:'16.5%',offset:.85,easing:'ease-out'},{top:'14.5%',offset:.91,easing:'ease-in'},{top:BALL_POCKET}],{duration});
}
