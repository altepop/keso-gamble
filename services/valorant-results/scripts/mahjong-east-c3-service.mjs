// Standalone C3 inference process. No KP credentials, D1 access, or player identities.
import {createServer} from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createC3Reviewer} from './mahjong-c3-infer.mjs';
import {prepareC3Assets} from './mahjong-c3-download.mjs';
import {validatePublicCase} from './c3-vendor/modeb-c3-encoder.mjs';
const VERSION='c3-v1.0-observation-1';
function authorized(value,secret){
 const a=Buffer.from(value??''),b=Buffer.from('Bearer '+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export function createC3InferenceServer({runtime,secret,maxPending=4}){
 if(runtime.version!==VERSION||typeof runtime.infer!=='function'||typeof secret!=='string'||!/^[-_a-zA-Z0-9]{32,128}$/.test(secret)||!Number.isInteger(maxPending)||maxPending<1||maxPending>16)throw Error('invalid C3 service configuration');
 let pending=0,queue=Promise.resolve();
 const reply=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
 return createServer(async(req,res)=>{
  if(req.method==='GET'&&req.url==='/health')return reply(res,200,{version:VERSION,ready:true});
  if(req.method!=='POST'||req.url!=='/infer')return reply(res,404,{error:'not found'});
  if(!authorized(req.headers.authorization,secret))return reply(res,401,{error:'unauthorized'});
  if(pending>=maxPending)return reply(res,429,{error:'busy'});
  pending++;
  try{
   let size=0;const chunks=[];
   for await(const chunk of req){size+=chunk.length;if(size>131072){reply(res,413,{error:'body too large'});return;}chunks.push(chunk);}
   let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(Object.keys(input).some(k=>!['seat','events','at_kan_select','after_reach'].includes(k)))throw Error('unknown input');validatePublicCase(input);}catch{return reply(res,400,{error:'invalid input'});}
   // One serialized model invocation at a time; queue is bounded.
   const run=queue.then(()=>runtime.infer(input));queue=run.catch(()=>{});
   const result=await run;
   return reply(res,200,{version:VERSION,result});
  }catch{return reply(res,503,{error:'inference unavailable'});}
  finally{pending--;}
 });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const root=await prepareC3Assets(),runtime=await createC3Reviewer(root);
 await runtime.probe();
 const server=createC3InferenceServer({runtime,secret:process.env.MAHJONG_C3_SERVICE_TOKEN});
 const port=Number(process.env.PORT??8788);if(!Number.isInteger(port)||port<1||port>65535)throw Error('invalid port');
 server.requestTimeout=20000;server.headersTimeout=10000;
 server.listen(port,process.env.HOST??'127.0.0.1',()=>console.log('C3 inference ready '+VERSION));
 const stop=()=>server.close(()=>runtime.close().finally(()=>process.exit(0)));
 process.on('SIGTERM',stop);process.on('SIGINT',stop);
}
