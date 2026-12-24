import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {URL as NodeURL} from 'node:url';
import {readFileSync,readdirSync} from 'node:fs';
import {initializeKp,syncKpAccounts} from '../src/kp.ts';
import type {KpEnv,KpMapping} from '../src/kp.ts';
import {runKpCommand,slashRace,betChoices,betFallbackChoices,withinDeadline} from '../src/kp-slash.ts';
import {registerKpCommands,kpCommands,isKpRanking,sameCommand} from '../src/kp-command.ts';
const guild='100000000000000100',one='100000000000000101',two='100000000000000102',newUser='100000000000000103';
const mapping:KpMapping={guildId:guild,accounts:[{riotId:'One#JP1',discordUserId:one},{riotId:'Two#JP1',discordUserId:two}]};
const T0=Date.parse('2026-10-27T16:05:30+09:00');
const id=(at:number,n=1)=>String((BigInt(at)-1420070400000n)<<22n|BigInt(n));
const interaction=(name:string,user=one,options:Array<{name:string;value:unknown}>=[])=>({id:id(T0),guild_id:guild,member:{user:{id:user}},data:{name,options}});
async function fixture(){
 const sql=new DatabaseSync(':memory:');
 for(const file of readdirSync(new NodeURL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new NodeURL('../migrations/'+file,import.meta.url),'utf8'));
 class Query{text:string;values:unknown[];constructor(text:string,values:unknown[]=[]){this.text=text;this.values=values;}bind(...values:unknown[]){return new Query(this.text,values);}first(){return sql.prepare(this.text).get(...this.values as never[])??null;}all(){return {results:sql.prepare(this.text).all(...this.values as never[])};}run(){return {meta:{changes:Number(sql.prepare(this.text).run(...this.values as never[]).changes)}};}}
 const env:KpEnv={KP_BOOTSTRAP_PRIVATE_KEY:'fixture-key',DB:{prepare:(text:string)=>new Query(text),batch:(queries:Query[])=>{sql.exec('BEGIN');try{const rows=queries.map(q=>q.run());sql.exec('COMMIT');return rows;}catch(error){sql.exec('ROLLBACK');throw error;}}}as unknown as D1Database};
 sql.prepare('INSERT INTO tracked_players VALUES(?,?,?,?)').run('One#JP1','p-one','ap',0);sql.prepare('INSERT INTO tracked_players VALUES(?,?,?,?)').run('Two#JP1','p-two','ap',0);
 await initializeKp(env,mapping);await syncKpAccounts(env,mapping);
 sql.prepare("INSERT INTO kp_ledger VALUES('test-credit',?,?,10000,'test',0)").run(guild,one);
 return {env,sql};
}

