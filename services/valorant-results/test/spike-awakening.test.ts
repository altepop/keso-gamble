import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync,readFileSync} from 'node:fs';
import {URL as NodeURL} from 'node:url';
import {initialSpikeProfile,quoteSpike,spikeProgress,SPIKE_ROSTER} from '../src/spikerush-growth.ts';
import type {SpikeProfile,SpikeMatch} from '../src/spikerush-growth.ts';
import {blankTrials,safeTrials,isOverdrive,nextSpikeTrials,purchaseSpikeHint,spikeStatus,ensureSpikeAwakening,hydrateSpikeControllerHistory, SPIKE_HINT_COST} from '../src/spike-awakening.ts';
import {initializeKp,syncKpAccounts,collectKpMatch,kpEventId} from '../src/kp.ts';
import type {KpEnv,KpMapping} from '../src/kp.ts';
import {ledgerHistory} from '../src/kp-history.ts';
import type {Match} from '../src/results.ts';
const guild='100000000000000100',one='100000000000000101';
const mapping:KpMapping={guildId:guild,accounts:[{riotId:'One#JP1',discordUserId:one}]};
const duelist=SPIKE_ROSTER.agents.find(a=>a.role==='Duelist')!,initiator=SPIKE_ROSTER.agents.find(a=>a.role==='Initiator')!,controller=SPIKE_ROSTER.agents.find(a=>a.role==='Controller')!,sentinel=SPIKE_ROSTER.agents.find(a=>a.role==='Sentinel')!;
const START=Date.parse('2026-10-29T03:00:00Z');
const m=(agent=duelist.id,extra:Partial<SpikeMatch>={}):SpikeMatch=>({agent,kills:6,assists:2,deaths:6,win:true,startedAt:START,endedAt:START+8*60000,...extra});
const complete=():SpikeProfile=>({...initialSpikeProfile(),games:60,
 counts:Object.fromEntries(SPIKE_ROSTER.agents.map(a=>[a.id,2])),
 unlocked:['Duelist','Initiator','Controller','Sentinel'],
 trials:{duelist:true,initiator:true,controllerWins:SPIKE_ROSTER.agents.filter(a=>a.role==='Controller').map(a=>a.id),controllerWinCounts:Object.fromEntries(SPIKE_ROSTER.agents.filter(a=>a.role==='Controller').map(a=>[a.id,3])),controllerKdAgents:SPIKE_ROSTER.agents.filter(a=>a.role==='Controller').map(a=>a.id),sentinel:true}});
