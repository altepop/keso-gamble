import test from 'node:test';
import assert from 'node:assert/strict';
import {createKpClient}from'../js/kp-client.js';
const storage=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};};
test('live operation persists before request; lost replies and reloads reuse one ID and never fall back to demo',async()=>{
 const saved=storage();saved.setItem('keso-kp-session-v1','session');const bodies=[];let fail=true;
 const request=async(url,init)=>{assert.equal(init.headers.Authorization,'Bearer session');if(url.endsWith('/state'))return Response.json({selfUserId:'one'});bodies.push({url,body:JSON.parse(init.body)});if(fail){fail=false;throw Error('offline');}return Response.json({status:'committed'});};
 const first=createKpClient({storage:saved,request,randomId:()=> 'stable-operation-id'});
 await first.state();await assert.rejects(first.operate('spin',{amount:100,type:'red'}),/通信/);assert.equal(first.pending,true);
 const reloaded=createKpClient({storage:saved,request});assert.equal(reloaded.connected,true);assert.equal(reloaded.pending,true);
 assert.deepEqual(await reloaded.resume(),{status:'committed'});assert.ok(bodies[0].url.endsWith('/operation'));assert.ok(bodies[1].url.endsWith('/operation/receipt'));assert.deepEqual(bodies[0].body,bodies[1].body);assert.equal(reloaded.pending,false);
 assert.equal(saved.getItem('keso-exchange-v0.2'),null);
});
test('definitive rejection clears pending; server uncertainty retains it and blocks new actions',async()=>{
 for(const retryable of [true,false]){const saved=storage();saved.setItem('keso-kp-session-v1','session');
 const client=createKpClient({storage:saved,request:async url=>url.endsWith('/state')?Response.json({selfUserId:'one'}):Response.json({error:'残高不足',retryable},{status:400}),randomId:()=> 'stable-operation-id'});
 await client.state();await assert.rejects(client.operate('trade',{}));assert.equal(client.pending,retryable);if(retryable){await assert.rejects(client.operate('spin',{}),/前の通信/);await assert.rejects(client.disconnect(),/通信結果/);}
 }
});
test('embedded requests use the Discord proxy mapping and auth codes are never persisted',async()=>{
 const saved=storage(),urls=[];const client=createKpClient({storage:saved,host:'123.discordsays.com',request:async(url,init)=>{urls.push(url);return Response.json(url.endsWith('auth')?{token:'new-session'}:{cash:0});}});
 assert.deepEqual(await client.connect(' c0de '),{cash:0});assert.deepEqual(urls,['/.proxy/kp-api/api/kp/auth','/.proxy/kp-api/api/kp/state']);assert.equal(saved.getItem('keso-kp-session-v1'),'new-session');assert.equal(saved.getItem('c0de'),null);
});
test('login survives closing a tab while pending payments remain isolated between tabs',async()=>{
 const persistent=storage(),tabA=storage(),tabB=storage();
 const request=async(url)=>Response.json(url.endsWith('/auth')?{token:'remembered-session'}:{cash:900,selfUserId:'one'});
 const first=createKpClient({storage:persistent,temporaryStorage:tabA,request});await first.connect('code');assert.equal(first.remembered,true);
 assert.equal(persistent.getItem('keso-kp-session-v1'),'remembered-session');assert.equal(tabA.getItem('keso-kp-session-v1'),null);
 const reopened=createKpClient({storage:persistent,temporaryStorage:tabB,request});assert.equal(reopened.connected,true);assert.equal((await reopened.state()).cash,900);
 const failed=createKpClient({storage:persistent,temporaryStorage:tabA,request:async url=>{if(url.endsWith('/state'))return Response.json({selfUserId:'one'});throw Error('offline')},randomId:()=> 'isolated-operation'});await failed.state();await assert.rejects(failed.operate('spin',{amount:100,type:'red'}));assert.equal(failed.pending,true);assert.equal(reopened.pending,false);assert.equal(persistent.getItem('keso-kp-pending-v1'),null);
 await reopened.disconnect();assert.equal(persistent.getItem('keso-kp-session-v1'),null);
});
test('an existing temporary login migrates to persistent storage without issuing another code',()=>{
 const persistent=storage(),temporary=storage();temporary.setItem('keso-kp-session-v1','old-session');temporary.setItem('keso-kp-pending-v1',JSON.stringify({id:'old-operation',action:'spin',args:{amount:100,type:'red'}}));
 const client=createKpClient({storage:persistent,temporaryStorage:temporary});assert.equal(client.connected,true);assert.equal(client.pending,true);assert.equal(client.remembered,true);assert.equal(persistent.getItem('keso-kp-session-v1'),'old-session');assert.equal(temporary.getItem('keso-kp-session-v1'),null);
});
test('blocked persistent storage falls back to temporary login and reports that it cannot remember',async()=>{
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')},removeItem(){throw Error('blocked')}},temporary=storage();
 const client=createKpClient({storage:blocked,temporaryStorage:temporary,request:async url=>Response.json(url.endsWith('/auth')?{token:'temporary-session'}:{cash:0})});
 await client.connect('code');assert.equal(client.connected,true);assert.equal(client.remembered,false);assert.equal(temporary.getItem('keso-kp-session-v1'),'temporary-session');await client.disconnect();assert.equal(temporary.getItem('keso-kp-session-v1'),null);
});
test('disconnect revokes the server session before forgetting the device, and a lost reply can be retried',async()=>{
 const saved=storage();saved.setItem('keso-kp-session-v1','session');let calls=0;
 const client=createKpClient({storage:saved,request:async(url,init)=>{assert.ok(url.endsWith('/logout'));assert.equal(init.headers.Authorization,'Bearer session');calls++;if(calls===1)throw Error('lost response');return Response.json({error:'already revoked'},{status:401});}});
 await assert.rejects(client.disconnect(),/通信/);assert.equal(client.connected,true);assert.equal(saved.getItem('keso-kp-session-v1'),'session');
 await client.disconnect();assert.equal(client.connected,false);assert.equal(saved.getItem('keso-kp-session-v1'),null);assert.equal(calls,2);
});