test('slash balance is private to the guild member; newcomers get zero and no starting credit',async()=>{
 const f=await fixture();assert.match(await runKpCommand(f.env,interaction('kp'),mapping),/10,000 KP/);
 assert.match(await runKpCommand(f.env,interaction('kp',newUser),mapping),/0 KP/);
 assert.equal(f.sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(newUser)?.balance,0);
 assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM kp_ledger WHERE user=?').get(newUser)?.n,0);
 assert.match(await runKpCommand(f.env,{...interaction('kp'),guild_id:'100000000000000199'},mapping),/このサーバー/);
 assert.match(await runKpCommand(f.env,{...interaction('kp'),member:undefined},mapping),/このサーバー/);
});
test('/kp bets reads only saved predictions, never full stocks, ledger, horses or activity histories',async()=>{
 const f=await fixture();
 const raw=JSON.parse(String(f.sql.prepare('SELECT data FROM kp_state WHERE guild=? AND user=?').get(guild,one)!.data));
 const raceId=Date.parse('2026-10-27T16:15:00+09:00');
 raw.raceBets=[{id:'saved-race-1',raceId,horse:1,type:'win',amount:300,odds:20,status:'pending',payout:0,time:T0}];
 f.sql.prepare('UPDATE kp_state SET data=? WHERE guild=? AND user=?').run(JSON.stringify(raw),guild,one);
 const prepare=f.env.DB.prepare.bind(f.env.DB),reads:string[]=[];
 f.env.DB.prepare=((sql:string)=>{reads.push(sql);return prepare(sql);}) as typeof f.env.DB.prepare;
 const text=await runKpCommand(f.env,{...interaction('kp'),data:{name:'kp',options:[{type:1,name:'bets'}]}},mapping);
 assert.match(text,/競馬.*16:15発走/);
 assert.match(text,/未精算.*1件・合計 300 KP/);
 assert.ok(reads.includes('SELECT data FROM kp_state WHERE guild=? AND user=?'));
 assert.ok(!reads.some(q=>/FROM kp_events|FROM kp_voice_events|FROM kp_ledger|FROM stock_markets|FROM stock_news|FROM kp_horse_runs|FROM ml_cards/.test(q)),
   'Discord bet slips must not fetch irrelevant Activity summaries');
 const ranking=await runKpCommand(f.env,{...interaction('kp'),data:{name:'kp',options:[{type:1,name:'ranking'}]}},mapping);
 assert.match(ranking,new RegExp(`1位　<@${one}>`),'the public /kp ranking still reads the latest wallet balance');
});
test('slash race card uses the real entries and never leaks a race seed',async t=>{
 t.mock.timers.enable({apis:['Date'],now:T0});const f=await fixture();
 const message=await runKpCommand(f.env,interaction('keiba'),mapping);
 assert.match(message,/16:15発走・\d+頭｜締切 16:14/);assert.match(message,/` 1` /);assert.match(message,/` 8` /);
 const seed=f.sql.prepare('SELECT seed FROM kp_races ORDER BY id DESC LIMIT 1').get()?.seed;
 if(seed)assert.equal(message.includes(String(seed)),false);
 assert.match(message,/`\/bet` と打って、horse で馬を選んでな/);
});
test('slash bet uses the shared wallet, rejects stale races and invalid stakes, and retries one debit',async t=>{
 t.mock.timers.enable({apis:['Date'],now:T0});const f=await fixture();
 const opts=[{name:'race',value:'16:15'},{name:'horse',value:2},{name:'amount',value:100},{name:'type',value:'win'}];
 const bet=interaction('bet',one,opts);
 assert.match(await runKpCommand(f.env,bet,mapping),/馬券を購入/);
 t.mock.timers.setTime(T0+20*60000);
 assert.match(await runKpCommand(f.env,bet,mapping),/馬券を購入/,'same interaction returns original receipt after deadline');
 assert.equal(f.sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(one)?.balance,9900);
 assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM kp_operations').get()?.n,1);
 const stale={...bet,id:id(T0+20*60000)};
 assert.doesNotMatch(await runKpCommand(f.env,stale,mapping),/馬券を購入/);
 t.mock.timers.setTime(T0);
 const bad={...bet,id:id(T0,2),data:{name:'bet',options:opts.map(o=>o.name==='amount'?{...o,value:150}:o)}};
 assert.doesNotMatch(await runKpCommand(f.env,bad,mapping),/馬券を購入/);
 assert.equal(f.sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(one)?.balance,9900);
});
test('race clocks cross JST midnight safely and are stable on replay',()=>{
 const at=Date.parse('2026-10-27T23:55:00+09:00');
 assert.equal(slashRace('00:00',id(at)),Date.parse('2026-10-28T00:00:00+09:00'));
 assert.throws(()=>slashRace('24:00',id(at)));assert.throws(()=>slashRace(0,id(at)));
});
test('command registration never bulk-replaces other commands and refuses a foreign name collision',async()=>{
 const calls:Array<{path:string;method?:string;body?:any}>=[];
 const api=async(path:string,method?:string,body?:unknown)=>{calls.push({path,method,body});return path==='/users/@me'?{id:one,bot:true}:method==='POST'?{...(body as object),id:one}:[{name:'death'},{name:'valo'},{name:'launch',type:4}];};
 assert.equal(await registerKpCommands(one,guild,api,async()=>{}),22);
 assert.deepEqual(calls.filter(c=>c.method==='POST').map(c=>c.body.name),['kp','spike','dm','keiba','bet','horsename','give','mleague','mbet','mclose','kpgrant','unitelink','paifulink','paifu','predict','esca','play','duel','recruit','music','ichigeki','kurafan']);
 assert.ok(calls.every(c=>c.method!=='PUT'));assert.deepEqual(kpCommands[4].options?.filter(o=>o.required).map(o=>o.name),['horse','amount']);
 // Unchanged commands are not written again, and writes are spaced out.
 const waits:number[]=[],posted:string[]=[];
 const stored=[{...kpCommands[0],id:'1',application_id:one,version:'9',description_localizations:null,options:kpCommands[0].options.map(o=>({...o,required:false}))},{...kpCommands[3],id:'2'},{name:'death'}];
 assert.equal(await registerKpCommands(one,guild,async(path,method,body)=>{if(method==='POST'){posted.push((body as {name:string}).name);return {...(body as object),id:one};}return path==='/users/@me'?{id:one,bot:true}:stored;},async ms=>{waits.push(ms);}),20);
 assert.deepEqual(posted,['spike','dm','bet','horsename','give','mleague','mbet','mclose','kpgrant','unitelink','paifulink','paifu','predict','esca','play','duel','recruit','music','ichigeki','kurafan']);assert.deepEqual(waits,Array(posted.length-1).fill(5000),'a gap between writes, none before the first');
 let writes=0;await assert.rejects(registerKpCommands(one,guild,async(path,method)=>{if(method)writes++;return path==='/users/@me'?{id:one,bot:true}:[{name:'bet',description:'Another bot command'}];}),/conflict/);assert.equal(writes,0);
 await assert.rejects(registerKpCommands(one,guild,async()=>({id:two,bot:true})),/mismatch/);
});

