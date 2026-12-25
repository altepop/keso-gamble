import test from 'node:test';
import type {TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {URL as NodeURL} from 'node:url';
import {readFileSync,readdirSync} from 'node:fs';
import {initializeKp,syncKpAccounts} from '../src/kp.ts';
import type {KpEnv,KpMapping} from '../src/kp.ts';
import {serverPveOperation,ensureServerPveTables} from '../src/duel-pve-sessions.ts';
import {ensureVerifiedPveProgression} from '../src/duel-pve-progression.ts';
import {duelDailyChallenge} from '../src/duel-daily-challenge.ts';
import {duelCpuDay} from '../src/duel-cpu-kp.ts';
import {borrowShortfall,debtOf,ensureDebt,settleDebts} from '../src/kp-debt.ts';
import {ledgerHistory} from '../src/kp-history.ts';
import {resultsFrom} from '../src/recent-wins.ts';
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import {DUEL_GAME_NAMES,duelCpuKp,duelCpuLeft,duelCpuNext,duelCpuTodayGame} from '../../../js/duel-bonus.js';
const guild='100000000000000100',a='100000000000000101',b='100000000000000102',DAY=86_400_000;
const mapping:KpMapping={guildId:guild,accounts:[a,b].map((u,i)=>({riotId:`P${i}#JP1`,discordUserId:u}))};
let T0=Date.parse('2026-12-28T12:00:00+09:00');while(duelCpuTodayGame(T0)!=='othello')T0+=DAY;
const GAMES=Object.keys(DUEL_GAME_NAMES);
async function fixture(t:TestContext){
 t.mock.timers.enable({apis:['Date'],now:T0});
 const sql=new DatabaseSync(':memory:');
 for(const file of readdirSync(new NodeURL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new NodeURL('../migrations/'+file,import.meta.url),'utf8'));
 class Query{text:string;values:unknown[];constructor(text:string,values:unknown[]=[]){this.text=text;this.values=values;}bind(...values:unknown[]){return new Query(this.text,values);}first(){return sql.prepare(this.text).get(...this.values as never[])??null;}all(){return {results:sql.prepare(this.text).all(...this.values as never[])};}run(){const s=sql.prepare(this.text);if(/^\s*SELECT/i.test(this.text))return {results:s.all(...this.values as never[]),meta:{changes:0}};return {results:[],meta:{changes:Number(s.run(...this.values as never[]).changes)}};}}
 const env={KP_BOOTSTRAP_PRIVATE_KEY:'fixture-key',DB:{prepare:(text:string)=>new Query(text),batch:(queries:Query[])=>{sql.exec('BEGIN');try{const rows=queries.map(q=>q.run());sql.exec('COMMIT');return rows;}catch(e){sql.exec('ROLLBACK');throw e;}}}} as unknown as KpEnv;
 mapping.accounts.forEach((x,i)=>sql.prepare('INSERT INTO tracked_players VALUES(?,?,?,?)').run(x.riotId,'p-'+i,'ap',0));
 await initializeKp(env,mapping);await syncKpAccounts(env,mapping);await ensureServerPveTables(env);await ensureVerifiedPveProgression(env);
 const balance=(user=a)=>Number(sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(user)!.balance);
 /** The server's own last move: an action row whose trigger finishes the session. Returns the KP it paid. */
 const finish=(game:string,level:string,winner='human',at=Date.now(),user=a)=>{
  const id=crypto.randomUUID(),before=balance(a);
  sql.prepare("INSERT INTO kp_duel_pve_sessions VALUES(?,?,?,?,?,?,'old','human',NULL,0,0,0,1,1)").run(id,guild,user,id,game,level);
  sql.prepare("INSERT INTO kp_duel_pve_actions VALUES(?,?,?,?,0,?,'new','finished',?,1,1)").run('act-'+id,guild,user,id,at,winner);
  return balance(a)-before;
 };
 return {env,sql,balance,finish};
}
test('the numbers: 1,000 / 3,000 / 5,000, double in the game of the day, at most 60,000 a day and 30,800 with easy wins only',async t=>{
 assert.deepEqual(['easy','normal','strong'].map(l=>duelCpuKp('poker',l,T0)),[1000,3000,5000]);
 assert.deepEqual(['easy','normal','strong'].map(l=>duelCpuKp('trio',l,T0)),[300,1000,1500]);
 assert.equal(duelCpuKp('othello','strong',T0),10_000);
 assert.equal(duelCpuLeft(null,T0).total,60_000);
 for(let i=0;i<12;i++)assert.equal(duelCpuTodayGame(T0+i*DAY),duelDailyChallenge(T0+i*DAY).game,'the double game is the server challenge');
 const f=await fixture(t);let easy=0;
 for(const game of GAMES)easy+=f.finish(game,'easy');
 for(let i=0;i<14;i++)easy+=f.finish('poker','easy');
 assert.equal(easy,30_800);
});
test('a full day of strong wins pays exactly 60,000 and then nothing; the next day starts again',async t=>{
 const f=await fixture(t);let sum=0;
 for(const game of GAMES)sum+=f.finish(game,'strong');
 assert.equal(sum,55_000);
 assert.equal(duelCpuLeft(await duelCpuDay(f.env,guild,a),T0).total,5000);
 assert.equal(f.finish('trio','strong','draw'),0,'a repeated 三目並べ draw pays nothing');assert.equal(f.finish('trio','easy'),0);
 assert.equal(duelCpuNext(await duelCpuDay(f.env,guild,a),'trio','strong',T0),0);
 for(let i=0;i<10;i++)assert.equal(f.finish(GAMES.filter(g=>g!=='trio')[i%6],'easy'),500);
 assert.equal(f.finish('poker','strong'),0);
 const status=await duelCpuDay(f.env,guild,a);
 assert.deepEqual([status.extra,duelCpuLeft(status,T0).total,duelCpuNext(status,'poker','strong',T0)],[10,0,0]);
 // 0:00 JST, not UTC.
 const midnight=Math.floor((T0+32400000)/DAY)*DAY+DAY-32400000;
 assert.equal(f.finish('trio','easy','human',midnight-1),0);
 assert.equal(f.finish('trio','easy','human',midnight),300);
 assert.equal(duelCpuLeft(status,midnight).total,60_000,'an old status from yesterday hides nothing');
});
test('a stronger CPU later pays only the difference, and what the screen promises is what is paid',async t=>{
 const f=await fixture(t);
 for(const [game,level,expected] of [['poker','easy',1000],['poker','strong',4000],['poker','normal',500],['othello','normal',6000],['othello','strong',4000],['gomoku','normal',3000]] as const){
  assert.equal(duelCpuNext(await duelCpuDay(f.env,guild,a),game,level,T0),expected);
  assert.equal(f.finish(game,level),expected,game+' '+level);
 }
});
test('losses and draws pay nothing, except a draw with the strong 三目並べ CPU, which never loses',async t=>{
 const f=await fixture(t);
 assert.equal(f.finish('poker','strong','cpu'),0);assert.equal(f.finish('othello','strong','draw'),0);
 assert.equal(f.finish('trio','normal','draw'),0);assert.equal(f.finish('trio','strong','cpu'),0);
 assert.equal(f.finish('trio','strong','draw'),1500);
 assert.deepEqual((await duelCpuDay(f.env,guild,a)).best,{trio:1500});
});
test('one member\'s wins never count for another, and someone without a wallet can still finish a match',async t=>{
 const f=await fixture(t);
 for(const game of GAMES)f.finish(game,'easy','human',Date.now(),b);
 assert.deepEqual((await duelCpuDay(f.env,guild,a)).best,{});assert.equal(f.finish('poker','easy'),1000);
 f.finish('poker','easy','human',Date.now(),'guest');
 assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM kp_duel_progress_receipts WHERE user='guest'").get()!.n,1);
 assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM kp_ledger WHERE user='guest'").get()!.n,0);
});
/** Perfect play for X on the public nine-cell board. */
const LINES=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function best(board:string,me:'X'|'O'):{score:number;cell:number}{
 if(LINES.some(l=>l.every(i=>board[i]!=='.'&&board[i]!==me)))return {score:-1,cell:-1};
 const open=[...board].flatMap((c,i)=>c==='.'?[i]:[]);if(!open.length)return {score:0,cell:-1};
 return open.map(cell=>({cell,score:-best(board.slice(0,cell)+me+board.slice(cell+1),me==='X'?'O':'X').score})).reduce((x,y)=>y.score>x.score?y:x);
}
test('real matches: the strong 三目並べ CPU holds perfect play to a draw, which pays once with the last move; giving up pays nothing',async t=>{
 const f=await fixture(t),before=f.balance();
 let match=await serverPveOperation(f.env,guild,a,{action:'start',requestId:crypto.randomUUID(),game:'trio',level:'strong'}) as Record<string,unknown>;
 let last:Record<string,unknown>={};
 while(match.turn!=='finished'){
  assert.equal('reward' in match,false);
  last={action:'move',session:match.id,requestId:crypto.randomUUID(),version:match.version,cell:best(String(match.board),'X').cell};
  match=await serverPveOperation(f.env,guild,a,last) as Record<string,unknown>;
 }
 assert.equal(match.winner,'draw');
 const reward=match.reward as {amount:number;sweep:number;today:{best:object}};
 assert.deepEqual([reward.amount,reward.sweep,reward.today.best],[1500,0,{trio:1500}]);
 // The same request again, and reading the match, show the same payment without paying twice.
 assert.deepEqual((await serverPveOperation(f.env,guild,a,last) as Record<string,unknown>).reward,reward);
 assert.deepEqual((await serverPveOperation(f.env,guild,a,{action:'get',session:match.id}) as Record<string,unknown>).reward,reward);
 assert.equal(f.balance()-before,1500);
 const other=await serverPveOperation(f.env,guild,a,{action:'start',requestId:crypto.randomUUID(),game:'poker',level:'easy'});
 const left=await serverPveOperation(f.env,guild,a,{action:'abandon',session:other.id});
 assert.equal('reward' in left,false);assert.equal(f.balance()-before,1500);
});
test('someone who owes 借KP can play and win: the KP goes to the debt at the next settlement, and the history names it',async t=>{
 const f=await fixture(t);await ensureDebt(f.env);
 f.sql.prepare("INSERT INTO kp_ledger VALUES('loss',?,?,?,'match',?)").run(guild,a,-f.balance(),Date.now());
 await borrowShortfall(f.env,'loss',-Number(f.sql.prepare("SELECT delta FROM kp_ledger WHERE id='loss'").get()!.delta)+8000).run();
 assert.equal(await debtOf(f.env,guild,a),8000);
 for(const game of GAMES)f.finish(game,'easy');
 assert.equal(f.balance(),25_800);
 await settleDebts(f.env,guild,Date.now()+60_000);
 assert.equal(await debtOf(f.env,guild,a),0);assert.equal(f.balance(),17_800);
 assert.equal((await ledgerHistory(f.env,guild,a)).filter(r=>r.label==='⚔️ CPU戦の報酬').length,8);
 const rows=f.sql.prepare("SELECT id,user,delta,kind,at,NULL AS mode FROM kp_ledger WHERE kind='duel-pve'").all() as never[];
 assert.ok(resultsFrom(rows,new Map([[a,'甲']])).wins.some(w=>w.label==='CPU戦・7種目制覇'&&w.net===18_500));
});