test('stored-session recovery validates the pending owner and never submits a pending charge',async()=>{
 const saved=storage(),temporary=storage(),operations=[];
 saved.setItem('keso-kp-session-v1','remembered');
 const request=async(url,init)=>{
  if(url.endsWith('/operation'))operations.push(init.body);
  return Response.json({selfUserId:'real-owner',cash:22000});
 };
 const reloaded=createKpClient({storage:saved,temporaryStorage:temporary,request});
 assert.deepEqual(await reloaded.restoreStoredSession(),{selfUserId:'real-owner',cash:22000});
 assert.equal(operations.length,0);
 temporary.setItem('keso-kp-pending-v1',JSON.stringify({id:'unfinished',owner:'other-user',action:'slot',args:{amount:20000}}));
 const wrong=createKpClient({storage:saved,temporaryStorage:temporary,request});
 await assert.rejects(wrong.restoreStoredSession(),/別の口座/);
 assert.equal(wrong.pending,true);
 assert.equal(operations.length,0);
});

test('duel SSE uses bearer header, accepts only bounded version hints and never sends payment actions',async()=>{
 const saved=storage();saved.setItem('keso-kp-session-v1','a'.repeat(48));
 const calls=[],hints=[];
 const eventBody=new TextEncoder().encode(': connected\n\ndata: {"id":"11111111-2222-4333-8444-555555555555","version":3}\n\ndata: {"id":"bad","version":4}\n\n');
 const client=createKpClient({storage:saved,request:async(url,init)=>{
  calls.push({url,method:init.method??'GET',authorization:init.headers.Authorization});
  return new Response(new ReadableStream({start(c){c.enqueue(eventBody);c.close();}}),{headers:{'Content-Type':'text/event-stream; charset=utf-8'}});
 }});
 await client.duelEvents({onOpen:()=>hints.push('open'),onHint:v=>hints.push(v)});
 assert.deepEqual(hints,['open',{id:'11111111-2222-4333-8444-555555555555',version:3}]);
 assert.equal(calls.length,1);
 assert.equal(calls[0].method,'GET');
 assert.equal(calls[0].authorization,'Bearer '+'a'.repeat(48));
 assert.ok(calls[0].url.endsWith('/api/kp/duels/events'));
 assert.doesNotMatch(calls[0].url,/aaaaaaaa|token=/);
});
test('duel SSE gracefully rejects unavailable event streams; regular polling stays separate',async()=>{
 const saved=storage();saved.setItem('keso-kp-session-v1','a'.repeat(48));
 const client=createKpClient({storage:saved,request:async()=>Response.json({error:'unsupported'},{status:503})});
 await assert.rejects(client.duelEvents({onHint:()=>assert.fail('must not emit')}),/定期更新/);
});

 test('revoked session permits same-owner reauth; receipt lookup never replays, explicit retry is bounded across reload',async()=>{
 const saved=storage(),key='keso-kp-pending-v1',calls=[];
 saved.setItem('keso-kp-session-v1','old');saved.setItem(key,JSON.stringify({id:'stable-operation-id',owner:'one',action:'spin',args:{amount:100}}));
 const request=async(url,init)=>{calls.push(url);if(url.endsWith('/state'))return init.headers.Authorization==='Bearer old'?Response.json({error:'expired'},{status:401}):Response.json({selfUserId:'one'});if(url.endsWith('/operation/receipt'))return Response.json({status:'unknown'});throw Error('offline');};
 const client=createKpClient({storage:saved,request});await assert.rejects(client.resume(),/expired/);await client.acceptActivitySession('new','one');
 await assert.rejects(client.resume(),/未成立/);assert.equal(client.canRetryPending,true);assert.equal(calls.filter(x=>x.endsWith('/operation')).length,0);
 await assert.rejects(client.retryPending(),/通信/);assert.equal(JSON.parse(saved.getItem(key)).retryAttempted,true);
 const again=createKpClient({storage:saved,request});await again.restoreStoredSession();await assert.rejects(again.retryPending(),/再送できません/);assert.equal(calls.filter(x=>x.endsWith('/operation')).length,1);
 });
 test('legacy ownerless and special pending remain read-only; storage failure cannot start a payment',async()=>{
 for(const entry of [{id:'stable-operation-id',action:'spin',args:{}},{id:'stable-operation-id',owner:'one',action:'stock-shock',args:{}}]){
  const saved=storage();saved.setItem('keso-kp-pending-v1',JSON.stringify(entry));const client=createKpClient({storage:saved,request:async url=>{if(url.endsWith('/state'))return Response.json({selfUserId:'one'});if(url.endsWith('/operation/receipt'))return Response.json({status:'unknown'});assert.fail('unexpected write');}});await client.acceptActivitySession('new','one');await assert.rejects(client.resume(),/未成立/);await assert.rejects(client.retryPending(),/再送できません/);assert.equal(client.pending,true);
 }
 const saved=storage();saved.setItem('keso-kp-session-v1','token');const blocked={...saved,setItem(){throw Error('blocked')}};const client=createKpClient({storage:saved,temporaryStorage:blocked,request:async url=>{assert.ok(url.endsWith('/state'));return Response.json({selfUserId:'one'});}});await client.state();await assert.rejects(client.operate('spin',{}),/保存/);assert.equal(client.pending,false);
 });