test('signed KP commands acknowledge privately for ordinary members; tampered requests cannot dispatch',async t=>{
 const {discordInteractions}=await import('../src/discord-interactions.ts');
 const pair=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']) as CryptoKeyPair;
 const publicKey=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex');
 const config={applicationId:one,guildId:guild,publicKey};
 const payload={...interaction('kp'),application_id:one,type:2,token:'fixture-callback-not-persisted',member:{permissions:'0',user:{id:newUser}}};
 const body=JSON.stringify(payload),timestamp=String(Math.floor(Date.now()/1000));
 const signature=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(timestamp+body))).toString('hex');
 const request=(text=body)=>new Request('https://worker/interactions',{method:'POST',body:text,headers:{'X-Signature-Ed25519':signature,'X-Signature-Timestamp':timestamp}});
 const tasks:Promise<unknown>[]=[],replies:any[]=[];const ctx={waitUntil:(p:Promise<unknown>)=>tasks.push(p)} as unknown as ExecutionContext;
 let queries=0;const env={DB:{prepare(){queries++;throw Error('No unsigned writes');}}} as unknown as import('../src/index.ts').Env;
 t.mock.method(globalThis,'fetch',async(_url:unknown,init:{body:string})=>{replies.push(JSON.parse(init.body));return new Response(null,{status:204});});
 assert.equal((await discordInteractions(request(body+' '),env,ctx,config)).status,401);assert.equal(queries,0);assert.equal(tasks.length,0);
 assert.deepEqual(await (await discordInteractions(request(),env,ctx,config)).json(),{type:5,data:{flags:64}});
 await Promise.all(tasks);assert.deepEqual(replies[0].allowed_mentions,{parse:[]});assert.equal(queries,0);
 const rankingBody=JSON.stringify({...payload,data:{name:'kp',options:[{type:1,name:'ranking'}]}});
 const rankingSignature=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(timestamp+rankingBody))).toString('hex');
 const rankingRequest=new Request('https://worker/interactions',{method:'POST',body:rankingBody,headers:{'X-Signature-Ed25519':rankingSignature,'X-Signature-Timestamp':timestamp}});
 assert.deepEqual(await (await discordInteractions(rankingRequest,env,ctx,config)).json(),{type:5,data:{flags:0}});
 await Promise.all(tasks);assert.deepEqual(replies.at(-1).allowed_mentions,{parse:[]});assert.equal(queries,0);
 for(const [sub,flags] of [['rank',64],['ranking',0]] as const){
  const text=JSON.stringify({...payload,data:{name:'esca',options:[{type:1,name:sub}]}}),sig=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(timestamp+text))).toString('hex');
  const req=new Request('https://worker/interactions',{method:'POST',body:text,headers:{'X-Signature-Ed25519':sig,'X-Signature-Timestamp':timestamp}});
  assert.deepEqual(await (await discordInteractions(req,env,ctx,config)).json(),{type:5,data:{flags}});
 }
 await Promise.all(tasks);
});

test('public ranking is one guild snapshot, ties share rank, only top ten are returned and viewing does not open a wallet',async()=>{
 const f=await fixture();
 const newcomers=Array.from({length:12},(_,i)=>String(100000000000000200n+BigInt(i)));
 for(const user of newcomers)f.sql.prepare('INSERT INTO kp_wallets(guild,user,balance) VALUES(?,?,100)').run(guild,user);
 f.sql.prepare("INSERT INTO kp_ledger VALUES('tie-credit',?,?,10000,'test',0)").run(guild,two);
 f.sql.prepare('INSERT INTO kp_wallets(guild,user,balance) VALUES(?,?,999999)').run('100000000000000199','100000000000000999');
 const request={...interaction('kp',newUser),data:{name:'kp',options:[{type:1,name:'ranking'}]}};
 const before=f.sql.prepare('SELECT COUNT(*) AS n FROM kp_wallets').get()?.n;
 const text=await runKpCommand(f.env,request,mapping);
 assert.match(text,new RegExp(`1位　<@${one}>`));assert.match(text,new RegExp(`1位　<@${two}>`));assert.match(text,/3位/);
 assert.equal(text.includes('999999'),false);assert.equal(text.includes('100000000000000999'),false);
 assert.equal(text.split('\n').filter(line=>/^\d+位/.test(line)).length,10);assert.match(text,/全14人/);
 assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM kp_wallets').get()?.n,before);
 assert.equal(f.sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(one)?.balance,10000);
 assert.match(text,/💸 \*\*借KP\*\*\nいま借KPのある人はいません。/);
});
test('public ranking lists everyone who owes 借KP, largest first, and marks it next to their rank',async()=>{
 const f=await fixture();const {ensureDebt}=await import('../src/kp-debt.ts');await ensureDebt(f.env);
 f.sql.prepare('INSERT INTO kp_debts(guild,user,amount,since) VALUES(?,?,300,0)').run(guild,two);
 f.sql.prepare('INSERT INTO kp_debts(guild,user,amount,since) VALUES(?,?,1000,0)').run(guild,newUser);
 f.sql.prepare('INSERT INTO kp_debts(guild,user,amount,since) VALUES(?,?,0,0)').run(guild,one);
 f.sql.prepare('INSERT INTO kp_debts(guild,user,amount,since) VALUES(?,?,500,0)').run('100000000000000199','100000000000000999');
 const text=await runKpCommand(f.env,{...interaction('kp',one),data:{name:'kp',options:[{type:1,name:'ranking'}]}},mapping);
 assert.match(text,new RegExp(`2位　<@${two}>　\\*\\*0 KP\\*\\*　💸借KP 300 KP`));
 assert.match(text,new RegExp(`💸 \\*\\*借KP\\*\\*\\n<@${newUser}>　\\*\\*1,000 KP\\*\\*\\n<@${two}>　\\*\\*300 KP\\*\\*$`));
 assert.equal(text.includes('100000000000000999'),false,'other servers stay out');
});
test('only the exact ranking subcommand is public; balance, legacy KP and malformed options stay private',()=>{
 assert.equal(isKpRanking({data:{name:'kp',options:[{type:1,name:'ranking'}]}}),true);
 for(const data of [{name:'kp'},{name:'kp',options:[{type:1,name:'balance'}]},{name:'bet',options:[{type:1,name:'ranking'}]},{name:'kp',options:[{type:3,name:'ranking'}]},{name:'kp',options:[{type:1,name:'ranking',options:[{}]}]},{name:'kp',options:[{type:1,name:'ranking'},{type:1,name:'balance'}]}])assert.equal(isKpRanking({data}),false);
 assert.deepEqual(kpCommands[0].options?.map(o=>o.name),['balance','ranking','bets']);
 assert.equal(isKpRanking({data:{name:'kp',options:[{type:1,name:'bets'}]}}),false,'/kp bets stays private');
});

