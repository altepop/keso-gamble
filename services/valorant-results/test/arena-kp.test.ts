import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {kpSchema} from '../src/kp.ts';
import type {KpEnv} from '../src/kp.ts';
import {arenaApi,arenaOffer,arenaTicket,boostOf,ensureArenaKp} from '../src/arena-kp.ts';
import {DECK_RELEASE_FROM,DECK_RELEASE_UNTIL,queueDeckRelease} from '../src/deck-posts.ts';
import {ensurePosts} from '../src/racing-posts.ts';
import {ledgerHistory} from '../src/kp-history.ts';
// @ts-expect-error The shared arena rules have no TypeScript declarations.
import {BOOSTS,rollBoost} from '../../../arena/shared/pay.js';
const guild='100000000000000001',user='200000000000000001',mapping={guildId:guild,accounts:[]},NOW=Date.parse('2027-01-10T12:00:00+09:00');
const pair=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']) as CryptoKeyPair,b64=(b:ArrayBuffer)=>Buffer.from(b).toString('base64');
const publicKey=b64(await crypto.subtle.exportKey('spki',pair.publicKey) as ArrayBuffer);
const SALT='s'.repeat(24);const reply=(body:unknown,status=200)=>Response.json(body,{status});
type Any=Record<string,any>;
function fixture(){
 const sql=new DatabaseSync(':memory:');for(const s of kpSchema)sql.exec(s);
 class Q{text:string;values:unknown[];constructor(text:string,values:unknown[]=[]){this.text=text;this.values=values;}bind(...v:unknown[]){return new Q(this.text,v);}async first(){return sql.prepare(this.text).get(...this.values as never[])??null;}async all(){return {results:sql.prepare(this.text).all(...this.values as never[])};}async run(){return {meta:{changes:Number(sql.prepare(this.text).run(...this.values as never[]).changes)}};}}
 const DB={prepare:(s:string)=>new Q(s),batch:async(qs:Q[])=>{sql.exec('BEGIN');try{const rows=[];for(const q of qs)rows.push(await q.run());sql.exec('COMMIT');return rows;}catch(e){sql.exec('ROLLBACK');throw e;}}} as unknown as D1Database;
 const env={DB,KP_ARENA_CONFIG:JSON.stringify({enabled:true,publicKey,salt:SALT})} as KpEnv&{KP_EARNINGS_WEBHOOK_URL?:string};let clock=NOW;
 const call=async(name:string,body:unknown,{sign=true,key=pair.privateKey,at=clock}={})=>{
  const raw=JSON.stringify(body),time=String(at),headers:Record<string,string>={};
  if(sign){headers['X-Arena-Time']=time;headers['X-Arena-Signature']=b64(await crypto.subtle.sign('Ed25519',key,new TextEncoder().encode(`${time}.${name}.${raw}`)));}
  const r=await arenaApi(new Request('https://w.example/api/kp/arena/'+name,{method:'POST',headers,body:raw}),env,mapping,'/api/kp/arena/'+name,reply,undefined,clock);return {status:r.status,body:await r.json() as Any};
 };
 const enter=async(who=user)=>{const t=await arenaTicket(env,{guild,user:who},clock);return (await call('session',{ticket:t!.ticket},{sign:false})).body.session as string;};
 return {sql,env,call,enter,later:(ms:number)=>{clock+=ms;},wallet:()=>Number(sql.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').get(guild,user)?.balance??0),
  /** The wallet without the once-in-a-lifetime bonus, which has its own test. */
  balance(){return this.wallet()-Number(sql.prepare("SELECT COALESCE(SUM(delta),0) AS n FROM kp_ledger WHERE kind='arena-debut'").get()!.n);},
  posts:()=>sql.prepare('SELECT id,body FROM kp_posts ORDER BY rowid').all().map(r=>JSON.parse(String(r.body)).content as string)};
}
const id=()=>crypto.randomUUID();
const other='200000000000000002',deck=(f:ReturnType<typeof fixture>,players:unknown[],cpu:string|null='normal',m=id())=>f.call('deck',{id:m,cpu,players});
test('KESOMINION：相手の強さで額が変わり、初勝利は1日1回、はじめての1勝は1人1回',async()=>{
 const f=fixture(),s=await f.enter(),state=async()=>(await f.call('deckstate',{session:s},{sign:false})).body;assert.deepEqual(await state(),{balance:0,first:2000,debut:5000});
 let r=(await deck(f,[{session:s,win:false}])).body.players[0];assert.deepEqual([r.amount,r.firstPaid,r.debutPaid,r.balance],[200,0,0,200]);
 r=(await deck(f,[{session:s,win:true}])).body.players[0];assert.deepEqual([r.amount,r.firstPaid,r.debutPaid,r.balance],[600,2000,5000,7800]);assert.deepEqual(await state(),{balance:7800,first:0,debut:0});
 // 短い試合は半分。true 以外は、ふつうの試合として扱う。
 for(const [win,short,n] of [[true,true,300],[false,true,100],[true,'x',600]] as const)assert.equal((await f.call('deck',{id:id(),cpu:'normal',short,players:[{session:s,win}]})).body.players[0].amount,n);
 for(const [cpu,n] of [['easy',300],['hard',1000],[null,300]] as const)assert.equal((await deck(f,[{session:s,win:true}],cpu)).body.players[0].amount,n);
 f.later(86400000);const t=await f.enter();r=(await deck(f,[{session:t,win:true}])).body.players[0];assert.deepEqual([r.firstPaid,r.debutPaid],[2000,0]);
 assert.ok(JSON.stringify(await ledgerHistory(f.env,guild,user)).includes('KESOMINION'));
});
test('KESOMINION：同じ試合は何度届いても1回。同じ人の2画面は「人との対戦」にならない',async()=>{
 const f=fixture(),s=await f.enter(),m=id(),first=await deck(f,[{session:s,win:true}],'easy',m);f.later(60000);
 const again=await deck(f,[{session:s,win:true}],'hard',m);assert.deepEqual(again.body,first.body);assert.equal(f.wallet(),7300);await Promise.all([deck(f,[{session:s,win:true}],'easy',m),deck(f,[{session:s,win:true}],'easy',m)]);assert.equal(f.wallet(),7300);
 const twin=await f.enter(),m2=id(),r=(await deck(f,[{session:s,win:true},{session:twin,win:false}],null,m2)).body.players;assert.equal(r[0].amount,300);assert.equal(f.wallet(),7600);
 const o=await f.enter(other),duel=(await deck(f,[{session:s,win:true},{session:o,win:false}],null)).body.players;assert.deepEqual(duel.map((p:Any)=>p.amount),[1000,200]);
});
test('KESOMINION：署名のない通知・おかしな中身・切れた接続には払わない',async()=>{
 const f=fixture(),s=await f.enter(),body={id:id(),cpu:'easy',players:[{session:s,win:true}]};assert.equal((await f.call('deck',body,{sign:false})).status,401);
 for(const bad of [{...body,players:[]},{...body,players:[{session:s}]},{...body,cpu:'god'},{...body,id:'x'},{...body,players:Array(5).fill(body.players[0])}])assert.equal((await f.call('deck',bad)).status,400);
 assert.deepEqual((await deck(f,[{session:'a'.repeat(48),win:true}])).body.players,[null]);f.later(43200001);assert.deepEqual((await deck(f,[{session:s,win:true}])).body.players,[null]);assert.equal(f.wallet(),0);
});
test('KESOMINION：人どうしの結果だけを1回投稿する。CPU戦と、点のない古い通知では投稿しない',async()=>{
 const f=fixture();f.env.KP_EARNINGS_WEBHOOK_URL='https://discord.com/api/webhooks/1/x';const s=await f.enter(),o=await f.enter(other),m=id(),results=()=>f.posts().filter(x=>x.includes('対戦結果'));
 const body={id:m,cpu:'normal',players:[{session:s,win:false,score:21},{session:o,win:true,score:30}],cpus:[{who:'gezo',win:false,score:25},{who:'<@1>',win:false,score:9}]};
 await f.call('deck',body);await f.call('deck',body);assert.equal(results().length,1);assert.equal(results()[0],`🃏 **KESOMINION** 対戦結果\n🏆 <@${other}>　**30点**\n▫️ げぞ（CPU）　**25点**\n▫️ <@${user}>　**21点**`);
 await deck(f,[{session:s,win:true,score:40}]);await deck(f,[{session:s,win:true,score:40},{session:await f.enter(),win:false,score:3}]);await deck(f,[{session:s,win:true},{session:o,win:false}]);assert.equal(results().length,1);
});
test('KESOMINION：募集は本人の名前で投稿し、3分に1回まで。署名のない依頼やおかしな部屋は断る',async()=>{
 const f=fixture(),real=globalThis.fetch,sent:Any[]=[];f.env.KP_EARNINGS_WEBHOOK_URL='https://discord.com/api/webhooks/1/'+'x'.repeat(68);globalThis.fetch=(async(_:unknown,init:RequestInit)=>{sent.push(JSON.parse(String(init.body)));return new Response(null,{status:204});}) as typeof fetch;
 try{
  const s=await f.enter(),call=(x={},o={})=>f.call('deckcall',{id:id(),session:s,code:'ABCDE',seats:2,...x},o);assert.equal((await call({},{sign:false})).status,401);for(const bad of [{code:'AB'},{code:'ABCD@'},{seats:0},{seats:9}])assert.equal((await call(bad)).status,400);assert.equal((await call({session:'a'.repeat(48)})).status,401);
  assert.deepEqual((await call()).body,{posted:true});assert.deepEqual((await call()).body,{posted:false});f.later(180001);assert.deepEqual((await call({short:true})).body,{posted:true});
  const mine=sent.filter(x=>x.content.includes('募集中'));assert.equal(mine.length,2);assert.match(mine[0]!.content,new RegExp(`<@${user}>.*あと \\*\\*2人`));assert.deepEqual(mine[0]!.allowed_mentions.parse,[]);assert.match(mine[0]!.components[0].components[0].url,/\/deck\?room=ABCDE$/);assert.match(mine[1]!.content,/短い試合/);
 }finally{globalThis.fetch=real;}
});
test('KESOMINION：公開のお知らせは1回だけ。期限を過ぎたら出さない',async()=>{
 const f=fixture();await ensurePosts(f.env);await queueDeckRelease(f.env,DECK_RELEASE_FROM-1);await queueDeckRelease(f.env,DECK_RELEASE_UNTIL);assert.equal(f.posts().length,0);
 for(let i=0;i<3;i++)await queueDeckRelease(f.env,DECK_RELEASE_UNTIL-1000+i);assert.equal(f.posts().length,1);assert.ok(f.posts()[0]!.length<2000);
});
/** 出したい倍率になる試合IDを探す。本物の抽選をそのまま使う。 */
const roll=async(mult:number)=>{for(;;){const m=id();if(await boostOf(SALT,m)===mult)return m;}};
/** 1試合。倍率は指定がなければ1に固定する。 */
async function play(f:ReturnType<typeof fixture>,session:string,outcome:string,{char='vdk',mult=1}={}){const m=id(),s=await f.call('start',{session,id:m,match:await roll(mult),char});assert.equal(s.status,200);assert.equal(s.body.mult,mult);return {m,start:s.body,end:(await f.call('finish',{id:m,outcome})).body};}
const ready=async(f:ReturnType<typeof fixture>)=>{const s=await f.enter();await f.call('aim',{session:s,char:'kobe'},{sign:false});return s;};

test('入場券は1回限り・5分。設定がなければ全部閉じている',async()=>{
 const f=fixture(),t=await arenaTicket(f.env,{guild,user},NOW),a=await f.call('session',{ticket:t!.ticket},{sign:false});assert.equal(a.status,200);assert.deepEqual(a.body.roster.open,['vdk','sasaki','matsumoto']);
 assert.equal((await f.call('session',{ticket:t!.ticket},{sign:false})).status,401);assert.equal((await f.call('state',{session:t!.ticket},{sign:false})).status,401,'券は接続に使えない');
 const late=await arenaTicket(f.env,{guild,user},NOW);f.later(300001);assert.equal((await f.call('session',{ticket:late!.ticket},{sign:false})).status,401);
 const off=fixture();off.env.KP_ARENA_CONFIG=undefined;assert.equal(await arenaTicket(off.env,{guild,user}),null);assert.equal((await off.call('state',{session:'a'},{sign:false})).status,503);
});
test('負け・引き分け100、勝ち200。初勝利はキャラごとに1日1000で、朝9時に戻る',async()=>{
 const f=fixture(),s=await ready(f);let r=await play(f,s,'lose');assert.deepEqual([r.end.amount,r.end.first,f.balance()],[100,0,100]);
 await play(f,s,'draw');assert.equal(f.balance(),200);
 r=await play(f,s,'win');assert.deepEqual([r.end.amount,r.end.first,r.end.firsts],[200,1000,['vdk']]);assert.equal(f.balance(),1400);
 r=await play(f,s,'win');assert.equal(r.end.first,0);assert.equal(f.balance(),1600);r=await play(f,s,'win',{char:'sasaki'});assert.equal(r.end.first,1000);assert.equal(f.balance(),2800);
 f.later(21*3600000-1);assert.equal((await play(f,await f.enter(),'win')).end.first,0,'翌朝9時の直前');f.later(1);assert.equal((await play(f,await f.enter(),'win')).end.first,1000);
 const kinds=(await ledgerHistory(f.env,guild,user) as unknown as Any);assert.ok(JSON.stringify(kinds).includes('KESO ARENA'));
});
test('何試合でも払う。同じ試合の終了が何度届いても1回だけ',async()=>{
 const f=fixture(),s=await ready(f);let last='';for(let i=0;i<30;i++)last=(await play(f,s,'lose')).m;assert.equal(f.balance(),3000);
 for(const outcome of ['win','lose','quit'])assert.equal((await f.call('finish',{id:last,outcome})).body.amount,100);assert.equal(f.balance(),3000);
 const m=id();await f.call('start',{session:s,id:m,match:await roll(1),char:'vdk'});await Promise.all([f.call('finish',{id:m,outcome:'quit'}),f.call('finish',{id:m,outcome:'quit'})]);assert.equal(f.balance(),3000);
});
test('途中離脱・放置・中止は0で、仲間の点も増えない',async()=>{const f=fixture(),s=await ready(f);for(const o of ['quit','idle','void']){const r=await play(f,s,o);assert.equal(r.end.amount+r.end.first,0);assert.equal(r.end.roster.coin,0);}assert.equal(f.balance(),0);});
test('10倍・100倍は試合の分だけに掛かり、初勝利には掛からない。使うと消える',async()=>{
 const f=fixture(),s=await ready(f);let r=await play(f,s,'win',{mult:10});assert.deepEqual([r.start.mult,r.end.amount,r.end.first],[10,2000,1000]);
 r=await play(f,s,'lose',{mult:100});assert.equal(r.end.amount,10000);assert.equal(f.balance(),13000);
});
test('同じ試合の全員が同じ倍率になり、開き直しても変わらない。やめた試合の倍率は消える',async()=>{
 const f=fixture(),s=await ready(f),s2=await f.enter('200000000000000002'),match=await roll(10),a=id(),b=id();
 for(const [session,m] of [[s,a],[s2,b],[s,a]])assert.equal((await f.call('start',{session,id:m,match,char:'vdk'})).body.mult,10);
 const c=id();await f.call('start',{session:s,id:c,match:await roll(1),char:'vdk'});assert.equal((await f.call('finish',{id:a,outcome:'win'})).body.amount,0,'2試合を同時に数えない');assert.equal(f.balance(),0);
 assert.equal((await f.call('finish',{id:b,outcome:'lose'})).body.amount,1000);assert.equal((await f.call('start',{session:s,id:id(),match:'x',char:'vdk'})).status,400);
 const other=await roll(100);assert.equal(await boostOf(SALT,other),100);const n=await Promise.all(Array.from({length:4000},()=>boostOf(SALT,id())));const lucky=n.filter(x=>x>1).length;assert.ok(lucky>40&&lucky<140,String(lucky));
});
test('速報：倍率が始まった瞬間と結果を1回ずつ出す。倍率なし・途中離脱・設定なしでは出さない',async()=>{
 const f=fixture(),s=await ready(f),seen:string[]=[],real=globalThis.fetch;globalThis.fetch=(async(_u:unknown,o:{body:string})=>{seen.push(JSON.parse(o.body).content);return new Response(null,{status:204});}) as typeof fetch;
 try{const go=async(mult:number,outcome:string)=>{const m=id();await f.call('start',{session:s,id:m,match:await roll(mult),char:'vdk'});const r=[await f.call('boost',{id:m}),await f.call('boost',{id:m})];await f.call('finish',{id:m,outcome});return r[0]!.body.posted;};
  assert.equal(await go(10,'win'),false,'投稿先がなければ何もしない');f.env.KP_EARNINGS_WEBHOOK_URL='https://discord.com/api/webhooks/1/x';
  assert.equal(await go(1,'win'),false);assert.equal(seen.length,0);assert.equal(await go(10,'win'),true);assert.equal(seen.length,1);assert.match(seen[0]!,/速報.*10倍マッチ.*2,000 KP/s);assert.match(f.posts().at(-1)!,/勝ち.*2,000 KP/s);
  const n=f.posts().length;assert.equal(await go(100,'quit'),true);assert.equal(f.posts().length,n+1);
 }finally{globalThis.fetch=real;}
});
test('確率は10倍2%・100倍0.1%',()=>{assert.deepEqual(BOOSTS,[{mult:100,chance:.001},{mult:10,chance:.02}]);assert.deepEqual([0,.00099,.0011,.0209,.0211,.999].map(rollBoost),[100,100,10,10,1,1]);});
test('仲間はサーバーで数える。持っていない人では始められず、点がたまれば加入する',async()=>{
 const f=fixture(),s=await ready(f);assert.equal((await f.call('start',{session:s,id:id(),match:await roll(1),char:'kobe'})).status,409);
 const r=await play(f,s,'lose');assert.equal(r.end.scout.choose,true);const a=await f.call('aim',{session:s,char:'kobe'},{sign:false});assert.ok(a.body.roster.open.includes('kobe'));assert.equal((await play(f,s,'win',{char:'kobe'})).end.first,1000);
 assert.equal((await f.call('aim',{session:s,char:'chiba'},{sign:false})).body.roster.open.length,4,'点が足りなければ加入しない');assert.equal((await f.call('aim',{session:s,char:'__proto__'},{sign:false})).status,400);
});
test('署名のない・別の鍵・古い・他の宛先の通知は受けない',async()=>{
 const f=fixture(),s=await ready(f),m=id(),other=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']) as CryptoKeyPair;await f.call('start',{session:s,id:m,match:await roll(1),char:'vdk'});
 for(const o of [{sign:false},{key:other.privateKey},{at:NOW-300001}])assert.equal((await f.call('finish',{id:m,outcome:'win'},o)).status,401);
 const raw=JSON.stringify({id:m,outcome:'win'}),time=String(NOW),sig=b64(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(`${time}.start.${raw}`)));
 assert.equal((await arenaApi(new Request('https://w.example/x',{method:'POST',headers:{'X-Arena-Time':time,'X-Arena-Signature':sig},body:raw}),f.env,mapping,'/api/kp/arena/finish',reply,undefined,NOW)).status,401);
 assert.equal((await f.call('finish',{id:id(),outcome:'win'})).status,404);assert.equal((await f.call('start',{session:'0'.repeat(48),id:id(),match:await roll(1),char:'vdk'})).status,401);assert.equal(f.balance(),0);
});
test('入金に失敗したら終了も記録されず、送り直せば払われる',async()=>{
 const f=fixture(),s=await ready(f);await ensureArenaKp(f.env);const m=id();await f.call('start',{session:s,id:m,match:await roll(1),char:'vdk'});f.sql.exec("CREATE TRIGGER broken BEFORE INSERT ON kp_ledger WHEN NEW.kind='arena-first' BEGIN SELECT RAISE(ABORT,'x'); END");
 await assert.rejects(f.call('finish',{id:m,outcome:'win'}));assert.equal(f.balance(),0);f.sql.exec('DROP TRIGGER broken');assert.equal((await f.call('finish',{id:m,outcome:'win'})).body.amount,200);assert.equal(f.balance(),1200);
});
test('D1の負担：2試合目からは1試合あたり問い合わせ13回以内・書き込み9行以内に収まる',async()=>{
 const f=fixture(),s=await ready(f);await play(f,s,'win');const db=f.env.DB as unknown as {prepare:(s:string)=>unknown},real=db.prepare.bind(db);let n=0;db.prepare=t=>{n++;return real(t);};
 const rows=()=>Number(f.sql.prepare('SELECT total_changes() n').get()!.n),m=id();const from=rows();await f.call('start',{session:s,id:m,match:await roll(1),char:'vdk'});await f.call('finish',{id:m,outcome:'win'});const wrote=rows()-from;
 console.log(`arena D1: ${n} statements, ${wrote} rows (without indexes)`);assert.ok(n<=17,String(n));assert.ok(wrote<=9,String(wrote));
});