test('only an explicit first-send permission or rate rejection clears pending; a 401 or uncertain response never does',async()=>{
 for(const [status,retryable,remains] of [[403,false,false],[429,false,false],[401,false,true],[403,true,true],[429,true,true],[503,false,true]]){
  const saved=storage();saved.setItem('keso-kp-session-v1','session');const client=createKpClient({storage:saved,request:async url=>url.endsWith('/state')?Response.json({selfUserId:'one'}):Response.json({error:'rejected',retryable},{status}),randomId:()=> 'stable-operation-id'});
  await client.state();await assert.rejects(client.operate('stock-shock',{}),/rejected/);assert.equal(client.pending,remains);assert.equal(Boolean(saved.getItem('keso-kp-pending-v1')),remains);
 }
});
test('a refusal from something in between is told apart from our own 401 and from no network',async()=>{
 const saved=storage();saved.setItem('keso-kp-session-v1','session');
 const ask=answer=>createKpClient({storage:saved,request:async()=>answer()}).pulse().then(()=>null,e=>e);
 for(const answer of [()=>new Response('denied',{status:401}),()=>Response.json({message:'401: Unauthorized',code:0},{status:401}),()=>new Response('<html>',{status:200})]){const e=await ask(answer);assert.equal(e.relayed,true);assert.match(e.message,/途中で断られました/);}
 const ours=await ask(()=>Response.json({error:'接続が切れました。'},{status:401}));assert.deepEqual([ours.status,ours.relayed],[401,undefined]);
 assert.equal((await ask(()=>{throw Error('offline');})).network,true);
});