const raw=(id:string,extra:Partial<SpikeMatch>={}):Match=>{
 const v=m(duelist.id,extra);
 return {metadata:{match_id:id,is_completed:true,queue:{id:'spikerush'},started_at:new Date(v.startedAt).toISOString(),game_length_in_ms:v.endedAt-v.startedAt},
  players:Array.from({length:10},(_,i)=>({puuid:i===0?'p-one':'p-'+i,team_id:i<5?'red':'blue',agent:i===0?{id:v.agent,name:'Jett'}:{name:'Jett'},
   stats:{kills:i===0?v.kills:4,assists:i===0?v.assists:2,deaths:i===0?v.deaths:5}})),
  teams:[{team_id:'red',won:v.win,rounds:{won:v.win?4:2}},{team_id:'blue',won:!v.win,rounds:{won:v.win?2:4}}]} as Match;
};
async function fixture(){
 const sql=new DatabaseSync(':memory:');
 for(const file of readdirSync(new NodeURL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())
  sql.exec(readFileSync(new NodeURL('../migrations/'+file,import.meta.url),'utf8'));
 class Query{
  text:string;values:unknown[];
  constructor(text:string,values:unknown[]=[]){this.text=text;this.values=values;}
  bind(...v:unknown[]){return new Query(this.text,v);}
  first(){return sql.prepare(this.text).get(...this.values as never[])??null;}
  all(){return {results:sql.prepare(this.text).all(...this.values as never[])};}
  run(){return {meta:{changes:Number(sql.prepare(this.text).run(...this.values as never[]).changes)}};}
 }
 const env:KpEnv={DB:{prepare:(x:string)=>new Query(x),batch:(xs:Query[])=>{
  sql.exec('BEGIN');try{const result=xs.map(x=>x.run());sql.exec('COMMIT');return result;}catch(e){sql.exec('ROLLBACK');throw e;}
 }} as unknown as D1Database};
 sql.prepare('INSERT INTO tracked_players VALUES(?,?,?,?)').run('One#JP1','p-one','ap',0);
 await initializeKp(env,mapping);await syncKpAccounts(env,mapping);
 sql.exec("UPDATE kp_settings SET value='0' WHERE key IN ('starts_at','spikerush_growth_started_at');UPDATE kp_accounts SET linked_at=0");
 const seed=(p:SpikeProfile)=>sql.prepare('INSERT INTO spike_profiles(guild,puuid,user,data) VALUES(?,?,?,?) ON CONFLICT(guild,puuid) DO UPDATE SET data=excluded.data').run(guild,'p-one',one,JSON.stringify(p));
 const credit=(amount:number)=>sql.prepare('INSERT INTO kp_ledger(id,guild,user,delta,kind,at) VALUES(?,?,?,?,?,?)').run('seed:'+amount+':'+Math.random(),guild,one,amount,'test',START);
 const balance=()=>Number(sql.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').get(guild,one)!.balance);
 return {sql,env,seed,credit,balance,close:()=>sql.close()};
}
test('each of four trials has a unique verifiable achievement and old profiles remain safe',()=>{
 let p=complete();p.trials=blankTrials();
 assert.equal(spikeProgress(p).filter(x=>x.awakened).length,0);
 p.trials=nextSpikeTrials(p,m(duelist.id,{kills:12}));assert.equal(p.trials.duelist,false,'12 kills no longer suffice');
 p.trials=nextSpikeTrials(p,m(duelist.id,{kills:14}));assert.equal(p.trials.duelist,false,'14 kills do not suffice');
 p.trials=nextSpikeTrials(p,m(duelist.id,{kills:15,win:false}));assert.equal(p.trials.duelist,true,'15 kills qualify even in a loss');
 p.trials=nextSpikeTrials(p,m(duelist.id,{kills:1,assists:2}));assert.equal(p.trials.duelist,true,'previously completed trials remain complete');
 p.trials=nextSpikeTrials(p,m(initiator.id,{assists:7}));assert.equal(p.trials.initiator,true);
 p.trials=nextSpikeTrials(p,m(sentinel.id,{kills:5,deaths:0}));assert.equal(p.trials.sentinel,true);
 const controllers=SPIKE_ROSTER.agents.filter(a=>a.role==='Controller');
 for(const agent of controllers)p.trials=nextSpikeTrials(p,m(agent.id,{win:false,kills:4,assists:0,deaths:2}));
 assert.equal(p.trials.controllerKdAgents?.length,7,'historical independent K/D records are retained');
 assert.equal(p.trials.controllerStreak?.length,0,'seven K/D matches without wins do not count');
 for(const agent of controllers.slice(0,3))p.trials=nextSpikeTrials(p,m(agent.id,{win:true,kills:4,assists:0,deaths:2}));
 assert.equal(p.trials.controllerStreak?.length,3);
 assert.equal(isOverdrive(p),false);
 p.trials=nextSpikeTrials(p,m(controllers[3].id,{win:true,kills:2,assists:1,deaths:2}));
 assert.equal(p.trials.controllerStreak?.length,0,'a low KDA win resets the chain (3/2 = 1.5)');
 p.trials=nextSpikeTrials(p,m(controllers[0].id,{win:true,kills:2,assists:0,deaths:0}));
 assert.equal(p.trials.controllerStreak?.length,1,'positive kills at 0 deaths qualify');
 p.trials=nextSpikeTrials(p,m(controllers[1].id,{win:true,kills:4,assists:0,deaths:2}));
 assert.equal(p.trials.controllerStreak?.length,2);
 p.trials=nextSpikeTrials(p,m(controllers[1].id,{win:true,kills:6,assists:0,deaths:3}));
 assert.deepEqual(p.trials.controllerStreak,[controllers[1].id],'a repeated controller starts a new run at 1/7');
 p.trials=nextSpikeTrials(p,m(duelist.id,{win:true,kills:15,deaths:2}));
 assert.equal(p.trials.controllerStreak?.length,0,'other roles interrupt the seven Spike match sequence');
 for(const agent of controllers.slice(0,6))p.trials=nextSpikeTrials(p,m(agent.id,{win:true,kills:6,assists:0,deaths:3}));
 assert.equal(p.trials.controllerStreak?.length,6);
 assert.equal(isOverdrive(p),false,'must win all seven matches consecutively with unique agents');
 p.trials=nextSpikeTrials(p,m(controllers[6].id,{win:true,kills:1,assists:0,deaths:0}));
 assert.equal(isOverdrive(p),true,'seven different Controller wins all K/D >=2 trigger OVERDRIVE');
 const locked=p.trials.controllerStreak?.slice();
 p.trials=nextSpikeTrials(p,m(controllers[0].id,{win:false,kills:0,deaths:4}));
 assert.deepEqual(p.trials.controllerStreak,locked,'achieved awakening is permanent');
 assert.equal(isOverdrive(p),true);
 const assisted=nextSpikeTrials({...p,trials:blankTrials()},m(controllers[0].id,{kills:0,deaths:0,assists:2}));
 assert.deepEqual(assisted.controllerStreak,[controllers[0].id],'KDA: 0 kills, 2 assists and 0 deaths qualify');
 const kda=nextSpikeTrials({...p,trials:blankTrials()},m(controllers[0].id,{kills:2,assists:4,deaths:3}));
 assert.deepEqual(kda.controllerStreak,[controllers[0].id],'KDA: (2+4)/3 = 2.0 qualifies though K/D is 0.67');
 const short=nextSpikeTrials({...p,trials:blankTrials()},m(controllers[0].id,{kills:2,assists:3,deaths:3}));
 assert.deepEqual(short.controllerStreak,[],'KDA: (2+3)/3 = 1.67 does not');
 const old=complete();delete old.trials;assert.equal(isOverdrive(old),false,'old stored data does not silently gain new trials');
});
test('old completed Controller awakening survives migration, while unfinished v1 progress needs a fresh seven-win streak',()=>{
 const a=SPIKE_ROSTER.agents.filter(v=>v.role==='Controller');
 const completed=complete();
 assert.equal(isOverdrive(completed),true,'historical seven-agent K/D trial remains valid');
 const migrated=nextSpikeTrials(completed,m(duelist.id));
 assert.equal(migrated.controllerTrialVersion,3);
 assert.equal(migrated.controllerGrandfathered,true);
 assert.equal(isOverdrive({...completed,trials:migrated}),true,'unrelated matches cannot revoke OVERDRIVE');
 const incomplete=complete();
 incomplete.trials={...incomplete.trials!,controllerKdAgents:a.slice(0,6).map(v=>v.id)};
 assert.equal(isOverdrive(incomplete),false);
 const updated=nextSpikeTrials(incomplete,m(duelist.id));
 assert.equal(updated.controllerTrialVersion,3);
 assert.equal(updated.controllerGrandfathered,false);
 const oneMore=nextSpikeTrials({...incomplete,trials:updated},m(a[6].id,{win:false,kills:2,deaths:0}));
 assert.equal(oneMore.controllerKdAgents?.length,7);
 assert.equal(oneMore.controllerGrandfathered,false);
 assert.equal(isOverdrive({...incomplete,trials:oneMore}),false,'v3 cannot grandfather newly completed old K/D conditions');
});
test('fully awakened controller dominates rewards and never fatigues or repeats',()=>{
 const p=complete();
 const win=quoteSpike(p,m(),1),loss=quoteSpike(p,m(duelist.id,{win:false}),1);
 assert.equal(win.amount,925);assert.equal(loss.amount,895);
 assert.ok(Math.abs((win.amount+loss.amount)/2-910)<=1);
 for(const game of [1,10,11,16,100]){
  const repeated={...p,recent:Array(4).fill(duelist.id)};
  assert.equal(quoteSpike(repeated,m(),game).amount,win.amount);
  assert.equal(quoteSpike(repeated,m(duelist.id,{win:false}),game).amount,loss.amount);
 }
 assert.equal(quoteSpike(p,m(duelist.id,{kills:1000,assists:1000,deaths:0}),1).amount,1125);
 const almost={...p,trials:{...p.trials!,duelist:false}};
 assert.equal(spikeProgress(almost).filter(r=>r.awakened).length,3);
 assert.ok(quoteSpike(almost,m(),1).amount>600&&quoteSpike(almost,m(),1).amount<800,'three awakenings each grant a quarter of the boost');
});

test('each role earns a quarter of 555 KP but Controller adds an exclusive multiplier and 60 KP',()=>{
 const p=complete();
 const stages=[blankTrials(),
  {...blankTrials(),duelist:true},
  {...blankTrials(),duelist:true,initiator:true},
  {...blankTrials(),duelist:true,initiator:true,sentinel:true},
  p.trials!];
 const quoted=stages.map(trials=>quoteSpike({...p,trials,carryN:'0',carryD:'1'},m(),1));
 assert.deepEqual(quoted.map(q=>q.breakdown.awakenings),[0,1,2,3,4]);
 const exact=quoted.map(q=>q.amount+Number(q.next.carryN)/Number(q.next.carryD));
 for(let i=1;i<exact.length-1;i++)assert.ok(Math.abs(exact[i]-exact[i-1]-138.75)<1e-8);
 assert.ok(exact[4]-exact[3]>138.75+60,'exclusive Controller multiplier stacks with the equal awakening bonus');
 assert.equal(quoted[4].amount,925);
});

test('legacy controller wins are backfilled from rewarded matches without changing other trials',async()=>{
 const a=SPIKE_ROSTER.agents.filter(v=>v.role==='Controller');
 const original=complete();
 original.trials={duelist:true,initiator:true,controllerWins:[a[0].id,a[1].id],sentinel:true};
 const env={DB:{prepare:()=>({bind:()=>({all:async()=>({results:[{agent:a[0].id,wins:3},{agent:a[1].id,wins:2},{agent:a[2].id,wins:1}]})})})}} as unknown as KpEnv;
 const fixed=await hydrateSpikeControllerHistory(env,guild,'p-one',original);
 assert.equal(safeTrials(fixed).controllerWinCounts?.[a[0].id],3);
 assert.equal(safeTrials(fixed).controllerWinCounts?.[a[1].id],2);
 assert.equal(safeTrials(fixed).controllerWinCounts?.[a[2].id],1);
 assert.equal(safeTrials(fixed).initiator,true);
 assert.equal(spikeProgress(fixed).find(x=>x.role==='Controller')?.awakened,false);
 const again=await hydrateSpikeControllerHistory({DB:{prepare:()=>{throw Error('unexpected scan');}}} as unknown as KpEnv,guild,'p-one',fixed);
 assert.equal(again,fixed);
});

test('hidden trial clues cost 10k once per role and reveal private exact progress',async()=>{
 const f=await fixture();f.seed(complete());
 const invisible=await spikeStatus(f.env,guild,one);
 assert.match(invisible,/Duelist/);assert.match(invisible,/Controller/);
 assert.match(invisible,/🔒 未公開/);assert.doesNotMatch(invisible,/15キル以上|7アシスト以上|7人のコントローラー全員/);
 assert.equal(invisible.length<1950,true,'Discord body must fit');
 f.credit(10000);
 const pay=await purchaseSpikeHint(f.env,guild,one,'Duelist',START);
 assert.match(pay,/10,000 KP/);assert.equal(f.balance(),0);
 const learned=await spikeStatus(f.env,guild,one);
 assert.match(learned,/15キル以上/);assert.doesNotMatch(learned,/7アシスト以上/);
 assert.match(await purchaseSpikeHint(f.env,guild,one,'Duelist',START+1),/購入済み/);
 assert.equal(f.balance(),0);assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM kp_ledger WHERE kind='spike-hint'").get()!.n,1);
 assert.match(await purchaseSpikeHint(f.env,guild,one,'Initiator',START+2),/不足/);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM spike_hint_unlocks').get()!.n,1);
 f.close();
});
test('Controller hint teases instead of revealing the trial, shows manual refund terms and abstract progress',async()=>{
 const f=await fixture();
 const all=SPIKE_ROSTER.agents.filter(a=>a.role==='Controller').map(a=>a.id);
 const p=complete();
 p.trials={...blankTrials(),duelist:true,initiator:true,sentinel:true,controllerKdAgents:all,controllerStreak:all.slice(0,2)};
 f.seed(p);f.credit(10000);
 const before=await spikeStatus(f.env,guild,one);
 assert.match(before,/申請すればヒント代10,000 KPを全額返金/);
 assert.doesNotMatch(before,/7試合連続勝利|K\/D 2\.0以上/);
 const first=await purchaseSpikeHint(f.env,guild,one,'Controller',START);
 assert.match(first,/教えないよ〜ん/);
 assert.match(first,/返金申請があった場合に全額返金/);
 assert.equal(f.balance(),0);
 const repeat=await purchaseSpikeHint(f.env,guild,one,'Controller',START+1);
 assert.match(repeat,/購入済み/);
 assert.match(repeat,/教えないよ〜ん/);
 assert.equal(f.balance(),0,'repeat requests must never deduct another 10k');
 const view=await spikeStatus(f.env,guild,one);
 assert.match(view,/教えないよ〜ん/);
 assert.match(view,/試練進捗 2\/7/);
 assert.doesNotMatch(view,/7試合連続勝利|連勝 2\/7|K\/D 2\.0以上|敗北・K\/D/);
 assert.doesNotMatch(view,/旧条件達成を継承/);
 f.close();
});
test('legacy 425 check survives, OVERDRIVE keeps atomic 925/895 receipts and one ledger event',async()=>{
 const f=await fixture();f.seed(complete());
 assert.equal(await collectKpMatch(f.env,mapping,raw('overdrive-win'),'p-one'),925);
 assert.equal(await collectKpMatch(f.env,mapping,raw('overdrive-win'),'p-one'),925);
 assert.equal(f.balance(),925);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM spike_rewards').get()!.n,0);
 assert.equal(f.sql.prepare('SELECT amount FROM spike_overdrive_rewards').get()!.amount,925);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM kp_events').get()!.n,1);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM kp_ledger').get()!.n,1);
 const rows=await ledgerHistory(f.env,guild,one);
 assert.equal(rows[0].delta,925);assert.match(rows[0].detail,/OVERDRIVE/);
 assert.equal(await collectKpMatch(f.env,mapping,raw('overdrive-loss',{win:false}),'p-one'),895);
 assert.equal(f.balance(),1820);
 const daily=f.sql.prepare('SELECT detail FROM spike_overdrive_rewards WHERE match=?').get('overdrive-loss') as {detail:string};
 assert.equal(JSON.parse(daily.detail).dayGame,2,'v1 + v2 day counter remains consistent');
 f.close();
});
test('overdrive transaction failure leaves wallet, profile, receipt and day counter untouched',async()=>{
 const f=await fixture();f.seed(complete());
 f.sql.exec("CREATE TRIGGER fail_overdrive BEFORE INSERT ON kp_events BEGIN SELECT RAISE(ABORT,'fixture-rollback'); END");
 assert.equal(await collectKpMatch(f.env,mapping,raw('failed-event'),'p-one'),null);
 assert.equal(f.balance(),0);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM spike_overdrive_rewards').get()!.n,0);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM kp_events').get()!.n,0);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM kp_inbox').get()!.n,1);
 f.sql.exec('DROP TRIGGER fail_overdrive');
 assert.equal(await collectKpMatch(f.env,mapping,raw('failed-event'),'p-one'),925);
 assert.equal(f.balance(),925);
 f.close();
});