test('public command metadata contains definitions only and does not need or expose wallet configuration',async()=>{
 const {kpApi}=await import('../src/kp-api.ts');
 let queries=0;
 const response=await kpApi(new Request('https://worker/api/kp/commands'),{DB:{prepare(){queries++;throw Error('No DB reads');}},KP_BOOTSTRAP_PRIVATE_KEY:'fixture-secret-must-not-leak'} as unknown as KpEnv);
 const body=await response.json() as {version:string;commands:unknown[]};
 assert.equal(response.status,200);assert.equal(body.version,'kp-slash-v34-kurafan');assert.equal(body.commands.length,22);assert.equal(queries,0);
 assert.equal(JSON.stringify(body).includes('fixture-secret'),false);assert.equal(response.headers.get('Cache-Control'),'no-store');
});

test('/kpgrant credits anyone once per interaction, and a negative grant takes no more than the balance',async()=>{
 const f=await fixture(),cat='100000000000000104';
 const grant=(n:number,user:string,amount:number,reason='雀魂 10/28 4位')=>runKpCommand(f.env,{...interaction('kpgrant',one,[{name:'user',value:user},{name:'amount',value:amount},{name:'reason',value:reason}]),id:id(T0,n)},mapping);
 assert.match(await grant(1,`<@${cat}>`,100),/<@100000000000000104> に \+100 KP（雀魂 10\/28 4位）。残高 100 KP/);
 assert.match(await grant(1,cat,100),/残高 100 KP/,'a redelivered interaction does not pay twice');
 assert.match(await grant(2,cat,-500,'取り消し'),/−100 KP（取り消し）。残高 0 KP/);
 assert.match(await grant(3,cat,0),/0以外/);assert.match(await grant(4,'@cat',100),/相手/);assert.match(await grant(5,cat,100,' '),/理由/);
 assert.deepEqual(f.sql.prepare("SELECT delta,kind FROM kp_ledger WHERE user=? ORDER BY id").all(cat).map(r=>[r.delta,r.kind]),[[100,'grant'],[-100,'grant']]);
});
test('/kpgrant silent pays the same but posts nothing; without it the grant is announced',async()=>{
 const f=await fixture(),cat='100000000000000104';(f.env as {KP_EARNINGS_WEBHOOK_URL?:string}).KP_EARNINGS_WEBHOOK_URL='https://discord.com/api/webhooks/1/x';
 const grant=(n:number,extra:Array<{name:string;value:unknown}>)=>runKpCommand(f.env,{...interaction('kpgrant',one,[{name:'user',value:cat},{name:'amount',value:5000},{name:'reason',value:'秘密'},...extra]),id:id(T0,n)},mapping);
 assert.match(await grant(1,[{name:'silent',value:true}]),/\+5,000 KP（秘密）。残高 5,000 KP\n🤫 通知なし/);
 const posts=()=>{try{return f.sql.prepare("SELECT id FROM kp_posts WHERE id LIKE 'kp-grant:%'").all().length;}catch{return 0;}};
 assert.equal(posts(),0,'a silent grant leaves no post');
 assert.doesNotMatch(await grant(2,[{name:'silent',value:false}]),/通知なし/);
 assert.equal(posts(),1,'an ordinary grant is announced');
});
test('/paifulink links a game account to a member, replacing an earlier link of either side',async()=>{
 const f=await fixture(),cat='100000000000000104';
 const link=(n:number,user:unknown,account:unknown)=>runKpCommand(f.env,{...interaction('paifulink',one,[{name:'user',value:user},{name:'account',value:account}]),id:id(T0,n)},mapping);
 assert.match(await link(1,`<@!${two}>`,104608016),/<@100000000000000102> を雀魂アカウント 104608016 と結び付けました/);
 assert.match(await link(2,cat,104608016),/<@100000000000000104>/,'a wrong link is fixed by linking again');
 assert.match(await link(3,cat,555),/555/);
 assert.match(await link(4,'ねこ',1),/指定してください/);assert.match(await link(5,cat,0),/指定してください/);
 assert.deepEqual(f.sql.prepare('SELECT user,account FROM kp_mahjong_links ORDER BY user').all().map(r=>[r.user,Number(r.account)]),[[cat,555]]);
});
test('/kpgrant and /paifulink are refused before any work for members without admin or manage-server',async t=>{
 const {discordInteractions}=await import('../src/discord-interactions.ts');
 const pair=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']) as CryptoKeyPair;
 const config={applicationId:one,guildId:guild,publicKey:Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex')};
 for(const body of [JSON.stringify({...interaction('kpgrant',two,[{name:'user',value:two},{name:'amount',value:100000},{name:'reason',value:'x'}]),application_id:one,type:2,token:'t',member:{permissions:'0',user:{id:two}}}),JSON.stringify({...interaction('paifulink',two,[{name:'user',value:two},{name:'account',value:1}]),application_id:one,type:2,token:'t',member:{permissions:'0',user:{id:two}}})]){
 const timestamp=String(Math.floor(Date.now()/1000));
 const signature=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(timestamp+body))).toString('hex');
 const tasks:Promise<unknown>[]=[];let queries=0;
 const env={DB:{prepare(){queries++;throw Error('No writes');}}} as unknown as import('../src/index.ts').Env;
 const response=await discordInteractions(new Request('https://worker/interactions',{method:'POST',body,headers:{'X-Signature-Ed25519':signature,'X-Signature-Timestamp':timestamp}}),env,{waitUntil:(p:Promise<unknown>)=>tasks.push(p)} as unknown as ExecutionContext,config);
 assert.match(JSON.stringify(await response.json()),/管理者/);assert.equal(tasks.length,0);assert.equal(queries,0);
 }
});

