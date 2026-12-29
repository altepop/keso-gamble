import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {addMove,newStats,pastMatches,takeRecord} from '../src/mahjong-stats.ts';
import type {TableSession} from '../src/mahjong-news.ts';
import {MahjongEastMatch} from '../src/mahjong-east-match.js';
// @ts-expect-error Plain JavaScript as well.
import {baselineEastCpu} from '../src/mahjong-east-session.js';
const guild='100000000000000001',user='200000000000000001';
const end=(x:object={},v:object={})=>({end:{number:1,round:0,honba:0,winner:0,loser:2,tsumo:false,han:5,yakuman:0,yaku:['立直'],total:8000,delta:[8000,0,-8000,0],...x},view:{scores:[25000,25000,25000,25000],riichi:[false],melds:[[]],...v}});
const s=(x:object)=>({matchId:'m',status:'playing',entry:100,frames:[],...x} as unknown as TableSession);
function database(){
 const sql=new DatabaseSync(':memory:');
 const DB={prepare:(q:string)=>({bind:(...v:unknown[])=>({run:async()=>({meta:{changes:Number(sql.prepare(q).run(...v as never[]).changes)}}),first:async()=>sql.prepare(q).get(...v as never[])??null,all:async()=>({results:sql.prepare(q).all(...v as never[])})}),run:async()=>sql.prepare(q).run(),first:async()=>sql.prepare(q).get()??null})} as unknown as D1Database;
 return {sql,DB};
}
test('a hand counts once, and wins, deal-ins, riichi and calls go to the right place',()=>{
 let stats=newStats(1);
 const add=(x:object,key:string)=>{const r=addMove(stats,s(x),key);stats=r.stats;return r.bests;};
 assert.deepEqual(add({frames:[end({}, {riichi:[true]})]},'m:0'),{points:8000});assert.deepEqual(add({frames:[end()]},'m:0'),{});
 assert.deepEqual(add({frames:[end({winner:3,loser:0,total:3900})]},'m:1'),{});
 add({frames:[end({winner:undefined,loser:undefined,tenpai:[true]},{melds:[[{type:'pon'}]]})]},'m:2');
 add({frames:[end({winner:1,loser:null,tsumo:true},{melds:[[{type:'ankan'}]]})]},'m:3');
 assert.deepEqual(stats.east,{ranks:[0,0,0,0],net:0,hands:4,wins:1,dealt:1,riichi:1,called:1,wonPoints:8000,dealtPoints:3900});
 for(let i=0;i<3;i++)add({status:'finished',settlement:{rank:1,net:200}},'a:'+i);
 assert.equal(stats.bestStreak,3);assert.deepEqual(add({status:'finished',entry:10000,settlement:{rank:4,net:-10000}},'b:0'),{});
 assert.deepEqual([stats.streak,stats.bestStreak,stats.east.ranks,stats.hanchan.ranks,stats.hanchan.net],[0,3,[3,0,0,0],[0,0,0,1],-10000]);
});
test('earlier matches give places and KP, without the open, refunded or current one',async()=>{
 const {sql,DB}=database();
 for(const t of ['mahjong_east_matches','mahjong_hanchan_matches'])sql.exec(`CREATE TABLE ${t}(id TEXT,guild TEXT,user TEXT,entry INTEGER,payout INTEGER,status TEXT)`);
 const put=(t:string,...v:unknown[])=>sql.prepare(`INSERT INTO ${t} VALUES(?,?,?,?,?,?)`).run(...v as never[]);
 put('mahjong_east_matches','1',guild,user,100,300,'settled');put('mahjong_east_matches','2',guild,user,100,75,'settled');put('mahjong_east_matches','3',guild,user,100,100,'refunded');
 put('mahjong_east_matches','4',guild,'other',100,300,'settled');put('mahjong_hanchan_matches','5',guild,user,10000,0,'settled');put('mahjong_hanchan_matches','now',guild,user,10000,30000,'settled');
 const x=await pastMatches(DB,{guild,user},'now',newStats(1));
 assert.deepEqual([x.east.ranks,x.east.net,x.hanchan.ranks,x.hanchan.net],[[1,0,1,0],175,[0,0,0,1],-10000]);sql.close();
});
test('the group record only rises, and only beating somebody is news',async()=>{
 const {sql,DB}=database();sql.exec('CREATE TABLE kp_settings(key TEXT PRIMARY KEY,value TEXT)');
 assert.equal(await takeRecord(DB,guild,'points',12000,user),false);assert.equal(await takeRecord(DB,guild,'points',12000,'b'),false);
 assert.equal(await takeRecord(DB,guild,'points',9000,'b'),false);assert.equal(await takeRecord(DB,guild,'points',100000,'b'),true);assert.equal(await takeRecord(DB,guild,'points',16000,user),false);
 assert.equal(JSON.parse(String(sql.prepare('SELECT value FROM kp_settings').get()!.value)).user,'b');sql.close();
});
test('a whole match at the real table is counted once, even when its last answer is asked for again',async()=>{
 const {sql,DB}=database(),owner={guild,user};
 sql.exec("CREATE TABLE kp_wallets(guild TEXT,user TEXT,balance INTEGER CHECK(balance>=0),PRIMARY KEY(guild,user));CREATE TABLE kp_debts(guild TEXT,user TEXT,amount INTEGER);CREATE TABLE kp_ledger(id TEXT PRIMARY KEY,guild TEXT,user TEXT,delta INTEGER,kind TEXT,at INTEGER);CREATE TABLE kp_settings(key TEXT PRIMARY KEY,value TEXT)");
 sql.exec(readFileSync('schema/mahjong-east-isolated.sql','utf8') as string);sql.prepare('INSERT INTO kp_wallets VALUES(?,?,?)').run(guild,user,100000);
 const data=new Map<string,unknown>(),storage={get:async(k:string)=>structuredClone(data.get(k)),put:async(k:string,v:unknown)=>{data.set(k,structuredClone(v));}};
 const env={DB,KP_MAHJONG_EAST_MODE:'durable-isolated',MAHJONG_EAST_MATCH:{idFromName:(x:string)=>x},MAHJONG_EAST_C3:{fetch:async(url:string)=>String(url).endsWith('/health')?Response.json({ready:true,version:'miai-4p-east-B-v1'}):new Response(null,{status:503})}};
 const table=new MahjongEastMatch({id:guild+':'+user,storage} as never,env as never);
 const ask=async(cmd:object)=>(await table.fetch(new Request('https://x.test/command',{method:'POST',body:JSON.stringify({owner,cmd})}))).json() as Promise<any>;
 const warn=console.warn;console.warn=()=>{};
 try{
  let r=await ask({action:'start',operationId:'start-op-0000000001',entry:100,terms:'east-miai-v3'}),hands=0,last={};const me=baselineEastCpu();
  while(r.session.status==='playing'){
   const x=r.session,d=me(structuredClone(x.request));
   last={action:'move',operationId:'move-op-'+String(x.seq).padStart(10,'0'),matchId:x.matchId,sequence:x.seq,choice:x.choices.findIndex((a:any)=>a.type===d.type&&a.id===d.id&&!!a.riichi===!!d.riichi&&a.kind===d.kind&&JSON.stringify(a.use)===JSON.stringify(d.use))};
   r=await ask(last);const ends=r.session.frames.filter((f:any)=>f.end).length;hands+=ends;assert.equal(!!r.stats,ends>0);
  }
  assert.equal(r.stats.east.hands,hands);assert.equal(hands,r.session.lastRound.number);
  assert.equal(r.stats.east.ranks[r.session.settlement.rank-1],1);assert.equal(r.stats.east.ranks.reduce((a:number,b:number)=>a+b),1);
  assert.deepEqual((await ask(last)).stats,r.stats);assert.deepEqual((await ask({action:'get'})).stats,r.stats);
 }finally{console.warn=warn;sql.close();}
});