test('ルーレットは30コインで1回。足りないと回せず、同時に押しても二重に減らない',async()=>{const f=fixture(),s=await ready(f),spin=()=>f.call('spin',{session:s},{sign:false});assert.equal((await spin()).status,409);
 const r=await play(f,s,'win');assert.equal(r.end.roster.coin,30);const both=await Promise.all([spin(),spin()]);assert.deepEqual(both.map(x=>x.status).sort(),[200,409]);const ok=both.find(x=>x.status===200)!;assert.ok([1,2,3,5,20].includes(ok.body.won));assert.equal(ok.body.roster.pt,ok.body.won);assert.equal(ok.body.roster.coin,0);assert.equal(f.wallet(),r.end.balance,'KPは減らない');});

const ask=(f:ReturnType<typeof fixture>,name:string,body:unknown)=>f.call(name,body,{sign:false});
const give=(f:ReturnType<typeof fixture>,n:number)=>f.sql.prepare('INSERT INTO kp_ledger VALUES(?,?,?,?,?,?)').run('test:'+id(),guild,user,n,'test',NOW);
const edit=(f:ReturnType<typeof fixture>,change:Any)=>{const r=JSON.parse(String(f.sql.prepare('SELECT roster FROM kp_arena_players WHERE user=?').get(user)!.roster));f.sql.prepare('UPDATE kp_arena_players SET roster=? WHERE user=?').run(JSON.stringify({...r,...change}),user);};
test('KPをケソ玉に替える：同じ交換は何度届いても1回。足りなければ何も変わらず、同時に押しても残高を超えない',async()=>{
 const f=fixture(),s=await ready(f);give(f,5000);const op=id(),same=await Promise.all(Array.from({length:8},()=>ask(f,'gem',{session:s,n:300,op})));assert.ok(same.every(r=>r.status===200));assert.equal(f.balance(),2000);assert.equal((await ask(f,'state',{session:s})).body.roster.gem,300);
 assert.equal((await ask(f,'gem',{session:s,n:201,op:id()})).status,409);assert.equal(f.balance(),2000);
 const two=await Promise.all([ask(f,'gem',{session:s,n:150,op:id()}),ask(f,'gem',{session:s,n:150,op:id()})]);assert.deepEqual(two.map(r=>r.status).sort(),[200,409]);assert.equal(f.balance(),500);assert.equal((await ask(f,'state',{session:s})).body.roster.gem,450);
 for(const bad of [{n:-300},{n:0},{n:9},{n:1.5},{n:'300'},{n:1e9},{op:'x'}])assert.equal((await ask(f,'gem',{session:s,n:10,op:id(),...bad})).status,400,JSON.stringify(bad));assert.equal(f.balance(),500);
 assert.ok(JSON.stringify(await ledgerHistory(f.env,guild,user)).includes('ケソ玉に交換'));
});
test('交換の途中で失敗したら、KPもケソ玉も元のまま',async()=>{const f=fixture(),s=await ready(f);give(f,3000);f.sql.exec("CREATE TRIGGER broken BEFORE INSERT ON kp_ledger WHEN NEW.kind='arena-gem' BEGIN SELECT RAISE(ABORT,'x'); END");const op=id();await assert.rejects(ask(f,'gem',{session:s,n:300,op}));assert.equal(f.balance(),3000);assert.equal((await ask(f,'state',{session:s})).body.roster.gem,undefined);f.sql.exec('DROP TRIGGER broken');assert.equal((await ask(f,'gem',{session:s,n:300,op})).status,200);assert.equal(f.balance(),0);});
test('色違いは仲間のキャラだけ買えて、2回は減らない。着た見た目は試合の開始で伝わる。限定は買えない',async()=>{
 const f=fixture(),s=await ready(f);give(f,9000);await ask(f,'gem',{session:s,n:900,op:id()});
 assert.equal((await ask(f,'skin',{session:s,char:'kobe'})).status,409,'まだ仲間ではない');const two=await Promise.all([1,2].map(()=>ask(f,'skin',{session:s,char:'vdk'})));assert.deepEqual(two.map(r=>r.status).sort(),[200,409]);let r=(await ask(f,'state',{session:s})).body.roster;assert.deepEqual([r.gem,r.skins,r.wear],[600,['vdk'],{vdk:'alt'}]);
 for(const [char,skin] of [['vdk','gold'],['vdk','silver'],['sasaki','alt']])assert.equal((await ask(f,'wear',{session:s,char,skin})).status,409);for(const [char,skin] of [['__proto__','alt'],['vdk','x'],['vdk',undefined]])assert.equal((await ask(f,'wear',{session:s,char,skin})).status,400);
 assert.deepEqual((await play(f,s,'lose')).start.wear,{vdk:'alt'});assert.equal((await ask(f,'wear',{session:s,char:'vdk',skin:null})).status,200);assert.deepEqual((await play(f,s,'lose')).start.wear,{});
 edit(f,{wear:{vdk:'gold',sasaki:'alt'}});assert.deepEqual((await play(f,s,'lose')).start.wear,{},'持っていない物は着られない');
});
test('トロフィーはサーバーで数え、段のごほうびはキャラごとに1回だけ。1000で限定スキンが開く',async()=>{
 const f=fixture(),s=await ready(f),go=async(outcome:string,mode='ball',char='vdk'):Promise<Any>=>{const m=id();await f.call('start',{session:s,id:m,match:await roll(1),char});const before=f.balance(),r=(await f.call('finish',{id:m,outcome,mode,foe:'human'})).body;for(let i=0;i<3;i++)await f.call('finish',{id:m,outcome,mode,foe:'human'});return {...r,gained:f.balance()-before-r.amount-r.first};};
 let r=await go('win');assert.equal(r.trophy.to,8);assert.equal(r.gained,0);const set=(ball:number,vault:number)=>edit(f,{book:{vdk:{ball:{n:ball,best:ball},vault:{n:vault,best:vault}}}});
 set(45,0);r=await go('win');assert.deepEqual([r.prizes,r.gained],[[{at:50,kp:3000}],3000]);set(45,45);r=await go('win','vault');assert.equal(r.gained,0,'記録が消えても、同じ段は2回払わない');
 set(0,60);assert.equal((await go('win')).gained,0,'別のモードで届いた段も1回');set(995,20);r=await go('win');assert.equal(r.gained,100000);assert.equal((await ask(f,'wear',{session:s,char:'vdk',skin:'silver'})).status,200);assert.equal((await ask(f,'wear',{session:s,char:'vdk',skin:'gold'})).status,409);
 set(1000,995);await go('win','vault');assert.equal((await ask(f,'wear',{session:s,char:'vdk',skin:'gold'})).status,200);
 set(500,0);assert.equal((await go('quit')).trophy.to,494,'途中でやめたら負け');for(const o of ['idle','void'])assert.equal((await go(o)).trophy,null);
 const m=id();await f.call('start',{session:s,id:m,match:await roll(1),char:'vdk'});assert.equal((await f.call('finish',{id:m,outcome:'win',mode:'x',foe:'human'})).body.trophy,null);
});
test('レベルは負けても上がり、ごほうびが記録に入る',async()=>{const f=fixture(),s=await ready(f);let ups=0,last:Any={};for(let i=0;i<20;i++){last=(await play(f,s,'lose')).end;if(last.level.to>last.level.from)ups++;}assert.ok(ups>=2);assert.equal(last.roster.xp,200);assert.ok(last.roster.coin>200);});
test('直前に使った3人は口座に残り、試合や買い物をしても消えない。持っていない人や変な値では変わらない',async()=>{
 const f=fixture(),s=await ready(f),team=async()=>(await ask(f,'state',{session:s})).body.roster.team;
 assert.equal((await ask(f,'team',{session:s,trio:['matsumoto','vdk','sasaki']})).status,200);assert.deepEqual(await team(),['matsumoto','vdk','sasaki']);
 await play(f,s,'win');assert.deepEqual(await team(),['matsumoto','vdk','sasaki']);
 await ask(f,'team',{session:s,trio:['ishihara','vdk','sasaki']});assert.deepEqual(await team(),['matsumoto','vdk','sasaki']);
 for(const trio of [null,['vdk'],['vdk','vdk','sasaki'],['vdk','sasaki','x']])assert.equal((await ask(f,'team',{session:s,trio})).status,400);
 assert.equal((await ask(f,'team',{session:'0'.repeat(48),trio:['vdk','sasaki','matsumoto']})).status,401);
});
test('部屋用の着替えの確認は、対戦サーバーだけが呼べて、何も書き換えない',async()=>{const f=fixture(),s=await ready(f);give(f,3000);await ask(f,'gem',{session:s,n:300,op:id()});await ask(f,'skin',{session:s,char:'vdk'});const n=f.sql.prepare('SELECT total_changes() n').get()!.n;assert.deepEqual((await f.call('look',{session:s})).body,{wear:{vdk:'alt'}});assert.equal((await f.call('look',{session:'a'.repeat(48)})).status,401);assert.notEqual((await ask(f,'look',{session:s})).status,200);assert.equal(f.sql.prepare('SELECT total_changes() n').get()!.n,n);});
test('the arena server can admit a Discord-verified member of the configured server, and only with its signature',async()=>{
 const f=fixture(),r=await f.call('enter',{guild,user});assert.equal(r.status,200);
 const s=await f.call('session',{ticket:r.body.ticket},{sign:false});assert.equal(s.status,200);assert.equal(f.balance(),0);
 assert.equal((await f.call('session',{ticket:r.body.ticket},{sign:false})).status,401);
 assert.equal((await f.call('enter',{guild,user},{sign:false})).status,401);
 for(const body of [{guild:'100000000000000002',user},{guild,user:'x'},{guild},{user}])assert.equal((await f.call('enter',body)).status,400);
});
test('the live policy works from the existing Worker secret alone and never exposes the boost salt',async()=>{
 const f=fixture();f.env.KP_ARENA_CONFIG=undefined;assert.equal(await arenaTicket(f.env,{guild,user}),null);
 (f.env as {KP_BOOTSTRAP_PRIVATE_KEY?:string}).KP_BOOTSTRAP_PRIVATE_KEY='private';const t=await arenaTicket(f.env,{guild,user});assert.match(t!.ticket,/^[a-f0-9]{48}$/);
 // The test key is not the published one, so its signature is refused.
 assert.equal((await f.call('enter',{guild,user})).status,401);
});
test('the first win ever and each large trophy prize are announced once; ordinary wins are not',async()=>{
 const f=fixture();f.env.KP_EARNINGS_WEBHOOK_URL='https://discord.invalid/x';const session=await f.enter();
 const play=async(outcome:string)=>{f.later(20000);const m=id();let match=id();while(await boostOf(SALT,match)!==1)match=id();await f.call('start',{session,id:m,match,char:'vdk'});await f.call('finish',{id:m,outcome,mode:'ball',foe:'hard'});await f.call('finish',{id:m,outcome,mode:'ball',foe:'hard'});};
 const posts=()=>{try{return f.posts().filter(p=>/KESO ARENA/.test(p));}catch{return [];}};
 await play('lose');assert.equal(posts().length,0);await play('win');assert.equal(posts().length,1);assert.match(posts()[0]!,/VDK.*最初の1勝ボーナス.*5,000 KP/);await play('win');assert.equal(posts().length,1);
 const paid=()=>f.sql.prepare("SELECT delta FROM kp_ledger WHERE kind='arena-debut'").all().map(r=>Number(r.delta));assert.deepEqual(paid(),[5000]);assert.equal(f.wallet(),f.balance()+5000);
 const set=(n:number)=>{const r=JSON.parse(String(f.sql.prepare('SELECT roster FROM kp_arena_players WHERE user=?').get(user)!.roster));r.book.vdk.ball={n,best:n,streak:0,win:9,lose:0};f.sql.prepare('UPDATE kp_arena_players SET roster=? WHERE user=?').run(JSON.stringify(r),user);};
 set(119);await play('win');assert.equal(posts().length,1,'5,000 KP stays quiet');set(219);await play('win');assert.equal(posts().length,2);assert.match(posts()[1]!,/VDK.*220.*10,000 KP/);
});
test('the entrance knows what is left: first wins of the day and trophy prizes of every character',async()=>{
 const f=fixture(),o={guild,user};assert.deepEqual(await arenaOffer(f.env,o,NOW),{debut:5000,first:3000,wins:3,prize:9*218000});
 const session=await f.enter(),m=id();await f.call('start',{session,id:m,match:id(),char:'vdk'});await f.call('finish',{id:m,outcome:'win',mode:'ball',foe:'hard'});
 assert.deepEqual(await arenaOffer(f.env,o,NOW),{debut:0,first:2000,wins:2,prize:9*218000});assert.equal((await arenaOffer(f.env,o,NOW+86400000))!.first,3000);
 f.env.KP_ARENA_CONFIG=undefined;assert.equal(await arenaOffer(f.env,o,NOW),null);
});