test('Controller-only dominion charges over seven matches, pays 3000/5000 KP and is not shared by other awakenings',()=>{
 const p=complete();
 const others={...p,trials:{...p.trials!,controllerGrandfathered:false,controllerKdAgents:[],controllerStreak:[],controllerTrialVersion:3 as const}};
 assert.equal(quoteSpike(others,m(),1).breakdown.dominionBonus,0);
 const only={...p,trials:{...p.trials!,duelist:false,initiator:false,sentinel:false}};
 assert.equal(quoteSpike(only,m(),100).breakdown.dailyFactor,1,'Controller alone removes attenuation');
 let current=p;
 for(let i=1;i<=7;i++){
  const q=quoteSpike(current,m(),100);
  assert.equal(q.breakdown.dominionChargeAfter,i%7);
  assert.equal(q.breakdown.dominionBonus,i===7?3000:0);
  current=q.next;
 }
 assert.equal(current.controllerDominionCharge,0);
 const epic=quoteSpike({...p,controllerDominionCharge:6},m(duelist.id,{kills:6,assists:6,deaths:6}),1);
 assert.equal(epic.breakdown.dominionBonus,5000);
 assert.ok(epic.amount>5000,'1,000 KP must never truncate a domain conquest');
 assert.equal(epic.next.controllerDominionCharge,0);
 assert.throws(()=>quoteSpike({...p,controllerDominionCharge:7},m(),1),/dominion charge/);
});

