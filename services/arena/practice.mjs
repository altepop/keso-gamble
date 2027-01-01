// 練習用のKP台帳のうち、Node版とCloudflare版で同じ部分。本番のKP・D1・Discordにはつながらない。
import {randomUUID} from 'node:crypto';
import {boostOf} from '../valorant-results/src/arena-kp.ts';
/** 倍率の出やすさ（%）。試しやすいよう、本番の 2%・0.1% より大きくしてある。 */
export const LUCK={10:30,100:5};
/** 倍率は試合IDから決まる。出したい倍率のIDを先に用意しておき、試合ごとに1つ使う。 */
export function matchMaker(salt,{luck=LUCK,keep=8,log=()=>{}}={}){
 const stock={1:[],10:[],100:[]};let filling=null;
 const fill=()=>filling??=(async()=>{for(let i=0;i<40000&&Object.values(stock).some(x=>x.length<keep);i++){const id=randomUUID(),x=stock[await boostOf(salt,id)];if(x.length<keep)x.push(id);}})().finally(()=>{filling=null;});
 return {fill,next:()=>{const n=Math.random()*100,k=n<luck[100]?100:n<luck[100]+luck[10]?10:1,id=stock[k].pop()??randomUUID();fill().catch(e=>log('stock failed',e.message));return id;}};
}
export const PAGE_ENV=(label='')=>`window.ARENA_SERVER=location.origin.replace(/^http/,'ws')+'/arena-ws';window.ARENA_KP=location.origin;\n${label?`addEventListener('DOMContentLoaded',()=>{document.title='KESO ARENA テスト版';const h=document.querySelector('.top h1');if(h){h.className='keep';h.insertAdjacentHTML('beforeend','<small>${label}</small>');}});\n`:''}`;
