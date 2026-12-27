import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {URL as NodeURL} from 'node:url';
import {initializeKp,syncKpAccounts} from '../src/kp.ts';
import type {KpMapping} from '../src/kp.ts';
import {ledgerHistory} from '../src/kp-history.ts';
import {discordInteractions} from '../src/discord-interactions.ts';
import type {Env} from '../src/index.ts';
import {FOREVER,SE_COMPONENT,SE_PASSES,SE_PRICE,SOUNDS,buyPass,runSoundboard,soundPanel,soundWallet} from '../src/soundboard.ts';
const guild='100000000000000100',user='100000000000000101',other='100000000000000102',app='100000000000000201';
const mapping:KpMapping={guildId:guild,accounts:[user,other].map((u,i)=>({riotId:`P${i}#JP1`,discordUserId:u}))};
const DAY=86_400_000,NOW=Date.parse('2026-12-28T12:00:00+09:00');
let serial=0;const flake=()=>String(200000000000000000n+BigInt(serial++));
async function fixture(voice:{status?:string;code?:number;answer?:unknown;fail?:boolean}={}){
 const sql=new DatabaseSync(':memory:');
 for(const file of readdirSync(new NodeURL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new NodeURL('../migrations/'+file,import.meta.url),'utf8'));
 class Query{text:string;values:unknown[];constructor(text:string,values:unknown[]=[]){this.text=text;this.values=values;}
  bind(...values:unknown[]){return new Query(this.text,values);}
  first(){return sql.prepare(this.text).get(...this.values as never[])??null;}
  all(){return {results:sql.prepare(this.text).all(...this.values as never[])};}
  run(){const r=sql.prepare(this.text).run(...this.values as never[]);return {meta:{changes:Number(r.changes)}};}}
 const env={KP_BOOTSTRAP_PRIVATE_KEY:'fixture-key',MUSIC_VOICE_URL:'https://keso-music.onrender.com',MUSIC_BRIDGE_TOKEN:'z'.repeat(64),
  DB:{prepare:(text:string)=>new Query(text),batch:(queries:Query[])=>{sql.exec('BEGIN');try{const rows=queries.map(q=>q.run());sql.exec('COMMIT');return rows;}catch(e){sql.exec('ROLLBACK');throw e;}}}} as unknown as Env;
 mapping.accounts.forEach((x,i)=>sql.prepare('INSERT INTO tracked_players VALUES(?,?,?,?)').run(x.riotId,'p-'+i,'ap',0));
 await initializeKp(env,mapping);await syncKpAccounts(env,mapping);
 const balance=(u=user)=>Number(sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(u)!.balance);
 const set=(amount:number,u=user)=>{if(amount-balance(u))sql.prepare("INSERT INTO kp_ledger VALUES(?,?,?,?,'test',?)").run('in'+serial++,guild,u,amount-balance(u),NOW-1000);};
 const sent:Array<{path:string;body:any}>=[];
 const request=(async(url:URL,init?:RequestInit)=>{
  const path=new URL(url).pathname;sent.push({path,body:init?.body?JSON.parse(String(init.body)):null});
  if(path==='/health')return Response.json({status:voice.status??'ready'});
  if(voice.fail)throw Error('timeout');
  return Response.json(voice.answer??{ok:true,played:true},{status:voice.code??200});
 }) as unknown as typeof fetch;
 const press=(custom?:string,id=flake(),now=NOW,u=user)=>runSoundboard(env,guild,u,id,custom,request,undefined,now);
 const owe=(amount:number)=>sql.prepare("INSERT INTO kp_debt_events(id,guild,user,amount,kind,at) VALUES(?,?,?,?,'borrow',?)").run('d'+serial++,guild,user,amount,NOW);
 return {env,sql,balance,set,sent,press,voice,owe,rows:()=>Number(sql.prepare("SELECT COUNT(*) n FROM kp_ledger WHERE kind LIKE 'sound%'").get()!.n)};
}
const ids=(card:{components:unknown[]})=>(card.components as any[]).flatMap(r=>r.components.map((c:any)=>c.custom_id as string));
test('every sound has a file, a valid button and a label Discord accepts',()=>{
 assert.equal(new Set(SOUNDS.map(s=>s.id)).size,SOUNDS.length);
 for(const s of SOUNDS){
  assert.ok(existsSync(new NodeURL('../../../'+s.file,import.meta.url)),s.file);
  assert.match(`se:play:${s.id}:0`,SE_COMPONENT);assert.ok(s.label.length>0&&s.label.length<=20,s.label);
  assert.ok(s.gain===undefined||(s.gain>=.1&&s.gain<=2),s.id);
 }
});
test('a press costs 300 KP once, only after the sound is playing',async()=>{
 const f=await fixture();f.set(1000);const id=flake();
 const card=await f.press('se:play:win:0',id);
 assert.match(card.content,/勝ち を鳴らしました（−300 KP）/);assert.equal(f.balance(),1000-SE_PRICE);
 const sound=f.sent.find(x=>x.path==='/v1/sound')!.body;
 assert.deepEqual([sound.guildId,sound.userId,sound.requestId,sound.sound],[guild,user,id,'win']);
 await f.press('se:play:win:0',id);assert.equal(f.balance(),700,'the same press is not paid twice');
 assert.equal((await ledgerHistory(f.env,guild,user)).find(x=>x.kind==='sound')?.label,'サウンドボード');
});
test('a sound that did not play is never paid, whatever went wrong',async()=>{
 const f=await fixture();f.set(1000);
 for(const [voice,text] of [
  [{answer:{ok:true,played:false,reason:'not_in_voice'}},/ボイスチャンネルへ入って/],
  [{answer:{ok:true,played:false,reason:'other_voice'}},/別のボイスチャンネル/],
  [{answer:{ok:true,played:false,reason:'too_soon',waitSec:4}},/あと4秒/],
  [{answer:{ok:true,played:false,reason:'audio_error'}},/鳴らせませんでした/],
  [{answer:{ok:false,reason:'bot_unavailable'},code:503},/起動中/],
  [{answer:{ok:false,message:'Not found'},code:404},/まだ音楽Botに届いていません/],
  [{fail:true},/返事がありません/],[{status:'starting'},/起動中/]] as const){
  for(const key of ['answer','code','fail','status'] as const)delete f.voice[key];
  Object.assign(f.voice,voice);
  const card=await f.press('se:play:coins:0');
  assert.match(card.content,text);assert.match(card.content,/KPは引かれていません/);assert.equal(f.balance(),1000);
 }
 assert.equal(f.rows(),0);
});
test('without enough KP, or while 借KP is owed, the bot is not even asked',async()=>{
 const f=await fixture();f.set(SE_PRICE-1);
 assert.match((await f.press('se:play:coins:0')).content,/KPが足りません/);
 f.set(50_000);await soundWallet(f.env,guild,user,NOW);f.owe(500);
 assert.match((await f.press('se:play:coins:0')).content,/借KPを返し終わるまで/);
 assert.match((await f.press('se:ask:day:0')).content,/借KPを返し終わるまで/);
 assert.match(await buyPass(f.env,guild,user,'day',flake(),NOW),/借KP/);
 assert.equal(f.sent.length,0);assert.equal(f.balance(),50_000);
});
test('a pass is confirmed first, bought once, makes presses free, and ends on time',async()=>{
 const f=await fixture();f.set(20_000);
 const ask=await f.press('se:ask:day:0');
 assert.match(ask.content,/1日券を買いますか/);assert.match(ask.content,/20,000 KP → 10,000 KP/);assert.equal(f.balance(),20_000);
 const buy=ids(ask).find(x=>x.startsWith('se:buy:'))!;
 assert.match((await f.press(buy)).content,/1日券を買いました（−10,000 KP）/);
 assert.match((await f.press(buy)).content,/もう買ってあります/);assert.equal(f.balance(),10_000,'a double tap is one purchase');
 assert.match((await f.press('se:play:win:0')).content,/券で無料/);assert.equal(f.balance(),10_000);
 assert.match((await f.press('se:play:win:0',flake(),NOW+DAY)).content,/−300 KP/);assert.equal(f.balance(),9_700);
 assert.equal((await soundWallet(f.env,guild,other,NOW)).until,0,'only the buyer has it');
 f.owe(100);assert.match((await f.press('se:play:win:0')).content,/券で無料/,'a paid pass keeps working');
});
test('passes add up, and 永久券 never ends and cannot be bought twice',async()=>{
 const f=await fixture();f.set(1_000_000);
 await buyPass(f.env,guild,user,'day',flake(),NOW);await buyPass(f.env,guild,user,'week',flake(),NOW+1000);
 assert.equal((await soundWallet(f.env,guild,user,NOW)).until,NOW+8*DAY);
 await buyPass(f.env,guild,user,'forever',flake(),NOW);
 const left=1_000_000-SE_PASSES.day.price-SE_PASSES.week.price-SE_PASSES.forever.price;assert.equal(f.balance(),left);
 const wallet=await soundWallet(f.env,guild,user,NOW+100_000*DAY);assert.equal(wallet.until,FOREVER);
 for(const kind of ['day','week','forever'] as const)assert.match(await buyPass(f.env,guild,user,kind,flake(),NOW),/永久券を持っています/);
 assert.equal(f.balance(),left);assert.ok(!ids(soundPanel(wallet)).some(x=>x.startsWith('se:ask')));
 f.set(0,other);assert.match(await buyPass(f.env,guild,other,'day',flake(),NOW),/KPが足りません/);assert.equal(f.balance(other),0);
});
test('passes cost 10,000 / 50,000 / 500,000, and a confirmation with an older price buys nothing',async()=>{
 assert.deepEqual([SE_PRICE,SE_PASSES.day.price,SE_PASSES.week.price,SE_PASSES.forever.price],[300,10_000,50_000,500_000]);
 const f=await fixture();f.set(600_000);
 for(const old of [`se:buy:forever:${flake()}:0`,`se:buy:forever:${flake()}:0:100000`]){
  assert.match(old,SE_COMPONENT);const card=await f.press(old);
  assert.match(card.content,/値段が変わりました。まだ買っていません/);assert.match(card.content,/500,000 KP・期限なし/);
  assert.equal(f.balance(),600_000);assert.equal(f.rows(),0);
  assert.ok(ids(card)[0].endsWith(':500000'));assert.ok(ids(card)[0].length<=100);
 }
 const again=await f.press('se:ask:forever:0');
 assert.match((await f.press(ids(again)[0])).content,/永久券を買いました（−500,000 KP）/);assert.equal(f.balance(),100_000);
});
test('the panel fits Discord: 5 rows of 5, unique ids, and pages after 20 sounds',()=>{
 const many=Array.from({length:45},(_,i)=>({id:'s'+i,label:'音'+i,file:'x'})),wallet={balance:0,debt:0,until:0};
 const seen=new Set<string>();
 for(const page of [0,1,2,9]){
  const card=soundPanel(wallet,page,'',many),all=ids(card);
  assert.ok(card.components.length<=5&&(card.components as any[]).every(r=>r.components.length>=1&&r.components.length<=5));
  assert.equal(new Set(all).size,all.length);
  for(const c of (card.components as any[]).flatMap(r=>r.components))if(!c.disabled)assert.match(c.custom_id,SE_COMPONENT);
  all.filter(x=>x.startsWith('se:play')).forEach(x=>seen.add(x.split(':')[2]));
 }
 assert.equal(seen.size,45);
 assert.match(soundPanel(wallet,0,'',[]).content,/音はまだありません/);
 assert.ok(ids(soundPanel(wallet)).length<=25);
});
test('/se and its buttons go through the signed endpoint: private panel, edited in place, not on someone else\'s message',async t=>{
 const f=await fixture();f.set(1000);
 const keys=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']) as CryptoKeyPair,hex=(b:ArrayBuffer)=>Buffer.from(b).toString('hex');
 const config={applicationId:app,guildId:guild,publicKey:hex(await crypto.subtle.exportKey('raw',keys.publicKey) as ArrayBuffer)};
 const edits:any[]=[];
 t.mock.method(globalThis,'fetch',async(url:string|URL,init?:RequestInit)=>{
  const u=String(url);
  if(u.includes('discord.com')){edits.push(JSON.parse(String(init!.body)));return Response.json({id:flake()});}
  return u.endsWith('/health')?Response.json({status:'ready'}):Response.json({ok:true,played:true});
 });
 const send=async(body:object)=>{
  const raw=JSON.stringify({id:flake(),application_id:app,token:'tok',guild_id:guild,member:{user:{id:user}},...body}),stamp=String(Math.floor(Date.now()/1000));
  const signature=hex(await crypto.subtle.sign('Ed25519',keys.privateKey,new TextEncoder().encode(stamp+raw)));
  const jobs:Promise<unknown>[]=[];
  const reply=await discordInteractions(new Request('https://bot.workers.dev/interactions',{method:'POST',body:raw,headers:{'X-Signature-Ed25519':signature,'X-Signature-Timestamp':stamp}}),f.env,{waitUntil:(p:Promise<unknown>)=>jobs.push(p)} as unknown as ExecutionContext,config);
  await Promise.all(jobs);return reply.json() as Promise<any>;
 };
 assert.deepEqual(await send({type:2,data:{name:'se'}}),{type:5,data:{flags:64}});
 assert.match(edits.at(-1).content,/サウンドボード/);assert.ok(edits.at(-1).components.length>1);
 assert.deepEqual(await send({type:3,data:{custom_id:'se:play:win:0'},message:{flags:64}}),{type:6});
 assert.match(edits.at(-1).content,/を鳴らしました/);assert.equal(f.balance(),700);
 const before=edits.length,refused=await send({type:3,data:{custom_id:'se:play:win:0'},message:{flags:0}});
 assert.match(refused.data.content,/自分の \/se/);assert.equal(edits.length,before);assert.equal(f.balance(),700);
});