test('a high-value dominion win settles exactly once and survives atomic rollback',async()=>{
 const f=await fixture();f.seed({...complete(),controllerDominionCharge:6});
 f.sql.exec("CREATE TRIGGER block_dominion BEFORE INSERT ON kp_events BEGIN SELECT RAISE(ABORT,'dominion-failure'); END");
 const sample=raw('dominion-win',{kills:6,assists:6,deaths:6});
 assert.equal(await collectKpMatch(f.env,mapping,sample,'p-one'),null);
 assert.equal(f.balance(),0);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM spike_dominion_rewards').get()!.n,0);
 f.sql.exec('DROP TRIGGER block_dominion');
 const paid=await collectKpMatch(f.env,mapping,sample,'p-one');
 assert.ok(typeof paid==='number'&&paid>5000);
 assert.equal(await collectKpMatch(f.env,mapping,sample,'p-one'),paid);
 assert.equal(f.balance(),paid);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM kp_events').get()!.n,1);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM spike_dominion_rewards').get()!.n,1);
 const snapshot=JSON.parse((f.sql.prepare('SELECT data FROM spike_profiles WHERE guild=?').get(guild) as {data:string}).data);
 assert.equal(snapshot.controllerDominionCharge,0);
 const entries=await ledgerHistory(f.env,guild,one);
 assert.equal(entries[0].delta,paid);assert.match(entries[0].detail,/領域制圧/);
 f.close();
});

