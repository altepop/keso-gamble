import {prefs,savePref} from './prefs.js?v=web-ee5e5eec87f38480';
import {clips,packs} from './voice-index.js?v=web-ee5e5eec87f38480';

let sound=prefs().voice!==false,ctx,buffers=[],epoch=0,playing=[];
export const voiceOn=()=>sound;
export function stopVoices(){
 epoch++;
 for(const source of playing)try{source.stop();}catch{}
 playing=[];
}
export function warm(){
 if((!sound&&!clicks)||!globalThis.AudioContext)return;
 try{
  ctx??=new AudioContext();
  if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  if(!sound)return;
  packs.forEach((pack,i)=>{
   buffers[i]??=fetch(new URL(pack,import.meta.url)).then(r=>r.arrayBuffer())
     .then(b=>ctx.decodeAudioData(b)).catch(()=>{buffers[i]=null;});
  });
 }catch{}
}
export function toggleVoice(){
 sound=!sound;savePref('voice',sound);
 if(sound)warm();else stopVoices();
 return sound;
}
// A step is a clip of the seat, or [seat,clip] when somebody else speaks.
async function play(seat,keys,preview=false){
 stopVoices();
 if(!sound||!keys.length||globalThis.document?.hidden)return;
 warm();
 const token=epoch,start=performance.now(),steps=keys.map(k=>Array.isArray(k)?k:[seat,k]),audio={};
 for(const [s] of steps)audio[s]??=await buffers[s];
 if(steps.some(([s])=>!audio[s])||epoch!==token||ctx.state!=='running'||(!preview&&performance.now()-start>1200)||globalThis.document?.hidden)return;
 // Never substitute another speaker or play an incomplete amount.
 if(steps.some(([s,k])=>k!=='pause'&&!clips[s]?.[k]))return;
 let at=ctx.currentTime;
 for(const [s,key] of steps){
  if(key==='pause'){at+=.13;continue;}
  const [offset,duration]=clips[s][key];
  const source=ctx.createBufferSource();
  source.buffer=audio[s];source.connect(ctx.destination);
  source.start(at,offset,duration);
  playing.push(source);
  at+=duration+.012;
 }
}
/** The spoken line is the one on screen; an opponent without recordings only shows it. */
const lineKeys=said=>said&&clips[said.seat]?.[said.clip]?['pause',[said.seat,said.clip]]:[];
export function sayLine(said){const keys=lineKeys(said).slice(1);if(keys.length)void play(said.seat,keys);}
export function callVoice(label,seat,clip=''){
 const id={ポン:'pon',チー:'chi',カン:'kan',リーチ:'reach'}[label];
 if(id)void play(seat,[id,...(id==='reach'?lineKeys({seat,clip}):[])]);
}
function amount(n){
 if(clips.every(bank=>bank[n]))return [String(n)];
 return [10000,1000,100].map(unit=>Math.floor(n/unit)%10*unit).filter(Boolean).map(String);
}
// Winner credits include riichi sticks. Only read actual payer debits, including honba.
function amounts(r){
 const {delta:d,winner:w,loser:l,round,tsumo}=r;
 const seat=s=>Number.isInteger(s)&&s>=0&&s<4;
 if(r.tenpai||r.pao||!seat(w)||!Number.isInteger(round)||round<0||
    !Array.isArray(d)||d.length!==4||!Array.from(d).every(x=>Number.isSafeInteger(x)&&x%100===0)||
    d[w]<=0||d.some(x=>x<=-100000))return [];
 const sticks=d.reduce((a,b)=>a+b,0);
 if(sticks<0||sticks%1000)return [];
 if(tsumo===false){
  if(!seat(l)||w===l||d[l]>=0||d.some((v,i)=>i!==w&&i!==l&&v!==0))return [];
  return [-d[l]];
 }
 if(tsumo!==true||l!=null||d.some((v,i)=>i!==w&&v>=0))return [];
 const dealer=round%4,other=d.filter((_,i)=>i!==w&&i!==dealer);
 if(!other.every(x=>x===other[0]))return [];
 if(w===dealer)return [-other[0]];
 if(d[dealer]>=other[0])return [];
 return [-other[0],-d[dealer]];
}
// Each negative delta includes honba. Only the winner's credit includes deposits.
export function scoreLines(r){
 const paid=amounts(r),h=r.honba===undefined?0:r.honba;
 if(!paid.length||!Number.isSafeInteger(h)||h<0)return [];
 const base=paid.map(n=>n-h*(r.tsumo?100:300));
 if(base.some(x=>x<=0))return [];
 return h?[base,paid]:[paid];
}
export function scoreText(r){
 return scoreLines(r).map(line=>line.join('・')+(r.tsumo&&line.length===1?'オール':'')).join('は、');
}
export function payments(r){
 const lines=scoreLines(r);
 return lines.flatMap((line,i)=>{
  const before=i===0&&lines.length===2,all=r.tsumo&&line.length===1;
  const tokens=line.flatMap((n,j)=>{
   const prefix=j?['pause']:[];
   const link=before&&j===line.length-1;
   const key=(all?(link?'allBase':'all'):(link?'base':''))+n;
   if(clips[r.winner][key])return [...prefix,key];
   const suffix=all?[link?'allWa':'all']:link?['wa']:[];
   return [...prefix,...amount(n),...suffix];
  });
  return before?[...tokens,'pause']:tokens;
 });
}
// A recorded sentence can replace the individual clips only on an exact match.
function sentence(r){
 const [base,paid]=scoreLines(r);
 if(!paid||r.honba!==2)return;
 if(!r.tsumo&&base[0]===3900&&paid[0]===4500)return 'ron2';
 if(r.tsumo&&base.length===1&&base[0]===1000&&paid[0]===1200)return 'tsumo1000to1200';
 if(r.tsumo&&base[0]===1000&&base[1]===2000&&paid[0]===1200&&paid[1]===2200)return 'child2';
}
export function resultKeys(r,said=null){
 if(Array.isArray(r.tenpai))return ['draw'];
 const w=r.winner;
 if(![0,1,2,3].includes(w)||typeof r.tsumo!=='boolean'||
   (r.tsumo?r.loser!=null:(![0,1,2,3].includes(r.loser)||r.loser===w)))return [];
 const points=payments(r);
 const whole=sentence(r);
 const call=whole?[whole]:[r.tsumo?'tsumo':'ron',...(points.length?['pause',...points]:[])];
 return [...call,
  ...lineKeys(said)];
}
export const announceResult=(r,said)=>play(r.tenpai?0:r.winner,resultKeys(r,said));
let heard=0;
export function previewVoice(seat,kind){
 if(![0,1,2,3].includes(seat))return;
 // One recorded line after another.
 if(kind==='line'){const all=Object.keys(clips[seat]).filter(k=>k.includes('-'));if(all.length)void play(seat,[all[heard++%all.length]],true);return;}
 if(['tsumo1000to1200','child2','ron2','iro'].includes(kind))void play(seat,[kind],true);
}

