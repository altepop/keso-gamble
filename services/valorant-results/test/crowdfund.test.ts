import test from 'node:test';
import type {TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {URL as NodeURL} from 'node:url';
import {readFileSync,readdirSync} from 'node:fs';
import {createKpSession,initializeKp,syncKpAccounts} from '../src/kp.ts';
import type {KpEnv,KpMapping} from '../src/kp.ts';
import {settleDebts,debtOf} from '../src/kp-debt.ts';
import {kpApi,operateKp} from '../src/kp-api.ts';
import {discordInteractions} from '../src/discord-interactions.ts';
import type {Env} from '../src/index.ts';
import {FUND_CATEGORIES,FUND_ITEMS,claimNeed,fundBox,fundGrants,fundItem,fundPrice,closeFund,fundBoard,fundPage,readFund,weekendGoal,openWeekendFund,runFunds,startFund,stockChoices} from '../src/crowdfund.ts';
import {FUND_COMPONENT,fundModal,runFundInteraction} from '../src/crowdfund-discord.ts';
import type {FundInteraction} from '../src/crowdfund-discord.ts';
import {ensureFund} from '../src/crowdfund-store.ts';
import {mayorWord,newsPost,runFundGoods} from '../src/crowdfund-goods.ts';
import {ichigekiShop} from '../src/ichigeki.ts';
import {titlesOf} from '../src/luxury.ts';
import {itemCard,itemsOf} from '../src/items.ts';
import {RELIC_SUMMON_COST} from '../src/relics.ts';
import {ensureDirectiveLifecycle} from '../src/kp-directive-lifecycle.ts';
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import {LUXURY} from '../../../js/luxury.js';
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import {BOXES} from '../../../js/racing.js';
const guild='100000000000000100',users=['101','102','103','104','105'].map(n=>'100000000000000'+n),[owner,a,b,c,rich]=users,app='100000000000000201';
const mapping:KpMapping={guildId:guild,accounts:users.map((u,i)=>({riotId:`P${i}#JP1`,discordUserId:u}))};
const DAY=86_400_000,T0=Date.parse('2026-12-28T12:00:00+09:00');
let serial=0;
const flake=()=>String(200000000000000000n+BigInt(serial++));
async function fixture(t:TestContext){
 t.mock.timers.enable({apis:['Date'],now:T0});
 const sql=new DatabaseSync(':memory:');
 for(const file of readdirSync(new NodeURL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new NodeURL('../migrations/'+file,import.meta.url),'utf8'));
 class Query{text:string;values:unknown[];constructor(text:string,values:unknown[]=[]){this.text=text;this.values=values;}bind(...values:unknown[]){return new Query(this.text,values);}first(){return sql.prepare(this.text).get(...this.values as never[])??null;}all(){return {results:sql.prepare(this.text).all(...this.values as never[])};}run(){const r=sql.prepare(this.text).run(...this.values as never[]);return {meta:{changes:Number(r.changes)}};}}
 const env={KP_BOOTSTRAP_PRIVATE_KEY:'fixture-key',KP_EARNINGS_WEBHOOK_URL:'https://discord.com/api/webhooks/fixture',DB:{prepare:(text:string)=>new Query(text),batch:(queries:Query[])=>{sql.exec('BEGIN');try{const rows=queries.map(q=>q.run());sql.exec('COMMIT');return rows;}catch(error){sql.exec('ROLLBACK');throw error;}}}as unknown as D1Database} satisfies KpEnv&{KP_EARNINGS_WEBHOOK_URL:string};
 mapping.accounts.forEach((x,i)=>sql.prepare('INSERT INTO tracked_players VALUES(?,?,?,?)').run(x.riotId,'p-'+i,'ap',0));
 await initializeKp(env,mapping);await syncKpAccounts(env,mapping);await ensureFund(env);await ensureDirectiveLifecycle(env);
 const give=(user:string,amount:number)=>sql.prepare("INSERT INTO kp_ledger VALUES(?,?,?,?,'test',?)").run('in'+serial++,guild,user,amount,Date.now());
 const balance=(user:string)=>Number(sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(user)!.balance);
 const total=()=>Number(sql.prepare('SELECT SUM(balance) n FROM kp_wallets').get()!.n);
 for(const u of users)give(u,5_000_000-balance(u));
 const start=(goal=100_000,days=7,title='ゲーミングチェア')=>startFund(env,guild,owner,flake(),{title,goal,days});
 const pledge=(user:string,project:string,item:string,qty=1,id=flake())=>operateKp(env,mapping,user,'fund-pledge-'+id,'fund-pledge',{project,item,qty});
 const cheer=(user:string,project:string,amount:number)=>operateKp(env,mapping,user,'fund-pledge-'+flake(),'fund-pledge',{project,item:'cheer',amount});
 const box=(user:string)=>fundBox(env,guild,user);
 const claim=async(user:string,key:string,value='')=>{const found=(await box(user)).find(x=>x.key===key);assert.ok(found,key);return operateKp(env,mapping,user,'fund-claim-'+found.id,'fund-claim',{claim:found.id,value}) as Promise<{result:any}>;};
 /** Three backers, with `user` buying `item`; the goal is reached. */
 const funded=async(user:string,...items:string[])=>{const p=await start(10_000);for(const i of items)await pledge(user,p.id,i);for(const u of [a,b,c].filter(u=>u!==user).slice(0,2))await cheer(u,p.id,10_000);assert.equal((await readFund(env,guild,p.id))!.status,'funded');return p;};
 const posts=()=>sql.prepare("SELECT id,body FROM kp_posts WHERE id LIKE 'fund-%' ORDER BY at,id").all().map(r=>({id:String(r.id).split(':')[0],text:JSON.parse(String(r.body)).content as string}));
 const ui=(user:string,id:string,more:object={},type=3)=>runFundInteraction(env,mapping,{id:flake(),type,member:{user:{id:user}},data:{custom_id:id,...more}});
 const command=(user:string,name:string,options:object[]=[])=>runFundInteraction(env,mapping,{id:flake(),type:2,member:{user:{id:user}},data:{name:'kurafan',options:[{name,type:1,options}]}} as FundInteraction);
 return {env,sql,give,balance,total,start,pledge,cheer,box,claim,funded,posts,ui,command,at:(n:number)=>t.mock.timers.setTime(n)};
}
test('the catalogue shows today\'s real prices, whole KP after the discount, and fits Discord menus',()=>{
 const usual=(key:string):number=>key.startsWith('horse-')?BOXES.find((x:{id:string})=>'horse-'+x.id===key).price:key.startsWith('relic-')?Number(key.slice(6))*RELIC_SUMMON_COST:key.startsWith('stock-')?Number(key.slice(6)):key.startsWith('order-')?({unrated:25000,competitive:50000,solo_competitive:300000,solo_death_unrated:360000} as Record<string,number>)[key.slice(6)]:LUXURY.find((x:{id:string})=>x.id===key.replace(/^lux-/,'')).price;
 assert.equal(new Set(FUND_ITEMS.map(i=>i.id)).size,FUND_ITEMS.length);
 for(const i of FUND_ITEMS){
  assert.ok(Number.isSafeInteger(fundPrice(i))&&fundPrice(i)>0,i.id);assert.ok(i.id.length<=30&&FUND_CATEGORIES.some(x=>x.id===i.cat),i.id);
  if(i.limited)assert.equal(i.off,0,'nothing is called a discount when it has no usual price');
  else if(i.cat!=='set'){assert.ok(i.off>0);assert.equal(i.base,usual(i.id),i.id);}
  if(i.cat==='set'){assert.equal(i.base,i.gives.reduce((n,k)=>n+fundItem(k)!.base,0));assert.ok(fundPrice(i)<i.gives.reduce((n,k)=>n+fundPrice(fundItem(k)!),0),i.id+' is cheaper than its parts');}
  else assert.deepEqual(i.gives,[i.id]);
  for(const q of [1,3]){const g=fundGrants(i,q);assert.equal(g.reduce((n,x)=>n+x.p,0),fundPrice(i)*q);assert.ok(g.every(x=>x.s<=x.p/2));}
 }
 for(const x of FUND_CATEGORIES)assert.ok(FUND_ITEMS.filter(i=>i.cat===x.id).length<=25);
});
test('starting: 10,000 to 1,000,000 KP, up to 7 days, once a month, and a repeated delivery starts one',async t=>{
 const f=await fixture(t);
 for(const [title,goal,days] of [['x',9_999,7],['x',1_000_001,7],['x',10_000.5,7],['x',10_000,8],['',10_000,7],['@everyone',10_000,7],['あ'.repeat(21),10_000,7]] as const)await assert.rejects(startFund(f.env,guild,owner,flake(),{title,goal,days}));
 const id=flake(),first=await startFund(f.env,guild,owner,id,{title:'椅子',goal:1_000_000,days:7});
 assert.equal((await startFund(f.env,guild,owner,id,{title:'椅子',goal:1_000_000,days:7})).id,first.id);
 await assert.rejects(f.start(),/月1回/);f.at(Date.parse('2027-01-01T00:00:00+09:00'));assert.ok(await f.start());
});
test('half of a reward and all of a donation reach the goal; reaching it completes it and everyone gets their rewards at once',async t=>{
 const f=await fixture(t),p=await f.start(100_000),before=f.balance(a);
 await f.pledge(a,p.id,'horse-gold',2);
 let now=(await readFund(f.env,guild,p.id))!;assert.equal(before-f.balance(a),72_000);assert.equal(now.raised,36_000);
 await f.cheer(b,p.id,63_000);now=(await readFund(f.env,guild,p.id))!;
 assert.equal(now.raised,99_000);assert.equal(now.status,'open');assert.equal((await f.box(a)).length,0);
 assert.match((await f.ui(c,'kf:open:'+p.id)).content,/あと \*\*1,000 KP\*\* で達成！/);
 await f.cheer(c,p.id,1_000);assert.equal((await readFund(f.env,guild,p.id))!.status,'funded');
 assert.deepEqual((await f.box(a)).map(x=>x.key),['horse-gold','horse-gold']);
 await f.pledge(rich,p.id,'relic-100');assert.equal((await f.box(rich)).length,1,'a later pledge is delivered at once');assert.equal((await f.box(a)).length,2);
 assert.match((await titlesOf(f.env,guild)).get(b)!,/ゲーミングチェアの支援者/);assert.equal((await titlesOf(f.env,guild)).has(owner),false);
 const had=f.balance(owner);await runFunds(f.env,guild);assert.equal(f.balance(owner),had,'paid only at the end');
 f.at(T0+7*DAY);await assert.rejects(f.cheer(a,p.id,1_000),/終わって/);
 await runFunds(f.env,guild);await runFunds(f.env,guild);assert.equal(f.balance(owner)-had,106_000,'36,000 + 63,000 + 1,000 + 6,000, once: also what came after the goal');
 assert.deepEqual(f.posts().map(x=>x.id),['fund-open','fund-goal','fund-end']);assert.match(f.posts()[2].text,/106,000 KP/);assert.deepEqual(f.posts().map(x=>x.text.startsWith('@everyone\n')),[true,true,false]);
 assert.deepEqual(f.sql.prepare("SELECT body FROM kp_posts WHERE id LIKE 'fund-%' ORDER BY at,id").all().map(r=>JSON.parse(String(r.body)).allowed_mentions.parse),[['everyone'],['everyone'],[]]);
});
test('a project that ends short refunds every KP and gives nothing',async t=>{
 const f=await fixture(t),before=f.total(),p=await f.start(1_000_000,1);
 await f.pledge(a,p.id,'set-roast-all');await f.cheer(a,p.id,5_000);await f.pledge(b,p.id,'stock-20000');
 f.at(T0+DAY);await runFunds(f.env,guild);await runFunds(f.env,guild);
 assert.equal(f.total(),before);for(const u of users)assert.equal(f.balance(u),5_000_000);assert.equal((await f.box(a)).length,0);
 assert.match(f.posts().at(-1)!.text,/不成立/);assert.equal((await titlesOf(f.env,guild)).size,0);
 assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM kp_ledger WHERE kind='crowdfund-refund'").get()!.n,2);
});
test('one backer is enough, and the owner gets all of it even far over the goal',async t=>{
 const f=await fixture(t),p=await f.start(10_000,1);await f.cheer(a,p.id,1_000_000);assert.equal((await readFund(f.env,guild,p.id))!.status,'funded');
 f.at(T0+DAY);await runFunds(f.env,guild);assert.equal(f.balance(a),4_000_000);assert.equal(f.balance(owner),6_000_000);
});
test('a database that still asks for three backers is changed once, and a waiting project reaches its goal with its rewards',async t=>{
 const f=await fixture(t),p=await f.start(10_000),short=await startFund(f.env,guild,b,flake(),{title:'机',goal:50_000,days:7});
 const read=()=>String(f.sql.prepare("SELECT sql FROM sqlite_master WHERE name='kp_fund_pledge_apply'").get()!.sql);
 const three=read().replace('backers>=1;','backers>=3;');assert.notEqual(three,read());f.sql.exec('DROP TRIGGER kp_fund_pledge_apply');f.sql.exec(three);
 // That release recorded no fingerprint of its setup.
 f.sql.exec("DELETE FROM kp_settings WHERE key='schema:crowdfund'");
 await f.pledge(a,p.id,'horse-gold');await f.cheer(a,short.id,5_000);assert.equal((await readFund(f.env,guild,p.id))!.status,'open');assert.equal((await f.box(a)).length,0);
 const next={...f.env,DB:new Proxy(f.env.DB,{get:(d,k)=>{const v=(d as any)[k];return typeof v==='function'?v.bind(d):v;}})} as typeof f.env;
 await ensureFund(next);assert.match(read(),/backers>=1;/);
 assert.equal((await readFund(f.env,guild,p.id))!.status,'funded');assert.deepEqual((await f.box(a)).map(x=>x.key),['horse-gold']);assert.equal((await readFund(f.env,guild,short.id))!.status,'open');
 const before=f.balance(a);await f.pledge(a,p.id,'relic-50');assert.equal(before-f.balance(a),6_000);assert.equal((await f.box(a)).length,2,'one trigger, not two');
});
test('only the owner closes early, only after the goal; the payout happens once',async t=>{
 const f=await fixture(t),p=await f.start(10_000);
 await assert.rejects(closeFund(f.env,guild,owner,p.id),/達成した/);
 for(const u of [a,b,c])await f.cheer(u,p.id,5_000);
 await assert.rejects(closeFund(f.env,guild,a,p.id),/自分の/);
 await closeFund(f.env,guild,owner,p.id);await closeFund(f.env,guild,owner,p.id);f.at(T0+8*DAY);await runFunds(f.env,guild);
 assert.equal(f.balance(owner),5_015_000);await assert.rejects(f.cheer(a,p.id,1_000),/終わって/);
});
test('own project, 借KP, too little KP, bad amounts and unknown rewards change nothing; a repeated press pledges once',async t=>{
 const f=await fixture(t),p=await f.start(),before=f.total();
 await assert.rejects(f.cheer(owner,p.id,1_000),/自分の募集/);
 for(const n of [999,1_000_001,1_500.5,-5_000,NaN])await assert.rejects(f.cheer(a,p.id,n));
 for(const [item,qty] of [['nothing',1],['horse-gold',0],['horse-gold',6],['horse-gold',1.5]] as const)await assert.rejects(f.pledge(a,p.id,item,qty));
 f.sql.prepare("INSERT INTO kp_debt_events VALUES('owe',?,?,1000,'borrow',?)").run(guild,b,T0);await assert.rejects(f.cheer(b,p.id,1_000),/借KP/);
 await assert.rejects(f.pledge(a,p.id,'horse-apex',5),/3個まで/);assert.equal(f.total(),before);
 const id=flake();await f.pledge(a,p.id,'relic-50',1,id);await f.pledge(a,p.id,'relic-50',1,id);assert.equal(f.total(),before-6_000);
 await assert.rejects(f.pledge(a,p.id,'relic-50',2,id),/同じ操作ID/);
});
test('an owner with 借KP repays it from the payout first',async t=>{
 const f=await fixture(t),p=await f.start(10_000,1);for(const u of [a,b,c])await f.cheer(u,p.id,10_000);
 f.give(owner,-f.balance(owner));f.sql.prepare("INSERT INTO kp_debt_events VALUES('owe',?,?,20000,'borrow',?)").run(guild,owner,Date.now());
 f.at(T0+DAY);await runFunds(f.env,guild);await settleDebts(f.env,guild,Date.now());
 assert.equal(await debtOf(f.env,guild,owner),0);assert.equal(f.balance(owner),10_000);
});
test('every single reward can be handed over, once, for no further KP',async t=>{
 for(const item of FUND_ITEMS.filter(i=>i.cat!=='set')){
  const f=await fixture(t);
  await f.funded(a,item.id);
  if(item.id.startsWith('dodge-'))await operateKp(f.env,mapping,b,'directive-'+flake(),'directive',{target:a,task:'unrated'});
  if(['lux-statue','lux-billboard'].includes(item.id)){await operateKp(f.env,mapping,a,'horse-buy-'+flake(),'horse-buy',{box:'normal',name:'アイバ'});f.sql.prepare('UPDATE kp_horses SET retired_at=?').run(T0);}
  const market=JSON.parse(String(f.sql.prepare('SELECT prices FROM stock_markets').get()!.prices)),stock=item.cat==='stock'?stockChoices(item.base,market)[0].id:'';
  const horse=String(f.sql.prepare('SELECT id FROM kp_horses').get()?.id??''),order=String(f.sql.prepare('SELECT id FROM kp_directives').get()?.id??'');
  const need=claimNeed(item.id),value=need==='news'?b+'|ついに覚醒か':need==='user'?b:need==='text'?'ケソ号':item.id==='lux-title'?'穴党':stock||(item.id.startsWith('dodge-')?order:horse);
  const before=f.balance(a),got=await f.claim(a,item.id,value);assert.ok(got.result.note,item.id);
  assert.ok(f.balance(a)>=before&&f.balance(a)-before<item.base,item.id);if(item.cat!=='stock')assert.equal(f.balance(a),before,item.id);
  assert.equal((await f.box(a)).length,0,item.id);
  const used=f.sql.prepare('SELECT id FROM kp_fund_claims').get()!.id;
  await assert.rejects(operateKp(f.env,mapping,a,'fund-again-'+flake(),'fund-claim',{claim:used,value}),/受け取り済み/);
  f.sql.close();(t.mock.timers as unknown as {reset():void}).reset();
 }
});
test('someone else\'s reward cannot be taken, and a refused hand-over keeps it in the box',async t=>{
 const f=await fixture(t);await f.funded(a,'horse-silver');const [mine]=await f.box(a);
 await assert.rejects(operateKp(f.env,mapping,b,'fund-claim-'+mine.id,'fund-claim',{claim:mine.id,value:'ドロボウ'}),/受け取り済み/);
 await assert.rejects(f.claim(a,'horse-silver','https://x'),/馬の名前/);
 for(let i=0;i<3;i++)await operateKp(f.env,mapping,a,'horse-buy-'+flake(),'horse-buy',{box:'normal',name:'ウマ'});
 await assert.rejects(f.claim(a,'horse-silver','ケソ号'),/3頭まで/);assert.equal((await f.box(a)).length,1);
 const id=String(f.sql.prepare('SELECT id FROM kp_horses LIMIT 1').get()!.id);await operateKp(f.env,mapping,a,'horse-sell-'+flake(),'horse-sell',{horseId:id});
 await f.claim(a,'horse-silver','ケソ号');assert.equal(f.sql.prepare("SELECT price FROM kp_horses WHERE name='ケソ号'").get()!.price,9_000,'resells by what was paid');
});
test('an unfinished order refunds only the part the owner did not get, so nobody gains together',async t=>{
 const f=await fixture(t);await f.funded(a,'order-unrated');await f.claim(a,'order-unrated',b);
 const d=f.sql.prepare('SELECT target,task,cost,status FROM kp_directives').get()!;assert.deepEqual({...d},{target:b,task:'unrated',cost:8_750,status:'active'});
});
test('avoidance tickets: one held, once a week from Saturday, 30 days, never a solo order',async t=>{
 const f=await fixture(t),p=await f.funded(a,'dodge-both');
 await assert.rejects(f.pledge(a,p.id,'dodge-unrated'),/1個まで/);
 const order=async(task:string)=>{await operateKp(f.env,mapping,b,'directive-'+flake(),'directive',{target:a,task});return String(f.sql.prepare("SELECT id FROM kp_directives WHERE status='active' ORDER BY rowid DESC").get()!.id);};
 const solo=await order('solo_competitive');await assert.rejects(f.claim(a,'dodge-both',solo),/使えない/);
 await f.claim(a,'dodge-both',await order('competitive'));assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM kp_directives WHERE status='exempted'").get()!.n,1);
 await f.pledge(a,p.id,'dodge-unrated');const next=await order('unrated');await assert.rejects(f.claim(a,'dodge-unrated',next),/週1回/);
 f.at(Date.parse('2027-01-02T00:00:00+09:00'));await f.claim(a,'dodge-unrated',next);
 await f.pledge(a,p.id,'dodge-unrated');f.at(Date.parse('2027-02-02T00:00:00+09:00'));assert.equal((await f.box(a)).length,0,'expired');
});
test('stock: one per project, nothing for the owner, and those shares wait 7 days while others sell',async t=>{
 const f=await fixture(t),p=await f.start(10_000);
 await f.pledge(a,p.id,'stock-20000');assert.equal((await readFund(f.env,guild,p.id))!.raised,0);await assert.rejects(f.pledge(a,p.id,'stock-5000'),/1つまで/);
 for(const u of [b,c])await f.cheer(u,p.id,10_000);
 const prices=JSON.parse(String(f.sql.prepare('SELECT prices FROM stock_markets').get()!.prices)),pick=stockChoices(20_000,prices)[0];
 await f.claim(a,'stock-20000',pick.id);const sell=(quantity:number)=>operateKp(f.env,mapping,a,'trade-sell-'+flake(),'trade',{symbol:pick.id,side:'sell',quantity,pricingVersion:1,limit:0});
 const hold=()=>Number(JSON.parse(String(f.sql.prepare('SELECT data FROM kp_state WHERE user=?').get(a)!.data)).holdings[pick.id]);
 assert.equal(hold(),pick.quantity);assert.equal(Number(f.sql.prepare('SELECT SUM(remaining) n FROM stock_lots WHERE user=? AND symbol=?').get(a,pick.id)!.n),pick.quantity);
 await assert.rejects(sell(1),/7日間は売れません/);assert.equal(hold(),pick.quantity);
 await operateKp(f.env,mapping,a,'trade-buy-'+flake(),'trade',{symbol:pick.id,side:'buy',quantity:2,pricingVersion:1,limit:1_000_000});await sell(2);await assert.rejects(sell(1),/売れません/);
 f.at(T0+7*DAY+1);await sell(1);assert.equal(hold(),pick.quantity-1);
});
test('一撃札 rewards ignore the shop\'s weekly and monthly limits but not how many can be held',async t=>{
 const f=await fixture(t),p=await f.funded(a,'ichigeki-goka');
 await assert.rejects(f.pledge(a,p.id,'ichigeki-goka'),/1個まで/);
 await f.claim(a,'ichigeki-goka');assert.equal((await ichigekiShop(f.env,guild,a))['ichigeki-goka'].held,'1枚');
 await f.pledge(a,p.id,'set-ichigeki');await assert.rejects(f.claim(a,'ichigeki-goka'),/いっぱい/);
 await f.claim(a,'ichigeki-book');assert.equal((await ichigekiShop(f.env,guild,a))['ichigeki-book'].blocked,null,'the shop can still sell this week\'s');
 f.at(Date.parse('2026-12-25T23:59:59+09:00'));await assert.rejects(f.pledge(b,p.id,'ichigeki-book'),/選べません/);
});
test('goods: a doll pays back one real loss, a cry follows wins, both only for matches that ended after they were used',async t=>{
 const f=await fixture(t);await f.funded(a,'goods-doll','goods-cry');let n=0;
 const play=(outcome:string,net:number,ended:number,extra:{relic?:number;owed?:number;pending?:boolean}={})=>{const id='m'+n++;f.at(ended+60_000);
  f.sql.prepare("INSERT INTO notifications(riot_id,match_id,message,ended_at,sent,mode,outcome) VALUES('P1#JP1',?,'x',?,1,'unrated',?)").run(id,ended,outcome);
  f.sql.prepare("INSERT INTO kp_events VALUES(?,?,?,'p-1',?,'unrated',?,?,'x',?)").run(id,guild,a,id,outcome,Math.max(0,net),ended+60_000);
  if(net<0)f.sql.prepare("INSERT INTO kp_ledger VALUES(?,?,?,?,'match',?)").run('penalty:'+id,guild,a,net,ended+60_000);
  if(extra.relic)f.sql.prepare("INSERT INTO kp_ledger VALUES(?,?,?,?,'relic',?)").run('relic:'+id,guild,a,extra.relic,ended+60_000);
  if(extra.owed)f.sql.prepare("INSERT INTO kp_debt_events VALUES(?,?,?,?,'borrow',?)").run('borrow:penalty:'+id,guild,a,extra.owed,ended+60_000);
  if(extra.pending)f.sql.prepare("INSERT INTO kp_inbox VALUES(?,'{}',?)").run(id,ended);};
 const run=()=>runFundGoods(f.env,guild),dolls=()=>f.sql.prepare("SELECT delta FROM kp_ledger WHERE kind='crowdfund-doll'").all().map(r=>Number(r.delta)),cries=()=>f.posts().filter(x=>x.id==='fund-cry');
 await f.claim(a,'goods-doll');await assert.rejects(f.claim(a,'goods-cry','https://x.example'),/URL/);await assert.rejects(f.claim(a,'goods-cry','あ'.repeat(31)),/30文字/);
 await f.claim(a,'goods-cry','また勝ってしまった。敗北を知りたい');
 const p=await startFund(f.env,guild,b,flake(),{title:'二つ目',goal:10_000,days:7});await assert.rejects(f.pledge(a,p.id,'goods-doll'),/1個まで/);await assert.rejects(f.pledge(a,p.id,'goods-cry'),/1個まで/);
 const min=60_000;
 play('loss',-9_000,T0-min);play('win',900,T0-min/2);play('loss',-900,T0+min);await run();assert.deepEqual(dolls(),[],'ended before use, or too small');assert.equal(cries().length,0);
 play('win',500,T0+5*min);play('loss',-5_000,T0+10*min,{relic:-2_000,owed:1_500,pending:true});await run();assert.deepEqual(dolls(),[],'waits until the match is fully booked');assert.equal(cries().length,1);assert.match(cries()[0].text,/敗北を知りたい/);
 f.sql.exec('DELETE FROM kp_inbox');await run();await run();assert.deepEqual(dolls(),[8_500],'penalty, relic recoil and the borrowed part, once');assert.match(f.posts().find(x=>x.id==='fund-doll')!.text,/砕け散った/);
 play('loss',-9_000,T0+20*min);await run();assert.equal(dolls().length,1,'broken');
 for(let i=0;i<4;i++)play('win',500,T0+(30+i)*min);await run();assert.equal(cries().length,3,'three a day');
 play('win',500,T0+DAY);await run();assert.equal(cries().length,4);play('win',500,T0+7*DAY+min);await run();assert.equal(cries().length,4,'after seven days');
 await settleDebts(f.env,guild,Date.now());await settleDebts(f.env,guild,Date.now());
 await f.pledge(a,(await startFund(f.env,guild,c,flake(),{title:'三つ目',goal:10_000,days:7})).id,'goods-doll');
});
test('goods: the golden doll covers one loss a day for a week, comes before the ordinary one, and never doubles it',async t=>{
 const f=await fixture(t);await f.funded(a,'goods-doll','goods-gold');await f.claim(a,'goods-doll');await f.claim(a,'goods-gold');let n=0;
 const lose=async(ended:number,amount=5_000)=>{const id='g'+n++;f.at(ended+60_000);f.sql.prepare("INSERT INTO notifications(riot_id,match_id,message,ended_at,sent,mode,outcome) VALUES('P1#JP1',?,'x',?,1,'unrated','loss')").run(id,ended);f.sql.prepare("INSERT INTO kp_events VALUES(?,?,?,'p-1',?,'unrated','loss',0,'x',?)").run(id,guild,a,id,ended+1);f.sql.prepare("INSERT INTO kp_ledger VALUES(?,?,?,?,'match',?)").run('penalty:'+id,guild,a,-amount,ended+1);await runFundGoods(f.env,guild);await runFundGoods(f.env,guild);
  return {covers:Number(f.sql.prepare('SELECT COUNT(*) n FROM kp_fund_covers').get()!.n),doll:f.sql.prepare("SELECT spent_at FROM kp_fund_effects WHERE kind='doll'").get()!.spent_at!==null};};
 assert.deepEqual(await lose(T0+60_000),{covers:1,doll:false},'gold first');
 assert.deepEqual(await lose(T0+120_000),{covers:2,doll:true},'the second loss of the day breaks the ordinary doll');
 assert.equal((await lose(T0+180_000)).covers,2);assert.equal((await lose(T0+DAY)).covers,3);assert.equal((await lose(T0+7*DAY+60_000)).covers,3,'the week is over');
 assert.equal(Number(f.sql.prepare("SELECT SUM(delta) n FROM kp_ledger WHERE kind='crowdfund-doll'").get()!.n),15_000);
});
test('goods: a sponsor gets one named race a day, seven in all',async t=>{
 const f=await fixture(t);await f.funded(a,'goods-sponsor');await assert.rejects(f.claim(a,'goods-sponsor','https://x'),/レース名/);await f.claim(a,'goods-sponsor','ケソ杯');
 const races=()=>f.sql.prepare("SELECT race FROM kp_crowns WHERE name='ケソ杯'").all().length;
 await runFundGoods(f.env,guild);await runFundGoods(f.env,guild);assert.equal(races(),1);
 f.at(T0+DAY);await runFundGoods(f.env,guild);assert.equal(races(),1,'waits for the evening');
 for(let d=1;d<10;d++){f.at(T0+d*DAY+7*3_600_000);await runFundGoods(f.env,guild);await runFundGoods(f.env,guild);assert.equal(races(),Math.min(7,d+1));}
});
test('goods: one mayor at a time with a title and one word a day; the permanent cry can change and silences the weekly one',async t=>{
 const f=await fixture(t),p=await f.funded(a,'goods-mayor','goods-cry','goods-cryx');await f.pledge(b,p.id,'goods-mayor');
 await f.claim(a,'goods-mayor');await assert.rejects(f.claim(b,'goods-mayor'),/が市長です/);assert.equal((await f.box(b)).length,1);
 assert.equal((await titlesOf(f.env,guild)).get(a),'ケソタウン市長・ゲーミングチェアの支援者');
 const typed=(text:string)=>({components:[{components:[{value:text}]}]});
 assert.equal((fundModal({id:flake(),type:3,data:{custom_id:'kf:word'}}) as any).type,9);
 assert.match((await f.ui(a,'kf:wordok',typed('負けた人には市民税'),5)).content,/まもなく/);assert.match((await f.ui(a,'kf:wordok',typed('もう一回'),5)).content,/1日1回/);assert.match((await f.ui(b,'kf:wordok',typed('乗っ取り'),5)).content,/市長だけ/);
 f.at(T0+DAY);await mayorWord(f.env,guild,a,'二日目');assert.equal(f.posts().filter(x=>x.id==='fund-word').length,2);assert.equal(f.posts().filter(x=>x.id==='fund-mayor').length,1);
 await f.claim(a,'goods-cry','週のセリフ');await f.claim(a,'goods-cryx','永久のセリフ');
 assert.match((await f.ui(a,'kf:recryok',typed('新しいセリフ'),5)).content,/新しいセリフ/);assert.match((await f.ui(b,'kf:recryok',typed('x'),5)).content,/持っていません/);
 f.sql.prepare("INSERT INTO notifications(riot_id,match_id,message,ended_at,sent,mode,outcome) VALUES('P1#JP1','w','x',?,1,'unrated','win')").run(T0+DAY+1);f.sql.prepare("INSERT INTO kp_events VALUES('w',?,?,'p-1','w','unrated','win',500,'x',?)").run(guild,a,T0+DAY+2);
 await runFundGoods(f.env,guild);assert.deepEqual(f.posts().filter(x=>x.id==='fund-cry').map(x=>x.text),[`📣 <@${a}>「**新しいセリフ**」`]);
 f.at(T0+7*DAY+1);assert.doesNotMatch((await titlesOf(f.env,guild)).get(a)!,/市長/);await f.claim(b,'goods-mayor');assert.match((await titlesOf(f.env,guild)).get(b)!,/市長/);
});
test('goods: a doll covers at most 20,000 KP',async t=>{
 const f=await fixture(t);await f.funded(a,'goods-doll');await f.claim(a,'goods-doll');
 f.sql.prepare("INSERT INTO notifications(riot_id,match_id,message,ended_at,sent,mode,outcome) VALUES('P1#JP1','m','x',?,1,'unrated','loss')").run(T0+1);
 f.sql.prepare("INSERT INTO kp_events VALUES('m',?,?,'p-1','m','unrated','loss',0,'x',?)").run(guild,a,T0+2);f.sql.prepare("INSERT INTO kp_ledger VALUES('penalty:m',?,?,-50000,'match',?)").run(guild,a,T0+2);
 const had=f.balance(a);await runFundGoods(f.env,guild);assert.equal(f.balance(a),had+20_000);
});
test('goods: the extra asks for a member, then a headline, and respects 控えめ except for oneself',async t=>{
 const f=await fixture(t);await f.funded(a,'goods-news');const [mine]=await f.box(a);
 assert.equal(((await f.ui(a,'kf:claim',{values:[mine.id+'|goods-news']})).components[0] as any).components[0].custom_id,'kf:press:'+mine.id);
 const modal=(to:string)=>fundModal({id:flake(),type:3,data:{custom_id:'kf:press:'+mine.id,values:[to]}}) as any,send=(to:string,text:string)=>f.ui(a,modal(to).data.custom_id,{components:[{components:[{value:text}]}]},5);
 assert.match(modal(b).data.custom_id,FUND_COMPONENT);
 for(const u of [a,b])f.sql.prepare("UPDATE kp_state SET data=json_set(data,'$.roastLevel','mild'),version=version+1 WHERE user=?").run(u);
 assert.match((await send(b,'ついに覚醒か')).content,/控えめ/);assert.match((await send('999999999999999999','だれ')).content,/口座のある/);assert.match((await send(a,'@everyone')).content,/記号/);assert.equal((await f.box(a)).length,1);
 assert.match((await send(a,'ついに覚醒か')).content,/号外を刷った/);const post=f.posts().find(x=>x.id==='fund-news')!;assert.ok(post.text.includes(`**<@${a}>、ついに覚醒か**`));assert.equal(newsPost(a,{to:b,text:'x'},'id'),newsPost(a,{to:b,text:'x'},'id'));
});
test('Discord: from the list to the box, every step has a valid card, and money only moves on the final button',async t=>{
 const f=await fixture(t),menus=(card:{components:unknown[]})=>JSON.parse(JSON.stringify(card.components)).flatMap((r:any)=>r.components);
 const check=(card:{content:string;components:unknown[]})=>{assert.ok(card.content.length<=2000,'length');assert.ok(card.components.length<=5);const all=menus(card);for(const x of all){if(x.custom_id!=='it:open')assert.match(x.custom_id,FUND_COMPONENT);assert.ok(x.custom_id.length<=100);if(x.label)assert.ok(x.label.length<=80);for(const o of x.options??[]){assert.ok(o.label.length<=100&&o.value.length<=100&&(o.description??'').length<=100);}}assert.equal(new Set(all.map((x:any)=>x.custom_id)).size,all.length);return all;};
 check(await f.command(a,'list'));
 const begun=await f.command(owner,'start',[{name:'title',value:'新しいマイク'},{name:'goal',value:10_000}]);check(begun);assert.match(begun.content,/募集を始めた/);
 const id=String(f.sql.prepare('SELECT id FROM kp_fund_projects').get()!.id);
 assert.match((await f.command(owner,'start',[{name:'title',value:'二つ目'},{name:'goal',value:10_000}])).content,/月1回/);
 const list=check(await f.command(a,'list'));assert.equal(list[0].options[0].value,id);check(await f.ui(a,'kf:open',{values:[id]}));
 for(const cat of FUND_CATEGORIES)check(await f.ui(a,'kf:cat:'+id,{values:[cat.id]}));
 for(const item of FUND_ITEMS){const card=await f.ui(rich,'kf:item:'+id,{values:[item.id]});check(card);if(!item.limited)assert.ok(card.content.includes(`普段 ${item.base.toLocaleString('ja-JP')} → **${fundPrice(item).toLocaleString('ja-JP')} KP（${item.off}%OFF）**`),item.id);}
 assert.equal(f.total(),25_000_000);
 const buy=check(await f.ui(a,'kf:item:'+id,{values:['horse-gold']}))[0];assert.equal(buy.label,'1個　36,000 KP');
 await f.ui(a,buy.custom_id);await f.ui(a,buy.custom_id);assert.equal(f.balance(a),4_964_000);
 const modal=fundModal({id:flake(),type:3,data:{custom_id:'kf:cheer:'+id}}) as any;assert.equal(modal.type,9);
 const typed=(text:string)=>({components:[{components:[{value:text}]}]});
 for(const [u,text] of [[b,'５，０００'],[c,'5000 KP']] as const)assert.match((await f.ui(u,modal.data.custom_id,typed(text),5)).content,/応援した/);
 assert.match((await f.ui(b,modal.data.custom_id,typed('たくさん'),5)).content,/⚠️/);
 const box=check(await f.command(a,'box'))[0];const name=fundModal({id:flake(),type:3,data:{custom_id:'kf:claim',values:[box.options[0].value]}}) as any;
 assert.match((await f.ui(a,name.data.custom_id,typed('ケソノホマレ'),5)).content,/ケソノホマレ.*仲間/);
 const mine=check(await f.ui(owner,'kf:open:'+id));assert.equal(mine[0].label,'ここで締め切る');check(await f.ui(owner,'kf:end:'+id));check(await f.ui(owner,'kf:endok:'+id));assert.equal(f.balance(owner),5_028_000);
});
test('Discord: each kind of reward asks for what it needs',async t=>{
 const f=await fixture(t);await f.funded(a,'order-unrated','lux-title','stock-20000','dodge-unrated','lux-statue');
 const value=async(key:string)=>(await f.box(a)).find(x=>x.key===key)!.id+'|'+key,open=async(key:string)=>f.ui(a,'kf:claim',{values:[await value(key)]});
 assert.equal(((await open('order-unrated')).components[0] as any).components[0].type,5);
 assert.equal(((await open('lux-title')).components[0] as any).components[0].options.length,10);
 assert.ok(((await open('stock-20000')).components[0] as any).components[0].options.length>0);
 assert.match((await open('dodge-unrated')).content,/指名は来てへん/);assert.match((await open('lux-statue')).content,/引退した馬がまだ/);
 assert.match((await f.ui(a,'kf:give:'+(await value('order-unrated')).split('|')[0],{values:[b]})).content,/指名した/);
});
test('signed requests: the command is private, menus update in place, text boxes open at once, and public copies are refused',async t=>{
 const f=await fixture(t),pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']) as CryptoKeyPair,publicKey=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex');
 const jobs:Promise<unknown>[]=[],sent:any[]=[];t.mock.method(globalThis,'fetch',async(_:unknown,init:RequestInit)=>{sent.push(JSON.parse(String(init.body)));return Response.json({});});
 const send=async(payload:object)=>{const body=JSON.stringify({application_id:app,guild_id:guild,id:flake(),token:'fixture',member:{user:{id:a},permissions:'0'},...payload}),stamp=String(Math.floor(Date.now()/1000)),signature=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(stamp+body))).toString('hex');
  const r=await discordInteractions(new Request('https://worker/interactions',{method:'POST',body,headers:{'X-Signature-Ed25519':signature,'X-Signature-Timestamp':stamp}}),f.env as unknown as Env,{waitUntil:(p:Promise<unknown>)=>jobs.push(p)} as unknown as ExecutionContext,{applicationId:app,publicKey,guildId:guild});await Promise.all(jobs);return r.json() as Promise<any>;};
 const p=await f.start();
 assert.deepEqual(await send({type:2,data:{name:'kurafan',options:[{name:'list',type:1}]}}),{type:5,data:{flags:64}});assert.match(sent.at(-1).content,/ゲーミングチェア/);
 assert.deepEqual(await send({type:3,message:{flags:64},data:{custom_id:'kf:open:'+p.id}}),{type:6});assert.match(sent.at(-1).content,/発起人/);
 assert.equal((await send({type:3,message:{flags:64},data:{custom_id:'kf:cheer:'+p.id}})).type,9);
 assert.match((await send({type:3,message:{flags:0},data:{custom_id:'kf:open:'+p.id}})).data.content,/自分の/);
 assert.deepEqual(await send({type:2,data:{name:'item'}}),{type:5,data:{flags:64}});assert.match(sent.at(-1).content,/持ち物[\s\S]*お試し札　残り2枚/);
 assert.deepEqual(await send({type:3,message:{flags:64},data:{custom_id:'it:ichigeki'}}),{type:6});assert.match(sent.at(-1).content,/🎴 \*\*一撃札/);
 assert.match((await send({type:3,message:{flags:0},data:{custom_id:'it:open'}})).data.content,/自分の \/item/);
});
test('/item lists what is running, waiting and held; using something asks first and spends it once',async t=>{
 const f=await fixture(t);
 let card=await itemCard(f.env,guild,b);assert.match(card.content,/一撃札\*\*\n🎴 お試し札　残り2枚/);assert.doesNotMatch(card.content,/使用中|受け取る・使う|空っぽ/);
 await f.funded(a,'goods-doll','shard-200','horse-gold');
 card=await itemCard(f.env,guild,a);
 for(const text of ['📦 受け取る・使う','🪆 身代わり人形 ×1','ゴールド'])assert.ok(card.content.includes(text),text);
 const menu=(card.components[0] as any).components[0],doll=menu.options.find((o:any)=>o.value.endsWith('|goods-doll'));assert.equal(menu.custom_id,'kf:claim');
 const ask=await f.ui(a,'kf:claim',{values:[doll.value]}),press=(ask.components[0] as any).components[0];
 assert.match(ask.content,/取り消しはできへん/);assert.ok((await f.box(a)).some(x=>x.key==='goods-doll'),'nothing is used by looking');
 assert.match((await f.ui(a,press.custom_id)).content,/✅/);await f.ui(a,press.custom_id);assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM kp_fund_effects WHERE kind='doll'").get()!.n,1,'pressing twice uses one');
 const x=await itemsOf(f.env,guild,a);assert.deepEqual(x.running.map(r=>r.name),['身代わり人形']);assert.ok(!x.box.some(i=>i.name==='身代わり人形'));
 const shards=x.box.find(i=>i.id.includes('|shard-'))!;await f.ui(a,'kf:give:'+shards.id.split('|')[0]);
 assert.equal((await itemsOf(f.env,guild,a)).relic.find(i=>i.id==='shards')!.count,200);
 card=await itemCard(f.env,guild,a);assert.match(card.content,/⏳ 使用中\*\*\n🪆 身代わり人形/);assert.match(card.content,/💠 遺物の欠片 ×200/);
 assert.ok(card.content.length<=2000);for(const r of card.components as any[])assert.ok(r.components.length<=5);
 assert.match((await f.ui(a,'kf:claim',{values:['bad']})).content,/⚠️/);
 t.mock.timers.setTime(Date.now()+30*DAY);assert.deepEqual((await itemsOf(f.env,guild,a)).running.filter(r=>r.until),[],'expired effects are gone');
});
test('the Activity: the page and the board show the same project, and a pledge from there is claimed in Discord',async t=>{
 const f=await fixture(t),names=new Map([[owner,'発起人'],[a,'甲']]),uuid=(n:number)=>`${String(n).padStart(8,"0")}-0000-4000-8000-0123456789ab`;
 const p=await f.start(10_000),before=await fundPage(f.env,guild,names,a);
 assert.deepEqual([before.canStart,(await fundPage(f.env,guild,names,owner)).canStart],[true,false]);assert.equal(before.projects[0].supporters.length,0);
 assert.ok(before.items.every(i=>i.price<=i.base&&i.counts.includes(1)));assert.ok(!JSON.stringify(before).includes(owner),'no member ids leave the server');
 await f.pledge(a,p.id,'horse-normal',1,uuid(1));await f.cheer(b,p.id,10_000);await f.cheer(c,p.id,1_000);
 const page=await fundPage(f.env,guild,names,a);assert.equal(page.projects[0].funded,true);assert.deepEqual(new Set(page.projects[0].supporters),new Set(['甲','メンバー '+b.slice(-4),'メンバー '+c.slice(-4)]));
 const [claim]=await f.box(a);assert.ok(FUND_COMPONENT.test('kf:give:'+claim.id),'the id fits a Discord button: '+claim.id);
 await f.claim(a,'horse-normal','ケソノホマレ');assert.equal((await f.box(a)).length,0);
 const board=await fundBoard(f.env,guild,names,owner);assert.deepEqual([board[0].mine,board[0].raised,board[0].owner],[true,page.projects[0].raised,'発起人']);
});
test('over HTTP: starting, the page, the home\'s board and a pledge, only with a session',async t=>{
 const f=await fixture(t),session=new Map([[owner,await createKpSession(f.env,guild,owner)],[a,await createKpSession(f.env,guild,a)]]);
 const call=async(user:string,path:string,body?:object)=>{const r=await kpApi(new Request('https://worker.example/api/kp/'+path,{method:body?'POST':'GET',headers:{Origin:'https://altepop.github.io',Authorization:'Bearer '+(session.get(user)??'x'),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),f.env,mapping);return {status:r!.status,json:await r!.json() as any};};
 const id=(n:number)=>`${String(n).padStart(8,"0")}-0000-4000-8000-0123456789ab`;
 assert.equal((await call('nobody','funds')).status,401);
 assert.equal((await call(owner,'funds',{id:'x',title:'椅子',goal:10_000,days:7})).status,400);
 assert.match((await call(owner,'funds',{id:id(1),title:'@everyone',goal:10_000,days:7})).json.error,/タイトル/);
 const started=await call(owner,'funds',{id:id(1),title:'椅子',goal:10_000,days:7});assert.equal(started.status,200);assert.deepEqual([started.json.canStart,started.json.projects[0].mine],[false,true]);
 assert.equal((await call(owner,'funds',{id:id(1),title:'椅子',goal:10_000,days:7})).json.projects.length,1,'a repeated request starts one');
 assert.match((await call(owner,'funds',{id:id(2),title:'机',goal:10_000,days:7})).json.error,/月1回/);
 const project=started.json.projects[0].id;assert.ok(FUND_COMPONENT.test(`kf:buy:${project}:horse-platinum:5:${flake()}`));
 assert.equal((await call(a,'feed')).json.funds[0].title,'椅子');
 const paid=await call(a,'operation',{id:'fund-pledge-'+id(3),action:'fund-pledge',args:{project,item:'horse-normal',qty:1}});assert.equal(paid.status,200);
 assert.equal(f.balance(a),5_000_000-1_800);assert.equal((await call(a,'funds')).json.projects[0].backers,1);
 assert.match((await call(owner,'operation',{id:'fund-pledge-'+id(4),action:'fund-pledge',args:{project,item:'cheer',amount:1_000}})).json.error,/自分の募集/);
});

test('weekend draw covers all 100 goals with the intended weights',()=>{
 const goals=Array.from({length:1000},(_,i)=>weekendGoal(i));
 for(let n=1;n<=100;n++)assert.equal(goals.filter(g=>g===n*10_000).length,n<=10?50:n<=30?15:n<=60?5:n<=70?2:1);
 assert.ok(goals.every(g=>g>=10_000&&g<=1_000_000),'every ticket, the last ones too');
});

test('weekly official project opens once, pays no member and refunds a failed week',async t=>{
 const f=await fixture(t),start=Date.parse('2027-01-01T18:00:00+09:00');
 const tick=async(now:number)=>{f.at(now);await openWeekendFund(f.env,guild);await runFunds(f.env,guild);};
 const projects=()=>f.sql.prepare('SELECT id,status,goal FROM kp_fund_projects ORDER BY created_at').all();
 await tick(start-1);assert.equal(projects().length,0);
 await tick(start);const goal=Number(projects()[0].goal);
 await tick(start+DAY);assert.equal(projects()[0].goal,goal);assert.equal(projects().length,1);
 const before=f.balance(a);
 await f.cheer(a,String(projects()[0].id),goal);
 await tick(start+3*DAY);assert.equal(projects()[0].status,'done');
 assert.equal(f.sql.prepare("SELECT * FROM kp_ledger WHERE id LIKE 'fund-payout:%'").all().length,0);
 assert.ok(f.posts().every(p=>!p.text.includes('@everyone')&&!p.text.includes('<@system')));
 await tick(start+8*DAY);assert.equal(projects().length,2);
 await f.cheer(a,String(projects()[1].id),1000);
 await tick(start+10*DAY);assert.equal(projects()[1].status,'failed');
 assert.equal(f.balance(a),before-goal);
});
