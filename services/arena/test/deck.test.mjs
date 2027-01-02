import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {createArena} from '../server.mjs';
import {createDeck} from '../deck.mjs';
import {createDoor} from '../door.mjs';
import {decide} from '../../../deck/shared/cpu.js';
const listen=a=>new Promise(r=>a.http.listen(0,()=>r(a.http.address().port)));
function client(port,query,join){
 const ws=new WebSocket(`ws://localhost:${port}/deck-ws?${query}`),box=[],waits=[],c={ws,box,closed:false,say:m=>ws.send(JSON.stringify(m)),get view(){return box.findLast(x=>x.t==='room')?.view;},
  wait:(f,ms=4000)=>new Promise((ok,no)=>{const hit=box.find(f);if(hit)return ok(hit);const t=setTimeout(()=>no(Error('timeout')),ms);waits.push(m=>{if(f(m)){clearTimeout(t);ok(m);return true;}});})};
 ws.on('open',()=>{if(join)c.say({t:'join',...join});});ws.on('close',()=>{c.closed=true;});ws.on('error',()=>{});
 ws.on('message',d=>{const s=String(d),m=s==='pong'?{t:'pong'}:JSON.parse(s);box.push(m);for(const w of [...waits])if(w(m))waits.splice(waits.indexOf(w),1);c.on?.(m);});return c;
}
const t=x=>m=>m.t===x;

