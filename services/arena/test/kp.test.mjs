import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,verify} from 'node:crypto';
import {WebSocket} from 'ws';
import {createArena} from '../server.mjs';
import {createKp} from '../kp.mjs';
const listen=a=>new Promise(r=>a.http.listen(0,()=>r(a.http.address().port))),sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function client(port){const ws=new WebSocket(`ws://localhost:${port}/arena-ws`),inbox=[];ws.on('message',r=>{const m=JSON.parse(r);if(m.t!=='snap')inbox.push(m);});await new Promise(r=>ws.on('open',r));
 return {ws,inbox,send:m=>ws.send(JSON.stringify(m)),wait:async(t,ms=4000)=>{for(let i=0;i<ms/10;i++){const m=inbox.find(m=>m.t===t);if(m)return m;await sleep(10);}throw Error('timeout '+t);}};}
const fake=(o={})=>{const calls=[];return {calls,start:async b=>{calls.push(['start',b]);if(o.deny)throw Error(o.deny);return {mult:o.mult??10,open:['vdk','sasaki','matsumoto']};},boost:async b=>{calls.push(['boost',b]);},finish:async b=>{calls.push(['finish',b]);return {amount:1,outcome:b.outcome};}};};
const roomOf=a=>[...a.rooms.values()][0],S='a'.repeat(48);
/** 残りの試合を一気に進める。step は1コマごとに呼ぶ。 */
const rush=(room,step=()=>{})=>{while(room.phase==='play'){step(room);room.tick();}};
async function solo(kp){const arena=createArena({kp}),port=await listen(arena),c=await client(port);c.send({t:'solo',mode:'ball',name:'甲',trio:['vdk','sasaki','matsumoto'],rate:1000,session:S});await c.wait('draft');c.send({t:'lead',i:1,lock:true});await c.wait('start');return {arena,c,room:roomOf(arena)};}

test('CPU戦をサーバーで動かし、選んだキャラと結果だけを伝える。倍率は途中まで知らせない',async()=>{
 const kp=fake({mult:1}),{arena,c,room}=await solo(kp);try{assert.deepEqual(await c.wait('kp'),{t:'kp'});assert.match(kp.calls[0][1].match,/^[a-f0-9-]{36}$/);assert.deepEqual([kp.calls[0][1].char,kp.calls[0][1].session],['sasaki',S]);
 const m=room.members[0];let s=9e6;rush(room,()=>m.queue=[{s:s++,input:{mx:0,my:1,ax:0,ay:1,fire:0,sup:0,use:0,gad:0}}]);const r=(await c.wait('end')).result;await c.wait('paid');assert.deepEqual(kp.calls[1],['finish',{id:kp.calls[0][1].id,outcome:r.winner===null?'draw':r.winner===0?'win':'lose',mode:'ball',foe:'easy'}]);assert.equal(kp.calls.length,2);}finally{await arena.close();}
});
test('操作しないまま終わると放置、切断したまま終わると離脱になる',async()=>{
 for(const [act,want] of [[()=>{},'idle'],[async(c,room)=>{c.ws.close();await sleep(60);assert.equal(room.members[0].send,null);},'quit']]){const kp=fake(),{arena,c,room}=await solo(kp);try{await c.wait('kp');await act(c,room);const m=room.members[0];rush(room,()=>{if(want==='quit'&&room.clock%30===0)m.busy+=30;});await sleep(30);assert.equal(kp.calls[1][1].outcome,want);}finally{await arena.close();}}
});
test('KPを確認できない時は、その場で知らせて試合は続ける。終了は伝えない',async()=>{for(const [deny,code] of [['session','session'],['HTTP 500','down']]){const kp=fake({deny}),{arena,c,room}=await solo(kp);try{assert.equal((await c.wait('kp')).error,code);rush(room);await sleep(20);assert.equal(kp.calls.length,1);}finally{await arena.close();}}});
test('倍率は試合の途中で突然始まり、その場の全員と速報へ1回だけ伝わる。倍率のない試合では何も起きない',async()=>{
 for(const mult of [100,1]){const kp=fake({mult}),{arena,c,room}=await solo(kp);try{await c.wait('kp');await sleep(20);assert.equal(c.inbox.some(m=>m.t==='boost'),false,'始まる前は分からない');
  const s=room.match,go=n=>{while(s.tick-s.stopped<n&&room.phase==='play'&&!s.score.some(Boolean))room.tick();};go(150);await sleep(20);if(!s.score.some(Boolean))assert.equal(c.inbox.some(m=>m.t==='boost'),false,'6秒より前には始まらない');go(22*30+2);if(mult>1)await c.wait('boost');await sleep(30);
  assert.equal(c.inbox.filter(m=>m.t==='boost').length,mult>1?1:0);if(mult>1)assert.equal(c.inbox.find(m=>m.t==='boost').mult,100);assert.equal(kp.calls.filter(x=>x[0]==='boost').length,mult>1?1:0);}finally{await arena.close();}}
});
test('切れても同じ席へ戻れる。始まっている倍率は戻った画面にも出る。サーバーを止めると中止として伝える',async()=>{
 const kp=fake(),{arena,c,room}=await solo(kp),w=await c.wait('welcome');await c.wait('kp');const s=room.match;while(s.tick-s.stopped<22*30+2&&!s.score.some(Boolean))room.tick();await c.wait('boost');c.ws.close();await sleep(40);
 const b=await client(arena.http.address().port);b.send({t:'join',room:w.room,token:w.token});assert.equal((await b.wait('start')).me,w.id);assert.equal((await b.wait('boost')).mult,10);assert.equal(arena.rooms.size,1);await arena.close();assert.deepEqual(kp.calls.map(c=>c[1].outcome??c[0]),['start','boost','void']);
});
test('続けて始めても、10秒以内の2回目はKP側へ送らない',async()=>{const kp=fake(),{arena,c}=await solo(kp),port=arena.http.address().port;try{await c.wait('kp');const d=await client(port);d.send({t:'solo',mode:'ball',name:'甲',trio:['vdk','sasaki','matsumoto'],rate:1000,session:S});await d.wait('draft');d.send({t:'lead',lock:true});assert.equal((await d.wait('kp')).error,'pace');assert.equal(kp.calls.length,1);}finally{await arena.close();}});
test('KPの設定がないサーバーでは、CPU戦は払わずに遊べる',async()=>{const {arena,room}=await solo(null);try{rush(room);assert.equal(room.members[0].kp,undefined);}finally{await arena.close();}});
test('署名は宛先と本文を含み、届かなければ同じIDで送り直す。拒否されたら繰り返さない',async()=>{const alive=setInterval(()=>{},1000);try{
 const {privateKey,publicKey}=generateKeyPairSync('ed25519'),key=privateKey.export({format:'der',type:'pkcs8'}).toString('base64'),seen=[];let fail=2;
 const kp=createKp({url:'https://w.example',key,delays:[1,1,1],request:async(u,o)=>{seen.push([u,o]);if(fail-->0)throw Error('net');return Response.json({amount:100});}});
 assert.equal((await kp.finish({id:'x',outcome:'win'})).amount,100);assert.equal(seen.length,3);for(const [u,o] of seen){assert.equal(u,'https://w.example/api/kp/arena/finish');assert.ok(verify(null,Buffer.from(`${o.headers['X-Arena-Time']}.finish.${o.body}`),publicKey,Buffer.from(o.headers['X-Arena-Signature'],'base64')));}
 let n=0;const no=createKp({url:'',key,delays:[1,1],request:async()=>{n++;return Response.json({error:'x'},{status:404});}});await assert.rejects(no.finish({id:'x',outcome:'win'}));assert.equal(n,1);
}finally{clearInterval(alive);}});

