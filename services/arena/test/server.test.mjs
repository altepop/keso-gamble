import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {createArena} from '../server.mjs';
import {Game} from '../../../arena/client/game.js';

const listen=a=>new Promise(r=>a.http.listen(0,()=>r(a.http.address().port)));
// 片道の遅延と揺れを足した通信相手。順序は TCP と同じく保つ。
function client(port,{delay=0,jitter=0,headers}={}){
 const ws=new WebSocket(`ws://localhost:${port}/arena-ws`,{headers}),inbox=[],waits=[];let inAt=0,outAt=0;
 const later=(at,f)=>{const t=Math.max(at,performance.now()+delay+Math.random()*jitter);setTimeout(f,t-performance.now());return t;};
 const c={ws,inbox,on:()=>{},send:m=>{outAt=later(outAt,()=>ws.readyState===1&&ws.send(JSON.stringify(m)));},
  wait:(f,ms=4000)=>new Promise((ok,no)=>{const hit=inbox.find(f);if(hit)return ok(hit);const t=setTimeout(()=>no(Error('timeout')),ms);waits.push({f,ok:m=>{clearTimeout(t);ok(m);}});})};
 ws.on('message',raw=>{inAt=later(inAt,()=>{const m=JSON.parse(raw);if(m.t!=='snap')inbox.push(m);c.on(m);for(const w of [...waits])if(w.f(m)){waits.splice(waits.indexOf(w),1);w.ok(m);}});});
 c.open=new Promise((ok,no)=>{ws.on('open',ok);ws.on('error',no);});return c;
}
const type=t=>m=>m.t===t,sleep=ms=>new Promise(r=>setTimeout(r,ms));

test('実際の通信で2人が同じ部屋に入り、片道50msでも予測と確定が揃う',async()=>{
 const arena=createArena(),port=await listen(arena);
 try{
  const a=client(port,{delay:50,jitter:15}),b=client(port,{delay:50,jitter:15});await a.open;a.send({t:'join',name:'甲'});const w=await a.wait(type('welcome'));
  await b.open;b.send({t:'join',name:'乙',room:w.room.toLowerCase()});await b.wait(type('welcome'));
  a.send({t:'config',size:1,mode:'vault'});b.send({t:'seat',ready:true});await a.wait(m=>m.t==='lobby'&&m.members.some(x=>x.name==='乙'&&x.ready));a.send({t:'start'});
  const games=[];for(const c of [a,b]){const g=new Game(await c.wait(type('start')),c);c.on=m=>{if(m.t==='snap')g.snap(m);};games.push(g);}
  await a.wait(type('snap'));let at=performance.now();const t0=at;
  while(performance.now()-t0<4000){await sleep(16);const n=performance.now(),k=(n-t0)/600;for(const [i,g] of games.entries())g.update((n-at)/1000,()=>({mx:Math.cos(k+i*3),my:Math.sin(k*1.3),ax:0,ay:5,fire:0,sup:0,use:0}));at=n;}
  for(const g of games){const c=g.corrections.slice(20).sort((x,y)=>x-y),p95=c[Math.floor(c.length*.95)];assert.ok(c.length>30);assert.ok(p95<.3,`補正距離p95 ${p95}`);assert.ok(g.pending.length<15);}
  const room=[...arena.rooms.values()][0],tick=room.match.tick;assert.ok(tick>110&&tick<170,String(tick));
 }finally{await arena.close();}
});
test('許可しない接続元・存在しない部屋・大量送信を断る',async()=>{
 const arena=createArena({origins:['https://ok.example']}),port=await listen(arena);
 try{
  await assert.rejects(client(port,{headers:{origin:'https://evil.example'}}).open);await assert.rejects(client(port).open);
  const headers={origin:'https://ok.example'},a=client(port,{headers});await a.open;a.send({t:'join',room:'ZZZZZ'});assert.equal((await a.wait(type('error'))).code,'no-room');assert.equal(arena.rooms.size,0);
  const b=client(port,{headers});await b.open;const closed=new Promise(r=>b.ws.on('close',r));b.ws.send('{bad');for(let i=0;i<400;i++)b.ws.send('{"t":"ping"}');assert.equal(await closed,4008);
 }finally{await arena.close();}
});
test('公開するのは arena の画面だけ',async()=>{
 const arena=createArena(),port=await listen(arena);try{const get=p=>fetch(`http://localhost:${port}${p}`).then(r=>r.status);
 assert.deepEqual(await Promise.all(['/arena/','/arena/shared/sim.js','/health','/package.json','/arena/%2e%2e/package.json','/arena/..%2f..%2fREADME.md','/arena/none.js'].map(get)),[200,200,200,404,404,404,404]);}finally{await arena.close();}
});
test('同じモードをさがす2人が組まれ、違うモードや待つのをやめた人とは組まない',async()=>{
 const arena=createArena(),port=await listen(arena),find=async(mode,rate,name)=>{const c=client(port);await c.open;c.send({t:'find',mode,rate,name,trio:['kobe','vdk','chiba']});return c;};
 try{
  const gone=await find('ball',1000,'去');await gone.wait(type('wait'));gone.ws.close();await sleep(60);
  const v=await find('vault',1000,'庫');await v.wait(type('wait'));const far=await find('ball',1900,'遠');await far.wait(type('wait'));
  const b=await find('ball',1000,'乙'),d=await b.wait(type('draft'));assert.equal(d.sides.find(s=>s.name==='遠').rate,1900);await far.wait(type('draft'));assert.equal(v.inbox.some(type('draft')),false);assert.equal(arena.rooms.size,1);
  for(const c of [far,b])c.send({t:'lead',i:0,lock:true});const s=await b.wait(type('start'));assert.equal(s.meta.mode,'ball');assert.equal(s.meta.players.filter(p=>!p.cpu).length,2);
 }finally{await arena.close();}
});

test('クロスプレイは標準であり。切った人は同じ種類の端末とだけ組む',async()=>{
 const arena=createArena(),port=await listen(arena),find=async(device,cross)=>{const c=client(port);await c.open;c.send({t:'find',mode:'ball',rate:1000,name:'客',trio:['kobe','vdk','chiba'],device,cross});return c;};
 try{const a=await find('mouse',false);await a.wait(type('wait'));const b=await find('touch',true);await b.wait(type('wait'));const c=await find('mouse');await Promise.all([a,c].map(x=>x.wait(type('draft'))));assert.equal(b.inbox.some(type('draft')),false);const d=await find('mouse');await Promise.all([b,d].map(x=>x.wait(type('draft'))));}finally{await arena.close();}
});
