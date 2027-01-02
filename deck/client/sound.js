// 効果音。音声ファイルは持たず、その場で鳴らす。
let ctx=null;export const sound={on:true};
const tone=(f,at,len,type='triangle',vol=.08)=>{const t=ctx.currentTime+at,o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.setValueAtTime(f,t);g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0001,t+len);o.connect(g).connect(ctx.destination);o.start(t);o.stop(t+len);};
const SOUNDS={card:()=>{tone(520,0,.06);tone(780,.03,.07);},coin:()=>{tone(1180,0,.07,'square',.03);tone(1570,.06,.14,'square',.03);},buy:()=>{tone(392,0,.09);tone(587,.08,.16);},bad:()=>{tone(180,0,.18,'sawtooth',.05);},
 mine:()=>{tone(660,0,.12);tone(880,.11,.22);},tick:()=>tone(1400,0,.025,'square',.025),hit:()=>{[523,659,784,1047].forEach((f,i)=>tone(f,i*.07,.2));},win:()=>{[392,523,659,784,1047].forEach((f,i)=>tone(f,i*.12,.35));}};
export function play(name){if(!sound.on)return;try{ctx??=new AudioContext();if(ctx.state==='suspended')ctx.resume();SOUNDS[name]?.();}catch{}}