test('Discord slash command betting limits match the relaxed shared 80,000 KP weekly cap',()=>{
 const bet=kpCommands.find(c=>c.name==='bet')!;
 const mbet=kpCommands.find(c=>c.name==='mbet')!;
 assert.equal(bet.options.find(o=>o.name==='amount')?.max_value,80000);
 assert.equal(mbet.options.find(o=>o.name==='amount')?.max_value,80000);
 assert.match(mbet.options.find(o=>o.name==='amount')!.description,/週8万KP/);
});
test('/bet needs only a horse and an amount: the open race and a win bet are assumed, and the receipt names the horse',async t=>{
 t.mock.timers.enable({apis:['Date'],now:T0});const f=await fixture();
 const choices=await betChoices(f.env,{...interaction('bet',one,[{name:'horse',value:'',focused:true} as never]),guild_id:guild},mapping);
 assert.ok(choices.length>=8&&choices.every(c=>c.name.length<=100&&/^\d+番 .+　1着 \d+\.\d倍・\d着内 \d+\.\d倍｜16:15発走$/.test(c.name)),JSON.stringify(choices[0]));
 const typed=await betChoices(f.env,{...interaction('bet',one,[{name:'horse',value:'2',focused:true} as never])},mapping);
 assert.deepEqual(typed.map(c=>c.value),[2],'typing a number narrows the list');
 const receipt=await runKpCommand(f.env,interaction('bet',one,[{name:'horse',value:2},{name:'amount',value:500}]),mapping);
 assert.match(receipt,/馬券を購入したで/);assert.match(receipt,/16:15発走/);assert.match(receipt,new RegExp(`\\*\\*2番 ${choices[1].name.split('　')[0].replace(/^2番 /,'')}\\*\\* の1着当て`));
 assert.match(receipt,/掛け金 500 KP × 確定倍率 \d+\.\d倍 ＝ 当たれば [\d,]+ KP/);
 assert.equal(f.sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(one)?.balance,9500);
});
test('the horse list is answered right away as an autocomplete result, and never as a command',async()=>{
 const {discordInteractions}=await import('../src/discord-interactions.ts');
 const pair=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']) as CryptoKeyPair;
 const config={applicationId:one,guildId:guild,publicKey:Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex')};
 const call=async(name:string)=>{const body=JSON.stringify({...interaction(name,one,[{name:'horse',value:'',focused:true} as never]),application_id:one,type:4,token:'t',member:{permissions:'0',user:{id:one}}}),timestamp=String(Math.floor(Date.now()/1000));
  const signature=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(timestamp+body))).toString('hex');
  const tasks:Promise<unknown>[]=[];const env={DB:{prepare(){throw Error('unavailable');}}} as unknown as import('../src/index.ts').Env;
  const response=await discordInteractions(new Request('https://worker/interactions',{method:'POST',body,headers:{'X-Signature-Ed25519':signature,'X-Signature-Timestamp':timestamp}}),env,{waitUntil:(p:Promise<unknown>)=>tasks.push(p)} as unknown as ExecutionContext,config);
  return {json:await response.json(),tasks:tasks.length};};
 assert.deepEqual(await call('bet'),{json:{type:8,data:{choices:[]}},tasks:0},'an unavailable list is empty, not an error');
 assert.deepEqual(await call('kp'),{json:{type:8,data:{choices:[]}},tasks:0});
 assert.deepEqual(await call('mbet'),{json:{type:8,data:{choices:[]}},tasks:0});
});

test('autocomplete flags participate in registration, while Discord defaults do not rewrite unchanged commands',async()=>{
 const mbet=kpCommands.find(c=>c.name==='mbet')!;assert.equal(mbet.options[0].autocomplete,true);assert.equal(mbet.options[1].type,3);assert.equal(mbet.options[1].autocomplete,true);
 const stored=structuredClone(kpCommands) as unknown as any[];for(const command of stored)for(const option of command.options??[])if(option.autocomplete===undefined)option.autocomplete=false;
 assert.ok(stored.every((c,i)=>sameCommand(c,kpCommands[i])));
 const old=stored.find(c=>c.name==='mbet');old.options[1].autocomplete=false;assert.equal(sameCommand(old,mbet),false);
 const changed:string[]=[];assert.equal(await registerKpCommands(one,guild,async(path,method,body)=>{if(method==='POST'){changed.push((body as any).name);return {...(body as object),id:one};}return path==='/users/@me'?{id:one,bot:true}:stored;},async()=>{}),1);
 assert.deepEqual(changed,['mbet']);
});

test('/mbet の「購入する」ボタンは即座に受け付け（type 6）、元の確認メッセージを結果に書き換えてボタンを消す',async t=>{
 const {discordInteractions}=await import('../src/discord-interactions.ts');
 const pair=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']) as CryptoKeyPair;
 const config={applicationId:one,guildId:guild,publicKey:Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('hex')};
 const body=JSON.stringify({id:id(T0,5),guild_id:guild,application_id:one,type:3,token:'t',member:{permissions:'0',user:{id:one}},data:{custom_id:`mbet:buy:${id(T0,4)}`}}),timestamp=String(Math.floor(Date.now()/1000));
 const signature=Buffer.from(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(timestamp+body))).toString('hex');
 const sent:Array<{url:string;method:string;body:{content:string;components?:unknown[]}}>=[];
 t.mock.method(globalThis,'fetch',async(url:string,init:{method:string;body:string})=>{sent.push({url:String(url),method:init.method,body:JSON.parse(init.body)});return new Response('{}');});
 t.mock.method(console,'warn',()=>{});
 const tasks:Promise<unknown>[]=[];const env={KP_BOOTSTRAP_PRIVATE_KEY:'fixture-key',DB:{prepare(){throw Error('unavailable');},batch(){throw Error('unavailable');}}} as unknown as import('../src/index.ts').Env;
 const response=await discordInteractions(new Request('https://worker/interactions',{method:'POST',body,headers:{'X-Signature-Ed25519':signature,'X-Signature-Timestamp':timestamp}}),env,{waitUntil:(p:Promise<unknown>)=>tasks.push(p)} as unknown as ExecutionContext,config);
 assert.deepEqual(await response.json(),{type:6});assert.equal(tasks.length,1);await Promise.all(tasks);
 assert.equal(sent.length,1);assert.equal(sent[0].method,'PATCH');assert.match(sent[0].url,/messages\/@original$/);
 assert.deepEqual(sent[0].body.components,[],'the buttons are removed');assert.match(sent[0].body.content,/確認できませんでした/);
});