// Short felt impact followed by a smaller edge contact. Keep separate from speech.
let clicks=prefs().tiles!==false,impacts=[];
export const tileSoundOn=()=>clicks;
export function toggleTiles(){
 clicks=!clicks;savePref('tiles',clicks);
 if(clicks)warm();
 return clicks;
}
function impact(variant){
 const hz=ctx.sampleRate,b=ctx.createBuffer(1,Math.ceil(hz*.105),hz),x=b.getChannelData(0);
 let seed=8129+variant,low=0;
 for(let n=0;n<x.length;n++){
  const t=n/hz;
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  const noise=seed/2147483648-1;
  low+=.36*(noise-low);
  const knock=u=>u<0?0:Math.min(1,u*6000)*(
   .46*low*Math.exp(-u*340)+.16*(noise-low)*Math.exp(-u*850)
   +.20*Math.sin(2*Math.PI*316*u)*Math.exp(-u*105)
   +.19*Math.sin(2*Math.PI*(1780+variant*51)*u)*Math.exp(-u*220)
   +.14*Math.sin(2*Math.PI*(3330-variant*75)*u)*Math.exp(-u*300));
  x[n]=knock(t)+.33*knock(t-.010-variant*.001);
 }
 return b;
}
export function tileClack(seat,id){
 if(!clicks||globalThis.document?.hidden||!Number.isInteger(id))return;
 warm();
 if(ctx?.state!=='running')return;
 try{
  const source=ctx.createBufferSource(),v=id%3;
  source.buffer=impacts[v]??=impact(v);
  const gain=ctx.createGain();
  gain.gain.value=[.79,.67,.61,.67][seat];
  source.connect(gain);
  if(ctx.createStereoPanner){
   const pan=ctx.createStereoPanner();
   pan.pan.value=[0,.45,0,-.45][seat];
   gain.connect(pan);pan.connect(ctx.destination);
  }else gain.connect(ctx.destination);
  source.start();
 }catch{}
}
