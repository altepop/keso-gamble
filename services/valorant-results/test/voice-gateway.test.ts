import test from 'node:test';
// Fixed wall clock for all tests in this file: midnight/09:00 boundaries stay deterministic.
test.beforeEach(t=>(t as import('node:test').TestContext).mock.timers.enable({apis:['Date'],now:Date.parse('2026-11-04T12:00:00+09:00')}));

import assert from 'node:assert/strict';
import {generateKeyPairSync,publicEncrypt,sign,constants} from 'node:crypto';
import {VoiceGateway} from '../src/voice-gateway.ts';
import {voiceControl} from '../src/voice-api.ts';
import {KP_COMMAND_VERSION} from '../src/kp-command.ts';
import type {VoiceEnv} from '../src/voice-gateway.ts';
import discord from '../discord-config.json' with {type:'json'};
class Memory {
 data=new Map<string,unknown>();alarm=0;
 async get<T>(key:string){return structuredClone(this.data.get(key)) as T|undefined;}
 async put(key:string,value:unknown){this.data.set(key,structuredClone(value));}
 async delete(key:string){return this.data.delete(key);}
 async list<T>({prefix}:{prefix:string}){return new Map([...this.data].filter(([key])=>key.startsWith(prefix)).map(([k,v])=>[k,structuredClone(v) as T]));}
 async setAlarm(at:number){this.alarm=at;}
}
class Socket extends EventTarget {
 readyState=1;sent:any[]=[];
 accept(){}
 send(text:string){this.sent.push(JSON.parse(text));}
 close(){this.readyState=3;}
 packet(packet:unknown){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(packet)}));}
 closeFromServer(code:number){const event=new Event('close');Object.defineProperty(event,'code',{value:code});this.dispatchEvent(event);}
}
const user='100000000000000101',bot='100000000000000102';
const noopDB={prepare:()=>({bind(){return this;},async run(){return {meta:{changes:1}};}}),async batch(){return [];}} as unknown as D1Database;
test('Gateway identifies with voice-only metadata intents, tracks humans, resumes, and never joins audio',async()=>{
 const rsa=generateKeyPairSync('rsa',{modulusLength:2048}),token='fixture.voice.token';
 const env:VoiceEnv={DB:noopDB,KP_BOOTSTRAP_PRIVATE_KEY:rsa.privateKey.export({type:'pkcs8',format:'pem'}).toString()};
 const storage=new Memory(),ctx={storage,blockConcurrencyWhile:(fn:()=>Promise<void>)=>fn()} as unknown as DurableObjectState;
 const originalFetch=globalThis.fetch,originalNow=Date.now,originalRandom=Math.random;let now=Date.parse('2026-10-27T01:00:00Z');const sockets:Socket[]=[];
 Date.now=()=>now;Math.random=()=>0;
 globalThis.fetch=async(url,init)=>{
  const path=String(url);
  if(path.includes('/users/@me'))return Response.json({id:bot,bot:true});
  if(path.includes('/guilds/'))return Response.json({id:discord.guildId});
  if(path.includes('/gateway/bot'))return Response.json({url:'wss://gateway.discord.gg',shards:1,session_start_limit:{remaining:1000}});
  if(path.startsWith('https://gateway.discord.gg')){assert.equal(new Headers(init?.headers).get('Upgrade'),'websocket');const socket=new Socket();sockets.push(socket);return {webSocket:socket} as unknown as Response;}
  throw Error('Unexpected network request');
 };
 try{
  const gateway=new VoiceGateway(ctx,env);
  const cipher=publicEncrypt({key:rsa.publicKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(token)).toString('base64');
  assert.equal((await gateway.fetch(new Request('https://voice/configure',{method:'POST',body:JSON.stringify({guildId:discord.guildId,encryptedToken:cipher})}))).status,200);
  assert.equal(JSON.stringify([...storage.data.values()]).includes(token),false);
  await gateway.alarm();const socket=sockets[0]!;
  socket.packet({op:10,d:{heartbeat_interval:1000}});await gateway.fetch(new Request('https://voice/status'));await new Promise(r=>setTimeout(r,5));
  assert.equal(socket.sent.find(p=>p.op===2).d.intents,1153,'voice state and guild reaction events only');
  socket.packet({op:11});socket.packet({op:0,s:1,t:'READY',d:{session_id:'fixture-session',resume_gateway_url:'wss://gateway.discord.gg'}});
  socket.packet({op:0,s:2,t:'GUILD_CREATE',d:{id:discord.guildId,afk_channel_id:'afk',channels:[{id:'normal',type:2},{id:'afk',type:2},{id:'stage',type:13}],members:[{user:{id:user}},{user:{id:bot,bot:true}}],voice_states:[{user_id:user,channel_id:'normal'},{user_id:bot,channel_id:'normal'}]}});
  let status=await (await gateway.fetch(new Request('https://voice/status'))).json() as {connected:boolean;tracked:number};assert.equal(status.connected,true);assert.equal(status.tracked,1);
  socket.packet({op:0,s:3,t:'VOICE_STATE_UPDATE',d:{guild_id:discord.guildId,user_id:user,channel_id:null,member:{user:{id:user}}}});
  status=await (await gateway.fetch(new Request('https://voice/status'))).json() as typeof status;assert.equal(status.tracked,0);
  socket.packet({op:7});await gateway.fetch(new Request('https://voice/status'));now+=91000;await gateway.alarm();const resumed=sockets[1]!;
  resumed.packet({op:10,d:{heartbeat_interval:1000}});await gateway.fetch(new Request('https://voice/status'));assert.equal(resumed.sent.find(p=>p.op===6).d.session_id,'fixture-session');
  assert.ok(sockets.every(s=>s.sent.every(p=>[1,2,6].includes(p.op))));
  resumed.closeFromServer(4004);assert.equal((await (await gateway.fetch(new Request('https://voice/status'))).json() as {enabled:boolean}).enabled,false);
 }finally{for(const socket of sockets)socket.closeFromServer(4004);globalThis.fetch=originalFetch;Date.now=originalNow;Math.random=originalRandom;}
});
test('voice bootstrap requires a fresh valid signature and the configured guild before forwarding',async()=>{
 const keys=generateKeyPairSync('ed25519'),pub=keys.publicKey.export({type:'spki',format:'der'}).toString('base64');let forwards=0;
 const env:VoiceEnv={DB:noopDB,VOICE_GATEWAY:{idFromName:()=>({}),get:()=>({fetch:async()=>{forwards++;return Response.json({accepted:true});}})} as unknown as DurableObjectNamespace};
 const request=(body:unknown,valid=true)=>{const text=JSON.stringify(body),at=String(Date.now());return new Request('https://worker/api/kp/voice/configure',{method:'POST',headers:{'X-Quiz-Time':at,'X-Quiz-Signature':valid?sign(null,Buffer.from(at+'.'+text),keys.privateKey).toString('base64'):'A'.repeat(86)+'=='},body:text});};
 const body={kind:'voice.gateway.configure',version:1,guildId:discord.guildId,encryptedToken:'A'.repeat(342)+'=='};
 assert.equal((await voiceControl(request(body,false),env,pub)).status,401);
 assert.equal((await voiceControl(request({...body,guildId:'100000000000000199'}),env,pub)).status,400);assert.equal(forwards,0);
 assert.equal((await voiceControl(request(body),env,pub)).status,200);assert.equal(forwards,1);
});
test('an invalid Bot credential reports only a fixed status category and is never stored',async()=>{
 const rsa=generateKeyPairSync('rsa',{modulusLength:3072}),token='fixture-do-not-print-token';const storage=new Memory();
 const ctx={storage,blockConcurrencyWhile:(fn:()=>Promise<void>)=>fn()} as unknown as DurableObjectState;
 const original=globalThis.fetch;globalThis.fetch=async()=>new Response('',{status:401});
 try{
  const gateway=new VoiceGateway(ctx,{DB:noopDB,KP_BOOTSTRAP_PRIVATE_KEY:rsa.privateKey.export({type:'pkcs8',format:'pem'}).toString()});
  const encryptedToken=publicEncrypt({key:rsa.publicKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from(token)).toString('base64');assert.equal(encryptedToken.length,512);
  assert.equal((await gateway.fetch(new Request('https://voice/configure',{method:'POST',body:JSON.stringify({guildId:discord.guildId,encryptedToken})}))).status,503);
  const status=await (await gateway.fetch(new Request('https://voice/status'))).text();assert.match(status,/bot_discord_http_401/);assert.equal(status.includes(token),false);assert.equal(storage.data.has('config'),false);
 }finally{globalThis.fetch=original;}
});
test('the Gateway socket is closed while voice chat is empty, and reopened within a minute of someone joining',async()=>{
 const rsa=generateKeyPairSync('rsa',{modulusLength:2048}),storage=new Memory(),other='100000000000000103';
 const db={prepare:(sql:string)=>({bind(){return this;},async all(){return {results:/FROM kp_wallets/.test(sql)?[{user},{user:other}]:[]};},async first(){return {expires_at:Date.now()+7200_000};},async run(){return {meta:{changes:1}};}}),async batch(){return [];}} as unknown as D1Database;
 const env:VoiceEnv={DB:db,KP_BOOTSTRAP_PRIVATE_KEY:rsa.privateKey.export({type:'pkcs8',format:'pem'}).toString()};
 const ctx={storage,blockConcurrencyWhile:(fn:()=>Promise<void>)=>fn()} as unknown as DurableObjectState;
 const real={fetch:globalThis.fetch,now:Date.now,random:Math.random};let now=Date.parse('2026-10-27T01:00:00Z');const sockets:Socket[]=[];
 let answer:(user:string)=>Response=()=>new Response('{}',{status:404});const asked:string[]=[];
 Date.now=()=>now;Math.random=()=>0;
 globalThis.fetch=async url=>{
  const path=String(url),voice=/\/voice-states\/(\d+)$/.exec(path);
  if(voice){asked.push(voice[1]!);return answer(voice[1]!);}
  if(path.includes('/gateway/bot'))return Response.json({url:'wss://gateway.discord.gg',shards:1});
  if(path.startsWith('https://gateway.discord.gg')){const socket=new Socket();sockets.push(socket);return {webSocket:socket} as unknown as Response;}
  if(path.includes('/reactions/'))return new Response(null,{status:204});
  if(path.includes('/users/@me'))return Response.json({id:bot,bot:true});
  return Response.json({id:discord.guildId});
 };
 try{
  await storage.put('kp_command_version',KP_COMMAND_VERSION);
  let gateway=new VoiceGateway(ctx,env);
  const look=async()=>await (await gateway.fetch(new Request('https://voice/status'))).json() as {connected:boolean;resting:boolean;tracked:number;error:string;commandsRegistered:boolean};
  const open=()=>sockets.filter(s=>s.readyState===1).length;
  const hello=async(inVoice:string[])=>{const s=sockets.at(-1)!;s.packet({op:10,d:{heartbeat_interval:60000}});await look();await new Promise(r=>setTimeout(r,3));s.packet({op:11});
   s.packet({op:0,s:1,t:'READY',d:{session_id:'s',resume_gateway_url:'wss://gateway.discord.gg'}});
   s.packet({op:0,s:2,t:'GUILD_CREATE',d:{id:discord.guildId,afk_channel_id:'afk',channels:[{id:'normal',type:2},{id:'afk',type:2}],members:[{user:{id:user}},{user:{id:bot,bot:true}}],voice_states:[{user_id:bot,channel_id:'normal'},...inVoice.map(id=>({user_id:id,channel_id:'normal'}))]}});await look();};
  // The alarm fires every 30 s with a live socket (acknowledged heartbeats).
  const pass=async(ms:number)=>{for(let t=0;t<ms;t+=30000){now+=30000;sockets.at(-1)?.packet({op:11});await gateway.alarm();}};
  const cipher=publicEncrypt({key:rsa.publicKey,padding:constants.RSA_PKCS1_OAEP_PADDING,oaepHash:'sha256'},Buffer.from('fixture')).toString('base64');
  await gateway.fetch(new Request('https://voice/configure',{method:'POST',body:JSON.stringify({guildId:discord.guildId,encryptedToken:cipher})}));
  await gateway.alarm();await hello([user]);
  await pass(20*60_000);assert.equal(open(),1,'stays connected while a member is in voice');
  const earned=()=>(storage.data.get('voice:2026-10-27:'+user) as {ms:number}).ms;assert.equal(earned(),20*60_000);
  sockets[0]!.packet({op:0,s:3,t:'VOICE_STATE_UPDATE',d:{guild_id:discord.guildId,user_id:user,channel_id:null,member:{user:{id:user}}}});
  await pass(2*60_000);assert.equal(open(),1);await pass(2*60_000);
  assert.equal(open(),0,'a bot alone does not hold the socket');
  const resting=await look();assert.deepEqual([resting.connected,resting.resting,resting.error],[true,true,'']);
  // The sleeping object loses its memory; the rest survives in storage.
  gateway=new VoiceGateway(ctx,env);assert.equal((await look()).commandsRegistered,true);
  await gateway.fetch(new Request('https://voice/ensure'));now+=60_000;await gateway.alarm();
  assert.deepEqual(new Set(asked),new Set([user,other]));assert.equal(open(),0);assert.equal(storage.alarm,now+60_000);
  answer=()=>Response.json({channel_id:'afk'});now+=60_000;await gateway.alarm();assert.equal(open(),0,'the AFK channel earns nothing');
  answer=()=>Response.json({retry_after:5},{status:429});now+=60_000;await gateway.alarm();assert.equal(open(),0,'a rate limit waits for the next minute');
  answer=id=>id===other?Response.json({channel_id:'normal'}):new Response('{}',{status:404});now+=60_000;await gateway.alarm();
  assert.equal(open(),1,'someone joined');assert.equal(storage.data.has('rest'),false);
  await hello([user]);const before=earned();await pass(5*60_000);assert.equal(earned(),before+5*60_000,'counts again, and never the time asleep');
  sockets.at(-1)!.packet({op:0,s:4,t:'VOICE_STATE_UPDATE',d:{guild_id:discord.guildId,user_id:user,channel_id:null,member:{user:{id:user}}}});
  answer=()=>new Response('{}',{status:404});await pass(4*60_000);assert.equal(open(),0);
  // An open ✅ recruitment needs its reactions.
  await gateway.fetch(new Request('https://voice/recruit/register',{method:'POST',body:JSON.stringify({guild:discord.guildId,channel:'100000000000000200',message:'100000000000000201'})}));
  assert.equal(open(),1);await hello([]);await pass(60*60_000);assert.equal(open(),1);
  await storage.delete('gc:recruit:100000000000000201');await pass(60_000);assert.equal(open(),0);
  // An unclear answer (no permission to see the channel) lets the socket find out, but not every few minutes.
  answer=()=>new Response('{}',{status:403});now+=100_000;await gateway.alarm();assert.equal(open(),1);
  await hello([]);await pass(9*60_000);assert.equal(open(),1);const opened=sockets.length;await pass(30*60_000);assert.ok(sockets.length-opened<=3,'at most one attempt per ten minutes');
 }finally{for(const s of sockets)s.closeFromServer(4004);globalThis.fetch=real.fetch;Date.now=real.now;Math.random=real.random;}
});
