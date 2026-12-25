import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {URL as NodeURL} from 'node:url';
import {readFileSync,readdirSync} from 'node:fs';
import {initializeKp,syncKpAccounts} from '../src/kp.ts';
import type {KpMapping} from '../src/kp.ts';
import {operateKp,readKpState} from '../src/kp-api.ts';
import {ML_DATA,parseOfficialResults,parseOfficialCards,storeCards,mlData,matchFixture,pollMlResults,settleMl,queueMlPosts,mlResults,finishMl} from '../src/mleague.ts';
import type {PostEnv} from '../src/racing-posts.ts';
import {runKpCommand} from '../src/kp-slash.ts';
const guild='100000000000000100',one='100000000000000101',two='100000000000000102';
const mapping:KpMapping={guildId:guild,accounts:[{riotId:'One#JP1',discordUserId:one},{riotId:'Two#JP1',discordUserId:two}]};
const jst=(t:string)=>Date.parse(t+'+09:00');
const game1=ML_DATA.fixtures.find(f=>f.date==='2026-10-27'&&f.table===1&&f.game===1)!;
const game2=ML_DATA.fixtures.find(f=>f.date==='2026-10-27'&&f.table===1&&f.game===2)!;
const card=game1.teams.flatMap(t=>ML_DATA.teams.find(x=>x.id===t)!.players.map(p=>({name:p.name,team:t})));
// One player from each team, in the finishing order used below.
const order=game1.teams.map(t=>card.find(p=>p.team===t)!.name);
const official=(id:string)=>ML_DATA.teams.find(t=>t.id===id)!.official;
/** The official monthly calendar: one list item per table, team names in the logo alt text. */
function calendar(date:string,tables:string[][]){
 const [,m,d]=date.split('-').map(Number);
 return tables.map(teams=>`<li class="p-gamesSchedule2__list"><a href="https://abema.tv/now-on-air/mahjong"><p class="p-gamesSchedule2__data">${m}<span class="p-gamesSchedule2__slash">/</span>${d}<span class="p-gamesSchedule2__dayWeek">（火）</span></p><ul class="p-gamesSchedule2__logos">${teams.map(t=>`<li><img src="x.png" alt="${official(t)}"></li>`).join('')}</ul></a></li>`).join('');
}
const tables=ML_DATA.fixtures.filter(f=>f.date==='2026-10-27'&&f.game===1).sort((a,b)=>a.table-b.table).map(f=>f.teams);
/** The official page's structure (class names as on m-league.jp), with only what the parser reads. */
function officialPage(date:string,games:Array<{game:number;names:string[];points:number[]}>){
 const column=(g:{game:number;names:string[];points:number[]})=>`<div class="p-gamesResult__column"><div class="p-gamesResult__number">第${g.game}回戦</div><ol class="p-gamesResult__rank-list">`+
  g.names.map((n,i)=>`<li><div class="p-gamesResult__rank-item"><div class="p-gamesResult__rank-badge is-${i+1}">${i+1}</div><div class="p-gamesResult__name-wrap"><div class="p-gamesResult__name">${n}</div><div class="p-gamesResult__point">\n\t\t${g.points[i]<0?'▲':''}${Math.abs(g.points[i])}pt\n</div></div></div></li>`).join('')+'</ol></div>';
 return calendar(date,tables)+`<div class="c-modal2" id="js-modal-key年0000-試合番号" hidden><div class="p-gamesResult__number">第1回戦</div></div><div class="c-modal2" id="js-modal-key${date.replaceAll('-','')}-47" hidden><div class="p-gamesResult">${games.map(column).join('')}</div></div>`;
}
let n=0;const op=()=>`ml-operation-${String(++n).padStart(6,'0')}`;
async function fixture(){
 const sql=new DatabaseSync(':memory:');
 for(const file of readdirSync(new NodeURL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new NodeURL('../migrations/'+file,import.meta.url),'utf8'));
 class Query{text:string;values:unknown[];constructor(text:string,values:unknown[]=[]){this.text=text;this.values=values;}bind(...values:unknown[]){return new Query(this.text,values);}first(){return sql.prepare(this.text).get(...this.values as never[])??null;}all(){return {results:sql.prepare(this.text).all(...this.values as never[])};}run(){return {meta:{changes:Number(sql.prepare(this.text).run(...this.values as never[]).changes)}};}}
 const env:PostEnv={KP_BOOTSTRAP_PRIVATE_KEY:'fixture-key',KP_EARNINGS_WEBHOOK_URL:'https://discord.com/api/webhooks/1/token',DB:{prepare:(text:string)=>new Query(text),batch:(queries:Query[])=>{sql.exec('BEGIN');try{const rows=queries.map(q=>q.run());sql.exec('COMMIT');return rows;}catch(error){sql.exec('ROLLBACK');throw error;}}}as unknown as D1Database};
 sql.prepare('INSERT INTO tracked_players VALUES(?,?,?,?)').run('One#JP1','p-one','ap',0);sql.prepare('INSERT INTO tracked_players VALUES(?,?,?,?)').run('Two#JP1','p-two','ap',0);
 await initializeKp(env,mapping);await syncKpAccounts(env,mapping);
 sql.prepare("INSERT INTO kp_ledger VALUES('test-credit',?,?,100000,'test',0)").run(guild,one);
 sql.prepare("INSERT INTO kp_ledger VALUES('test-credit-2',?,?,100000,'test',0)").run(guild,two);
 const balance=(user:string)=>Number(sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(user)!.balance);
 const posts=()=>(sql.prepare("SELECT body FROM kp_posts WHERE id LIKE 'ml-%' ORDER BY at,id").all() as Array<{body:string}>).map(r=>JSON.parse(r.body).content as string);
 // Predictions can no longer be bought, so a test places one the way a past purchase was saved.
 const bought=(user:string,match:string,player:string,amount:number,odds=40)=>{
  const id='ml-test-'+(++n),state=JSON.parse(String(sql.prepare('SELECT data FROM kp_state WHERE user=?').get(user)!.data));
  (state.mlBets??=[]).push({id,match,player,type:'last',amount,odds,status:'pending',payout:0,time:Date.now()+n});
  sql.prepare('UPDATE kp_state SET data=? WHERE user=?').run(JSON.stringify(state),user);
  sql.prepare("INSERT INTO kp_ledger VALUES(?,?,?,?,'test',0)").run(id,guild,user,-amount);
 };
 return {env,sql,balance,posts,bought};
}
const page=officialPage('2026-10-27',[{game:1,names:order,points:[60.2,10.1,-20.3,-50]}]);

