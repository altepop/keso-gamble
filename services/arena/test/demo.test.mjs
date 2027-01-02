import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {WebSocket} from 'ws';
import {createDemo} from '../demo.mjs';
const free=()=>new Promise(r=>{const s=createServer().listen(0,()=>{const {port}=s.address();s.close(()=>r(port));});});
test('試用サーバー：開くだけで入場でき、試合の開始が練習用の台帳に届き、部外者は支払いを呼べない',async()=>{
 const port=await free(),arena=await createDemo({port,luck:{10:100,100:0}});await new Promise(r=>arena.http.listen(port,r));const at=`http://127.0.0.1:${port}`,post=(name,body)=>fetch(`${at}/api/kp/arena/${name}`,{method:'POST',body:JSON.stringify(body)});
 try{
  const open=cookie=>fetch(at+'/',{redirect:'manual',headers:cookie?{cookie}:{}}),a=await open(),cookie=a.headers.get('set-cookie').split(';')[0],ticket=/#t=([a-f0-9]{48})$/.exec(a.headers.get('location'))[1];assert.equal((await open(cookie)).headers.get('set-cookie').split(';')[0],cookie);
  assert.match(a.headers.get('x-robots-tag'),/noindex/);assert.match(await (await fetch(at+'/arena/client/env.js')).text(),/ARENA_SERVER/);
  const {session,balance}=await (await post('session',{ticket})).json();assert.equal(balance,0);assert.equal((await post('session',{ticket})).status,401);for(const n of ['start','finish','boost'])assert.ok((await post(n,{id:'x',session})).status>=400);
  const ws=new WebSocket(`ws://127.0.0.1:${port}/arena-ws`),got=[];await new Promise(r=>ws.on('open',r));ws.on('message',m=>got.push(JSON.parse(m)));const wait=async t=>{for(let i=0;i<500;i++){const m=got.find(m=>m.t===t);if(m)return m;await new Promise(r=>setTimeout(r,10));}throw Error('timeout '+t);};
  ws.send(JSON.stringify({t:'solo',mode:'ball',name:'甲',trio:['vdk','sasaki','matsumoto'],session}));await wait('draft');ws.send(JSON.stringify({t:'lead',i:0,lock:true}));assert.deepEqual(await wait('kp'),{t:'kp'});assert.equal([...arena.rooms.values()][0].members[0].kp.mult,10);ws.close();
 }finally{await arena.close();}
});