test('前の試合の終了が届くまで、次の試合の開始を伝えない。最後までいた人が途中離脱にならない',async()=>{
 let done;const order=[],kp={start:async b=>{order.push('start');return {mult:1,open:[],wear:{sasaki:'alt'}};},finish:b=>{order.push('finish:'+b.outcome);return new Promise(r=>{done=()=>{order.push('finished');r({amount:200});};});}};
 const arena=createArena({kp,pace:0}),port=await listen(arena),c=await client(port);try{
  const hello={t:'solo',mode:'ball',name:'甲',trio:['sasaki','vdk','matsumoto'],session:S};c.send(hello);await c.wait('draft');c.send({t:'lead',i:0,lock:true});const on=(await c.wait('dress')).on,room=[...arena.rooms.values()][0];assert.deepEqual(Object.values(on),['alt']);assert.equal(room.meta.players.find(p=>p.char==='sasaki'&&p.team===0).skin,'alt');
  const m=room.members[0];m.busy=9e6;room.match.score[0]=2;room.match.tick=9000;for(let i=0;i<9000&&!order.includes('finish:win')&&!order.some(x=>x.startsWith('finish'));i++)room.tick();await sleep(20);assert.equal(order.length,2);
  const d=await client(port);d.send(hello);await d.wait('draft');d.send({t:'lead',i:0,lock:true});await d.wait('start');await sleep(60);assert.deepEqual(order.filter(x=>x==='start').length,1,'まだ伝えない');done();await d.wait('kp');assert.deepEqual(order.slice(-2),['finished','start']);done=null;
 }finally{await Promise.race([arena.close(),sleep(4500)]);}
});
test('試合を残して次を始めたら、前の試合はその場で途中離脱として数える',async()=>{
 const kp=fake(),arena=createArena({kp,pace:0}),port=await listen(arena),hello={t:'solo',mode:'ball',name:'甲',trio:['sasaki','vdk','matsumoto'],session:S},begin=async()=>{const c=await client(port);c.send(hello);await c.wait('draft');c.send({t:'lead',i:0,lock:true});await c.wait('kp');return c;};try{
  const c=await begin(),room=roomOf(arena);c.ws.close();await sleep(40);await begin();
  assert.deepEqual(kp.calls.map(x=>x[0]),['start','finish','start']);assert.deepEqual([kp.calls[1][1].outcome,kp.calls[1][1].mode],['quit','ball']);assert.ok(['easy','normal','hard'].includes(kp.calls[1][1].foe));rush(room);await sleep(30);assert.equal(kp.calls.length,3,'二重には数えない');}finally{await arena.close();}
});
test('KPの付かない友だちの部屋でも、着ているスキンは見える。KPは動かない',async()=>{
 const kp={...fake(),look:async b=>{assert.equal(b.session,S);return {wear:{vdk:'alt'}};}},arena=createArena({kp,pace:0}),port=await listen(arena),c=await client(port);try{c.send({t:'join',name:'甲',look:S});const w=await c.wait('welcome');c.send({t:'seat',char:'vdk'});c.send({t:'start'});const on=(await c.wait('dress')).on;assert.equal(on[w.id],'alt');assert.equal(kp.calls.length,0);}finally{await arena.close();}
});
