// KP側のWorkerへ、試合の開始と終了を署名つきで伝える。金額は送らず、返ってきた値を画面へ渡すだけ。
import {createPrivateKey,randomUUID,sign} from 'node:crypto';
/** url: Workerの場所、key: Ed25519秘密鍵（PKCS8をbase64にしたもの） */
export function createKp({url,key,request=fetch,delays=[500,2000,5000,15000,60000,120000,240000],log=()=>{}}){
 const secret=createPrivateKey({key:Buffer.from(key,'base64'),format:'der',type:'pkcs8'});
 async function post(name,body){
  const raw=JSON.stringify(body),time=String(Date.now()),signature=sign(null,Buffer.from(`${time}.${name}.${raw}`),secret).toString('base64');
  const r=await request(`${url}/api/kp/arena/${name}`,{method:'POST',headers:{'Content-Type':'application/json','X-Arena-Time':time,'X-Arena-Signature':signature},body:raw,signal:AbortSignal.timeout(8000)});
  const data=await r.json().catch(()=>null);if(!r.ok)throw Object.assign(Error(data?.error??`HTTP ${r.status}`),{final:r.status>=400&&r.status<500});return data;
 }
 return {
  start:body=>post('start',body),
  deck:body=>post('deck',body),
  deckcall:body=>post('deckcall',{id:randomUUID(),...body}),
  /** 倍率が始まった瞬間の速報。届かなくても試合と支払いには影響しない。 */
  boost:body=>post('boost',body),
  /** 届かなければ間をあけて送り直す。同じ試合IDなので二重には払われない。 */
  async finish(body){for(let i=0;;i++)try{return await post('finish',body);}catch(e){if(e.final||i>=delays.length){log('kp finish failed',body.id,e.message);throw e;}await new Promise(r=>setTimeout(r,delays[i]).unref?.());}}
 };
}
