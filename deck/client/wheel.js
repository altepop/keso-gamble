// ルーレットの演出。出目はもう決まっていて、盤はそこへ止まるだけ。押すと飛ばせる。
import {WHEEL} from '../shared/cards.js';
import {play} from './sound.js';
const box=document.getElementById('wheel'),still=matchMedia('(prefers-reduced-motion: reduce)'),N=WHEEL.length,A=360/N,at=(d,r)=>{const a=(d-90)*Math.PI/180;return `${(100+r*Math.cos(a)).toFixed(2)} ${(100+r*Math.sin(a)).toFixed(2)}`;};
const COLORS={0:'#22313f',1:'#5b7f95',2:'#f4efe2',3:'#f2b632',5:'#dd3a2a'};
const disc=`<svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="98" fill="#14202c"/><g class="disc">${WHEEL.map((n,i)=>`<path d="M100 100L${at(i*A-A/2,90)}A90 90 0 0 1 ${at(i*A+A/2,90)}Z" fill="${COLORS[n]}" stroke="#14202c" stroke-width="2"/><text x="100" y="40" transform="rotate(${i*A} 100 100)" fill="${n===2||n===3?'#14202c':'#fff'}">${n}</text>`).join('')}<circle cx="100" cy="100" r="17" fill="#14202c"/></g><path d="M100 22L90 0H110Z" fill="#fff" stroke="#14202c" stroke-width="3"/></svg>`;
const queue=[];let busy=false;
export function spin(e,name){queue.push([e,name]);if(!busy)next();}
export const spinning=()=>busy;
async function next(){
 const job=queue.shift();if(!job){busy=false;box.hidden=true;return;}busy=true;const [e,name]=job;
 box.innerHTML=`<div class="spin"><p>${name}が回した</p>${disc}<strong aria-hidden="true"></strong></div>`;box.hidden=false;
 const g=box.querySelector('.disc'),out=box.querySelector('strong');let skip,ticks=null;const tap=new Promise(r=>{skip=r;});box.onclick=()=>skip(true);const wait=ms=>Promise.race([tap,new Promise(r=>setTimeout(r,ms))]);
 const end=360*4-e.at*A;
 if(still.matches)g.style.transform=`rotate(${end}deg)`;
 else{const a=g.animate([{transform:'rotate(0deg)'},{transform:`rotate(${end}deg)`}],{duration:1100,easing:'cubic-bezier(.12,.7,.2,1)',fill:'forwards'});ticks=setInterval(()=>play('tick'),90);await wait(1100);clearInterval(ticks);a.finish();}
 const lose=e.bust&&e.n<2;out.textContent=e.n===5?'大当たり！ 5':lose?`${e.n}　はずれ`:String(e.n);out.className=e.n===5?'jp':lose?'lose':'';play(e.n===5?'hit':lose?'bad':'coin');await wait(still.matches?900:650);next();
}