test('/bet autocomplete reads only the open race, and answers with gate numbers if the list is late',async t=>{
 t.mock.timers.enable({apis:['Date'],now:T0});const f=await fixture();
 const ask=()=>betChoices(f.env,{...interaction('bet',one,[{name:'horse',value:'',focused:true} as never]),guild_id:guild},mapping);
 const first=await ask();
 let reads=0;const prepare=f.env.DB.prepare.bind(f.env.DB);(f.env.DB as {prepare:unknown}).prepare=(q:string)=>{reads++;return prepare(q);};
 assert.deepEqual(await ask(),first,'the same list as before');
 // The test mapping skips the per-isolate setup cache, so its 4 setup reads are counted too.
 assert.ok(reads<=10,`reads only the open race (was 16 with the whole race view, which also read the race being watched): ${reads}`);
 const fallback=betFallbackChoices(T0);
 assert.deepEqual(fallback.map(c=>c.value),first.map(c=>c.value).sort((a,b)=>a-b),'every gate number of the open race');
 assert.ok(fallback.every(c=>c.name.length<=100&&/^\d+番（.*）｜16:15発走$/.test(c.name)));
 t.mock.timers.reset();
 assert.equal(await withinDeadline(Promise.resolve('list'),50,()=>'late'),'list');
 assert.equal(await withinDeadline(new Promise<string>(r=>setTimeout(()=>r('list'),200)),20,()=>'late'),'late');
});

test('/give moves KP to another member once per interaction, posts to 稼ぎch, and refuses bad requests',async t=>{
 t.mock.timers.enable({apis:['Date'],now:T0});
 const f=await fixture();(f.env as {KP_EARNINGS_WEBHOOK_URL?:string}).KP_EARNINGS_WEBHOOK_URL='https://discord.com/api/webhooks/1/x';
 const bal=(u:string)=>Number(f.sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(u)?.balance);
 const give=(options:Array<{name:string;value:unknown}>,n=1,user=one)=>runKpCommand(f.env,{...interaction('give',user,options),id:id(T0,n)},mapping);
 assert.match(await give([{name:'user',value:two},{name:'amount',value:1500},{name:'message',value:'@everyone いつもありがとう'}]),/プレゼントしました[\s\S]*残高 8,500 KP/);
 assert.equal(bal(one),8500);assert.equal(bal(two),1500);
 await give([{name:'user',value:two},{name:'amount',value:1500}]);
 assert.equal(bal(one),8500,'a retried delivery of the same interaction gives once');assert.equal(bal(two),1500);
 const post=f.sql.prepare("SELECT body FROM kp_posts WHERE id LIKE 'gift:%'").all() as Array<{body:string}>;
 assert.equal(post.length,1);
 assert.deepEqual(JSON.parse(post[0].body),{content:`🎁 <@${one}> が <@${two}> に **1,500 KP** をプレゼント！\n💬「everyone いつもありがとう」\nええやつやん。`,allowed_mentions:{parse:[]}});
 assert.equal(f.sql.prepare("SELECT kind FROM kp_ledger WHERE user=? AND delta=1500").get(two)?.kind,'gift');
 assert.match(await give([{name:'user',value:one},{name:'amount',value:100}],2),/自分以外/);
 assert.match(await give([{name:'user',value:'100000000000000199'},{name:'amount',value:100}],3),/自分以外/,'not a member');
 assert.match(await give([{name:'user',value:two},{name:'amount',value:10001}],4),/足りません/,'only the balance limits a gift');
 for(const bad of [0,-5,1.5])assert.match(await give([{name:'user',value:two},{name:'amount',value:bad}],8),/1 KP以上/);
 assert.match(await give([{name:'user',value:two},{name:'amount',value:9000}],5),/足りません/);
 assert.match(await give([{name:'user',value:one},{name:'amount',value:1000}],6,two),/プレゼントしました/,'the receiver can give it on');
 assert.equal(bal(one),9500);assert.equal(bal(two),500);
 // No fixed cap: more than the former 10,000 KP goes through in one gift.
 f.sql.prepare("INSERT INTO kp_ledger(id,guild,user,delta,kind,at) VALUES('seed-big',?,?,250000,'grant',0)").run(guild,one);
 assert.match(await give([{name:'user',value:two},{name:'amount',value:250000}],9),/250,000 KP/);
 assert.equal(bal(one),9500);assert.equal(bal(two),250500);
 // 借KP: the giver cannot give while owing.
 f.sql.prepare('INSERT INTO kp_debts(guild,user,amount,since) VALUES(?,?,300,0)').run(guild,one);
 assert.match(await give([{name:'user',value:two},{name:'amount',value:100}],7),/借KP/);assert.equal(bal(two),250500);
});

