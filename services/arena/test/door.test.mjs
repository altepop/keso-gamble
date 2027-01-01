import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:net';
import {WebSocket} from 'ws';
import {createDemo} from '../demo.mjs';
import {createDoor,doorFrom} from '../door.mjs';
const free=()=>new Promise(r=>{const s=createServer().listen(0,()=>{const {port}=s.address();s.close(()=>r(port));});});
const SET={id:'111111111111111111',secret:'test-secret',guild:'222222222222222222',origin:'https://arena.example'},USER='333333333333333333';
/** Discordの代わり。member: 200なら仲間、404なら仲間ではない。 */
const discord=(o={})=>{const calls=[];return {calls,request:async(url,init)=>{calls.push([url,init]);if(o.down)throw Error('net');if(url.endsWith('/oauth2/token'))return Response.json({access_token:'tok'},{status:o.token??200});return Response.json({user:{id:USER},pending:o.pending??false},{status:o.member??200});}};};
async function run(door,f){const port=await free(),arena=await createDemo({port,door});await new Promise(r=>arena.http.listen(port,r));const at=`http://127.0.0.1:${port}`,get=(path,cookie,o={})=>fetch(at+path,{redirect:'manual',...o,headers:cookie?{cookie}:{}});
 const ws=cookie=>new Promise(r=>{const s=new WebSocket(`ws://127.0.0.1:${port}/arena-ws`,{headers:cookie?{cookie}:{}});s.on('open',()=>{s.close();r(true);});s.on('error',()=>r(false));});
 try{await f({get,ws,arena});}finally{await arena.close();}}
const jar=r=>r.headers.getSetCookie().map(s=>s.split(';')[0]);
async function knock(get){const r=await get('/login'),to=new URL(r.headers.get('location'));return {to,state:to.searchParams.get('state'),cookie:jar(r)[0],raw:r.headers.get('set-cookie')};}

test('印のない人は、画面・プログラム・絵・対戦・KPのどれにも入れない',()=>run(createDoor({...SET,...discord()}),async({get,ws})=>{
 const top=await get('/');assert.equal(top.status,401);const text=await top.text();assert.match(text,/Discordで入る/);assert.doesNotMatch(text,/石原|神戸|名古屋|佐々木/);
 for(const p of ['/arena/','/arena/index.html','/arena/client/lines.js','/arena/client/env.js','/arena/shared/config.js','/arena/client/style.css','/stats','/arena/%63lient/lines.js','//arena/client/lines.js','/arena/x/../client/lines.js'])assert.equal((await get(p)).status,401,p);
 for(const p of ['session','state','aim','spin'])assert.equal((await get('/api/kp/arena/'+p,null,{method:'POST',body:'{}'})).status,401,p);
 assert.equal(await ws(),false);assert.equal(await ws('pass=g'+'0'.repeat(24)+'.9999999999.'+'0'.repeat(64)),false);
 assert.equal((await get('/health')).status,200);assert.equal((await get('/robots.txt')).status,200);
 // 試合の通知は印ではなく署名で守る。
 for(const p of ['start','finish','boost']){const r=await get('/api/kp/arena/'+p,null,{method:'POST',body:'{}'});assert.equal(r.status,401);assert.match(await r.text(),/Unauthorized/);}
}));
test('仲間のサーバーにいる人は入れて、番号も鍵もCookieに残らない',async()=>{const d=discord();await run(createDoor({...SET,...d}),async({get,ws})=>{
 const k=await knock(get);assert.equal(k.to.origin,'https://discord.com');assert.equal(k.to.searchParams.get('redirect_uri'),'https://arena.example/login/back');assert.equal(k.to.searchParams.get('scope'),'identify guilds.members.read');assert.match(k.raw,/HttpOnly; SameSite=Lax; Secure/);
 const r=await get(`/login/back?code=abc&state=${k.state}`,k.cookie);assert.equal(r.status,302);assert.equal(r.headers.get('location'),'/');const pass=jar(r).find(s=>s.startsWith('pass='));assert.doesNotMatch(r.headers.getSetCookie().join(),new RegExp(USER+'|tok;|test-secret'));
 assert.match(d.calls[1][0],/\/users\/@me\/guilds\/222222222222222222\/member$/);
 const top=await get('/',pass);assert.equal(top.status,302);assert.match(top.headers.get('location'),/^\/arena\/#t=[a-f0-9]{48}$/);assert.equal((await get('/arena/',pass)).status,200);assert.equal((await get('/arena/client/lines.js',pass)).status,200);assert.equal(await ws(pass),true);
 for(const bad of [pass.slice(0,-1)+(pass.endsWith('0')?'1':'0'),pass.replace(/\.(\d+)\./,(_,n)=>`.${+n+9}.`),pass.replace('pass=g','pass=gg')])assert.equal((await get('/arena/',bad)).status,401);
});});
test('仲間ではない人、承認待ちの人、断った人、別のブラウザの人、Discordが落ちた時は入れない',async()=>{
 for(const [o,status] of [[{member:404},403],[{pending:true},403],[{token:400},502],[{member:500},502],[{down:true},502]])await run(createDoor({...SET,...discord(o)}),async({get})=>{const k=await knock(get),r=await get(`/login/back?code=abc&state=${k.state}`,k.cookie);assert.equal(r.status,status);assert.ok(!jar(r).some(s=>s.startsWith('pass=')));});
 const d=discord();await run(createDoor({...SET,...d}),async({get})=>{const k=await knock(get);for(const [q,c] of [[`code=abc&state=${k.state}`,null],[`code=abc&state=${'0'.repeat(48)}`,k.cookie],['code=abc&state=','knock='],[`state=${k.state}`,k.cookie]])assert.equal((await get('/login/back?'+q,c)).status,400);assert.equal((await get('/login/back?error=access_denied',k.cookie)).status,403);assert.equal(d.calls.length,0);});
});
test('印は7日で切れ、対象のサーバーを変えると使えなくなる',async()=>{let now=Date.now();const d=discord(),door=createDoor({...SET,...d,now:()=>now});let pass;await run(door,async({get})=>{const k=await knock(get);pass=jar(await get(`/login/back?code=abc&state=${k.state}`,k.cookie)).find(s=>s.startsWith('pass='));});
 const req={headers:{cookie:pass}},first=door.who(req);assert.match(first,/^g[a-f0-9]{24}$/);assert.equal(createDoor(SET).who(req),first,'サーバーが入れ替わっても同じ人');assert.equal(createDoor({...SET,guild:'444444444444444444'}).who(req),null);now+=7*86400e3;assert.equal(door.who(req),null);});
test('設定が1つもなければ認証なし。足りない・形が違う時は、誰も通さない',async()=>{assert.equal(doorFrom({}),null);const full={ARENA_DISCORD_ID:SET.id,ARENA_DISCORD_SECRET:'s',ARENA_DISCORD_GUILD:SET.guild,RENDER_EXTERNAL_URL:'https://a.example/'};
 await run(doorFrom(full),async({get})=>assert.equal((await knock(get)).to.searchParams.get('redirect_uri'),'https://a.example/login/back'));
 for(const k of Object.keys(full))await run(doorFrom({...full,[k]:''}),async({get,ws})=>{assert.equal((await get('/')).status,503);assert.equal((await get('/login')).status,503);assert.equal((await get('/arena/client/lines.js')).status,503);assert.equal(await ws(),false);});});