test('five-second M.LEAGUE card cache saves repeated cron reads and invalidates on official updates',async()=>{
 const f=await fixture();
 const db=f.env.DB,original=db.prepare.bind(db);let reads=0;
 db.prepare=((sql:string)=>{if(sql==='SELECT date,tbl,teams FROM ml_cards')reads++;return original(sql);}) as typeof db.prepare;
 const [a,b,c]=await Promise.all([mlData(f.env),mlData(f.env),mlData(f.env)]);
 assert.equal(reads,1,'parallel consumers share one D1 read');
 assert.strictEqual(a,b);assert.strictEqual(b,c);
 assert.equal(a.fixtures.find(x=>x.id===game1.id)?.confirmed,false);
 await storeCards(f.env,parseOfficialCards(page,2026),Date.now());
 const updated=await mlData(f.env);
 assert.equal(reads,2,'saving official cards must invalidate the cached snapshot');
 assert.equal(updated.fixtures.find(x=>x.id===game1.id)?.confirmed,true);
 assert.strictEqual(await mlData(f.env),updated,'unchanged rows reuse cached data');
});
test('after the 5 seconds, M.LEAGUE cards are re-read only when another Worker has changed them',async t=>{
 t.mock.timers.enable({apis:['Date'],now:jst('2026-10-27T18:00:00')});
 const f=await fixture();await storeCards(f.env,parseOfficialCards(page,2026),Date.now());
 const db=f.env.DB,original=db.prepare.bind(db);let reads=0;
 db.prepare=((sql:string)=>{if(sql==='SELECT date,tbl,teams FROM ml_cards')reads++;return original(sql);}) as typeof db.prepare;
 const first=await mlData(f.env);assert.equal(reads,1);
 t.mock.timers.tick(60_000);
 assert.strictEqual(await mlData(f.env),first,'same version: no card read');assert.equal(reads,1);
 // Another isolate stored a changed card (its own cache is not ours): the version moved.
 f.sql.prepare("UPDATE ml_state SET value='other-isolate' WHERE key='cards_version'").run();
 t.mock.timers.tick(60_000);
 assert.notStrictEqual(await mlData(f.env),first);assert.equal(reads,2);
});
test('the official page is read per game in rank order; the template and broken blocks are skipped', () => {
 const parsed=parseOfficialResults(page);
 assert.deepEqual(parsed,[{date:'2026-10-27',game:1,names:order,points:[60.2,10.1,-20.3,-50]}]);
 assert.equal(matchFixture(parsed[0])?.id,game1.id);
 assert.equal(matchFixture({...parsed[0],names:[...order.slice(0,3),'知らない人']}),null,'every name must be on the roster');
 assert.equal(matchFixture({...parsed[0],game:2}),game2.teams.every(t=>game1.teams.includes(t))?game2:null);
 assert.deepEqual(parseOfficialResults(page.replace('is-3','is-4')),[],'rank badges must read 1-4');
});

