import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {RECENT_DUELS,RECENT_LEDGER,RECENT_MATCHES,RECENT_UNITE,recentWins,resultsFrom} from '../src/recent-wins.ts';
import type {KpEnv} from '../src/kp.ts';
const row=(id:string,kind:string,delta:number,user='1234',mode:string|null=null,at=10)=>({id,kind,delta,user,mode,at});
test('one result is one line with its relics and penalties; small results and private rows are left out',()=>{
 const {wins,losses}=resultsFrom([row('m1','match',2000,'1234','unrated'),row('relic:m1','relic',20000,'1234',null,12),row('m2','match',3000,'1234','unrated'),row('penalty:m2','match',-9000,'1234','unrated'),
  row('duel:stake:a:d','duel',-5000),row('duel:payout:a:d','duel',10000),row('duel-bonus:d:1234','duel-bonus',5000),row('duel:stake:b:d','duel',-5000,'5678'),row('duel-bonus:d:5678','duel-bonus',1000,'5678'),
  row('g:1234:x:race-settle:9','game',8400),row('g:1234:x:trade-1','game',99999),row('grant','grant',99999),row('rank-up:1','match',50000),row('m3','match',500,'1234','spikerush')],new Map([['1234','甲']]));
 assert.deepEqual(new Set(wins.map(w=>`${w.name} ${w.label} ${w.net}`)),new Set(['甲 アンレ 22000','甲 決闘 10000','甲 競馬の的中 8400']));
 assert.equal(wins[0].time,12);
 assert.deepEqual(new Set(losses.map(w=>`${w.name} ${w.label} ${w.net}`)),new Set(['甲 アンレ -6000','メンバー 5678 決闘 -4000']));
});
test('the wins are read once in two minutes, however many members have the home open',async()=>{
 let reads=0;const env={DB:{prepare:(sql:string)=>({bind:()=>({all:async()=>{reads++;assert.match(sql,/LIMIT (100|40|10)\b/);return {results:[row('m1','match',2000,'1','unrated')]};}})})}} as unknown as KpEnv;
 for(const at of [1000,2000,120999])assert.deepEqual((await recentWins(env,'g',new Map(),at)).wins.map(w=>w.net),[2000],'a row found twice counts once');
 assert.equal(reads,4);await recentWins(env,'g',new Map(),121000);assert.equal(reads,8);
});
function ledger(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(`CREATE TABLE kp_ledger(id TEXT PRIMARY KEY,guild TEXT,user TEXT,delta INTEGER,kind TEXT,at INTEGER);CREATE INDEX kp_ledger_guild_at ON kp_ledger(guild,at);
  CREATE TABLE kp_events(id TEXT PRIMARY KEY,guild TEXT,mode TEXT,at INTEGER);CREATE INDEX kp_events_guild_at ON kp_events(guild,at);
  CREATE TABLE unite_atomic_receipts(id TEXT PRIMARY KEY,guild TEXT,at INTEGER);CREATE INDEX unite_atomic_receipts_at ON unite_atomic_receipts(at);
  CREATE TABLE kp_board_duels(id TEXT PRIMARY KEY,guild TEXT,user_a TEXT,user_b TEXT,status TEXT,updated_at INTEGER);CREATE INDEX kp_board_duels_retention ON kp_board_duels(guild,status,updated_at)`);
 const add=(id:string,user:string,delta:number,kind:string,at:number)=>sql.prepare('INSERT INTO kp_ledger VALUES(?,?,?,?,?,?)').run(id,'g',user,delta,kind,at);
 return {sql,add,env:{DB:{prepare:(s:string)=>({bind:(...v:string[])=>({all:async()=>({results:sql.prepare(s).all(...v)})})})}} as unknown as KpEnv};
}
test('hundreds of slot spins after a match do not hide it, with its relics and penalties',async()=>{
 const {sql,add,env}=ledger();
 sql.prepare('INSERT INTO kp_events VALUES(?,?,?,?)').run('m1','g','unrated',1000);add('m1','a',3000,'match',1000);add('relic:m1','a',17000,'relic',1001);add('penalty:m1','a',-500,'match',1002);
 sql.prepare('INSERT INTO unite_atomic_receipts VALUES(?,?,?)').run('u1','g',900);add('u1','b',4000,'unite',900);
 for(let i=0;i<400;i++)add('op:g:c:slot-'+i,'c',i%2?900:-500,'game',2000+i);
 assert.deepEqual((await recentWins(env,'g',new Map([['a','甲'],['b','乙']]),10_000_000)).wins.map(w=>`${w.name} ${w.label} ${w.net}`),['甲 アンレ 19500','乙 ポケモンユナイト 4000']);
});
test('a missing optional table or index only leaves out its own games',async()=>{
 const {sql,add,env}=ledger();sql.exec('DROP TABLE unite_atomic_receipts');
 sql.prepare('INSERT INTO kp_events VALUES(?,?,?,?)').run('m1','g','unrated',1000);add('m1','a',3000,'match',1000);
 assert.equal((await recentWins(env,'g',new Map(),20_000_000)).wins.length,1);
});
test('every read is bounded by an index, never a scan of a table',()=>{
 const {sql}=ledger();
 for(const q of [RECENT_LEDGER,RECENT_MATCHES,RECENT_UNITE,RECENT_DUELS])for(const step of sql.prepare('EXPLAIN QUERY PLAN '+q).all('g') as {detail:string}[])
  assert.doesNotMatch(step.detail,/^SCAN (?!l$|e$|u$|d$|unite_atomic_receipts USING INDEX|\()/,q);
});
test('a stake is not a loss until the game is over, and a finished duel is whole behind slot spins',async()=>{
 const names=new Map([['a','甲'],['b','乙']]),line=(w:{name:string;label:string;net:number})=>`${w.name} ${w.label} ${w.net}`;
 assert.deepEqual(resultsFrom([row('duel:stake:a:d','duel',-5000,'a'),row('duel:stake:b:d','duel',-5000,'b'),row('mahjong-east:m:start','mahjong-east-entry',-9000,'a')],names),{wins:[],losses:[]});
 assert.deepEqual(resultsFrom([row('duel:payout:a:d','duel',10000,'a')],names),{wins:[],losses:[]},'a payout without its stake is not the net');
 assert.deepEqual(resultsFrom([row('mahjong-east:m:start','mahjong-east-entry',-8000,'a'),row('mahjong-east:m:close','mahjong-east-settle',6000,'a')],names).losses.map(line),['甲 鬼神卓 -2000']);
 const {sql,add,env}=ledger();sql.prepare('INSERT INTO kp_board_duels VALUES(?,?,?,?,?,?)').run('d','g','a','b','finished',900);
 add('duel:stake:a:d','a',-5000,'duel',800);add('duel:stake:b:d','b',-5000,'duel',800);add('duel:payout:a:d','a',10000,'duel',900);add('duel-bonus:d:a','a',5000,'duel-bonus',900);
 for(let i=0;i<300;i++)add('op:g:c:slot-'+i,'c',900,'game',2000+i);
 const got=await recentWins(env,'g',names,30_000_000);assert.deepEqual([got.wins.map(line),got.losses.map(line)],[['甲 決闘 10000'],['乙 決闘 -5000']]);
});