test('an operation that never arrived stops blocking play: after two minutes without a receipt, or when a resend is refused',async()=>{
 const saved=storage(),key='keso-kp-pending-v1';saved.setItem('keso-kp-session-v1','session');
 let now=1_000_000,answer=()=>{throw Error('offline');},receipt='unknown',n=0;const sent=[];
 const request=async(url,init)=>{if(url.endsWith('/state'))return Response.json({selfUserId:'one'});if(url.endsWith('/operation/receipt'))return Response.json({status:receipt});sent.push(JSON.parse(init.body));return answer();};
 const open=()=>createKpClient({storage:saved,request,clock:()=>now,randomId:()=>'stable-operation-id-'+n++});
 let client=open();await client.state();await assert.rejects(client.operate('mines-pick',{cell:1}),/通信/);
 await assert.rejects(client.operate('mines-pick',{cell:2}),/前の通信結果/);await assert.rejects(client.disconnect(),/通信結果/);
 now+=30_000;await assert.rejects(client.resume(),/あと90秒/);await assert.rejects(client.retryPending(),/通信/);assert.equal(client.canRetryPending,false);
 // Each send is waited for in full, also across a reload; the wait itself sends nothing.
 now+=119_000;client=open();await client.state();await assert.rejects(client.resume(),/あと1秒/);
 now+=1_000;assert.deepEqual(await client.resume(),{status:'not-arrived'});assert.equal(client.pending,false);assert.equal(saved.getItem(key),null);assert.equal(sent.length,2);
 answer=()=>Response.json({result:{ok:true}});assert.deepEqual(await client.operate('mines-pick',{cell:2}),{ok:true});
 // A committed one is always reported as such, however old.
 answer=()=>{throw Error('offline');};await assert.rejects(client.operate('slot',{amount:100}),/通信/);now+=999_000;receipt='committed';assert.deepEqual(await client.resume(),{status:'committed'});receipt='unknown';
 await assert.rejects(client.operate('mines-pick',{cell:3}),/通信/);answer=()=>Response.json({error:'マインズの勝負はありません。',retryable:false},{status:400});await assert.rejects(client.retryPending(),/勝負はありません/);assert.equal(client.pending,false);
});
test('an operation kept by an older version waits from the first reload; ownerless and owner-tool ones are never dropped',async()=>{
 for(const [entry,ends] of [[{owner:'one',action:'mines-pick'},true],[{owner:'one',action:'mines-pick',at:9e15},true],[{action:'spin'},false],[{owner:'one',action:'stock-shock'},false]]){
  const saved=storage();let now=5_000_000;saved.setItem('keso-kp-session-v1','session');saved.setItem('keso-kp-pending-v1',JSON.stringify({id:'stable-operation-id',args:{},retryAttempted:true,...entry}));
  const open=()=>createKpClient({storage:saved,clock:()=>now,request:async url=>Response.json(url.endsWith('/state')?{selfUserId:'one'}:{status:'unknown'})});
  let client=open();await client.state();await assert.rejects(client.resume(),/未成立/);now+=60_000;client=open();await client.state();now+=60_000;
  if(ends)assert.deepEqual(await client.resume(),{status:'not-arrived'});else await assert.rejects(client.resume(),/未成立/);
  assert.equal(client.pending,!ends);
 }
});
