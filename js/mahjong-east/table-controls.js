import {wallCode} from './table-events.js?v=web-56526d431502dec7';

export async function present(st,proof,frames){
 st.frames=frames||[];
 if(!proof)return;
 const {number,code,previous}=proof;
 if(previous&&number-1!==st.review?.number){
  st.review={number:number-1,order:previous,code:st.codes[number-1],actual:await wallCode(previous)};
 }
 if(code){
  if(!/^[0-9a-f]{64}$/.test(code))throw Error('invalid wall digest');
  st.codes[number]??=code;
  if(st.codes[number]!==code)st.alerts[number]=true;
  st.number=number;
 }
}
export function startClock(st,number,now=performance.now()){
 if(st.clockRound!==number){st.clockRound=number;st.reserve=20000;st.clock=null;}
 st.clock??={start:now,bank:st.reserve};
 return st.clock;
}
export function finishClock(st,now=performance.now()){
 if(!st.clock)return;
 st.reserve=Math.max(0,st.clock.bank-Math.max(0,now-st.clock.start-5000));
 st.clock=null;
}
export function timeoutIndex(q,list){
 if(q.type==='call')return list.findIndex(a=>a.type==='pass');
 if(q.type==='draw')return list.findIndex(a=>a.type==='noten');
 const plain=a=>a.type==='discard'&&!a.riichi;
 const i=list.findIndex(a=>plain(a)&&a.id===q.drawn);
 return i>=0?i:list.findLastIndex(plain);
}

let sound=true,warmed=false;
export function voiceOn(){return sound;}
function warm(){
 if(warmed||!sound||!globalThis.speechSynthesis)return;
 try{
  const u=new SpeechSynthesisUtterance(' ');u.volume=0;u.lang='ja-JP';
  speechSynthesis.getVoices();speechSynthesis.speak(u);warmed=true;
 }catch{}
}
export function say(text,seat=0){
 if(!sound||!globalThis.speechSynthesis)return;
 try{
  const u=new SpeechSynthesisUtterance(text);
  u.lang='ja-JP';u.rate=1.15;u.pitch=[1,.83,1.19,1.06][seat]??1;
  const v=speechSynthesis.getVoices().find(x=>x.lang?.startsWith('ja'));
  if(v)u.voice=v;
  if(text==='ロン'||text==='ツモ')speechSynthesis.cancel();
  speechSynthesis.speak(u);
 }catch{}
}
export function announce(st,q,number){
 if(st.spokenRound!==number){st.spokenRound=number;st.spoken=new Set();}
 const once=(key,label,seat)=>{
  if(st.spoken.has(key))return;
  st.spoken.add(key);say(label,seat);
 };
 q.view.melds.forEach((ms,s)=>ms.forEach(m=>{
  const label={pon:'ポン',chi:'チー',ankan:'カン',kakan:'カン',minkan:'カン'}[m.type];
  if(label)once(s+':'+m.type+':'+m.tiles.join(','),label,s);
 }));
 q.view.discards.forEach((ds,s)=>{if(ds.some(d=>d.riichi))once('r'+s,'リーチ',s);});
}

export function connectTable(host,root,send,dragging){
 let paused=0;
 const counter=root.querySelector('.decision'),dialog=root.querySelector('dialog');
 const schedule=()=>{
  clearTimeout(host.timer);
  const pace=Number(host.dataset.pace);
  if(!pace&&!(Number(host.dataset.auto)>=0))return;
  host.timer=setTimeout(()=>{
   if(!host.isConnected||dialog?.open)return;
   if(document.hidden||dragging()){schedule();return;}
   if(pace)send('board-tick');
   else send(host.dataset.move,host.dataset.auto);
  },pace||680);
 };
 dialog?.addEventListener('close',()=>{
  if(counter)send('board-resume',performance.now()-paused);
  else schedule();
 });
 root.addEventListener('pointerdown',warm,{once:true});
 root.addEventListener('click',async e=>{
  const b=e.target.closest('[data-voice]');
  if(b){
   sound=!sound;
   if(sound)say('ツモ');
   else globalThis.speechSynthesis?.cancel();
   b.setAttribute('aria-pressed',String(sound));b.textContent=sound?'声 ON':'声 OFF';
   return;
  }
  if(e.target.closest('[data-wall]')&&dialog){
   paused=performance.now();clearTimeout(host.timer);dialog.showModal();return;
  }
  if(e.target.closest('[data-dismiss]')){dialog.close();return;}
  const copy=e.target.closest('[data-copy]');
  if(copy){
   try{await navigator.clipboard.writeText(dialog.querySelector('code').textContent);copy.textContent='コピーしました';}
   catch{copy.textContent='コードを長押ししてコピー';}
  }
 });
 if(counter){
  const {start,bank,fallback}=counter.dataset;
  const tick=()=>{
   if(!host.isConnected||dialog?.open)return;
   const free=5000-(performance.now()-Number(start)),left=Math.max(0,Number(bank)+Math.min(0,free));
   counter.querySelector('b').textContent=Math.max(0,Math.ceil(free/1000));
   counter.querySelector('em').textContent=Math.ceil(left/1000);
   counter.classList.toggle('urgent',free<=0&&left<=5000);
   if(free<=0&&left<=0&&+fallback>=0){
    clearInterval(host.clockTimer);send(host.dataset.move,fallback);
   }
  };
  host.clockTimer=setInterval(tick,100);tick();
 }
 schedule();
}