test('results are fetched only while somebody still has an unsettled prediction, at most every minute', async t => {
 const f=await fixture(),urls:string[]=[];
 const request=(async(url:string)=>{urls.push(String(url));return new Response(page);}) as unknown as typeof fetch;
 assert.equal(await pollMlResults(f.env,jst('2026-10-27T21:10:00'),request),0);assert.equal(urls.length,0,'nobody waits: the site is never read');
 f.bought(one,game1.id,order[3],100);f.bought(one,game2.id,order[3],100);
 assert.equal(await pollMlResults(f.env,jst('2026-10-27T18:00:00'),request),0);assert.equal(urls.length,0,'before the start nothing is fetched');
 assert.equal(await pollMlResults(f.env,jst('2026-10-27T21:10:00'),request),1);
 assert.deepEqual(urls,['https://m-league.jp/games/?mlm=10&mly=2026']);
 assert.equal(await pollMlResults(f.env,jst('2026-10-27T21:10:30'),request),0);assert.equal(urls.length,1,'one-minute gap');
 await pollMlResults(f.env,jst('2026-10-27T21:11:00'),request);assert.equal(urls.length,2,'game 2 is still awaited');
 assert.deepEqual((await mlResults(f.env)).get(game1.id)?.names,order);
 t.mock.method(console,'warn',()=>{});
 await pollMlResults(f.env,jst('2026-10-27T21:20:00'),(async()=>new Response('',{status:503})) as unknown as typeof fetch);
});

test('Mリーグ予想は終了：新しくは買えず、買い済みの予想だけが精算・投稿される', async t => {
 t.mock.timers.enable({apis:['Date'],now:jst('2026-10-27T18:30:00')});
 const f=await fixture();await storeCards(f.env,parseOfficialCards(page,2026),Date.now());
 await assert.rejects(operateKp(f.env,mapping,one,op(),'ml-bet',{match:game1.id,player:1,type:'last',amount:100}),/Mリーグ予想は終了/);
 for(const name of ['mleague','mbet','mclose'])assert.match(await runKpCommand(f.env,{id:String((BigInt(Date.now())-1420070400000n)<<22n|BigInt(++n)),guild_id:guild,member:{user:{id:one}},data:{name}},mapping),/Mリーグ予想は終了したで/);
 assert.equal(f.balance(one),100000,'nothing was charged');
 const benched=card.find(p=>!order.includes(p.name))!;
 f.bought(one,game1.id,order[3],1000);f.bought(two,game1.id,order[0],500);f.bought(two,game1.id,benched.name,300);
 // Bought after the start a member had reported back then: refunded, as promised at the time.
 t.mock.timers.setTime(jst('2026-10-27T19:05:00'));f.bought(one,game1.id,order[3],200);
 await mlResults(f.env);f.sql.prepare('INSERT INTO ml_closed VALUES(?,?,?,?)').run(game1.id,jst('2026-10-27T19:00:00'),one,Date.now());
 const urls:string[]=[],request=(async(url:string)=>{urls.push(String(url));return new Response(page);}) as unknown as typeof fetch;
 t.mock.timers.setTime(jst('2026-10-27T21:10:00'));
 await finishMl(f.env,mapping,Date.now(),request);
 assert.equal(f.balance(one),100000-1000+4000);assert.equal(f.balance(two),100000-500,'the benched player is refunded; the wrong last loses');
 assert.equal(f.posts().length,1);const result=f.posts()[0];
 assert.match(result,new RegExp(`1着 ${order[0]} 60.2pt`));assert.match(result,/4着 .* ▲50pt/);
 assert.match(result,new RegExp(`💰 <@${one}> ${order[3]}のラス的中`));
 assert.match(result,new RegExp(`↩️ <@${two}> ${benched.name}のラスは出場せえへんかったから返金や`));
 assert.match(result,new RegExp(`💸 <@${two}> ${order[0]}のラスは外れ`));
 await finishMl(f.env,mapping,Date.now()+120000,request);
 assert.equal(urls.length,1,'nothing left to settle: the site is not read again');assert.equal(f.posts().length,1);assert.equal(f.balance(one),103000);
});

