import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {URL as NodeURL} from 'node:url';
import {readFileSync,readdirSync} from 'node:fs';
import {initializeKp,syncKpAccounts} from '../src/kp.ts';
import type {KpEnv,KpMapping} from '../src/kp.ts';
import {debtOf,settleDebts} from '../src/kp-debt.ts';
import {ICHIGEKI_BUTTON,ensureIchigeki,ichigekiCard,ichigekiDay,ichigekiMonth,ichigekiShop,ichigekiWeekStart,playIchigeki,rollIchigeki} from '../src/ichigeki.ts';
import {luxuryPosts,luxuryView,titlesOf} from '../src/luxury.ts';
import {operateKp} from '../src/kp-api.ts';
import {discordInteractions} from '../src/discord-interactions.ts';
import type {Env} from '../src/index.ts';
import {ICHIGEKI_LAUNCH_BODY,ICHIGEKI_POST_EDIT_END,editIchigekiLaunch} from '../src/ichigeki-launch.ts';
import {RANK_COMMAND_VERSION,RANK_REGISTRATION_KEY} from '../src/rank-command-registration.ts';
const guild='100000000000000100',one='100000000000000101',two='100000000000000102',app='100000000000000201';
const mapping:KpMapping={guildId:guild,accounts:[{riotId:'One#JP1',discordUserId:one},{riotId:'Two#JP1',discordUserId:two}]};
const MIN=60_000,DAY=1440*MIN,T0=Date.parse('2026-12-24T21:30:00+09:00');
const WIN:[number,number]=[3,5],LOSE:[number,number]=[3,4];
async function fixture(){
 const sql=new DatabaseSync(':memory:');
 for(const file of readdirSync(new NodeURL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new NodeURL('../migrations/'+file,import.meta.url),'utf8'));
 class Query{text:string;values:unknown[];constructor(text:string,values:unknown[]=[]){this.text=text;this.values=values;}bind(...values:unknown[]){return new Query(this.text,values);}first(){return sql.prepare(this.text).get(...this.values as never[])??null;}all(){return {results:sql.prepare(this.text).all(...this.values as never[])};}run(){const r=sql.prepare(this.text).run(...this.values as never[]);return {meta:{changes:Number(r.changes)}};}}
 const env={KP_BOOTSTRAP_PRIVATE_KEY:'fixture-key',KP_EARNINGS_WEBHOOK_URL:'https://discord.com/api/webhooks/fixture',DB:{prepare:(text:string)=>new Query(text),batch:(queries:Query[])=>{sql.exec('BEGIN');try{const rows=queries.map(q=>q.run());sql.exec('COMMIT');return rows;}catch(error){sql.exec('ROLLBACK');throw error;}}}as unknown as D1Database} satisfies KpEnv&{KP_EARNINGS_WEBHOOK_URL:string};
 sql.prepare('INSERT INTO tracked_players VALUES(?,?,?,?)').run('One#JP1','p-one','ap',0);sql.prepare('INSERT INTO tracked_players VALUES(?,?,?,?)').run('Two#JP1','p-two','ap',0);
 await initializeKp(env,mapping);await syncKpAccounts(env,mapping);await ensureIchigeki(env);
 let n=0;
 const owe=(amount:number,at=T0)=>sql.prepare("INSERT INTO kp_debt_events VALUES(?,?,?,?,'borrow',?)").run('owe'+n++,guild,one,amount,at);
 const repay=async(amount:number,at:number)=>{sql.prepare("INSERT INTO kp_ledger VALUES(?,?,?,?,'test',?)").run('in'+n++,guild,one,amount,at);await settleDebts(env,guild,at);};
 const card=async(at:number)=>{const c=await ichigekiCard(env,guild,one,at),id=(c.components[0] as {components:Array<{custom_id:string}>}|undefined)?.components[0].custom_id??null;const m=id?ICHIGEKI_BUTTON.exec(id):null;return {...c,id,target:m?.[1]?'wallet' as const:'debt' as const,stake:m?Number(m[4]):0,version:m?.[5]??''};};
 const roll=async(at:number,dice=WIN,name='i'+n++)=>{const c=await card(at);return rollIchigeki(env,guild,one,'free',c.stake,c.version,name,at,dice,c.target);};
 const debt=()=>debtOf(env,guild,one);
 const audit=()=>assert.equal(Number(sql.prepare('SELECT SUM(amount) n FROM kp_debt_events WHERE user=?').get(one)!.n),Number(sql.prepare('SELECT amount n FROM kp_debts WHERE user=?').get(one)!.n));
 const free=()=>Number(sql.prepare('SELECT free FROM kp_ichigeki_state WHERE user=?').get(one)?.free);
 return {env,sql,owe,repay,card,roll,debt,audit,free};
}
test('a win repays the same amount again, a loss puts it back; the wallet never moves',async()=>{
 for(const [dice,rest] of [[WIN,40393],[LOSE,79593]] as const){
  const f=await fixture();f.owe(79593);await f.repay(19600,T0+MIN);
  const wallet=f.sql.prepare('SELECT balance,version FROM kp_wallets WHERE user=?').get(one);
  const c=await f.card(T0+2*MIN);assert.equal(c.stake,19600);assert.match(c.content,/返済 \+19,600 KP\*\*　このKPで一撃札を使用しますか？/);assert.match(c.content,/お試し札 2枚/);assert.ok(c.content.includes(`<t:${(T0+16*MIN)/1000}:t>`),'the deadline');assert.match(c.content,/40,393 KP/);assert.match(c.content,/79,593 KP/);
  assert.ok(await f.roll(T0+2*MIN,dice));
  assert.equal(await f.debt(),rest);assert.equal(f.free(),1);f.audit();
  assert.deepEqual(f.sql.prepare('SELECT balance,version FROM kp_wallets WHERE user=?').get(one),wallet);
 }
});
test('the stake stops at the remaining debt, both ways',async()=>{
 const f=await fixture();f.owe(21119);await f.repay(19600,T0+MIN);
 assert.equal((await f.card(T0+MIN)).stake,1519);await f.roll(T0+MIN,WIN);assert.equal(await f.debt(),0);
 const g=await fixture();g.owe(21119);await g.repay(19600,T0+MIN);await g.roll(T0+MIN,LOSE);assert.equal(await g.debt(),3038);
});
test('double presses, retries and a second draw on the same JST day change nothing; midnight opens the next',async()=>{
 const f=await fixture();f.owe(60000);await f.repay(8000,T0);
 const c=await f.card(T0);
 const first=await rollIchigeki(f.env,guild,one,'free',c.stake,c.version,'a',T0,LOSE);
 assert.equal((await rollIchigeki(f.env,guild,one,'free',c.stake,c.version,'a',T0,WIN))?.die2,first?.die2,'the same press reads the same dice');
 assert.equal(await rollIchigeki(f.env,guild,one,'free',c.stake,c.version,'b',T0,WIN),null);
 await f.repay(5000,T0+10*MIN);assert.equal((await f.card(T0+10*MIN)).id,null);await f.repay(6000,T0+145*MIN);
 assert.equal(await f.debt(),49000);assert.equal(f.free(),1);
 const midnight=Date.parse('2026-12-25T00:00:00+09:00');assert.equal(ichigekiDay(midnight),ichigekiDay(midnight-1)+1);
 assert.equal((await f.card(midnight)).stake,6000);assert.ok(await f.roll(midnight));assert.equal(f.free(),0);
 await f.repay(5000,midnight+DAY);assert.match((await f.card(midnight+DAY)).content,/いま使える札がない/);f.audit();
});
test('a match and its relic bonus repaid by two runs count together; the next repayment replaces them, tiny ones do not',async()=>{
 const f=await fixture();f.owe(90000);await f.repay(2000,T0);await f.repay(23000,T0+MIN);
 assert.equal((await f.card(T0+MIN)).stake,25000);
 await f.repay(15,T0+2*MIN);assert.equal((await f.card(T0+14*MIN)).stake,25000);await f.repay(900,T0+20*MIN);assert.equal((await f.card(T0+20*MIN)).stake,900,'even a smaller one');
 await f.repay(30000,T0+30*MIN);assert.equal((await f.card(T0+30*MIN)).stake,30000);
});
test('no draw on an expired repayment, a repaid debt, a later debt, or the repayment a win made',async()=>{
 const f=await fixture();f.owe(50000);await f.repay(8000,T0);
 assert.ok((await f.card(T0+15*MIN-1)).id);assert.equal((await f.card(T0+15*MIN)).id,null);
 const old=await f.card(T0);
 await f.repay(100000,T0+5*MIN);assert.equal(await f.debt(),0);assert.match((await f.card(T0+5*MIN)).content,/勝負できる稼ぎがまだない/);
 f.owe(7000,T0+6*MIN);assert.equal((await f.card(T0+6*MIN)).id,null);
 assert.equal(await rollIchigeki(f.env,guild,one,'free',old.stake,old.version,'x',T0+6*MIN,WIN),null);assert.equal(await f.debt(),7000);
 const g=await fixture();g.owe(50000);await g.repay(8000,T0);await g.roll(T0,WIN);assert.equal((await g.card(T0+DAY-1)).id,null);
});
test('a stake that changed since the card was shown is refused',async()=>{
 const f=await fixture();f.owe(50000);await f.repay(8000,T0);const c=await f.card(T0);
 assert.equal(await rollIchigeki(f.env,guild,one,'gold',c.stake,c.version,'x',T0,WIN),null,'an unknown ticket');
 assert.deepEqual((c.components[0] as any).components.map((b:any)=>b.label),['お試し札を使用する（残り2枚）','今はやめとく']);
 await f.repay(4000,T0+MIN);
 assert.equal(await rollIchigeki(f.env,guild,one,'free',c.stake,c.version,'x',T0+MIN,WIN),null);assert.equal(f.free(),2);
});
test('two launch tickets, then one on each first Saturday at 0:00 JST, never above two',async()=>{
 const at=(s:string)=>ichigekiMonth(Date.parse(s+'+09:00'));
 assert.equal(at('2027-01-01T23:59:59'),at('2026-12-24T00:00:00'));assert.equal(at('2027-01-02T00:00:00'),at('2026-12-24T00:00:00')+1);
 assert.equal(at('2027-02-05T23:59:59'),at('2027-01-02T00:00:00'));assert.equal(at('2027-02-06T00:00:00'),at('2027-01-02T00:00:00')+1);
 assert.equal(at('2027-05-01T00:00:00'),at('2027-04-30T00:00:00')+1,'a month that starts on a Saturday');
 const f=await fixture();await f.card(T0);assert.equal(f.free(),2);
 f.sql.exec('UPDATE kp_ichigeki_state SET free=0');
 await f.card(Date.parse('2027-01-01T23:59:00+09:00'));assert.equal(f.free(),0);
 await f.card(Date.parse('2027-01-02T00:00:00+09:00'));await f.card(Date.parse('2027-01-03T00:00:00+09:00'));assert.equal(f.free(),1);
 await f.card(Date.parse('2027-06-20T00:00:00+09:00'));assert.equal(f.free(),2);
 assert.match((await ichigekiCard(f.env,guild,'100000000000000999',T0)).content,/口座が見つからへん/);
});
test('the channel waits five seconds, the card does not spoil it, and one post is queued even if edits fail',async()=>{
 const f=await fixture(),now=Date.now();f.owe(50000,now);await f.repay(8000,now);
 const c=await f.card(now),shown:string[]=[],waits:number[]=[];
 const roll=await playIchigeki(f.env,guild,one,c.id!,'press',async s=>{shown.push(s);if(shown.length===2)throw Error('discord');},async ms=>{
  waits.push(ms);assert.doesNotMatch(shown.at(-1)!,/成功|失敗|完済/);assert.doesNotMatch((await ichigekiCard(f.env,guild,one)).content,/勝ち|負け/);
  assert.equal(Number(f.sql.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='kp_posts'").get()!.n)?Number(f.sql.prepare('SELECT COUNT(*) n FROM kp_posts').get()!.n):0,0);
 });
 assert.ok(roll);assert.equal(waits.reduce((a,b)=>a+b,0),5000);assert.equal(shown.length,3);assert.match(shown[2],/一撃成功|一撃失敗/);
 assert.equal(Number(f.sql.prepare("SELECT COUNT(*) n FROM kp_posts WHERE id LIKE 'ichigeki:%'").get()!.n),1);
 const again:string[]=[];assert.equal(await playIchigeki(f.env,guild,one,c.id!,'press2',async s=>{again.push(s);},async()=>{throw Error('no suspense');}),null);assert.match(again[0],/切れへんかった/);
 assert.equal(await playIchigeki(f.env,guild,two,c.id!,'other',async()=>{},async()=>{}),null);
});
test('the dice are fair enough: 丁 is about half',async()=>{
 const f=await fixture();let even=0;
 for(let i=0;i<400;i++){
  const at=T0+i*DAY;f.sql.exec('UPDATE kp_ichigeki_state SET free=2');f.owe(5000,at);await f.repay(1000,at);
  const c=await f.card(at),r=await rollIchigeki(f.env,guild,one,'free',c.stake,c.version,'d'+i,at);if((r!.die1+r!.die2)%2===0)even++;
 }
 assert.ok(even>140&&even<260,String(even));f.audit();
});
test('Discord: only the ticket owner can press, and a press answers with a new public message',async()=>{
 const pair=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']) as CryptoKeyPair;
 const config={applicationId:app,guildId:guild,publicKey:Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex')};
 const press=async(user:string,data:unknown,type=3)=>{
  const body=JSON.stringify({id:'100000000000000204',application_id:app,guild_id:guild,type,token:'fixture-token',member:{user:{id:user}},data}),timestamp=String(Math.floor(Date.now()/1000));
  const signed=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(timestamp+body))).toString('hex');
  let jobs=0;const reply=await discordInteractions(new Request('https://fixture.example/interactions',{method:'POST',body,headers:{'X-Signature-Ed25519':signed,'X-Signature-Timestamp':timestamp}}),{} as Env,{waitUntil(job:Promise<unknown>){jobs++;void job.catch(()=>{});}} as unknown as ExecutionContext,config);
  return {jobs,...await reply.json() as {type:number;data:{flags:number}}};
 };
 const real=globalThis.fetch;globalThis.fetch=(async()=>new Response('{}')) as typeof fetch;
 try{
  const custom={custom_id:`ig:free:${one}:8000:3`};
  assert.deepEqual(await press(one,custom),{jobs:1,type:5,data:{flags:0}});
  const later=await press(one,{custom_id:'igno:'+one});assert.equal(later.type,7);assert.equal(later.jobs,0);assert.equal((await press(two,{custom_id:'igno:'+one})).type,4);
  const other=await press(two,custom);assert.equal(other.jobs,0);assert.equal(other.type,4);assert.equal(other.data.flags,64);
  assert.deepEqual(await press(one,{type:1,name:'ichigeki'},2),{jobs:1,type:5,data:{flags:64}},'the card is private');
  await new Promise(done=>setTimeout(done,20));
 }finally{globalThis.fetch=real;}
});
test('the release post is edited in place once, only after Discord has the new command',async()=>{
 const f=await fixture(),mark=(key:string,value:string)=>f.sql.prepare('INSERT OR REPLACE INTO monitor_state(key,value) VALUES(?,?)').run(key,value);
 const fresh=()=>({...f.env,DB:{prepare:f.env.DB.prepare,batch:f.env.DB.batch} as unknown as D1Database});
 const calls:Array<{url:string;init:RequestInit}>=[];let status=503;
 const request=(async(url:URL,init:RequestInit)=>{calls.push({url:String(url),init});return new Response('{}',{status});}) as unknown as typeof fetch;
 const edit=(at=T0)=>editIchigekiLaunch(fresh(),at,request);
 assert.ok(ICHIGEKI_LAUNCH_BODY.length<2000);
 mark(RANK_REGISTRATION_KEY,'older');assert.equal(await edit(),false);assert.equal(calls.length,0);
 mark(RANK_REGISTRATION_KEY,RANK_COMMAND_VERSION);assert.equal(await edit(ICHIGEKI_POST_EDIT_END),false);assert.equal(calls.length,0);
 assert.equal(await edit(),false,'a server error is tried again');status=200;assert.equal(await edit(),true);assert.equal(await edit(),false);
 assert.equal(calls.length,2);assert.equal(calls[1].init.method,'PATCH');assert.match(calls[1].url,/\/api\/webhooks\/fixture\/messages\/\d+$/);
 assert.equal(JSON.parse(String(calls[1].init.body)).content,ICHIGEKI_LAUNCH_BODY);
});
test('without 借KP the last match is at stake, relics included, and it moves the wallet both ways',async()=>{
 for(const dice of [WIN,LOSE]){
  const f=await fixture(),row=(id:string,delta:number,kind:string,at:number)=>f.sql.prepare('INSERT INTO kp_ledger VALUES(?,?,?,?,?,?)').run(id,guild,one,delta,kind,at);
  const match=(id:string,amount:number,at:number)=>f.sql.prepare("INSERT INTO kp_events VALUES(?,?,?,'p-one',?,'unrated','win',?,'test',?)").run(id,guild,one,id,amount,at);
  const balance=()=>Number(f.sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(one)!.balance);
  row('gift',50000,'gift',T0);assert.equal((await f.card(T0)).id,null,'only matches count');
  match('m1',3000,T0);row('relic:m1',17000,'relic',T0+6*MIN);row('relic:other',900,'relic',T0+6*MIN);row('rank-up:m1',500,'match',T0+6*MIN);
  const before=balance(),c=await f.card(T0+7*MIN);
  assert.equal(c.stake,20000);assert.equal(c.target,'wallet');assert.match(c.content,/直前の試合 \+20,000 KP/);
  assert.equal(await rollIchigeki(f.env,guild,one,'free',c.stake,c.version,'x',T0+7*MIN,WIN,'debt'),null,'not a debt draw');
  assert.equal((await f.card(T0+15*MIN)).id,null,'fifteen minutes');
  assert.ok(await f.roll(T0+7*MIN,dice));
  assert.equal(balance(),before+(dice===WIN?20000:-20000));assert.equal(f.free(),1);assert.equal(await f.debt(),0);
  assert.equal(f.sql.prepare("SELECT delta FROM kp_ledger WHERE kind='ichigeki'").get()!.delta,dice===WIN?20000:-20000);
  assert.match((await f.card(T0+9*MIN)).content,/勝負済み.*所持KP/s);
  assert.equal((await f.card(T0+DAY)).id,null,'a used match is gone');
 }
});
test('a wallet draw: the next match replaces the last, spent KP is not at stake, 借KP switches it off',async()=>{
 const f=await fixture(),row=(id:string,delta:number,kind:string,at:number)=>f.sql.prepare('INSERT INTO kp_ledger VALUES(?,?,?,?,?,?)').run(id,guild,one,delta,kind,at);
 row('unite:1',9000,'unite',T0);assert.equal((await f.card(T0)).stake,9000);
 const shown=await f.card(T0);
 row('spend',-3000,'game',T0+MIN);assert.equal((await f.card(T0+MIN)).stake,6000);
 assert.equal(await rollIchigeki(f.env,guild,one,'free',shown.stake,shown.version,'x',T0+MIN,LOSE,'wallet'),null,'the shown stake changed');
 const now=await f.card(T0+MIN);f.owe(100,T0+MIN);
 assert.equal(await rollIchigeki(f.env,guild,one,'free',now.stake,now.version,'y',T0+MIN,WIN,'wallet'),null,'借KP');
 f.sql.prepare("INSERT INTO kp_debt_events VALUES('pay',?,?,-100,'repay',?)").run(guild,one,T0+MIN);
 row('mahjong:1',-1000,'mahjong',T0+2*MIN);assert.equal((await f.card(T0+2*MIN)).id,null,'a lost match replaces it too');
 row('mahjong:2',800,'mahjong',T0+3*MIN);assert.equal((await f.card(T0+3*MIN)).stake,800);
 assert.ok(await f.roll(T0+3*MIN,LOSE));assert.equal(Number(f.sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(one)!.balance),5000);
});
test('the trigger of the first release is replaced, keeping tickets and results',async()=>{
 const f=await fixture();await f.card(T0);f.sql.exec('UPDATE kp_ichigeki_state SET free=1');
 f.sql.exec("DROP TRIGGER kp_ichigeki_apply;CREATE TRIGGER kp_ichigeki_apply AFTER INSERT ON kp_ichigeki_rolls BEGIN SELECT RAISE(ABORT,'old'); END");
 await ensureIchigeki({...f.env,DB:{prepare:f.env.DB.prepare,batch:f.env.DB.batch} as unknown as D1Database});
 assert.equal(f.free(),1);f.owe(9000);await f.repay(2000,T0);assert.ok(await f.roll(T0,WIN));assert.equal(await f.debt(),5000);f.audit();
});
test('the wallet button plays from the card to the result and names the wallet, not 借KP',async()=>{
 const f=await fixture(),now=Date.now();
 f.sql.prepare("INSERT INTO kp_ledger VALUES('unite:9',?,?,7000,'unite',?)").run(guild,one,now);
 const c=await f.card(now),shown:string[]=[];assert.match(c.id!,/^igw:free:/);
 const roll=await playIchigeki(f.env,guild,one,c.id!,'press',async s=>{shown.push(s);},async()=>{});
 assert.ok(roll);assert.match(shown[2],/所持KP 7,000 KP → \*\*(14,000|0) KP\*\*/);assert.doesNotMatch(shown[2],/借KP|完済/);
 assert.equal(await playIchigeki(f.env,guild,two,c.id!,'other',async()=>{},async()=>{}),null);
});
const SALE=Date.parse('2026-12-26T00:00:00+09:00');
async function shopFixture(){
 const f=await fixture();let n=0;
 const own=(item:string,at:number)=>f.sql.prepare("INSERT INTO kp_luxury(id,guild,user,item,created_at) VALUES(?,?,?,?,?)").run('lux'+n++,guild,one,'ichigeki-'+item,at);
 const earn=(amount:number,at:number)=>f.sql.prepare("INSERT INTO kp_ledger VALUES(?,?,?,?,'unite',?)").run('unite:e'+n++,guild,one,amount,at);
 const draw=async(ticket:string,at:number,dice=WIN)=>{const c=await f.card(at);return c.id?rollIchigeki(f.env,guild,one,ticket,c.stake,c.version,'d'+n++,at,dice,c.target):null;};
 const labels=async(at:number)=>((await f.card(at)).components[0] as any)?.components.map((b:any)=>b.label)??[];
 return {...f,own,earn,draw,labels};
}
test('業火: any number of draws a day while it wins, next to the daily one, and gone after a loss',async()=>{
 const f=await shopFixture();f.own('goka',SALE);
 f.earn(1000,SALE);assert.deepEqual(await f.labels(SALE),['お試し札を使用する（残り2枚）','業火の一撃札を使用する（負けたら燃え尽きる）','今はやめとく']);
 assert.ok(await f.draw('goka',SALE));assert.equal(await f.draw('goka',SALE+MIN),null,'one draw per match');
 f.earn(1000,SALE+20*MIN);assert.ok(await f.draw('free',SALE+20*MIN));
 f.earn(1000,SALE+40*MIN);assert.deepEqual(await f.labels(SALE+40*MIN),['業火の一撃札を使用する（負けたら燃え尽きる）','今はやめとく'],'the daily draw is used');
 assert.equal(await f.draw('free',SALE+40*MIN),null);assert.ok(await f.draw('goka',SALE+40*MIN));
 f.earn(1000,SALE+60*MIN);assert.ok(await f.draw('goka',SALE+60*MIN,LOSE));assert.equal(f.free(),1);
 f.earn(1000,SALE+80*MIN);assert.equal((await f.card(SALE+80*MIN)).id,null);
 assert.equal(await rollIchigeki(f.env,guild,one,'goka',1000,String(SALE+80*MIN),'z',SALE+80*MIN,WIN,'wallet'),null,'burnt');
});
test('回数札: five draws, one a day; 黒免状: two a week from Saturday 0:00 JST; both also settle 借KP',async()=>{
 const f=await shopFixture();f.own('book',SALE);
 for(let i=0;i<5;i++){f.earn(1000,SALE+i*DAY);assert.ok(await f.draw('book',SALE+i*DAY),String(i));f.earn(1000,SALE+i*DAY+20*MIN);assert.equal(await f.draw('book',SALE+i*DAY+20*MIN),null);}
 f.earn(1000,SALE+5*DAY);assert.equal(await f.draw('book',SALE+5*DAY),null);assert.equal(f.free(),2);
 assert.equal(ichigekiWeekStart(SALE),ichigekiDay(SALE));assert.equal(ichigekiWeekStart(SALE-1),ichigekiDay(SALE)-7);
 const g=await shopFixture();g.own('license',SALE);
 const at=(d:number)=>SALE+d*DAY;
 g.earn(1000,at(0));assert.ok(await g.draw('license',at(0)));
 g.owe(90000,at(6));await g.repay(4000,at(6));assert.ok(await g.draw('license',at(6)));assert.equal(await g.debt(),78000);g.audit();
 g.owe(1,at(6)+20*MIN);await g.repay(3000,at(7)-1);assert.match((await g.card(at(7)-1)).content,/勝負済み/);
 assert.ok(await g.draw('license',at(7)),'the shop week changed');
 for(const d of [8,9]){await g.repay(3000,at(d));assert.equal(!!await g.draw('license',at(d)),d===8);}
 assert.match((await g.card(at(9))).content,/黒免状（今週はもう使い切った）/);
});
test('the shop: nothing before the sale, then one 業火 a month, one book a week up to ten uses, one licence',async()=>{
 const f=await shopFixture(),blocked=async(at:number)=>{const s=await ichigekiShop(f.env,guild,one,at);return ['goka','book','license'].map(i=>s['ichigeki-'+i].blocked);};
 assert.ok((await blocked(SALE-1)).every(b=>b==='12/26(土) 0:00 発売'));assert.deepEqual(await blocked(SALE),[null,null,null]);
 f.own('goka',SALE);f.own('book',SALE);f.own('license',SALE);
 assert.ok((await blocked(SALE+MIN)).every(Boolean));
 f.earn(1000,SALE+MIN);await f.draw('goka',SALE+MIN,LOSE);assert.match((await blocked(SALE+7*DAY-1))[0]!,/今月は購入済み/);
 const next=await blocked(SALE+7*DAY);assert.equal(next[0],null,'January 2nd is the first Saturday');assert.equal(next[1],null);assert.match(next[2]!,/もう持って/);
 f.own('book',SALE+7*DAY);assert.match((await blocked(SALE+14*DAY))[1]!,/10回分まで/);
});
test('buying debits once, refuses a second one, adds the title to a bought one and posts only the licence',async t=>{
 const f=await fixture();f.sql.prepare("INSERT INTO kp_ledger VALUES('rich',?,?,1000000,'test',0)").run(guild,one);
 const balance=()=>Number(f.sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(one)!.balance);let n=0;
 const buy=(args:Record<string,unknown>)=>operateKp(f.env,mapping,one,'ichigeki-shop-op-'+String(++n).padStart(4,'0'),'luxury',args);
 t.mock.timers.enable({apis:['Date'],now:SALE-1000});
 await assert.rejects(buy({item:'ichigeki-goka'}),/発売/);assert.equal(balance(),1000000);
 t.mock.timers.setTime(SALE);
 await buy({item:'ichigeki-goka'});await assert.rejects(buy({item:'ichigeki-goka'}),/もう持って/);assert.equal(balance(),975000);
 await buy({item:'ichigeki-license'});await buy({item:'title',title:'KP長者'});assert.equal(balance(),455000);
 const view=await luxuryView(f.env,mapping,one,SALE);assert.equal(view.title,'KP長者・壺振り');assert.equal(view.ichigeki['ichigeki-goka'].held,'1枚');assert.equal((await titlesOf(f.env,guild)).get(one),'KP長者・壺振り');
 await luxuryPosts(f.env,mapping,one,{id:'x',item:'ichigeki-book',target:null,payload:null},SALE);
 const posts=(f.sql.prepare("SELECT body FROM kp_posts WHERE id LIKE 'luxury:%'").all() as Array<{body:string}>);assert.equal(posts.length,1);assert.match(posts[0].body,/黒免状/);
 t.mock.timers.setTime(SALE+DAY);await buy({item:'ichigeki-book'});await assert.rejects(buy({item:'ichigeki-book'}),/今週は購入済み/);assert.equal(balance(),405000);
});
test('the daily index of the earlier release is replaced, and its draws still count',async()=>{
 const f=await shopFixture();f.sql.exec('DROP INDEX kp_ichigeki_rolls_day;CREATE UNIQUE INDEX kp_ichigeki_rolls_day ON kp_ichigeki_rolls(guild,user,day)');
 f.earn(1000,SALE);await f.draw('free',SALE);f.own('goka',SALE);
 await ensureIchigeki({...f.env,DB:{prepare:f.env.DB.prepare,batch:f.env.DB.batch} as unknown as D1Database});
 f.earn(1000,SALE+20*MIN);assert.equal(await f.draw('free',SALE+20*MIN),null);assert.ok(await f.draw('goka',SALE+20*MIN));
});