test('private /spike status and /spike hint select the requested role and charge exactly once',async()=>{
 const f=await fixture();
 const status={...interaction('spike'),data:{name:'spike',options:[{type:1,name:'status'}]}};
 const view=await runKpCommand(f.env,status,mapping);
 assert.match(view,/\*\*Duelist\*\* 0\/18/);assert.match(view,/🔒 未公開/);
 assert.doesNotMatch(view,/15キル以上/);
 const hint={...interaction('spike'),data:{name:'spike',options:[{type:1,name:'hint',options:[{name:'role',type:3,value:'Duelist'}]}]}};
 const first=await runKpCommand(f.env,hint,mapping);
 assert.match(first,/10,000 KP/);
 assert.equal(f.sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(one)?.balance,0);
 const repeated=await runKpCommand(f.env,hint,mapping);
 assert.match(repeated,/購入済み/);
 assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM kp_ledger WHERE kind='spike-hint'").get()?.n,1);
 const after=await runKpCommand(f.env,status,mapping);
 assert.match(after,/15キル以上/);
 assert.doesNotMatch(after,/7アシスト以上/,'unbought role condition stays hidden');
});

test('/spike status user: only the owner ID sees another member, with every real trial and the Controller run',async()=>{
 const f=await fixture();
 const {ensureSpikeAwakening}=await import('../src/spike-awakening.ts');await ensureSpikeAwakening(f.env);
 const {initialSpikeProfile}=await import('../src/spikerush-growth.ts');
 const roster=(await import('../spikerush-roster.json',{with:{type:'json'}})).default as {agents:Array<{id:string;name:string;role:string}>};
 const controllers=roster.agents.filter(a=>a.role==='Controller');
 const profile={...initialSpikeProfile(),games:3,trials:{duelist:false,initiator:true,controllerWins:[],controllerWinCounts:{},controllerKdAgents:[],controllerStreak:[controllers[0].id,controllers[1].id],controllerTrialVersion:3,sentinel:false}};
 const puuid=String(f.sql.prepare('SELECT puuid FROM kp_accounts WHERE user=?').get(two)!.puuid);
 f.sql.prepare('INSERT INTO spike_profiles(guild,puuid,user,data,version) VALUES(?,?,?,?,1)').run(guild,puuid,two,JSON.stringify(profile));
 const owner='606119536697278464';
 const look=(viewer:string,target:string=two,permissions='0')=>runKpCommand(f.env,{...interaction('spike',viewer),member:{permissions,user:{id:viewer}},data:{name:'spike',options:[{type:1,name:'status',options:[{name:'user',type:6,value:target}]}]}} as Parameters<typeof runKpCommand>[1],mapping);
 assert.match(await look(one),/運営だけが見られます/,'a member cannot look at someone else');
 assert.match(await look(one,two,'8'),/運営だけが見られます/,'server administrators other than the owner cannot either');
 const view=await look(owner);
 assert.match(view,new RegExp(`管理者ビュー.*<@${two}>`));
 assert.ok(view.length<1950,'fits in one Discord message');
 assert.match(view,/15キル以上/,'every real trial is shown even without hints');
 assert.match(view,new RegExp(`判定：2/7（連続中：${controllers[0].name}→${controllers[1].name}）`));
 assert.match(view,new RegExp(`残りのコントローラー：${controllers.slice(2).map(a=>a.name).join('・')}`));
 assert.match(view,/Initiator[\s\S]*判定：達成/);
 assert.match(await look(owner,'100000000000000199'),/紐付いていない/);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM spike_hint_unlocks').get()!.n,0,'nothing is bought or changed');
 assert.equal(f.sql.prepare('SELECT version FROM spike_profiles WHERE puuid=?').get(puuid)!.version,1);
});