test('secret controller trial progress never creates a public notification',async()=>{
 const f=await fixture();
 assert.equal(await collectKpMatch(f.env,mapping,raw('secret-controller',{agent:controller.id,kills:4,deaths:2,win:false}),'p-one'),20);
 assert.deepEqual(f.sql.prepare('SELECT id FROM mahjong_watch_posts').all(),[]);
 assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM spike_profiles').get()!.n,1);
 assert.equal(String(f.sql.prepare('SELECT data FROM spike_profiles').get()!.data).includes(controller.id),true);
 f.close();
});

test('new role awakening and overdrive produce only two sanitized, once-only result-bot messages',async()=>{
 const f=await fixture(),p=complete();
 p.trials!.initiator=false;
 f.seed(p);
 const match=raw('spike-last-awakening',{agent:initiator.id,kills:3,assists:7,deaths:2,win:true});
 const payout=await collectKpMatch(f.env,mapping,match,'p-one');
 assert.ok(typeof payout==='number'&&payout>0);
 const posts=f.sql.prepare("SELECT id,body FROM mahjong_watch_posts WHERE id LIKE 'spike-%' ORDER BY id").all() as Array<{id:string;body:string}>;
 assert.equal(posts.length,2,'role awakening and overdrive each have their own post');
 const messages=posts.map(x=>JSON.parse(x.body).content as string);
 assert.ok(messages.some(x=>x.includes('イニシエーター覚醒')));
 assert.ok(messages.some(x=>x.includes('OVERDRIVE解放')));
 for(const message of messages)assert.doesNotMatch(message,/7アシスト|15キル|K\/D|試練|3勝|21勝|2回使用/);
 for(const entry of posts)assert.deepEqual(JSON.parse(entry.body).allowed_mentions,{parse:[]});
 assert.equal(await collectKpMatch(f.env,mapping,match,'p-one'),payout,'repeated settlement returns same reward');
 assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM mahjong_watch_posts WHERE id LIKE 'spike-%'").get()!.n,2,'no duplicated milestones');
 f.close();
});