test('実際の通信で、2人とCPUが最後まで遊べる',async()=>{
 const arena=createArena({deck:createDeck({pace:0})}),port=await listen(arena);
 try{
  const a=client(port,'new=1',{name:'甲'}),{code}=await a.wait(t('hello'));assert.match(code,/^[A-Z]{5}$/);
  const b=client(port,'room='+code,{name:'乙'});await b.wait(t('hello'));a.say({t:'cpu',level:'hard'});
  for(const c of [a,b])c.on=m=>{if(m.t==='room'&&m.view?.ask?.seat===m.seat)c.say({t:'act',n:m.view.move,a:decide(m.view)});};
  a.say({t:'start'});const end=await a.wait(m=>m.view?.over,20000);assert.equal(end.view.over.scores.length,3);assert.equal(end.members[1].name,'乙');
  a.ws.send('ping');await a.wait(t('pong'));
 }finally{await arena.close();}
});
test('KP：本物の支払いのコードと署名つきでつながり、最後まで遊ぶと1回だけ入る',async()=>{
 const {createDemo}=await import('../demo.mjs'),port=await new Promise(r=>{const a=createArena();a.http.listen(0,async()=>{const p=a.http.address().port;await a.close();r(p);});}),demo=await createDemo({port,luck:{10:0,100:0},pace:0});await new Promise(r=>demo.http.listen(port,r));const at=`http://localhost:${port}`;
 try{
  const go=await fetch(at+'/deck?room=ABCDE',{redirect:'manual'}),where=go.headers.get('location');assert.match(where,/^\/deck\/\?room=ABCDE#t=[a-f0-9]{48}$/);assert.match(await (await fetch(at+'/deck/')).text(),/KESO_KP/);
  const api=async(name,body)=>(await fetch(`${at}/api/kp/arena/${name}`,{method:'POST',body:JSON.stringify(body)})).json(),{session}=await api('session',{ticket:where.split('#t=')[1]});
  const a=client(port,'new=1',{name:'甲',session});await a.wait(t('hello'));a.say({t:'pace',fast:true});a.say({t:'cpu',level:'normal'});a.on=m=>{if(m.t==='room'&&m.view?.ask?.seat===m.seat)a.say({t:'act',n:m.view.move,a:decide(m.view)});};
  a.say({t:'start'});const paid=await a.wait(t('paid'),50000),won=a.view.over.winners.includes(0);assert.equal(paid.amount,won?600:200);assert.deepEqual(await api('deckstate',{session}),{balance:won?7600:200,first:won?0:2000,debut:won?0:5000});
 }finally{await demo.close();}
});
test('切れても同じ席へ戻れる。ない部屋・壊れた通信は断る',async()=>{
 const arena=createArena(),port=await listen(arena);
 try{
  const a=client(port,'new=1',{name:'甲'}),{code}=await a.wait(t('hello')),b=client(port,'room='+code,{name:'乙'}),seat=await b.wait(t('hello'));
  a.say({t:'start'});const before=await b.wait(m=>m.view);b.ws.terminate();await a.wait(m=>m.members?.[1]?.online===false);
  const c=client(port,'room='+code,{name:'乙',token:seat.token}),back=await c.wait(m=>m.view);assert.deepEqual(back.view.hand,before.view.hand);
  assert.match((await client(port,'room=ZZZZZ',{}).wait(t('bye'))).why,/見つかりません/);
  // 途中から来た人は観戦。一覧に出て、切れれば人数から消える。
  const live=async()=>(await (await fetch(`http://localhost:${port}/deck-live`)).json()).games;assert.deepEqual((await live()).map(g=>[g.code,g.players.map(p=>p.name),g.watching]),[[code,['甲','乙'],0]]);
  const w=client(port,'room='+code,{name:'丙'});assert.equal((await w.wait(t('hello'))).watch,true);assert.deepEqual((await w.wait(m=>m.view)).view.hand,[]);await a.wait(m=>m.watching===1);w.ws.terminate();for(let i=0;i<40&&(await live())[0].watching;i++)await new Promise(r=>setTimeout(r,50));assert.equal((await live())[0].watching,0);
  const d=client(port,'new=1');await new Promise(r=>d.ws.on('open',r));d.ws.send('{');assert.match((await d.wait(t('bye'))).why,/形/);
 }finally{await arena.close();}
});
test('画面を配る。フォルダの外は出さない',async()=>{
 const arena=createArena(),port=await listen(arena),at=`http://localhost:${port}`;
 try{for(const p of ['/deck/','/deck/client/main.js','/deck/shared/engine.js','/deck/client/potta.woff2','/arena/'])assert.equal((await fetch(at+p)).status,200,p);
  for(const p of ['/deck/%2e%2e/package.json','/deck/..%2fpackage.json','/services/arena/door.mjs','/deck/client/potta-LICENSE.txt'])assert.equal((await fetch(at+p)).status,404,p);}finally{await arena.close();}
});
test('入口：デッキから来た人は、本人確認の後に同じ部屋へ戻る。よそへは飛ばさない',async()=>{
 const request=async url=>url.endsWith('/token')?Response.json({access_token:'x'}):Response.json({user:{id:'333333333333333333'}});
 const door=createDoor({id:'111111111111111111',secret:'s',guild:'222222222222222222',origin:'https://a.example',request}),ask=(url,cookies='')=>door.check({method:'GET',url,cookies}),jar=r=>r.cookies.map(c=>c.split(';')[0]).join('; ');
 const page=await ask('/deck/?room=abcde');assert.equal(page.status,401);assert.match(page.body,/href="\/login\?to=deck-ABCDE"/);assert.match((await ask('/deck/?room="><b>')).body,/to=deck"/);assert.equal((await ask('/deck/shared/cards.js')).status,401);
 const go=async(to,old='')=>{const k=await ask('/login'+to,old),c=jar(k),state=/knock=(\w+)/.exec(c)[1];return (await ask(`/login/back?code=a&state=${state}`,c)).headers.location;};
 assert.equal(await go('?to=deck-ABCDE'),'/deck?room=ABCDE');assert.equal(await go('?to=deck'),'/deck');
 for(const bad of ['','?to=//evil.example','?to=deck-ABCDE/../x','?to=https://evil.example'])assert.equal(await go(bad),'/');assert.equal(await go('','to=deck'),'/');
});
