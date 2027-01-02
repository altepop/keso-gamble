// 効果音。音のファイル（se.mp3）を読み終わるまでと、読めなかった時は、その場で合成した音を代わりに鳴らす。最初の操作までは音の装置を起動しない。
import {AT,MARK} from './se.js';
let ctx=null,out=null,volume=.5,bank=null,zero=0,loading=null,spot=null;
export function unlock(){if(!ctx){const C=window.AudioContext??window.webkitAudioContext;if(!C)return;try{ctx=new C();out=ctx.createGain();const c=ctx.createDynamicsCompressor();c.threshold.value=-14;c.ratio.value=6;c.attack.value=.003;c.release.value=.12;out.connect(c).connect(ctx.destination);load();}catch{ctx=null;return;}}setVolume(volume);if(ctx.state==='suspended')ctx.resume().catch(()=>{});}
/** 音の装置。曲も同じものを使う。 */
export const context=()=>ctx;
// 画面を離れている間は、曲も効果音も止める。
globalThis.document?.addEventListener('visibilitychange',()=>{if(!ctx)return;(document.hidden?ctx.suspend():ctx.resume()).catch(()=>{});});
const get=async()=>{const r=await fetch(new URL('se.mp3',import.meta.url));if(!r.ok)throw Error(r.status);return r.arrayBuffer();};
/** 画面が落ち着いてから先に取り寄せておく。最初の試合から本物の音が鳴るように。 */
export const warm=()=>loading??=get().catch(()=>null);
/** MP3は読み込む機種によって頭が少しずれる。入れてある合図の音を探し、そこを基準に位置を決める。 */
async function load(){const raw=await warm();if(!raw)return;try{const b=await new Promise((ok,no)=>{const p=ctx.decodeAudioData(raw,ok,no);p?.catch?.(no);}),d=b.getChannelData(0),n=Math.min(d.length,Math.round(b.sampleRate*.3));let i=0;while(i<n&&Math.abs(d[i])<.3)i++;if(i===n)return;zero=i/b.sampleRate-MARK;bank=b;}catch{}}
/** このあと鳴らす音の場所。自分から見た右への距離と、離れ具合。null なら真ん中でそのまま。 */
export const place=p=>{spot=p;};
function sample(name,{rate=1}={}){
 const s=ctx.createBufferSource(),g=ctx.createGain(),[at,len]=AT[name],t=ctx.currentTime;s.buffer=bank;s.playbackRate.value=rate;
 g.gain.value=spot?Math.max(.22,Math.min(1,1-(spot.d-5)/14)):1;let end=s.connect(g);
 if(spot&&ctx.createStereoPanner){const p=ctx.createStereoPanner();p.pan.value=Math.max(-.7,Math.min(.7,spot.x/11));end=end.connect(p);}
 end.connect(out);s.start(t,Math.max(0,zero+at-.004),len+.03);
}
export function setVolume(v){volume=v;if(out)out.gain.value=v*v;}
function tone(f0,f1,len,{type='square',gain=.2,at=0}={}){
 const t=ctx.currentTime+at,o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t+len);
 g.gain.setValueAtTime(gain,t);g.gain.exponentialRampToValueAtTime(.001,t+len);o.connect(g).connect(out);o.start(t);o.stop(t+len);
}
let noise;function hiss(len,freq,gain=.25){
 if(!noise){noise=ctx.createBuffer(1,ctx.sampleRate*.5,ctx.sampleRate);const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;}
 const s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain(),t=ctx.currentTime;s.buffer=noise;f.type='bandpass';f.frequency.value=freq;g.gain.setValueAtTime(gain,t);g.gain.exponentialRampToValueAtTime(.001,t+len);s.connect(f).connect(g).connect(out);s.start(t);s.stop(t+len);
}
const last={},SOUNDS={
 fire:()=>{hiss(.08,1800,.3);tone(420,160,.08,{gain:.1});},far:()=>hiss(.06,1200,.08),
 hit:()=>{tone(900,500,.07,{gain:.16});hiss(.05,3000,.2);},hurt:()=>{tone(200,90,.14,{type:'sawtooth',gain:.2});},
 empty:()=>tone(150,140,.05,{gain:.12}),pick:()=>tone(900,1300,.07,{type:'triangle',gain:.25}),
 deposit:()=>[0,.08,.16].forEach((at,i)=>tone([660,880,1320][i],[660,880,1320][i],.16,{type:'triangle',gain:.3,at})),
 lost:()=>[0,.12].forEach((at,i)=>tone([330,247][i],[330,247][i],.18,{type:'triangle',gain:.25,at})),
 block:()=>{tone(1500,300,.16,{type:'sawtooth',gain:.18});},clang:()=>{tone(1250,1180,.12,{type:'triangle',gain:.2});tone(1870,1800,.08,{type:'square',gain:.05});},alarm:()=>[0,.16,.32].forEach(at=>tone(880,660,.14,{type:'square',gain:.14,at})),
 bell:()=>{for(let i=0;i<8;i++)tone(1800+i%2*250,1750,.07,{gain:.12,at:i*.07});},boom:()=>{hiss(.25,300,.5);tone(140,40,.25,{type:'sine',gain:.4});},
 dash:()=>hiss(.18,2400,.2),super:()=>[0,.07,.14].forEach((at,i)=>tone(440*(i+2)/2,440*(i+2)/2,.12,{gain:.14,at})),down:()=>tone(500,60,.4,{type:'sawtooth',gain:.2}),
 kick:()=>{tone(220,70,.12,{type:'sine',gain:.5});hiss(.05,900,.3);},bounce:()=>tone(300,180,.05,{type:'sine',gain:.18}),go:()=>tone(1900,1850,.35,{gain:.12}),
 goal:()=>{hiss(.9,900,.35);[0,.1,.2,.3,.45].forEach((at,i)=>tone([523,659,784,1047,1319][i],[523,659,784,1047,1319][i],.3,{type:'triangle',gain:.3,at}));},
 heal:()=>[0,.07].forEach((at,i)=>tone([740,988][i],[740,988][i],.14,{type:'sine',gain:.22,at})),gadget:()=>{tone(520,1040,.12,{type:'triangle',gain:.28});},deny:()=>tone(180,120,.12,{gain:.15}),
 promote:()=>[0,.12,.24,.4].forEach((at,i)=>tone([523,784,1047,1568][i],[523,784,1047,1568][i],i===3?.6:.2,{type:'triangle',gain:.32,at})),
 // 武器ごとの発射音。
 shot_vdk:()=>{tone(1100,500,.05,{gain:.12});hiss(.04,3200,.18);},shot_chiba:()=>{for(const at of [0,.02,.04])tone(1500,1100,.03,{type:'triangle',gain:.2,at});},shot_matsumoto:()=>{tone(300,420,.22,{type:'sine',gain:.35});tone(303,430,.22,{type:'sine',gain:.25});},
 shot_fujimura:()=>{hiss(.28,500,.45);tone(120,260,.25,{type:'sawtooth',gain:.14});},shot_mechael:()=>{hiss(.12,2600,.25);tone(260,120,.12,{type:'triangle',gain:.3});},shot_nagoya:()=>{tone(300,700,.2,{type:'sine',gain:.3});},shot_ishihara:()=>{hiss(.12,1300,.45);tone(600,90,.12,{gain:.16});},
 rail:()=>{hiss(.5,400,.7);tone(90,30,.6,{type:'sawtooth',gain:.4});tone(1400,200,.35,{gain:.14});},smash:()=>{hiss(.2,700,.4);tone(160,60,.18,{type:'square',gain:.2});},
 swing:()=>hiss(.12,900,.35),snipe:()=>{hiss(.3,700,.5);tone(180,45,.3,{type:'sawtooth',gain:.25});},
 // 自分が倒した時。続けて倒すほど音が高くなる。
 ko:(n=1)=>{hiss(.16,500,.6);tone(170,45,.2,{type:'sine',gain:.6});const k=2**(Math.min(n-1,5)*2/12);[0,.07,.14].forEach((at,i)=>tone([660,880,1320][i]*k,[660,880,1320][i]*k,i===2?.34:.1,{type:'square',gain:.13,at:at+.05}));},
 dead:()=>{hiss(.3,300,.5);[0,.13,.26].forEach((at,i)=>tone([330,247,165][i],[320,235,110][i],.24,{type:'sawtooth',gain:.2,at}));},assist:()=>[0,.08].forEach((at,i)=>tone([660,990][i],[660,990][i],.12,{type:'triangle',gain:.24,at})),
 count:()=>tone(880,870,.09,{type:'square',gain:.12}),spawn:()=>tone(330,990,.22,{type:'triangle',gain:.22}),
 charged:()=>tone(660,1320,.2,{type:'triangle',gain:.2}),end:()=>[0,.15,.3,.45].forEach((at,i)=>tone([523,659,784,1047][i],[523,659,784,1047][i],.3,{type:'triangle',gain:.3,at})),
};
/** 合成の音しかない時の、代わりの音。 */
const STAND={hit2:'hit',hit3:'hit',power:'kick',grab:'pick',conceded:'lost',overtime:'alarm',win:'promote',lose:'lost',draw:'deposit',raid:'lost',vault:'goal',tap:'pick',back:'pick',coin:'deposit',unlock:'goal',wheel:'kick',boost10:'bell',boost100:'bell'};
const MANY={hit:['hit','hit2','hit3']};
/** 同じ音は gap ミリ秒たつまで重ねない。arg は続けて倒した数（音が高くなる）。 */
export function play(name,gap=40,arg){
 if(!ctx||ctx.state!=='running'||volume<=0)return;const n=performance.now();if(n-(last[name]??-1e9)<gap)return;last[name]=last.any=n;
 const m=MANY[name],k=m?m[Math.floor(Math.random()*m.length)]:name;
 // 何度も鳴る音は、毎回わずかに高さを変えて、機械っぽさをなくす。
 if(bank&&AT[k])return sample(k,{rate:name==='ko'?2**(Math.min((arg??1)-1,5)*2/12):/^(hit|far|shot_|swing|snipe|kick|bounce|smash|boom|clang)/.test(k)?.95+Math.random()*.1:1});
 const f=SOUNDS[name]?name:STAND[name]??(name.startsWith('sup_')?'super':name.startsWith('gad_')?'gadget':null);SOUNDS[f]?.(arg);
}
/** 押した時の共通の音。その操作で別の音が鳴っていれば重ねない。 */
export const tap=()=>{if(performance.now()-(last.any??-1e9)>60)play('tap');};
