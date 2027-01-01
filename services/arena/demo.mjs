// 仲間内で試すためのサーバー。対戦サーバーと、練習用のKP台帳を1つで動かす。
// 台帳は本番のWorkerと同じ支払いコードをメモリ内のDBで動かすだけで、本番のKP・D1・Discordにはつながらない。止まると記録は消える。
import {DatabaseSync} from 'node:sqlite';
import {generateKeyPairSync,randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {kpSchema} from '../valorant-results/src/kp.ts';
import {arenaApi,arenaTicket,ensureArenaKp,boostOf} from '../valorant-results/src/arena-kp.ts';
import {createArena} from './server.mjs';
import {createKp} from './kp.mjs';
import {doorFrom} from './door.mjs';

const HEAD={'x-robots-tag':'noindex, nofollow','cache-control':'no-store'},GUEST=/(?:^|;\s*)guest=(g[a-f0-9]{24})(?:;|$)/;
/** 倍率の出やすさ（%）。試しやすいよう、本番の 2%・0.1% より大きくしてある。 */
const LUCK={10:30,100:5};
function memory(){
 const sql=new DatabaseSync(':memory:');for(const s of kpSchema)sql.exec(s);
 class Query{constructor(text,values=[]){Object.assign(this,{text,values});}bind(...v){return new Query(this.text,v);}
  async first(){return sql.prepare(this.text).get(...this.values)??null;}async all(){return {results:sql.prepare(this.text).all(...this.values)};}
  run(){return Promise.resolve({meta:{changes:Number(sql.prepare(this.text).run(...this.values).changes)}});}}
 // 途中で待つと別の処理が同じ取引に混ざるため、まとめて同期で実行する。
 return {prepare:t=>new Query(t),batch:async qs=>{sql.exec('BEGIN');try{const r=qs.map(q=>({meta:{changes:Number(sql.prepare(q.text).run(...q.values).changes)}}));sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
}
export async function createDemo({port=8787,luck=LUCK,door=null,origins=[],log=()=>{}}={}){
 const {privateKey,publicKey}=generateKeyPairSync('ed25519'),salt=randomBytes(16).toString('hex'),mapping={guildId:'demo',accounts:[]};
 const env={DB:memory(),KP_ARENA_CONFIG:JSON.stringify({enabled:true,salt,publicKey:publicKey.export({format:'der',type:'spki'}).toString('base64')})};await ensureArenaKp(env);
 // 倍率は試合IDから決まる。出したい倍率のIDを先に用意しておき、試合ごとに1つ使う。
 const stock={1:[],10:[],100:[]};let filling=null;const fill=()=>filling??=(async()=>{for(let i=0;i<40000&&Object.values(stock).some(x=>x.length<8);i++){const id=randomUUID(),x=stock[await boostOf(salt,id)];if(x.length<8)x.push(id);}})().finally(()=>{filling=null;});await fill();
 const newMatch=()=>{const n=Math.random()*100,k=n<luck[100]?100:n<luck[100]+luck[10]?10:1,id=stock[k].pop()??randomUUID();fill().catch(e=>log('stock failed',e.message));return id;};
 const reply=(b,status=200)=>Response.json(b,{status});let arena;
 const page=async(req,res)=>{
  if(door&&await door.stop(req,res))return true;
  const url=new URL(req.url,'http://x'),path=url.pathname,https=req.headers['x-forwarded-proto']?.split(',')[0]==='https';
  if(path==='/robots.txt'){res.writeHead(200,{...HEAD,'content-type':'text/plain'}).end('User-agent: *\nDisallow: /\n');return true;}
  // 1コマの計算にかかった時間。33ミリ秒を超え続けると試合が遅れる。
  if(path==='/stats'){const x=[...arena.stats.ticks].sort((a,b)=>a-b),at=q=>+(x[Math.floor(x.length*q)]??0).toFixed(2);res.writeHead(200,{...HEAD,'content-type':'application/json'}).end(JSON.stringify({rooms:arena.rooms.size,ticks:x.length,p50:at(.5),p95:at(.95),p99:at(.99),max:at(.9999)}));return true;}
  if(path==='/'&&req.method==='GET'){
   const user=door?.who(req)??GUEST.exec(req.headers.cookie??'')?.[1]??'g'+randomBytes(12).toString('hex'),t=await arenaTicket(env,{guild:mapping.guildId,user});
   res.writeHead(302,{...HEAD,location:'/arena/'+(t?'#t='+t.ticket:''),'set-cookie':`guest=${user}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${https?'; Secure':''}`}).end();return true;
  }
  if(path==='/arena/client/env.js'){
   res.writeHead(200,{...HEAD,'content-type':'text/javascript; charset=utf-8'}).end(`window.ARENA_SERVER=location.origin.replace(/^http/,'ws')+'/arena-ws';window.ARENA_KP=location.origin;\naddEventListener('DOMContentLoaded',()=>{document.title='KESO ARENA テスト版';const h=document.querySelector('.top h1');if(h){h.className='keep';h.insertAdjacentHTML('beforeend','<small>テスト版・KPは練習用</small>');}});\n`);return true;
  }
  // ホーム画面のアイコンから開いた時も、入場券を受け取る所から始める。
  if(path==='/arena/manifest.webmanifest'){const m=JSON.parse(await readFile(new URL('../../arena/manifest.webmanifest',import.meta.url),'utf8'));res.writeHead(200,{...HEAD,'content-type':'application/manifest+json'}).end(JSON.stringify({...m,name:'KESO ARENA テスト版',start_url:'/',scope:'/'}));return true;}
  const api=/^\/api\/kp\/arena\/([a-z]+)$/.exec(path)?.[1];if(!api)return false;
  // 試合の開始と終了は署名がないと通らないので、画面用の口と同じ所で受けてよい。
  if(req.method!=='POST'){res.writeHead(404).end();return true;}
  let body='';for await(const c of req){body+=c;if(body.length>4096){res.writeHead(413).end();return true;}}
  const r=await arenaApi(new Request('http://x'+path,{method:'POST',headers:Object.fromEntries(Object.entries(req.headers).filter(([k])=>k.startsWith('x-arena')||k==='content-type')),body}),env,mapping,path,reply).catch(e=>{log('ledger failed',e.message);return reply({error:'練習用の台帳でエラーが起きました。'},500);});
  res.writeHead(r.status,{...HEAD,'content-type':'application/json'}).end(await r.text());return true;
 };
 const kp=createKp({url:`http://127.0.0.1:${port}`,key:privateKey.export({format:'der',type:'pkcs8'}).toString('base64'),log});
 arena=createArena({maxRooms:12,maxSockets:60,origins,own:true,kp,newMatch,page,guard:door?req=>!!door.who(req):null,log});return arena;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const port=Number(process.env.PORT)||8787,arena=await createDemo({port,door:doorFrom(process.env,{log:console.log}),origins:(process.env.ARENA_ORIGINS??'').split(',').map(s=>s.trim()).filter(Boolean),log:console.log});arena.http.listen(port,()=>console.log('KESO ARENA demo',port));
 for(const s of ['SIGTERM','SIGINT'])process.on(s,()=>arena.close().then(()=>process.exit(0)));
}
