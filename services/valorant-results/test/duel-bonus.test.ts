import test from 'node:test';
import type {TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {URL as NodeURL} from 'node:url';
import {readFileSync,readdirSync} from 'node:fs';
import {initializeKp,syncKpAccounts} from '../src/kp.ts';
import type {KpEnv,KpMapping} from '../src/kp.ts';
import {boardDuelAction} from '../src/board-duels.ts';
import {duelSeasonEvent} from '../src/duel-season.ts';
import {ledgerHistory} from '../src/kp-history.ts';
import {MahjongEastMatch} from '../src/mahjong-east-match.js';
import {relicCollection} from '../src/relics.ts';
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import {duelPickupGame,DUEL_PICKUP_GAMES,duelBonusFor} from '../../../js/duel-bonus.js';
const guild='100000000000000100',users=['101','102','103'].map(n=>'100000000000000'+n),[a,b,c]=users;
const mapping:KpMapping={guildId:guild,accounts:users.map((u,i)=>({riotId:`P${i}#JP1`,discordUserId:u}))};
const DAY=86_400_000;
let T0=Date.parse('2026-12-28T12:00:00+09:00');while(duelPickupGame(T0)==='connect4')T0+=7*DAY;
let P0=T0;while(duelPickupGame(P0)!=='connect4')P0+=7*DAY;
async function fixture(t:TestContext,at=T0){
 t.mock.timers.enable({apis:['Date'],now:at});
 const sql=new DatabaseSync(':memory:');
 for(const file of readdirSync(new NodeURL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new NodeURL('../migrations/'+file,import.meta.url),'utf8'));
 class Query{text:string;values:unknown[];constructor(text:string,values:unknown[]=[]){this.text=text;this.values=values;}bind(...values:unknown[]){return new Query(this.text,values);}first(){return sql.prepare(this.text).get(...this.values as never[])??null;}all(){return {results:sql.prepare(this.text).all(...this.values as never[])};}run(){const r=sql.prepare(this.text).run(...this.values as never[]);return {meta:{changes:Number(r.changes)}};}}
 const env={KP_BOOTSTRAP_PRIVATE_KEY:'fixture-key',KP_EARNINGS_WEBHOOK_URL:'https://discord.com/api/webhooks/fixture',DB:{prepare:(text:string)=>new Query(text),batch:(queries:Query[])=>{sql.exec('BEGIN');try{const rows=queries.map(q=>q.run());sql.exec('COMMIT');return rows;}catch(error){sql.exec('ROLLBACK');throw error;}}}as unknown as D1Database} satisfies KpEnv&{KP_EARNINGS_WEBHOOK_URL:string};
 mapping.accounts.forEach((x,i)=>sql.prepare('INSERT INTO tracked_players VALUES(?,?,?,?)').run(x.riotId,'p-'+i,'ap',0));
 await initializeKp(env,mapping);await syncKpAccounts(env,mapping);
 let serial=0;
 const balance=(user:string)=>Number(sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(user)!.balance);
 for(const u of users)sql.prepare("INSERT INTO kp_ledger VALUES(?,?,?,?,'test',?)").run('in'+serial++,guild,u,1_000_000-balance(u),Date.now());
 const start=async(x:string,y:string,stake:number)=>{
  const invite=await boardDuelAction(env,mapping,x,{id:crypto.randomUUID(),action:'create',game:'connect4',opponent:y,stake});
  return boardDuelAction(env,mapping,y,{id:crypto.randomUUID(),duel:invite.id,action:'accept',version:0});
 };
 /** The first player stacks one column and wins in seven moves. */
 const play=async(x:string,y:string,stake:number)=>{
  let room=await start(x,y,stake);const winner=room.turn_user!;
  for(const cell of [0,1,0,1,0,1,0])room=await boardDuelAction(env,mapping,room.turn_user!,{id:crypto.randomUUID(),duel:room.id,action:'move',version:room.version,cell});
  assert.equal(room.status,'finished');assert.equal(room.winner,winner);
  return {room,winner,loser:winner===x?y:x};
 };
 const equip=(user:string,relics:object)=>{const s=JSON.parse(String(sql.prepare('SELECT data FROM kp_state WHERE user=?').get(user)!.data));s.relics=relics;sql.prepare('UPDATE kp_state SET data=? WHERE user=?').run(JSON.stringify(s),user);};
 const posts=()=>sql.prepare("SELECT body FROM kp_posts WHERE id LIKE 'duel-result:%' ORDER BY at,id").all().map(r=>JSON.parse(String(r.body)).content as string);
 return {env,sql,balance,start,play,equip,posts};
}
const strong=()=>({totalSummons:0,items:Object.fromEntries([['normal.pact.coinflip','even',220],['normal.pact.chain','spark',260]].map(([id,skill,percent])=>[id,{id,name:id,origin:'normal',rarity:'legendary',power:130,ability:'',count:1,mode:'universal',skill,percent,cap:0}])),equipped:['normal.pact.coinflip','normal.pact.chain']});

test('the numbers: the stake again up to 20,000, double in the pickup game, a fifth for the loser',()=>{
 assert.deepEqual([duelBonusFor(5000,'win'),duelBonusFor(5000,'win',true),duelBonusFor(100_000,'win'),duelBonusFor(100_000,'win',true),duelBonusFor(5000,'loss',true),duelBonusFor(100_000,'draw')],[5000,10_000,20_000,40_000,1000,4000]);
 for(let i=0;i<12;i++){const at=T0+i*7*DAY;assert.equal(duelSeasonEvent(at).game,duelPickupGame(at));}
 assert.equal(new Set(DUEL_PICKUP_GAMES.map((_:string,i:number)=>duelPickupGame(T0+i*7*DAY))).size,6);
 const monday=Date.parse('2026-12-28T00:00:00+09:00');assert.notEqual(duelPickupGame(monday-1),duelPickupGame(monday));assert.equal(duelPickupGame(monday),duelPickupGame(monday+7*DAY-1));
});
test('a duel played to the end pays the bonus once, names it in the history and is posted; the pickup game doubles it',async t=>{
 const f=await fixture(t),{room,winner,loser}=await f.play(a,b,5000);
 assert.equal(f.balance(winner),1_010_000);assert.equal(f.balance(loser),996_000);
 assert.deepEqual([...room.bonus!].sort((x,y)=>y.amount-x.amount),[{user:winner,amount:5000,relic:0},{user:loser,amount:1000,relic:0}]);
 assert.ok((await ledgerHistory(f.env,guild,winner)).some(r=>r.label==='⚔️ 決闘のボーナス'&&r.delta===5000));
 assert.equal(f.posts().length,1);assert.match(f.posts()[0],/四目並べ　決着！[\s\S]*\+5,000 KP[\s\S]*勝ちボーナス \*\*\+5,000 KP/);
 t.mock.timers.setTime(P0);
 const again=await f.play(a,b,30_000);assert.equal(again.room.bonus!.find(x=>x.user===again.winner)!.amount,40_000);
});
test('no bonus for a resignation, and only three duels a day with the same opponent',async t=>{
 const f=await fixture(t),room=await f.start(a,b,1000);
 const out=await boardDuelAction(f.env,mapping,room.turn_user!,{id:crypto.randomUUID(),duel:room.id,action:'resign',version:room.version});
 assert.equal(out.bonus,undefined);assert.equal(f.balance(a)+f.balance(b),2_000_000);
 for(let i=0;i<3;i++)assert.equal((await f.play(a,b,1000)).room.bonus!.length,2);
 assert.equal((await f.play(a,b,1000)).room.bonus!.length,0,'the fourth pays only the stakes');
 assert.equal((await f.play(a,c,1000)).room.bonus!.length,2,'another opponent has its own three');
 t.mock.timers.setTime(Date.now()+DAY);
 assert.equal((await f.play(a,b,1000)).room.bonus!.length,2,'and the next day starts again');
});
test('relics add at most the bonus again, for the winner only',async t=>{
 const f=await fixture(t);f.equip(a,strong());f.equip(b,strong());
 const {room,winner,loser}=await f.play(a,b,5000);
 assert.equal(room.bonus!.find(x=>x.user===winner)!.relic,5000);assert.equal(room.bonus!.find(x=>x.user===loser)!.relic,0);
 assert.equal(f.balance(winner),1_015_000);
});
test('鬼神卓: relics act on the net result once, at most three times it, both ways',async t=>{
 const f=await fixture(t),set=strong() as any;set.items.table={id:'table',name:'卓',origin:'steam',rarity:'exclusive',power:1,ability:'',count:1,mode:'mleague',skill:'spark',percent:900,cap:0};set.equipped.push('table');f.equip(a,set);
 const owner={guild,user:a},data=new Map<string,unknown>();
 const storage={async get(k:string){return structuredClone(data.get(k));},async put(k:string,v:unknown){data.set(k,structuredClone(v));}};
 const table=new MahjongEastMatch({id:'x',storage} as never,{DB:f.env.DB} as never) as unknown as {relic(owner:object,session:object,finishing:boolean):Promise<{relic?:number}>};
 const end=(id:string,net:number)=>({status:'finished',matchId:id,settlement:{rank:1,net}});
 assert.equal((await table.relic(owner,end('old',10_000),false)).relic,undefined,'a match from before is not touched');
 assert.equal((await table.relic(owner,end('m1',10_000),true)).relic,30_000);
 assert.equal((await table.relic(owner,end('m1',10_000),false)).relic,30_000,'opening the table again shows it');
 data.set('relic',{matchId:'m1',at:Date.now(),bonus:null});
 assert.equal((await table.relic(owner,end('m1',10_000),false)).relic,30_000,'a retry finds the credit instead of paying twice');
 assert.equal(f.balance(a),1_030_000);
 assert.equal((await table.relic(owner,end('m2',-5000),true)).relic,-15_000);assert.equal(f.balance(a),1_015_000);
 f.sql.prepare("INSERT INTO kp_ledger VALUES('out',?,?,?,'test',?)").run(guild,a,-1_014_000,Date.now());
 assert.equal((await table.relic(owner,end('m3',-5000),true)).relic,-15_000,'the part beyond the balance is 借KP');
 assert.equal(f.balance(a),0);assert.equal(f.sql.prepare('SELECT amount FROM kp_debts WHERE user=?').get(a)!.amount,14_000);
});
test('a Steam relic of the ended Mリーグ predictions says 鬼神卓',()=>{
 const relics=relicCollection({relics:{totalSummons:0,equipped:[],items:{s:{id:'s',name:'卓上の誓い',origin:'steam',rarity:'exclusive',power:1,count:1,mode:'mleague',skill:'highroll',ability:'偉業／Mリーグで高額報酬を獲得すると元報酬＋90%。'}}}});
 assert.equal(relics.items.s.ability,'偉業／鬼神卓で高額報酬を獲得すると元報酬＋90%。');
});