test('長い障害の後でも、未精算の予想がある試合は結果を取りに行き、1回だけ精算・投稿する', async t => {
 t.mock.timers.enable({apis:['Date'],now:jst('2026-10-27T18:30:00')});
 const f=await fixture();await storeCards(f.env,parseOfficialCards(page,2026),Date.now());
 f.bought(one,game1.id,order[3],1000);
 const urls:string[]=[],request=(async(url:string)=>{urls.push(String(url));return new Response(page);}) as unknown as typeof fetch;
 // The Worker was down from before the start until two days later.
 const back=jst('2026-10-29T12:00:00');
 assert.equal(await pollMlResults(f.env,back,request),1,'game 1 has an unsettled bet: its result is read');
 assert.equal(urls.length,1);
 assert.equal(await pollMlResults(f.env,back+60000,request),0);assert.equal(urls.length,1,'only stale games left: every 10 minutes, not every minute');
 assert.equal(await settleMl(f.env,mapping),1);assert.equal(await settleMl(f.env,mapping),0,'settled once');
 const paid=100000-1000+4000;assert.equal(f.balance(one),paid);
 await pollMlResults(f.env,back+600000,request);await settleMl(f.env,mapping);assert.equal(f.balance(one),paid,'a later read changes nothing');
 assert.equal(urls.length,1,'nothing unsettled any more: game 2 (no bets) is not read after its window');
 await queueMlPosts(f.env,mapping,back+60000);await queueMlPosts(f.env,mapping,back+120000);
 assert.equal(f.posts().filter(p=>p.includes('第1試合 結果')).length,1,'the late result is posted once');
});

test('61件買っても未精算は消えず、結果が出たら61件すべて精算される（6,100 KP分）', async t => {
 t.mock.timers.enable({apis:['Date'],now:jst('2026-10-27T18:30:00')});
 const f=await fixture();await storeCards(f.env,parseOfficialCards(page,2026),Date.now());
 for(let i=0;i<61;i++){t.mock.timers.setTime(jst('2026-10-27T18:30:00')+i*1000);f.bought(one,game1.id,order[3],100);}
 assert.equal(f.balance(one),100000-6100);
 assert.equal((await readKpState(f.env,mapping,one)).mlBets.filter((b:{status:string})=>b.status==='pending').length,61,'a re-read keeps all of them');
 t.mock.timers.setTime(jst('2026-10-27T21:10:00'));
 await pollMlResults(f.env,Date.now(),(async()=>new Response(page)) as unknown as typeof fetch);
 assert.equal(await settleMl(f.env,mapping),61);
 const state=await readKpState(f.env,mapping,one);
 assert.equal(state.mlBets.filter((b:{status:string})=>b.status==='pending').length,0);
 assert.equal(f.balance(one),100000-6100+61*Math.floor(100*state.mlBets[0].odds/10));
});

test('/kp bets：自分の未精算と最近の精算（的中・外れ・返金）を本人に見せる', async t => {
 t.mock.timers.enable({apis:['Date'],now:jst('2026-10-27T18:30:00')});
 const f=await fixture();await storeCards(f.env,parseOfficialCards(page,2026),Date.now());
 const bets=(user=one)=>runKpCommand(f.env,{id:String((BigInt(Date.now())-1420070400000n)<<22n|77n),guild_id:guild,member:{user:{id:user}},data:{name:'kp',options:[{name:'bets',type:1}]}},mapping);
 assert.match(await bets(),/未精算\*\* 0件[\s\S]*なし[\s\S]*まだありません/);
 const benched=card.find(p=>!order.includes(p.name))!;
 f.bought(one,game1.id,order[3],1000);
 f.bought(one,game1.id,order[0],500);
 f.bought(one,game1.id,benched.name,300);
 f.bought(one,game2.id,order[0],200);
 const before=await bets();
 assert.match(before,/未精算\*\* 4件・合計 2,000 KP/);assert.match(before,new RegExp(`Mリーグ 10/27 1卓 第1試合・${order[3]}のラス　1,000 KP`));
 t.mock.timers.setTime(jst('2026-10-27T21:10:00'));
 await pollMlResults(f.env,Date.now(),(async()=>new Response(page)) as unknown as typeof fetch);await settleMl(f.env,mapping);
 const after=await bets();
 assert.match(after,/未精算\*\* 1件・合計 200 KP/);
 assert.match(after,new RegExp(`✅ .*${order[3]}のラス　的中 \\+`));assert.match(after,new RegExp(`❌ .*${order[0]}のラス　外れ −500 KP`));assert.match(after,new RegExp(`↩️ .*${benched.name}のラス　返金 300 KP`));
 assert.match(await bets(two),/未精算\*\* 0件/,'only your own');
 assert.ok(after.length<2000);
});