test('/kpgrant LOOP代替は確定した報酬を一度だけ与え、後日のLOOP受領でも再入金しない',async()=>{
 const f=await fixture(),cat='100000000000000104';
 const grant=(n:number,amount:number,milestone:string)=>runKpCommand(f.env,{...interaction('kpgrant',one,[
  {name:'user',value:cat},{name:'amount',value:amount},{name:'reason',value:'引継ぎ補填'},{name:'loop_milestone',value:milestone}
 ]),id:id(T0,n)},mapping);
 assert.match(await grant(10,50000,'chapter.1'),/LOOP chapter.1 代替/);
 assert.equal(f.sql.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').get(guild,cat)?.balance,50000);
 assert.match(await grant(11,50000,'chapter.1'),/すでに支給済み/);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM kp_ledger WHERE user=?').get(cat)?.n,1);
 const receipt=f.sql.prepare('SELECT id,evidence,amount FROM kp_loop_events WHERE user=?').get(cat)!;
 assert.equal(receipt.id,`loop:${guild}:${cat}:chapter.1`);
 assert.equal(receipt.amount,50000);
 assert.match(String(receipt.evidence),/^manual-grant:/);
 // The signed LOOP endpoint uses the same UNIQUE(guild,user,milestone); duplicate attempts are no-ops.
 f.sql.prepare('INSERT INTO kp_loop_events(id,guild,user,milestone,evidence,amount,completed_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(guild,user,milestone) DO NOTHING')
  .run(receipt.id,guild,cat,'chapter.1','clear_id',50000,T0);
 assert.equal(f.sql.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').get(guild,cat)?.balance,50000);
 assert.match(await grant(12,1000,'chapter.2'),/正確に入力/);
 assert.match(await grant(13,300000,'chapter.2'),/LOOP chapter.2 代替/);
 assert.equal(f.sql.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').get(guild,cat)?.balance,350000);
});


test('rank slash commands return an image card and public ranks stay read only, without creating a viewer wallet',async()=>{
 const f=await fixture(),{escalationPowerStatement,ESCALATION_RATING_POLICY}=await import('../src/escalation-rating.ts');
 for(let n=0;n<3;n++){
  const id='rank-slash-'+n;await f.env.DB.batch([
   f.env.DB.prepare('INSERT INTO kp_events VALUES(?,?,?,?,?,?,?,?,?,?)').bind(id,guild,one,'p-one',id,'escalation','win',0,ESCALATION_RATING_POLICY,T0+n),
   escalationPowerStatement(f.env,{id,guild,user:one,outcome:'win'},{act:{id:'a',name:'e11a1',episode:'e11',startedAt:T0+n,endedAt:T0+n+1},performance:0}),
  ]);
 }
 const extra:{embeds?:any[]}={};const own={...interaction('kp'),data:{name:'esca',options:[{type:1,name:'rank'}]}};
 const before=f.sql.prepare('SELECT COUNT(*) n FROM kp_ledger').get()!.n;
 assert.match(await runKpCommand(f.env,own,mapping,extra),/プラチナ Ⅰ/);assert.equal(extra.embeds![0].title,'プラチナ Ⅰ');assert.match(extra.embeds![0].thumbnail.url,/platinum-1\.png\?art=3$/);assert(!JSON.stringify(extra).includes('mmr'));
 const other={...interaction('kp',newUser),data:{name:'esca',options:[{type:1,name:'rank',options:[{type:6,name:'user',value:one}]}]}};
 assert.match(await runKpCommand(f.env,other,mapping,{}),/プラチナ Ⅰ/);assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM kp_wallets WHERE user=?').get(newUser)!.n,0);
 const board={...interaction('kp',newUser),data:{name:'esca',options:[{type:1,name:'ranking'}]}};assert.match(await runKpCommand(f.env,board,mapping,extra),/プラチナ Ⅰ/);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM kp_ledger').get()!.n,before);
 f.sql.prepare('UPDATE kp_escalation_ratings SET rating=650').run();
 const id='rank-poor-loss';await f.env.DB.batch([
  f.env.DB.prepare('INSERT INTO kp_events VALUES(?,?,?,?,?,?,?,?,?,?)').bind(id,guild,one,'p-one',id,'escalation','loss',0,ESCALATION_RATING_POLICY,T0+10),
  escalationPowerStatement(f.env,{id,guild,user:one,outcome:'loss'},{act:{id:'a',name:'e11a1',episode:'e11',startedAt:T0+10,endedAt:T0+11},performance:0,rrPerformance:-5}),
 ]);
 const afterEvent=f.sql.prepare('SELECT COUNT(*) n FROM kp_ledger').get()!.n;
 await runKpCommand(f.env,own,mapping,extra);const field=extra.embeds![0].fields.find((f:any)=>f.name==='直前の試合');assert.match(field.value,/-25 RR/);assert.match(field.value,/成績補正-5/);assert(!field.value.includes('＋-'));assert(extra.embeds![0].fields.some((f:any)=>f.name==='毎試合の評価'));
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM kp_ledger').get()!.n,afterEvent);
 f.sql.prepare('UPDATE kp_escalation_ratings SET rating=600,rank_shields=2').run();
 const shieldId='rank-shield-loss';await f.env.DB.batch([
  f.env.DB.prepare('INSERT INTO kp_events VALUES(?,?,?,?,?,?,?,?,?,?)').bind(shieldId,guild,one,'p-one',shieldId,'escalation','loss',0,ESCALATION_RATING_POLICY,T0+20),
  escalationPowerStatement(f.env,{id:shieldId,guild,user:one,outcome:'loss'},{act:{id:'a',name:'e11a1',episode:'e11',startedAt:T0+20,endedAt:T0+21},performance:0}),
 ]);
 const shieldLedger=f.sql.prepare('SELECT COUNT(*) n FROM kp_ledger').get()!.n;
 await runKpCommand(f.env,own,mapping,extra);const shield=extra.embeds![0].fields.find((f:any)=>f.name==='🛡️ ランクシールド');assert.match(shield.value,/1\/2/);assert.match(shield.value,/1枚使用/);assert.match(extra.embeds![0].fields.find((f:any)=>f.name==='直前の試合').value,/0 RR/);assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM kp_ledger').get()!.n,shieldLedger);

 const malformed={...other,data:{name:'esca',options:[{type:1,name:'rank',options:[{type:3,name:'user',value:one}]}]}};assert.match(await runKpCommand(f.env,malformed,mapping),/メンバーを選んで/);
});
test('only exact rank leaderboard is public; personal rank and malformed targets remain private',async()=>{
 const {isEscalationRanking}=await import('../src/escalation-rank-command.ts');
 assert(isEscalationRanking({data:{name:'esca',options:[{type:1,name:'ranking'}]}}));
 for(const option of [{type:1,name:'rank'},{type:3,name:'ranking'},{type:1,name:'ranking',options:[{}]}])assert.equal(isEscalationRanking({data:{name:'esca',options:[option]}}),false);
});


test('KP metadata keeps only finance subcommands while /esca owns rank and ranking; cached old rank commands migrate privately',async()=>{
 const esca=kpCommands.find(c=>c.name==='esca')!;assert.deepEqual(esca.options.map(o=>o.name),['rank','ranking','ticket']);
 assert.deepEqual(kpCommands[0].options.map(o=>o.name),['balance','ranking','bets']);
 const f=await fixture();const old={...interaction('kp'),data:{name:'kp',options:[{type:1,name:'rank'}]}};
 assert.match(await runKpCommand(f.env,old,mapping),/\/esca rank/);assert(!isKpRanking(old));
});
