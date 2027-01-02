// Durable Object の中の SQLite を、D1 と同じ使い方で包む。支払いのコードは本番と同じものをそのまま動かす。
import {kpSchema} from '../../valorant-results/src/kp.ts';
import {arenaApi,arenaTicket,ensureArenaKp} from '../../valorant-results/src/arena-kp.ts';
import {matchMaker} from '../../arena/practice.mjs';

const MAPPING={guildId:'practice',accounts:[]},reply=(b,status=200)=>Response.json(b,{status});
function database(storage){
 const sql=storage.sql,trim=t=>t.trim().replace(/;$/,'');
 // rowsWritten は索引の分も含むので、変わった行数は SQLite の changes() で数える。
 const run=q=>{sql.exec(trim(q.text),...q.values).toArray();return {success:true,meta:{changes:Number(sql.exec('SELECT changes() AS n').one().n)}};};
 class Query{constructor(text,values=[]){Object.assign(this,{text,values});}bind(...v){return new Query(this.text,v);}
  async first(){return sql.exec(trim(this.text),...this.values).toArray()[0]??null;}async all(){return {results:sql.exec(trim(this.text),...this.values).toArray()};}async run(){return run(this);}}
 return {prepare:t=>new Query(t),batch:async qs=>storage.transactionSync(()=>qs.map(run))};
}
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
/** 練習用の台帳。署名の鍵は毎回作り、この中だけで使う。記録は更新しても残る。 */
export async function createLedger(storage){
 const pair=await crypto.subtle.generateKey({name:'Ed25519'},true,['sign','verify']),salt=crypto.randomUUID()+crypto.randomUUID(),DB=database(storage);
 for(const s of kpSchema)storage.sql.exec(s);
 const env={DB,KP_ARENA_CONFIG:JSON.stringify({enabled:true,salt,publicKey:b64(await crypto.subtle.exportKey('spki',pair.publicKey))})};await ensureArenaKp(env);
 const maker=matchMaker(salt,{keep:2});
 async function notify(name,body){
  const raw=JSON.stringify(body),time=String(Date.now()),signature=b64(await crypto.subtle.sign('Ed25519',pair.privateKey,new TextEncoder().encode(`${time}.${name}.${raw}`)));
  const r=await call(name,raw,{'x-arena-time':time,'x-arena-signature':signature}),data=await r.json();if(!r.ok)throw Error(data.error??'HTTP '+r.status);return data;
 }
 const call=(name,raw,headers={})=>arenaApi(new Request('http://x/',{method:'POST',headers,body:raw}),env,MAPPING,'/api/kp/arena/'+name,reply);
 return {newMatch:maker.next,ready:maker.fill,ticket:user=>arenaTicket(env,{guild:MAPPING.guildId,user}).then(t=>t.ticket),
  /** 画面から呼べるのはこれだけ。試合の開始と終了は、この中の対戦サーバーだけが伝える。 */
  page:(name,raw)=>['session','state','aim','spin','gem','skin','wear','deckstate'].includes(name)?call(name,raw):Promise.resolve(reply({error:'Not found'},404)),
  kp:{start:b=>notify('start',b),finish:b=>notify('finish',b),boost:b=>notify('boost',b),look:b=>notify('look',b),deck:b=>notify('deck',b)}};
}
