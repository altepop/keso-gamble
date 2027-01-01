import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createOutbox,createLive,liveFrom} from '../services/arena-cloud/src/live.js';
import {createDoor} from '../services/arena/door.mjs';
const GUILD='222222222222222222',USER='333333333333333333',b64=b=>Buffer.from(b).toString('base64');
const pair=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']),key=b64(await crypto.subtle.exportKey('pkcs8',pair.privateKey));
/** Durable Objectの保存場所の代わり。 */
function storage(){const m=new Map();let alarm=null;return {m,get alarm(){return alarm;},put:async(k,v)=>{m.set(k,v);},delete:async k=>m.delete(k),getAlarm:async()=>alarm,setAlarm:async t=>{alarm=t;},list:async({prefix,limit=1e9})=>new Map([...m].filter(([k])=>k.startsWith(prefix)).slice(0,limit))};}
const quick=s=>({delays:[0,0],wait:async()=>{},log:()=>{},now:()=>1000,...s});

test('鍵と接続先の両方がそろった時だけ本番につなぎ、片方だけなら止まる',()=>{
 assert.equal(liveFrom({}),null);for(const env of [{ARENA_KP_URL:'https://w'},{ARENA_KP_KEY:key}])assert.throws(()=>liveFrom(env),/incomplete/);
 assert.ok(liveFrom({ARENA_KP_URL:'https://w',ARENA_KP_KEY:key}));
});
test('通知には、時刻と名前と中身をまとめた署名がつく',async()=>{
 const seen=[],live=createLive({url:'https://w',key,guild:GUILD,now:()=>1800000000000,request:async(url,o)=>{seen.push([url,o]);return Response.json({ticket:'t'});}});
 assert.equal(await live.ticket(USER),'t');const [url,o]=seen[0];assert.equal(url,'https://w/api/kp/arena/enter');assert.deepEqual(JSON.parse(o.body),{guild:GUILD,user:USER});
 assert.ok(await crypto.subtle.verify('Ed25519',pair.publicKey,Buffer.from(o.headers['x-arena-signature'],'base64'),new TextEncoder().encode(`1800000000000.enter.${o.body}`)));
});
test('画面からは、署名のいる通知も入場券の発行も呼べない。つながらない時は503、入場券は空',async()=>{
 const seen=[],live=createLive({url:'https://w',key,guild:GUILD,request:async(url,o)=>{seen.push([url,o]);return Response.json({ok:1},{status:409});}});
 for(const n of ['start','finish','boost','look','enter','ticket','__proto__'])assert.equal((await live.page(n,'{}')).status,404,n);assert.equal(seen.length,0);
 assert.equal((await live.page('gem','{"n":1}')).status,409);assert.equal(seen[0][1].body,'{"n":1}');assert.equal(seen[0][1].headers['x-arena-signature'],undefined);
 const down=createLive({url:'https://w',key,guild:GUILD,request:async()=>{throw Error('net');}});assert.equal((await down.page('state','{}')).status,503);assert.equal(await down.ticket(USER),'');
});
test('終わった試合は、届くまで控えが残り、目覚ましで送り直す',async()=>{
 const s=storage();let up=false,n=0;const box=createOutbox(s,async(name,b)=>{n++;assert.equal(name,'finish');if(!up)throw Error('net');return {amount:200,id:b.id};},quick());
 await assert.rejects(box.finish({id:'a',outcome:'win'}));assert.equal(n,3);assert.equal(s.m.size,1);assert.ok(s.alarm>1000);
 await box.retry();assert.equal(s.m.size,1);up=true;await box.retry();assert.equal(s.m.size,0);
 assert.deepEqual(await box.finish({id:'b',outcome:'win'}),{amount:200,id:'b'});assert.equal(s.m.size,0);
});
test('断られた通知は送り直さず、1日届かなければあきらめる',async()=>{
 const s=storage();let n=0,now=1000;const no=createOutbox(s,async()=>{n++;throw Object.assign(Error('Unknown match'),{final:true});},quick());
 await assert.rejects(no.finish({id:'a'}));assert.equal(n,1);assert.equal(s.m.size,0);
 const down=createOutbox(s,async()=>{throw Error('net');},quick({now:()=>now}));await assert.rejects(down.finish({id:'b'}));now+=86400001;await down.retry();assert.equal(s.m.size,0);
});
test('本番の入口は本人の番号を署名つきで持ち、練習用の印や書き換えた番号では入れない',async()=>{
 const set={id:'111111111111111111',secret:'s',guild:GUILD,origin:'https://a.example',request:async url=>Response.json(url.endsWith('/token')?{access_token:'x'}:{user:{id:USER}})};
 const enter=async door=>{const a=await door.check({method:'GET',url:'/login',cookies:''}),knock=a.cookies[0].split(';')[0],state=new URL(a.headers.location).searchParams.get('state');
  return (await door.check({method:'GET',url:`/login/back?code=c&state=${state}`,cookies:knock})).cookies[1].split(';')[0];};
 const real=createDoor({...set,real:true}),pass=await enter(real);assert.equal(real.known(pass),USER);
 assert.equal(real.known(pass.replace(USER,'333333333333333334')),null);assert.equal(createDoor(set).known(pass),null);assert.equal(real.known(await enter(createDoor(set))),null);
 const wall=await real.check({method:'GET',url:'/',cookies:''});assert.equal(wall.status,401);assert.doesNotMatch(wall.body,/テスト版/);
});
test('ソース置き場のページから開くと、本人を確かめる対戦サーバーへ移る。手元では移らない',async()=>{
 const code=await readFile(new URL('../arena/client/env.js',import.meta.url),'utf8'),go=hostname=>{let to=null;new Function('window','location',code)({}, {hostname,replace:u=>{to=u;}});return to;};
 assert.equal(go('altepop.github.io'),'https://keso-arena-lab.keso-arena.workers.dev/');assert.equal(go('localhost'),null);
});