test('the second use of each agent posts once, never revealing hidden trials',async()=>{
 const f=await fixture();
 const rows=()=>f.sql.prepare("SELECT id,body FROM mahjong_watch_posts WHERE id LIKE 'spike-agent:%' ORDER BY id").all() as Array<{id:string;body:string}>;
 assert.equal(await collectKpMatch(f.env,mapping,raw('usage-one'),'p-one'),40);
 assert.equal(rows().length,0,'first use must not produce a completion announcement');
 assert.equal(await collectKpMatch(f.env,mapping,raw('usage-two'),'p-one'),40);
 assert.equal(rows().length,1,'second use produces one announcement');
 const message=JSON.parse(rows()[0].body) as {content:string;allowed_mentions:{parse:string[]}};
 assert.match(message.content,/エージェント育成完了/);
 assert.match(message.content,/2\/2/);
 assert.match(message.content,new RegExp(duelist.name));
 assert.doesNotMatch(message.content,/特殊試練|7アシスト|15キル|K\/D|達成条件/);
 assert.deepEqual(message.allowed_mentions,{parse:[]});
 assert.equal(await collectKpMatch(f.env,mapping,raw('usage-three'),'p-one'),40);
 assert.equal(rows().length,1,'third use must not create another announcement');
 assert.equal(await collectKpMatch(f.env,mapping,raw('usage-two'),'p-one'),40);
 assert.equal(rows().length,1,'duplicate match must not duplicate notices');
 const another=SPIKE_ROSTER.agents.find(a=>a.id!==duelist.id)!;
 await collectKpMatch(f.env,mapping,raw('other-one',{agent:another.id}),'p-one');
 await collectKpMatch(f.env,mapping,raw('other-two',{agent:another.id}),'p-one');
 assert.equal(rows().length,2,'each agent has its own independent milestone');
 f.close();
});
test('one and a half times the grown part still fits the stored bound, even at the best possible 領域制圧 match',()=>{
 const p={...complete(),controllerDominionCharge:6},best=m(duelist.id,{kills:1000,assists:1000,deaths:0});
 const before=quoteSpike(p,best,1),after=quoteSpike(p,best,1,1.5);
 assert.equal(before.amount,6125);assert.equal(after.breakdown.dominionBonus,5000);assert.equal(after.amount,40+Math.floor(1.5*1085)+5000);// 領域制圧 itself is not multiplied
 assert.equal(quoteSpike(complete(),m(),1,1.5).amount,40+Math.floor(1.5*(quoteSpike(complete(),m(),1).breakdown.growth)));
});
test('a match paid above 1,000 KP still gets the relic bonus on its base, once',async()=>{
 const {creditVerifiedRelicBonus}=await import('../src/relics.ts');const f=await fixture();
 f.sql.prepare('INSERT INTO spike_profiles(guild,puuid,user,data) VALUES(?,?,?,?) ON CONFLICT(guild,puuid) DO UPDATE SET data=excluded.data').run(guild,'p-one',one,JSON.stringify(complete()));
 f.sql.exec("UPDATE kp_settings SET value='0' WHERE key='mode_swing_started_at'");
 const paid=await collectKpMatch(f.env,mapping,raw('grown'),'p-one');assert.ok(paid!>1000);
 const id=kpEventId(guild,'grown','p-one');assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM spike_dominion_rewards').get()!.n,1);
 f.sql.prepare('UPDATE kp_state SET data=json_set(data,\'$.relics\',json(?)) WHERE user=?').run(JSON.stringify({totalSummons:1,equipped:['normal.pact.void'],items:{'normal.pact.void':{id:'normal.pact.void',origin:'normal',name:'x',rarity:'ancient',power:290,ability:'',count:1}}}),one);
 const bonus=await creditVerifiedRelicBonus(f.env,guild,one,id,'spikerush',paid!,true);assert.ok(bonus>=120&&bonus<=400,String(bonus));
 assert.equal(await creditVerifiedRelicBonus(f.env,guild,one,id,'spikerush',paid!,true),0);
});
