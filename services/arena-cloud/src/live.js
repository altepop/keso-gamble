// 本番のKPにつなぐ。試合の開始と終了、本人の入場は、署名つきでKESO PLAYのWorkerへ伝える。金額は送らない。
// 秘密の鍵（ARENA_KP_KEY）はこのWorkerだけが持ち、対になる公開鍵は services/valorant-results/arena-kp-policy.json にある。
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)),b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const PAGE=['session','state','aim','spin','gem','skin','wear','deckstate'],DAY=86400000,AGAIN=60000;
/** 設定がなければnull（練習用の台帳を使う）。片方だけなら、練習用に見せかけて動かないよう止める。 */
export function liveFrom(env,o={}){
 if(!env.ARENA_KP_URL&&!env.ARENA_KP_KEY)return null;if(!env.ARENA_KP_URL||!env.ARENA_KP_KEY)throw Error('KP settings are incomplete');
 return createLive({url:env.ARENA_KP_URL,key:env.ARENA_KP_KEY,guild:env.ARENA_DISCORD_GUILD,...o});
}
export function createLive({url,key,guild,request=(...a)=>fetch(...a),now=Date.now}){
 const secret=crypto.subtle.importKey('pkcs8',bytes(key),{name:'Ed25519'},false,['sign']);secret.catch(()=>{});
 const send=(name,raw,headers={})=>request(`${url}/api/kp/arena/${name}`,{method:'POST',headers:{'content-type':'application/json',...headers},body:raw,signal:AbortSignal.timeout(8000)});
 async function post(name,body){
  const raw=JSON.stringify(body),time=String(now()),r=await send(name,raw,{'x-arena-time':time,'x-arena-signature':b64(await crypto.subtle.sign('Ed25519',await secret,new TextEncoder().encode(`${time}.${name}.${raw}`)))});
  const data=await r.json().catch(()=>null);if(!r.ok)throw Object.assign(Error(data?.error??'HTTP '+r.status),{final:r.status>=400&&r.status<500&&r.status!==401&&r.status!==429});return data;
 }
 return {
  post,
  /** Discordで確かめた本人の、5分・1回だけの入場券。用意できない時は空で返し、KPなしで遊べるようにする。 */
  ticket:async user=>{try{return (await post('enter',{guild,user})).ticket;}catch(e){console.log('kp ticket failed',e.message);return '';}},
  /** 画面からの問い合わせを、そのまま取りつぐ。署名のいるものは通さない。 */
  page:async(name,raw)=>{if(!PAGE.includes(name))return Response.json({error:'Not found'},{status:404});try{const r=await send(name,raw);return new Response(await r.text(),{status:r.status});}catch{return Response.json({error:'KPのサーバーにつながりません。少し待って、もう一度お試しください。'},{status:503});}}
 };
}
/**
 * 終わった試合の控え。送る前に残し、届いたら消す。途中で止まっても、目覚ましで送り直す。
 * 同じ試合は何度届いても1回しか払われない。終わる前に止まった試合は払われず、次の開始の時にWorkerが閉じる。
 */
export function createOutbox(storage,post,{delays=[500,2000,5000],now=Date.now,wait=ms=>new Promise(r=>setTimeout(r,ms)),log=console.log}={}){
 const arm=async()=>{if(await storage.getAlarm()===null)await storage.setAlarm(now()+AGAIN);},busy=new Set();
 return {
  async finish(body){
   const id='fin:'+body.id;await storage.put(id,{at:now(),body});await arm();busy.add(id);
   try{for(let i=0;;i++)try{const r=await post('finish',body);await storage.delete(id);return r;}catch(e){if(e.final)await storage.delete(id);if(e.final||i>=delays.length)throw e;await wait(delays[i]);}}finally{busy.delete(id);}
  },
  /** 目覚ましが鳴った時。1日送れなければあきらめ、記録に残す。 */
  async retry(){
   for(const [id,{at,body}] of await storage.list({prefix:'fin:'})){if(busy.has(id))continue;
    try{await post('finish',body);await storage.delete(id);}catch(e){if(e.final||now()-at>DAY){log('kp finish failed',body.id,e.message);await storage.delete(id);}}}
   if((await storage.list({prefix:'fin:',limit:1})).size)await storage.setAlarm(now()+AGAIN);
  }
 };
}
