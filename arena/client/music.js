// 音楽。ロビーはメイン曲「KESO ARENA」。それ以外は、4小節の部品（bgm.mp3）を重ねて、場面ごとにその場で組む。
import {AT,LEN,MARK,EDGE} from './bgm.js';
import {context} from './sfx.js';
const BAR=LEN/4;
/** メイン曲のくり返す範囲。1拍目から、ちょうど54小節。 */
export const LOOP=[.11,.11+54*BAR];
/** 場面ごとの並び。1行が4小節。最後まで行くと、loop 番目の行へ戻る。 */
export const SCENES={
 ball:{loop:1,rows:['samba','samba drop','samba drop koe','samba drop fue','matsuri drop koto','matsuri drop koto kotae','samba creep koe','matsuri drop fue','matsuri drop koe kotae']},
 vault:{loop:1,rows:['machi creep','samba creep shinobi','samba creep shinobi koe','matsuri creep kotae','matsuri drop koto','matsuri drop koto fue','machi shinobi','samba creep shinobi kotae']},
 rush:{loop:0,rows:['rush drop semaru','rush drop semaru kotae','rush drop koe fue','rush drop semaru koe']},
 pick:{loop:0,rows:['machi','machi shinobi']},
 rest:{loop:0,rows:['yasumi','yasumi','yasumi fue']},
};
let volume=.4,want=null,now=null,timer=null,bus=null;const raw={},bufs={};
const fetchFile=name=>raw[name]??=fetch(new URL(name,import.meta.url)).then(r=>{if(!r.ok)throw Error(r.status);return r.arrayBuffer();}).catch(()=>{delete raw[name];return null;});
/** 画面が落ち着いてから先に取り寄せる。 */
export const warm=()=>fetchFile('theme.mp3').then(()=>fetchFile('bgm.mp3'));
function decode(ctx,name){
 return bufs[name]??=(async()=>{const r=await fetchFile(name);if(!r)throw Error(name);const b=await new Promise((ok,no)=>{const p=ctx.decodeAudioData(r.slice(0),ok,no);p?.catch?.(no);});
  // 読み込む機種によって頭が少しずれるので、入れてある合図の音で合わせる。
  let zero=0;if(name==='bgm.mp3'){const d=b.getChannelData(0),n=Math.round(b.sampleRate*.3);let i=0;while(i<n&&Math.abs(d[i])<.3)i++;if(i<n)zero=i/b.sampleRate-MARK;}return {b,zero};})().catch(()=>{delete bufs[name];return null;});
}
export function setVolume(v){const was=volume;volume=v;if(bus)bus.gain.value=v*v*1.5;if(!was&&v)start();if(!v)end(.05);}
/** 場面を変える。null で止める。同じ場面なら何もしない。 */
export function scene(name,wait=0){if(name===want)return;want=name;clearTimeout(scene.timer);scene.hold=!!wait;if(!name)return end(.5);if(wait){end(.5);scene.timer=setTimeout(()=>{scene.hold=false;start();},wait);}else start();}
/** 大きな出来事の間だけ、曲を下げる。 */
export function duck(sec=1.5){const c=context();if(!c||!now)return;const g=now.duck.gain,t=c.currentTime;g.cancelScheduledValues(t);g.setValueAtTime(g.value,t);g.linearRampToValueAtTime(.3,t+.06);g.setValueAtTime(.3,t+sec);g.linearRampToValueAtTime(1,t+sec+.7);}
function end(fade,at=0){const g=now;if(!g)return;now=null;clearInterval(timer);const t=Math.max(at,context().currentTime);g.out.gain.cancelScheduledValues(t);g.out.gain.setValueAtTime(1,t);g.out.gain.linearRampToValueAtTime(0,t+fade);for(const s of g.src)try{s.stop(t+fade+.02);}catch{}}
/** 音の装置が使えるようになった時と、場面が変わった時に呼ぶ。 */
export async function start(){
 const ctx=context(),name=want;if(!ctx||scene.hold||!volume||!name||now?.name===name)return;const main=name==='theme',file=main?'theme.mp3':'bgm.mp3',got=await decode(ctx,file);
 if(!got||want!==name||!volume||now?.name===name)return;
 // メイン曲は開くと大きいので、試合の間は手放す。
 if(!main)delete bufs['theme.mp3'];
 if(!bus){bus=ctx.createGain();bus.gain.value=volume*volume*1.5;bus.connect(ctx.destination);}
 // 試合の曲どうしは、小節の頭でつなぐ。
 const t=ctx.currentTime+.08,join=now&&now.grid!==null&&name==='rush',at=join?now.grid+Math.ceil((t-now.grid)/BAR)*BAR:t;end(join?.03:.35,join?at:0);
 const g=now={name,grid:main?null:at,out:ctx.createGain(),duck:ctx.createGain(),src:new Set(),row:0,next:at};g.duck.connect(g.out).connect(bus);
 if(main){const s=ctx.createBufferSource(),v=ctx.createGain();v.gain.value=.62;s.buffer=got.b;s.loop=true;[s.loopStart,s.loopEnd]=LOOP;s.connect(v).connect(g.duck);s.start(at,0);g.src.add(s);return;}
 const fill=()=>{const c=SCENES[name];if(g.next<ctx.currentTime)g.next=ctx.currentTime+.08;
  while(g.next<ctx.currentTime+2.5){for(const p of c.rows[g.row].split(' '))part(ctx,g,got,p,g.next);g.next+=LEN;if(++g.row>=c.rows.length)g.row=c.loop;}};
 fill();timer=setInterval(fill,500);
}
/** 部品を1つ置く。前後の余りをごく短く重ねて、つなぎ目の音切れをなくす。 */
function part(ctx,g,{b,zero},name,at){
 const s=ctx.createBufferSource(),v=ctx.createGain(),x=.006,from=Math.max(ctx.currentTime,at-x);s.buffer=b;v.gain.setValueAtTime(0,from);v.gain.linearRampToValueAtTime(1,at+x);v.gain.setValueAtTime(1,at+LEN-x);v.gain.linearRampToValueAtTime(0,at+LEN+x);
 let o=s.connect(v);const pan={koto:.3,koe:-.25,shinobi:.2,semaru:-.15}[name];if(pan&&ctx.createStereoPanner){const p=ctx.createStereoPanner();p.pan.value=pan;o=o.connect(p);}
 o.connect(g.duck);s.start(from,AT[name]+zero-(at-from),LEN+x+(at-from));g.src.add(s);s.onended=()=>g.src.delete(s);
}
export const playing=()=>now&&{name:now.name,row:now.row,parts:now.src.size};
