// 公開前の連戦・負荷試験。通常の CI には入れない。
//   node load.mjs soak 100      … CPU だけで100試合を最後まで回す
//   node load.mjs rooms 3 10 30 … 3室・各10接続を30秒間つなぐ
import {WebSocket} from 'ws';
import {Room} from '../../arena/shared/room.js';
import {createArena} from './server.mjs';
const p=(a,q)=>{const s=[...a].sort((x,y)=>x-y);return +(s[Math.floor(s.length*q)]??0).toFixed(3);};
const [mode='soak',...n]=process.argv.slice(2);
if(mode==='soak'){
 const total=Number(n[0]??100);let end=0,voided=0,longest=0,closed=0;const wins=[0,0,0];
 for(let i=0;i<total;i++){const r=new Room('SOAK',{seed:i*13+1,onResult:x=>{end++;if(x.void)voided++;else{wins[x.winner??2]++;longest=Math.max(longest,x.ticks);}},onEmpty:()=>closed++});
  const send=()=>{},m=r.join(send,{name:'x',newToken:'x'});r.config.mode=i%2?'vault':'ball';r.start();m.gone=-1e9; // 席は残したまま最初から CPU に任せる
  for(let t=0;t<9000&&r.phase==='play';t++)r.tick();if(r.phase==='play')throw Error(`試合 ${i} が終わらない`);r.drop(m,send);for(let t=0;t<4000&&closed<=i;t++)r.tick();if(closed!==i+1)throw Error(`部屋 ${i} が残った`);}
 console.log(JSON.stringify({total,end,voided,wins,longestSec:longest/30,roomsClosed:closed}));if(end!==total||voided)process.exit(1);
}else{
 const [rooms=3,per=10,sec=30]=n.map(Number),arena=createArena();await new Promise(r=>arena.http.listen(0,r));const port=arena.http.address().port,all=[];let got=0;
 for(let r=0;r<rooms;r++){let code='';for(let i=0;i<per;i++){const ws=new WebSocket(`ws://localhost:${port}/arena-ws`);await new Promise(o=>ws.on('open',o));
   code=await new Promise(o=>{ws.on('message',raw=>{got+=raw.length;const m=JSON.parse(raw);if(m.t==='welcome')o(m.room);});ws.send(JSON.stringify({t:'join',name:'n'+i,room:code}));});ws.send('{"t":"seat","ready":true}');all.push(ws);}
  await new Promise(o=>setTimeout(o,50));all.at(-per).send('{"t":"start"}');}
 arena.stats.ticks.length=0;got=0;const cpu=process.cpuUsage();let s=0;
 const t=setInterval(()=>{s++;for(const ws of all)ws.send(JSON.stringify({t:'in',s,mx:Math.sin(s/20),my:Math.cos(s/33),ax:1,ay:4,fire:s%15?0:1,sup:0,use:0}));},1000/30);
 await new Promise(o=>setTimeout(o,sec*1000));clearInterval(t);const used=process.cpuUsage(cpu),a=arena.stats.ticks;
 console.log(JSON.stringify({connections:all.length,rooms,tickP50ms:p(a,.5),tickP99ms:p(a,.99),tickMaxMs:p(a,.99999),downKBpsPerClient:+(got/sec/all.length/1024).toFixed(1),cpuPercentInclClients:+((used.user+used.system)/1e4/sec).toFixed(1),heapMB:Math.round(process.memoryUsage().heapUsed/1e6)}));
 await arena.close();process.exit(0);
}
