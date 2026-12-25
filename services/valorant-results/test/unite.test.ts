import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {URL as NodeURL} from 'node:url';
import {readFileSync,readdirSync} from 'node:fs';
import {initializeKp,syncKpAccounts} from '../src/kp.ts';
import type {KpMapping} from '../src/kp.ts';
import {parseUnite,uniteUid,monitorUnite,uniteJa,unitePost,linkOwnUnite,longestAgo,uniteStatus,UNITE_WIN,UNITE_LOSS} from '../src/unite.ts';
import {generateKeyPairSync,randomBytes,createCipheriv,publicEncrypt,constants} from 'node:crypto';
// @ts-expect-error The shared pure table has no TypeScript declarations.
import {UNITE_POKEMON,UNITE_POKEMON_KP,UNITE_ROLES,unitePokemon,unitePokemonBonus} from '../../../js/unite-bonus.js';
import type {UniteEnv,UniteMatch} from '../src/unite.ts';
import {runKpCommand} from '../src/kp-slash.ts';
const guild='100000000000000100',one='100000000000000101',two='100000000000000102',cat='100000000000000104';
const mapping:KpMapping={guildId:guild,accounts:[{riotId:'One#JP1',discordUserId:one},{riotId:'Two#JP1',discordUserId:two}]};
const T0=Date.parse('2026-10-28T22:00:00+09:00'),UID='10715117730671753501';
/** A UniteAPI match card with the same structure as the live site, made-up values. */
function card(m:Partial<UniteMatch>&{ago?:string;purple?:boolean}={}){
 const v={win:true,surrendered:false,map:'Theia Sky Ruins (Groudon)',party:'Trio',pokemon:'Pikachu',level:14,ours:400,theirs:250,ko:5,ast:7,int:1,dmg:'60k',tkn:'40k',heal:'5k',ago:'3 minutes ago',...m};
 const stat=(n:string,p:string,l:string)=>`<div class="flex flex-col"><span class="text-sm">${n}</span><span class="text-[10px]">${p}</span><span class="text-[9px]">${l}</span></div>`;
 return `<div class="group relative w-full min-h-[95px] overflow-hidden px-3 py-3.5 rounded-lg border border-border/40 border-l-[3px] border-l-${v.win?'emerald':'red'}-500 flex"><div class="flex"><div class="flex flex-col"><span class="text-sm font-medium">${v.ago}</span><div><span class="text-xs" title="${v.map}">${v.map}</span></div><div><span class="text-xs">${v.party}</span></div>${v.surrendered?'<span>Surrendered</span>':''}</div><div class="relative"><img alt="${v.pokemon}" src="/x.png"/><div class="absolute">${v.level}</div></div><div><img alt="Skill A" src="/s.png"/></div><div class="flex flex-col">${(v.purple??true)?`<div class="text-sm rounded leading-none ${v.win?'text-purple-400 bg-purple-500/10':'text-muted-foreground'}">${v.ours}</div><div class="text-[10px] leading-none">vs</div><div class="text-sm rounded leading-none ${v.win?'text-muted-foreground':'text-orange-400 bg-orange-500/10'}">${v.theirs}</div>`:`<div class="text-sm rounded leading-none ${v.win?'text-muted-foreground':'text-purple-400 bg-purple-500/10'}">${v.theirs}</div><div class="text-[10px] leading-none">vs</div><div class="text-sm rounded leading-none ${v.win?'text-orange-400 bg-orange-500/10':'text-muted-foreground'}">${v.ours}</div>`}</div><div><span>${v.ko}</span><span>/</span><span>${v.ast}</span><span>/</span><span>${v.int}</span></div><div><span>KO</span><span>AST</span><span>INT</span></div>${stat(v.dmg,'20%','DMG')}${stat(v.tkn,'30%','TKN')}${stat(v.heal,'2%','HEAL')}</div></div>`;
}
const page=(cards:string[],name='テスト選手')=>`<html><head><title>${name} - UniteAPI</title></head><body><div>Battles</div>${cards.join('')}</body></html>`;
async function fixture(){
 const sql=new DatabaseSync(':memory:');
 for(const file of readdirSync(new NodeURL('../migrations/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new NodeURL('../migrations/'+file,import.meta.url),'utf8'));
 class Query{text:string;values:unknown[];constructor(text:string,values:unknown[]=[]){this.text=text;this.values=values;}bind(...values:unknown[]){return new Query(this.text,values);}first(){return sql.prepare(this.text).get(...this.values as never[])??null;}all(){return {results:sql.prepare(this.text).all(...this.values as never[])};}run(){return {meta:{changes:Number(sql.prepare(this.text).run(...this.values as never[]).changes)}};}}
 const env:UniteEnv={KP_BOOTSTRAP_PRIVATE_KEY:'fixture-key',DISCORD_WEBHOOK_URL:'https://discord.com/api/webhooks/9/result',KP_EARNINGS_WEBHOOK_URL:'https://discord.com/api/webhooks/1/token',DB:{prepare:(text:string)=>new Query(text),batch:(queries:Query[])=>{sql.exec('BEGIN');try{const rows=queries.map(q=>q.run());sql.exec('COMMIT');return rows;}catch(error){sql.exec('ROLLBACK');throw error;}}}as unknown as D1Database};
 sql.prepare('INSERT INTO tracked_players VALUES(?,?,?,?)').run('One#JP1','p-one','ap',0);sql.prepare('INSERT INTO tracked_players VALUES(?,?,?,?)').run('Two#JP1','p-two','ap',0);
 await initializeKp(env,mapping);await syncKpAccounts(env,mapping);
 let html=page([card()]);const sent:string[]=[],reads:string[]=[];
 const request=(async(input:RequestInfo|URL,init?:RequestInit)=>{const url=String(input);
  if(url.startsWith('https://discord.com/')){sent.push(JSON.parse(String(init?.body)).content);return Response.json({id:'100000000000000001'});}
  reads.push(url);return new Response(html);}) as typeof fetch;
 const balance=(user:string)=>Number(sql.prepare('SELECT balance FROM kp_wallets WHERE user=?').get(user)?.balance??0);
 return {env,sql,request,sent,reads,balance,set:(h:string)=>{html=h;}};
}
const link=(f:Awaited<ReturnType<typeof fixture>>,user:string,profile:string,n=1)=>runKpCommand(f.env,{id:String((BigInt(T0)-1420070400000n)<<22n|BigInt(n)),guild_id:guild,member:{user:{id:one}},data:{name:'unitelink',options:[{name:'user',value:user},{name:'profile',value:profile}]}},mapping);

test('profile links and ids are accepted; anything else is not',()=>{
 assert.equal(uniteUid('https://uniteapi.dev/p/'+UID),UID);assert.equal(uniteUid('https://uniteapi.dev/en/p/'+UID+'/'),UID);assert.equal(uniteUid(UID),UID);
 for(const bad of ['https://evil.example/p/'+UID,'R63R6P5','','https://uniteapi.dev/p/abc'])assert.equal(uniteUid(bad),null);
});
test('the page is read into matches; private and unknown profiles are told apart',()=>{
 const p=parseUnite(page([card({win:false,surrendered:true,ko:0,pokemon:'Mr. Mime',ago:'21 minutes ago'}),card()]))!;
 assert.equal(p.name,'テスト選手');assert.equal(p.matches.length,2);
 assert.deepEqual(p.matches[0],{win:false,surrendered:true,map:'Theia Sky Ruins (Groudon)',party:'Trio',pokemon:'Mr. Mime',level:14,ours:400,theirs:250,ko:0,ast:7,int:1,dmg:'60k',tkn:'40k',heal:'5k'});
 assert.deepEqual(parseUnite('<title>Private Profile</title>'),{name:'',private:true,matches:[]});
 assert.equal(parseUnite('<title>Player Not Found - UniteAPI</title>'),null);
 assert.equal(parseUnite(page([card().replace('>vs<','><')])),null,'a changed layout is not guessed at');
 // The page shows purple vs orange with the winner coloured: our side depends on the result, not the order.
 for(const purple of [true,false])for(const win of [true,false]){
  const [m]=parseUnite(page([card({win,purple,ours:win?300:120,theirs:win?150:400})]))!.matches;
  assert.deepEqual([m.ours,m.theirs],[win?300:120,win?150:400],`${purple?'purple':'orange'} ${win?'win':'loss'}`);
 }
});
test('linking records what is already there; later games are posted once and settled in KP',async()=>{
 const f=await fixture();
 assert.match(await link(f,'ねこ','x'),/指定してください/);
 assert.match(await link(f,`<@${cat}>`,'https://uniteapi.dev/p/'+UID,2),/結び付けました/);
 await monitorUnite(f.env,T0,f.request,mapping);
 assert.equal(f.reads.length,1);assert.equal(f.sent.length,0,'the first read posts nothing');assert.equal(f.balance(cat),0);
 await monitorUnite(f.env,T0+60_000,f.request,mapping);assert.equal(f.reads.length,1,'one profile at most every two minutes');
 f.set(page([card({win:false,surrendered:true,ko:0,ours:150,theirs:380}),card({pokemon:'Absol',ko:12}),card()]));
 await monitorUnite(f.env,T0+3*60_000,f.request,mapping);
 assert.equal(f.sent.length,2);
 assert.match(f.sent[0],/テスト選手｜ポケモンユナイト ランクマ 勝利/);assert.match(f.sent[0],/🗯️ KO 12。/);assert.match(f.sent[0],/\+8,600 KP/);assert.match(f.sent[0],/チーム貢献 \+1600 KP/);
 assert.match(f.sent[1],/敗北\*\*（降参）/);assert.equal(f.sent[1].split('\n').filter(l=>l.startsWith('🗯️')).length,3);
 assert.match(f.sent[1],new RegExp(`−${UNITE_LOSS} KP`));
 assert.equal(f.balance(cat),UNITE_WIN+1600+UNITE_POKEMON_KP.mark-UNITE_LOSS,'the performance-boosted win is credited before the later loss');
 await monitorUnite(f.env,T0+6*60_000,f.request,mapping);assert.equal(f.sent.length,2,'the same games are not posted again');
 assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM kp_ledger WHERE kind='unite'").get()!.n,2);
});
test('a private profile or a failed read is recorded and posts nothing',async()=>{
 const f=await fixture();await link(f,cat,UID);f.set('<title>Private Profile</title>');
 await monitorUnite(f.env,T0,f.request,mapping);
 assert.equal(f.sql.prepare('SELECT error FROM unite_links').get()!.error,'private_profile');assert.equal(f.sent.length,0);
});
test('a loss with nothing in the wallet takes nothing from it and owes the loss as 借KP',async()=>{
 const f=await fixture();await link(f,cat,UID);await monitorUnite(f.env,T0,f.request,mapping);
 f.set(page([card({win:false}),card()]));await monitorUnite(f.env,T0+3*60_000,f.request,mapping);
 assert.equal(f.balance(cat),0);assert.equal(f.sent.length,1);
 const owed=Number(f.sql.prepare('SELECT amount FROM kp_debts WHERE user=?').get(cat)?.amount??0);
 assert.ok([0,UNITE_LOSS,UNITE_LOSS*2].includes(owed),String(owed));
 if(owed)assert.match(f.sent[0],new RegExp(`💸 ±0 KP.*借KP \\+${owed}`));
});
test('every roast list is distinct, and a loss post never repeats a line',()=>{
 const v=JSON.parse(readFileSync(new NodeURL('../unite-voice.json',import.meta.url),'utf8'));
 for(const key of ['win','loss','surrendered','noKo','bigKo'])assert.equal(new Set(v[key]).size,v[key].length,key);
 assert.ok(v.win.length>=15&&v.loss.length>=30);
});
test('posts use Japanese names: Pokemon, stage and party size; roast lines name the Pokemon',()=>{
 assert.deepEqual(uniteJa({pokemon:'Eldegoss',map:'Theia Sky Ruins (Groudon)',party:'Trio'}),{pokemon:'ワタシラガ',map:'テイア蒼空遺跡（グラードン）',party:'トリオ',boss:'グラードン'});
 assert.deepEqual(uniteJa({pokemon:'Brand New Mon',map:'New Stadium',party:'Five'}),{pokemon:'Brand New Mon',map:'New Stadium',party:'Five',boss:'終盤のボス'},'unknown names stay as they are');
 const [m]=parseUnite(page([card({win:false,pokemon:'Crustle'})]))!.matches;
 const posts=Array.from({length:40},(_,i)=>unitePost('テスト選手',String(i),m,-50));
 assert.ok(posts.every(p=>p.includes('-# イワパレス Lv14・テイア蒼空遺跡（グラードン）・トリオ')&&!/\{pokemon\}|\{boss\}|Crustle|ザップドス|サンダー|レックウザ|カイオーガ/.test(p)));
 assert.ok(posts.some(p=>/🗯️ .*イワパレス/.test(p)),'some roast lines name the Pokemon');
});

test('Unite streak payouts grow to the cap, reset on opposite result, and do not infer missing history',async()=>{
 const {uniteQuote}=await import('../src/unite-rewards.ts');
 const {luckFor}=await import('../src/luck.ts');
 const seed=Array.from({length:100},(_,i)=>'streak-'+i).find(s=>!luckFor('unite:'+s))!;
 let wins=0,losses=0;
 for(const expected of [4000,5000,6000,7000,8000,8000]){const q=uniteQuote(true,wins,losses,seed);assert.equal(q.net,expected);({wins,losses}=q);}
 for(const expected of [-100,-200,-300,-400,-500,-500]){const q=uniteQuote(false,wins,losses,seed);assert.equal(q.net,expected);({wins,losses}=q);}
 assert.equal(uniteQuote(true,wins,losses,seed).base,4000);
 assert.equal(uniteQuote(true,5,0,seed,true).base,4000,'a history gap starts a new observed streak');
});
test('failed Unite credit leaves the cursor and streak untouched; retry pays once and queues the post',async()=>{
 const f=await fixture();await link(f,cat,UID);await monitorUnite(f.env,T0,f.request,mapping);
 const seen=f.sql.prepare('SELECT seen FROM unite_links').get()!.seen;
 f.set(page([card({pokemon:'Absol',ko:12}),card()]));
 f.sql.exec("CREATE TRIGGER unite_fail BEFORE INSERT ON kp_ledger WHEN NEW.kind='unite' BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
 await assert.rejects(monitorUnite(f.env,T0+3*60000,f.request,mapping));
 assert.equal(f.sql.prepare('SELECT seen FROM unite_links').get()!.seen,seen);
 assert.equal(f.sql.prepare('SELECT wins FROM unite_streaks').get()!.wins,0);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_rewards').get()!.n,0);
 f.sql.exec('DROP TRIGGER unite_fail');await monitorUnite(f.env,T0+6*60000,f.request,mapping);
 const balance=f.balance(cat);assert.ok(balance>=2000);assert.equal(f.sql.prepare('SELECT wins FROM unite_streaks').get()!.wins,1);
 await monitorUnite(f.env,T0+9*60000,f.request,mapping);assert.equal(f.balance(cat),balance);assert.equal(f.sent.length,1);
});
test('more than three newly observed Unite games are processed oldest first without dropping games',async()=>{
 const f=await fixture();await link(f,cat,UID);await monitorUnite(f.env,T0,f.request,mapping);
 f.set(page([card({ko:14}),card({ko:13}),card({ko:12}),card({ko:11}),card()]));
 await monitorUnite(f.env,T0+3*60000,f.request,mapping);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_rewards').get()!.n,4);
 assert.equal(f.sql.prepare('SELECT wins FROM unite_streaks').get()!.wins,4);
 assert.equal(f.sent.length,4);
});
test('a page that no longer matches the saved history pays nothing and starts a new baseline',async()=>{
 const f=await fixture();await link(f,cat,UID);await monitorUnite(f.env,T0,f.request,mapping);
 // The old card is gone and five unknown games appear (a format change or replaced history): none of them is paid.
 f.set(page([card({ko:21}),card({ko:22}),card({ko:23}),card({ko:24}),card({ko:25})]));
 await monitorUnite(f.env,T0+3*60000,f.request,mapping);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_rewards').get()!.n,0);assert.equal(f.balance(cat),0);assert.equal(f.sent.length,0);
 assert.equal(f.sql.prepare('SELECT error FROM unite_links').get()!.error,'history_gap');
 const {healthReport}=await import('../src/health.ts');assert.equal((await healthReport(f.env,guild,T0)).backlog.uniteErrors,1);
 // The next real game after the new baseline is paid as the first of a streak, and the gap mark clears.
 f.set(page([card({ko:26}),card({ko:21}),card({ko:22}),card({ko:23}),card({ko:24})]));
 await monitorUnite(f.env,T0+6*60000,f.request,mapping);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_rewards').get()!.n,1);assert.equal(f.sql.prepare('SELECT wins FROM unite_streaks').get()!.wins,1);
 assert.equal(f.sql.prepare('SELECT error FROM unite_links').get()!.error,null);
});
test('two games with identical stats do not stop the profile; each fingerprint is paid once',async()=>{
 const f=await fixture();await link(f,cat,UID);await monitorUnite(f.env,T0,f.request,mapping);
 f.set(page([card({ko:31}),card({ko:0,ast:0}),card({ko:0,ast:0}),card()]));
 await monitorUnite(f.env,T0+3*60000,f.request,mapping);
 assert.equal(f.sql.prepare('SELECT error FROM unite_links').get()!.error,null);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_rewards').get()!.n,2);assert.equal(f.sent.length,2);
 f.set(page([card({ko:32}),card({ko:31}),card({ko:0,ast:0}),card({ko:0,ast:0}),card()]));
 await monitorUnite(f.env,T0+6*60000,f.request,mapping);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_rewards').get()!.n,3,'later reads keep going');
});

test('Unite win bonuses reward attackers, supporters, tankers and team score without stacking roles',async()=>{
 const {uniteQuote}=await import('../src/unite-rewards.ts');
 const {luckFor,applyLuck}=await import('../src/luck.ts');
 const seed=Array.from({length:200},(_,i)=>'bonus-'+i).find(x=>!luckFor('unite:'+x))!;
 const stats={ko:5,ast:7,ours:350,theirs:230,heal:'5k',tkn:'40k',surrendered:false};
 assert.equal(uniteQuote(true,0,0,seed,false,stats).net,4000);
 assert.equal(uniteQuote(true,0,0,seed,false,{...stats,ko:12}).net,5600,'19 combined assists+KOs add 1600 KP');
 assert.equal(uniteQuote(true,0,0,seed,false,{...stats,ko:20,ast:12}).net,7000,'25+ actions add 3000 KP once');
 assert.equal(uniteQuote(true,0,0,seed,false,{...stats,ko:0,ast:11}).net,5600,'supporter with 11 assists is rewarded');
 assert.equal(uniteQuote(true,0,0,seed,false,{...stats,ko:0,ast:0,heal:'65.5k'}).net,5600,'healer gets support credit');
 assert.equal(uniteQuote(true,0,0,seed,false,{...stats,ko:0,ast:0,tkn:'121k'}).net,7000,'tank can earn the upper support bonus');
 const elite=uniteQuote(true,0,0,seed,false,{...stats,ko:23,ast:18,ours:500,theirs:100,heal:'140k',tkn:'180k'});
 assert.equal(elite.net,8200,'3000 contribution + 1200 victory margin: at most +4200 KP');
 assert.match(elite.note,/大差勝利/);
 assert.equal(uniteQuote(true,0,0,seed,false,{...stats,ko:0,ast:0,heal:'invalid'}).net,4000,'garbled stat text never grants KP');
 assert.equal(uniteQuote(true,0,0,seed,false,{...stats,ko:-10,ast:20}).net,4000,'invalid statistics do not pay');
 assert.equal(uniteQuote(true,0,0,seed,false,{...stats,ko:23,ast:18,ours:500,theirs:100}).net,8200,'server-known performance is stable');
 const lucky='unite:'+seed;
 assert.equal(uniteQuote(true,1,0,seed,false,stats).net,applyLuck(5000,luckFor(lucky)));
});
test('Unite close losses and active play reduce losses but cannot pay for throwing matches',async()=>{
 const {uniteQuote}=await import('../src/unite-rewards.ts');
 const {luckFor}=await import('../src/luck.ts');
 const seed=Array.from({length:200},(_,i)=>'loss-bonus-'+i).find(x=>!luckFor('unite:'+x))!;
 const stats={ko:15,ast:12,ours:420,theirs:450,heal:'15k',tkn:'45k',surrendered:false};
 const first=uniteQuote(false,0,0,seed,false,stats);
 assert.equal(first.base,-100);assert.equal(first.net,-50,'first loss must remain a loss');
 assert.match(first.note,/損失50 KP軽減/);
 assert.equal(uniteQuote(false,0,4,seed,false,stats).net,-300,'last streak penalty -500 eased by 200');
 assert.equal(uniteQuote(false,0,4,seed,false,{...stats,surrendered:true}).net,-400,'surrendered losses are not close-loss bonus eligible');
 assert.equal(uniteQuote(false,0,4,seed,false,{...stats,ko:0,ast:0,ours:100,theirs:500}).net,-500);
 for(let i=0;i<5;i++){
  const r=uniteQuote(false,0,i,seed,false,stats);assert.ok(r.net<0,'loss cannot produce a positive profit');
 }
});
test('Unite performance bonus settles and retries once without extra wallet mutations',async()=>{
 const f=await fixture();await link(f,cat,UID);await monitorUnite(f.env,T0,f.request,mapping);
 f.set(page([card({ko:12,ast:9,ours:500,theirs:200,heal:'75k'}),card()]));
 await monitorUnite(f.env,T0+3*60000,f.request,mapping);
 const first=f.balance(cat);
 assert.ok(first>=4000,'performance credit should exceed the regular win');
 assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM kp_ledger WHERE kind='unite'").get()!.n,1);
 assert.match(f.sent[0],/大差勝利/);
 await monitorUnite(f.env,T0+6*60000,f.request,mapping);
 assert.equal(f.balance(cat),first,'same match is not paid again');
 assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM unite_rewards").get()!.n,1);
});

test('Rock Tomb + Stealth Rock build is only recognized from both UniteAPI move labels',()=>{
 const selected=card({pokemon:'Crustle',ast:8,ko:1,int:2,dmg:'51k'}).replace('<img alt="Skill A" src="/s.png"/>','<img alt="Rock Tomb+" src="/r.png"/><img alt="Stealth Rock+" src="/s.png"/>');
 const one=parseUnite(page([selected]))!.matches[0];
 assert.equal(one.pokemon,'Crustle');
 assert.equal(one.rockBuild,true,'both move labels must be verified');
 assert.equal(parseUnite(page([selected.replace('Stealth Rock+','X-Scissor')]))!.matches[0].rockBuild,undefined);
 assert.equal(parseUnite(page([selected.replace('Rock Tomb+','Shell Smash')]))!.matches[0].rockBuild,undefined);
 assert.equal(parseUnite(page([selected.replace('Crustle','Pikachu')]))!.matches[0].rockBuild,undefined);
 assert.equal(parseUnite(page([selected.replace('Rock Tomb+','がんせきふうじ').replace('Stealth Rock+','ステルスロック')]))!.matches[0].rockBuild,true);
});
test('Crustle rock-wall and stealth-zone support earn KP even when KOs are few',async()=>{
 const {uniteQuote}=await import('../src/unite-rewards.ts');
 const {luckFor}=await import('../src/luck.ts');
 const seed=Array.from({length:300},(_,i)=>'rockbuild-'+i).find(x=>!luckFor('unite:'+x))!;
 const support={pokemon:'Crustle',rockBuild:true,ko:1,ast:5,int:1,ours:350,theirs:250,dmg:'36k',tkn:'45k',heal:'4k',surrendered:false};
 const wall=uniteQuote(true,0,0,seed,false,support);
 assert.equal(wall.net,8000,'4000 base + 3000 for team control + 1000 for a Crustle win; low KO is fine');
 assert.match(wall.note,/岩壁＆ステロ支援/);
 const elite=uniteQuote(true,0,0,seed,false,{...support,ko:2,ast:9,int:2,dmg:'55k',tkn:'62k',ours:520,theirs:250});
 assert.equal(elite.net,12800,'4000 base + 4600 zone control + 1200 victory margin + 3000 for the Crustle mark (8 assists)');
 assert.match(elite.note,/がんせき封鎖・ステロ制圧/);
 const ordinaryCrustle=uniteQuote(true,0,0,seed,false,{...support,rockBuild:false});
 assert.equal(ordinaryCrustle.net,7400,'when moves are unknown, verified defensive stats still earn +2400');
 const other=uniteQuote(true,0,0,seed,false,{...support,pokemon:'Pikachu'});
 assert.equal(other.net,5000,'the rock bonuses do not leak: another Pokemon gets only its own');
 const lost=uniteQuote(false,0,4,seed,false,{...support,ast:9,int:2,dmg:'55k',tkn:'62k',ours:220,theirs:280});
 assert.equal(lost.net,-100,'loss -500 reduced by 100 contribution, 100 rock skill, 100 close match, 100 own mark');
 assert.ok(lost.net<0,'loss never pays out');
});
test('verified Crustle move build goes through monitoring and remains exactly-once',async()=>{
 const f=await fixture();await link(f,cat,UID);await monitorUnite(f.env,T0,f.request,mapping);
 const game=card({pokemon:'Crustle',ko:1,ast:9,int:2,dmg:'55k',tkn:'63k',ours:520,theirs:250}).replace('<img alt="Skill A" src="/s.png"/>','<img alt="Rock Tomb" src="/r.png"/><img alt="Stealth Rock" src="/s.png"/>');
 f.set(page([game,card()]));
 await monitorUnite(f.env,T0+3*60000,f.request,mapping);
 assert.match(f.sent[0],/がんせき封鎖・ステロ制圧/);
 const {uniteQuote}=await import('../src/unite-rewards.ts');
 const {matchKey}=await import('../src/unite.ts');
 const m=parseUnite(page([game]))!.matches[0];
 const expected=uniteQuote(true,0,0,UID+':'+matchKey(m),false,{pokemon:m.pokemon,rockBuild:m.rockBuild===true,ko:m.ko,ast:m.ast,int:m.int,ours:m.ours,theirs:m.theirs,dmg:m.dmg,heal:m.heal,tkn:m.tkn,surrendered:m.surrendered});
 assert.equal(f.balance(cat),expected.net,'settlement applies the build bonus once, even if common luck applies');
 const before=f.balance(cat);
 await monitorUnite(f.env,T0+6*60000,f.request,mapping);
 assert.equal(f.balance(cat),before);
 assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM unite_rewards").get()!.n,1);
});
test('an equipped ユナイト relic adds to a newly settled win once',async()=>{
 const {NORMAL_RELIC_BY_ID}=await import('../src/relic-catalog.ts');
 const f=await fixture();
 await link(f,`<@${cat}>`,'https://uniteapi.dev/p/'+UID,2);
 await monitorUnite(f.env,T0,f.request,mapping);
 const def=NORMAL_RELIC_BY_ID.get('normal.unite.transcendent')!;
 f.sql.prepare('INSERT OR IGNORE INTO kp_wallets(guild,user) VALUES(?,?)').run(guild,cat);
 f.sql.prepare('INSERT OR REPLACE INTO kp_state(guild,user,data) VALUES(?,?,?)').run(guild,cat,JSON.stringify({cash:0,relics:{totalSummons:1,equipped:[def.id],items:{[def.id]:{...def,origin:'normal',count:1}}}}));
 f.set(page([card({pokemon:'Absol',ko:12}),card()]));
 await monitorUnite(f.env,T0+3*60_000,f.request,mapping);
 const relic=Number(f.sql.prepare("SELECT COALESCE(SUM(delta),0) n FROM kp_ledger WHERE kind='relic' AND user=?").get(cat)!.n);
 assert.ok(relic>0,'the transcendent ユナイト relic pays on a win');
 const receipt=f.sql.prepare('SELECT id,fingerprint,at,net FROM unite_rewards WHERE user=? AND win=1').get(cat)!;
 const total=Number(receipt.net)+relic;
 assert.ok(f.sent.some(s=>s.includes('+'+total.toLocaleString('ja-JP')+' KP')&&s.includes('遺物 +'+relic.toLocaleString('ja-JP')+' KP')));
 const {settleUnite}=await import('../src/unite-rewards.ts');
 const retry=await settleUnite(f.env,{id:String(receipt.id),guild,user:cat,uid:UID,fingerprint:String(receipt.fingerprint),seed:'unused',win:true,now:Number(receipt.at)});
 assert.equal(retry.delta,receipt.net);assert.equal(retry.relicBonus,relic);
 assert.equal(f.balance(cat),total);
 const before=f.balance(cat);
 await monitorUnite(f.env,T0+6*60_000,f.request,mapping);
 assert.equal(f.balance(cat),before,'the same game is not paid again');
});

test('Unite 10x wins preserve luck, scale all win bonuses, and leave loss unchanged',async()=>{
 const {uniteQuote}=await import('../src/unite-rewards.ts');
 const {luckFor,applyLuck}=await import('../src/luck.ts');
 const stats={pokemon:'Crustle',rockBuild:true,ko:2,ast:9,int:2,ours:520,theirs:250,dmg:'55k',tkn:'62k',heal:'4k',surrendered:false};
 for(const kind of [null,'double','triple','unlucky']){
  const seed=Array.from({length:10000},(_,i)=>'10x-'+i).find(s=>luckFor('unite:'+s)===kind)!;
  assert.ok(seed);
  for(let n=0;n<5;n++){
   const q=uniteQuote(true,n,0,seed,false,stats);
   assert.equal(q.base,(400+n*100)*10);
   assert.equal(q.net,(applyLuck(400+n*100,luckFor('unite:'+seed))+580)*10+UNITE_POKEMON_KP.mark);
   assert.match(q.note,/\+5800 KP/);
   const loss=uniteQuote(false,0,n,seed);
   assert.equal(loss.net,applyLuck(-100*(n+1),luckFor('unite:'+seed)));
  }
 }
});

async function strongUniteFixture(){
 const {NORMAL_RELIC_BY_ID}=await import('../src/relic-catalog.ts');
 const f=await fixture();await link(f,cat,UID);await monitorUnite(f.env,T0,f.request,mapping);
 const ids=['normal.abyss.crown','normal.pact.eclipse','normal.pact.chain','normal.unite.transcendent'];
 f.sql.prepare('INSERT OR IGNORE INTO kp_wallets(guild,user) VALUES(?,?)').run(guild,cat);
 f.sql.prepare('INSERT OR REPLACE INTO kp_state(guild,user,data) VALUES(?,?,?)').run(guild,cat,JSON.stringify({relics:{totalSummons:0,equipped:ids,items:Object.fromEntries(ids.map(id=>[id,{...NORMAL_RELIC_BY_ID.get(id)!,origin:'normal',count:1}]))}}));
 return f;
}
test('Unite atomic: failure of weekly claim, relic ledger or effect record rolls back every financial side effect and cursor',async()=>{
 for(const [table,condition] of [['unite_relic_weekly','1'],['kp_ledger',"NEW.kind='relic'"],['relic_effect_logs',"NEW.mode='unite'"]]){
  const f=await strongUniteFixture(),seen=f.sql.prepare('SELECT seen FROM unite_links').get()!.seen;
  f.set(page([card({ko:42}),card()]));
  f.sql.exec(`CREATE TRIGGER fail_atomic BEFORE INSERT ON ${table} WHEN ${condition} BEGIN SELECT RAISE(ABORT,'injected atomic failure'); END`);
  await assert.rejects(monitorUnite(f.env,T0+3*60000,f.request,mapping));
  for(const t of ['unite_atomic_receipts','unite_rewards','unite_relic_weekly','kp_ledger','relic_effect_logs'])assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM '+t).get()!.n,0,t);
  assert.equal(f.balance(cat),0);assert.equal(f.sql.prepare('SELECT wins FROM unite_streaks').get()!.wins,0);
  assert.equal(f.sql.prepare('SELECT seen FROM unite_links').get()!.seen,seen);
  assert.equal(f.sql.prepare('SELECT error FROM unite_links').get()!.error,'settlement_failed');
  assert.equal(f.sent.length,0);
  f.sql.exec('DROP TRIGGER fail_atomic');
  await monitorUnite(f.env,T0+6*60000,f.request,mapping);
  const a=f.sql.prepare('SELECT net,raw_bonus FROM unite_atomic_receipts').get()!;
  assert.ok(Number(a.raw_bonus)>Number(a.net));
  assert.equal(f.balance(cat),Number(a.net)+Number(a.raw_bonus));
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM unite_relic_weekly').get()!.n,1);
  assert.equal(f.sql.prepare('SELECT error FROM unite_links').get()!.error,null);
  await monitorUnite(f.env,T0+9*60000,f.request,mapping);
  assert.equal(f.sent.length,1);assert.equal(f.balance(cat),Number(a.net)+Number(a.raw_bonus));
 }
});
test('Unite atomic: first win is uncapped, next win 2x, Monday resets, replay never re-quotes equipment',async()=>{
 const f=await strongUniteFixture(),{settleUnite}=await import('../src/unite-rewards.ts');
 const sunday=Date.parse('2026-12-13T23:59:59+09:00'),monday=sunday+1000;
 const input=(id:string,now:number)=>({id,guild,user:cat,uid:UID,fingerprint:id,seed:id,win:true,now});
 const [a,b]=await Promise.all([settleUnite(f.env,input('atomic-a',sunday)),settleUnite(f.env,input('atomic-b',sunday))]);
 assert.equal([a,b].filter(x=>x.relicBonus>x.delta).length,1);
 assert.equal([a,b].filter(x=>x.relicBonus===x.delta).length,1);
 const d=await settleUnite(f.env,input('atomic-c',monday));assert.ok(d.relicBonus>d.delta);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_relic_weekly').get()!.n,2);
 f.sql.prepare("UPDATE kp_state SET data='{}',version=version+1 WHERE user=?").run(cat);
 const before=f.balance(cat),replay=await settleUnite(f.env,input('atomic-a',monday));
 assert.deepEqual(replay,a);assert.equal(f.balance(cat),before);
 const no=await settleUnite(f.env,input('atomic-d',monday));assert.equal(no.relicBonus,0);
 assert.equal(f.sql.prepare('SELECT raw_bonus FROM unite_atomic_receipts WHERE id=?').get('atomic-d')!.raw_bonus,0);
});
test('Unite atomic: pre-rollout receipt with no relic ledger is never retroactively re-quoted',async()=>{
 const f=await strongUniteFixture(),{settleUnite}=await import('../src/unite-rewards.ts');
 f.sql.prepare('INSERT INTO unite_rewards(id,guild,uid,user,fingerprint,win,base,net,wins,losses,note,expected_version,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run('legacy',guild,UID,cat,'legacy',1,4000,4000,1,0,'legacy',0,T0);
 const result=await settleUnite(f.env,{id:'legacy',guild,user:cat,uid:UID,fingerprint:'legacy',seed:'legacy',win:true,now:T0+60000});
 assert.equal(result.relicBonus,0);assert.equal(f.balance(cat),4000);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_atomic_receipts').get()!.n,0);
});

test('Unite inbox survives source history gap and equipment change; observation-time reward is preserved',async()=>{
 const f=await strongUniteFixture(),observed=T0+3*60000;
 f.set(page([card({ko:42}),card()]));
 f.sql.exec("CREATE TRIGGER fail_atomic BEFORE INSERT ON kp_ledger WHEN NEW.kind='relic' BEGIN SELECT RAISE(ABORT,'injected failure'); END");
 await assert.rejects(monitorUnite(f.env,observed,f.request,mapping));
 const pending=f.sql.prepare('SELECT at,relic_json FROM unite_pending_receipts').get()!;
 assert.equal(pending.at,observed);assert.equal(JSON.parse(String(pending.relic_json)).equipped.length,4);
 assert.equal(f.balance(cat),0);
 f.sql.prepare("UPDATE kp_state SET data='{}',version=version+1 WHERE user=?").run(cat);
 f.sql.exec('DROP TRIGGER fail_atomic');
 // The original match is no longer present at all, but its durable observation remains.
 f.set(page([card({ko:51}),card({ko:52})]));
 await monitorUnite(f.env,T0+6*60000,f.request,mapping);
 const a=f.sql.prepare('SELECT at,net,raw_bonus FROM unite_atomic_receipts').get()!;
 assert.equal(a.at,observed);assert.ok(Number(a.raw_bonus)>Number(a.net));
 assert.equal(f.balance(cat),Number(a.net)+Number(a.raw_bonus));
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_pending_receipts').get()!.n,0);
 assert.equal(f.sent.length,1);
});
test('Unite inbox replays committed receipt after post-queue failure without paying twice',async()=>{
 const f=await strongUniteFixture();f.set(page([card({ko:42}),card()]));
 f.sql.exec("CREATE TRIGGER fail_post BEFORE INSERT ON mahjong_watch_posts BEGIN SELECT RAISE(ABORT,'injected post failure'); END");
 await assert.rejects(monitorUnite(f.env,T0+3*60000,f.request,mapping));
 const paid=f.balance(cat);assert.ok(paid>8000);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_atomic_receipts').get()!.n,1);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_pending_receipts').get()!.n,1);
 f.sql.exec('DROP TRIGGER fail_post');
 await monitorUnite(f.env,T0+6*60000,f.request,mapping);
 assert.equal(f.balance(cat),paid);assert.equal(f.sent.length,1);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_pending_receipts').get()!.n,0);
});

test('every Pokemon has its own bonus, whatever spelling UniteAPI uses, and one the list does not know still has one',()=>{
 const names=JSON.parse(readFileSync(new NodeURL('../unite-names.json',import.meta.url),'utf8')).pokemon as Record<string,string>;
 for(const [id,ja] of Object.entries(names))assert.equal(unitePokemon(id)?.name,ja,id);
 assert.equal(UNITE_POKEMON.length,Object.keys(names).length);
 for(const key of ['id','name','title'])assert.equal(new Set(UNITE_POKEMON.map((p:Record<string,string>)=>p[key])).size,UNITE_POKEMON.length,key);
 for(const p of UNITE_POKEMON){assert.ok(p.mark>0&&p.great>p.mark&&'kasidth'.includes(p.stat)&&Object.hasOwn(UNITE_ROLES,p.role),p.id);}
 for(const [spelling,id] of [['Sirfetch&#x27;d',"Sirfetch'd"],['CharizardX','Mega Charizard X'],['MEGALucario','Mega Lucario'],['Mr. Mime','Mr. Mime'],['MewtwoY','Mega Mewtwo Y']])assert.equal(unitePokemon(spelling)?.id,id);
 assert.equal(unitePokemon('Mew').id,'Mew');assert.equal(unitePokemon('Charizard').id,'Charizard');
 const none={ko:0,ast:0,int:0,dmg:0,tkn:0,heal:0};
 assert.equal(unitePokemonBonus('Brand New Mon',none).title,'新入りの挑戦');
 assert.equal(unitePokemonBonus('Blissey',{...none,heal:89_999}).kp,UNITE_POKEMON_KP.win);
 assert.equal(unitePokemonBonus('Blissey',{...none,heal:90_000}).kp,UNITE_POKEMON_KP.mark);
 assert.equal(unitePokemonBonus('Blissey',{...none,heal:135_000}).kp,UNITE_POKEMON_KP.great);
 assert.equal(unitePokemonBonus('Blissey',{...none,heal:NaN}).kp,UNITE_POKEMON_KP.win,'an unreadable number reaches nothing');
});
test('the Pokemon bonus is added to a win and can never make a loss positive',async()=>{
 const {uniteQuote}=await import('../src/unite-rewards.ts');const {luckFor}=await import('../src/luck.ts');
 const seed=Array.from({length:100},(_,i)=>'own-'+i).find(s=>!luckFor('unite:'+s))!;
 const p=(over={})=>({pokemon:'Pikachu',ko:2,ast:2,int:0,ours:300,theirs:250,dmg:'10k',tkn:'10k',heal:'1k',surrendered:false,...over});
 assert.equal(uniteQuote(true,0,0,seed,false,p()).net,5000);
 const hit=uniteQuote(true,0,0,seed,false,p({dmg:'85k'}));assert.equal(hit.net,7000);assert.match(hit.note,/ピカチュウ「10まんボルト炸裂」 達成 \+3,000 KP/);
 assert.equal(uniteQuote(true,0,0,seed,false,p({dmg:'127.5k'})).net,9000);
 for(let losses=0;losses<6;losses++)for(const mon of UNITE_POKEMON){const q=uniteQuote(false,0,losses,seed,false,p({pokemon:mon.id,ko:40,ast:40,int:9,dmg:'300k',tkn:'300k',heal:'300k',ours:300,theirs:310}));assert.ok(q.net<=-50,mon.id);}
 const odd=uniteQuote(true,0,0,seed,false,p({pokemon:'<@123> &#x27;New'}));assert.doesNotMatch(odd.note,/[<>@&]/);
});
const PROFILE_ID='AB12CD3';
const site=(profile:string,ids=[UID])=>(async(input:RequestInfo|URL)=>{const url=String(input);return new Response(url.includes('/search?')?ids.map(id=>`<a href="/en/p/${id}">x</a>`).join('').repeat(2):profile);}) as typeof fetch;
const profilePage=(cards:string[]=[],id=PROFILE_ID)=>page(cards,'ねこ').replace('<div>Battles</div>',`<span>ID: #</span><span>${id}</span><div>Battles</div>`);
test('a member links their own profile by trainer ID; the page must show that ID and nobody else may hold it',async()=>{
 const f=await fixture();
 assert.deepEqual(await uniteStatus(f.env,guild,two),{linked:false,name:null,error:null,waiting:false,wins:0,losses:0});
 let at=T0;const go=(user:string,id:unknown,request:typeof fetch)=>linkOwnUnite(f.env,guild,user,id,at+=11_000,request);
 for(const bad of ['','../x','テスト',null,'A'.repeat(20)])await assert.rejects(go(two,bad,site(profilePage())),/トレーナーIDを入力/);
 await assert.rejects(go(two,PROFILE_ID,site(profilePage([],'ZZ99ZZ9'))),/見つかりません/,'a search hit on a name is not enough');
 await assert.rejects(go(two,PROFILE_ID,site(profilePage(),[])),/見つかりません/);
 await assert.rejects(go(two,PROFILE_ID,site(profilePage(),[UID,'123456789'])),/見つかりません/);
 await assert.rejects(go(two,PROFILE_ID,site('<title>Private Profile</title>')),/非公開/);
 await assert.rejects(go(two,PROFILE_ID,(async()=>{throw Error('down');}) as typeof fetch),/つながりません/);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_links').get()!.n,0,'a refusal stores nothing');
 const linked=await go(two,' #ab12cd3 ',site(profilePage([card()])));
 assert.deepEqual([linked.linked,linked.name,linked.waiting],[true,'ねこ',true]);
 await assert.rejects(linkOwnUnite(f.env,guild,two,PROFILE_ID,at+1000,site(profilePage())),/少し待って/);
 await assert.rejects(go(cat,PROFILE_ID,site(profilePage())),/ほかの人が登録/);
 f.set(profilePage([card()]));await monitorUnite(f.env,at+=GAP2,f.request,mapping);
 assert.equal(f.balance(two),0,'games from before the link pay nothing');
 f.set(profilePage([card({ko:1,ast:1}),card()]));await monitorUnite(f.env,at+=GAP2,f.request,mapping);
 assert.equal(f.balance(two),UNITE_WIN+UNITE_POKEMON_KP.win);
 await assert.rejects(go(two,'ZZ99ZZ9',site(profilePage([],'ZZ99ZZ9'),['123456789'])),/もう登録済み/);
});
const GAP2=3*60_000;
test('a profile with no games yet pays its first games, but not older ones the site adds later',async()=>{
 assert.deepEqual(['just now','3 minutes ago','an hour ago','2 hours ago'].map(longestAgo),[60_000,240_000,7_200_000,10_800_000]);
 for(const s of ['yesterday','2 days ago','a week ago',''])assert.equal(longestAgo(s),Infinity);
 const f=await fixture();await link(f,cat,UID);f.set(page([]));
 await monitorUnite(f.env,T0,f.request,mapping);await monitorUnite(f.env,T0+GAP2,f.request,mapping);
 assert.equal((await uniteStatus(f.env,guild,cat)).waiting,true);assert.equal(f.sent.length,0);
 f.set(page([card({ko:1,ast:1,ago:'5 minutes ago'}),card({ago:'2 hours ago'}),card({ko:9,ago:'3 days ago'})]));
 await monitorUnite(f.env,T0+3_600_000,f.request,mapping);
 assert.equal(f.sent.length,1);assert.equal(f.balance(cat),UNITE_WIN+UNITE_POKEMON_KP.win);
 assert.equal((await uniteStatus(f.env,guild,cat)).waiting,false);
 await monitorUnite(f.env,T0+3_600_000+GAP2,f.request,mapping);assert.equal(f.sent.length,1);
 const g=await fixture();await link(g,cat,UID);g.set(page([]));await monitorUnite(g.env,T0,g.request,mapping);
 g.set(page([card({ago:'2 days ago'})]));await monitorUnite(g.env,T0+GAP2,g.request,mapping);
 assert.equal(g.sent.length,0);g.set(page([card({ko:1,ast:1}),card({ago:'2 days ago'})]));await monitorUnite(g.env,T0+2*GAP2,g.request,mapping);assert.equal(g.sent.length,1);
});
test('the sealed owner profile is linked once and never replaces an existing link',async()=>{
 const pair=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
 const seal=(value:unknown)=>{const key=randomBytes(32),iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);const data=Buffer.concat([c.update(JSON.stringify(value)),c.final(),c.getAuthTag()]);
  return JSON.stringify({version:1,keyFingerprint:'fixture',iv:iv.toString('base64'),wrappedKey:publicEncrypt({key:pair.publicKey,oaepHash:'sha256',padding:constants.RSA_PKCS1_OAEP_PADDING},key).toString('base64'),ciphertext:data.toString('base64')});};
 const sealed=async()=>{const f=await fixture();f.env.KP_BOOTSTRAP_PRIVATE_KEY=pair.privateKey;f.env.KP_PRIVATE_CASINO_CONFIG=seal({enabled:true,guildId:guild,ownerId:one});f.env.KP_UNITE_OWNER_CONFIG=seal({uid:UID});return f;};
 const f=await sealed();f.set(page([]));
 await monitorUnite(f.env,T0,f.request,mapping);
 assert.deepEqual({...f.sql.prepare('SELECT user,uid FROM unite_links').get()},{user:one,uid:UID});assert.equal(f.balance(one),0);
 f.sql.prepare('DELETE FROM unite_links').run();await monitorUnite(f.env,T0+GAP2,f.request,mapping);
 assert.equal(f.sql.prepare('SELECT COUNT(*) n FROM unite_links').get()!.n,0,'removing it by hand is respected');
 const g=await sealed();await link(g,one,'123456789');await monitorUnite(g.env,T0,g.request,mapping);
 assert.equal(g.sql.prepare('SELECT uid FROM unite_links').get()!.uid,'123456789');
});
