import {createServer} from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {Client,GatewayIntentBits} from 'discord.js';
import {MusicController} from './player.mjs';
import {validDuelCue} from './duel-cue.mjs';
import catalog from './catalog.json' with {type:'json'};
import soundboard from './soundboard.json' with {type:'json'};

const DISCORD_BOT_TOKEN=process.env.DISCORD_BOT_TOKEN;
const MUSIC_BRIDGE_TOKEN=process.env.MUSIC_BRIDGE_TOKEN;
const MUSIC_GUILD_ID=process.env.MUSIC_GUILD_ID;
const PORT=Number(process.env.PORT??10000);
const configured=Boolean(DISCORD_BOT_TOKEN&&MUSIC_BRIDGE_TOKEN&&MUSIC_BRIDGE_TOKEN.length>=32
  &&/^\d{15,22}$/.test(MUSIC_GUILD_ID??''));
if(!Number.isInteger(PORT)||PORT<1||PORT>65535){
 console.error('Music voice service port invalid');
 process.exit(1);
}
function equal(a,b){
 const x=Buffer.from(a),y=Buffer.from(b);
 return x.length===y.length && timingSafeEqual(x,y);
}
function reply(response,status,body){
 response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
 response.end(JSON.stringify(body));
}
const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildVoiceStates]});
const stateOriginFrom=value=>{
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password
   &&!url.search&&!url.hash&&url.pathname==='/'&&
   (url.hostname.endsWith('.workers.dev')||url.hostname.endsWith('.pages.dev'))?url.origin:null;}
 catch{return null;}
};
let stateOrigin=stateOriginFrom(process.env.MUSIC_STATE_WORKER_URL);
let restored=false,restorePromise=null,checkpointClock=0;
function stateEndpoint(guildId){
 return new URL('/api/discord/music/state?guild='+encodeURIComponent(guildId),stateOrigin);
}
async function saveCheckpoint(guildId,snapshot){
 if(!stateOrigin)return;
 checkpointClock=Math.max(Date.now(),checkpointClock+1);
 const body={guildId,savedAt:checkpointClock,snapshot:snapshot?{...snapshot,guildId}:null};
 const response=await fetch(stateEndpoint(guildId),{
  method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+MUSIC_BRIDGE_TOKEN},
  body:JSON.stringify(body),signal:AbortSignal.timeout(2_500)});
 if(!response.ok)throw Error('checkpoint_http_'+response.status);
}
const music=new MusicController(client,{checkpoint:saveCheckpoint});
async function beginRestore(){
 if(!configured||!client.isReady()||!stateOrigin||restored||restorePromise)return restorePromise;
 restorePromise=(async()=>{
  try{
   const response=await fetch(stateEndpoint(MUSIC_GUILD_ID),{
    headers:{Authorization:'Bearer '+MUSIC_BRIDGE_TOKEN},signal:AbortSignal.timeout(8_000)});
   if(!response.ok)throw Error('restore_http_'+response.status);
   const data=await response.json();
   if(data.snapshot)await music.restore(data.snapshot);
   console.info('music_voice_restore_checked',{hadSavedQueue:Boolean(data.snapshot)});
  }catch{console.warn('music_voice_restore_unavailable');}
  finally{restored=true;restorePromise=null;}
 })();
 return restorePromise;
}
function takeStateHint(request){
 const token=String(request.headers.authorization??'').replace(/^Bearer /,'');
 if(!configured||!equal(token,MUSIC_BRIDGE_TOKEN))return;
 const candidate=stateOriginFrom(request.headers['x-keso-music-state-url']);
 if(!candidate)return;
 if(candidate!==stateOrigin){stateOrigin=candidate;restored=false;}
 if(client.isReady())void beginRestore();
}

client.on('voiceStateUpdate',(oldState,newState)=>music.onVoiceStateUpdate(newState.guild?newState:oldState));
const receipts=new Map();
const duelCueReceipts=new Map();
const soundReceipts=new Map();
function pruneReceipts(now){
 if(receipts.size<200)return;
 for(const [id,entry] of receipts)if(entry.expiresAt<now)receipts.delete(id);
 while(receipts.size>600)receipts.delete(receipts.keys().next().value);
}
async function readBody(req){
 let size=0;const parts=[];
 for await(const chunk of req){
  size+=chunk.length;
  if(size>4096)throw Error('REQUEST_TOO_LARGE');
  parts.push(chunk);
 }
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
const server=createServer(async(req,res)=>{
 const path=new URL(req.url??'/', 'http://localhost').pathname;
 if(req.method==='GET'&&path==='/health'){
  takeStateHint(req);
  const ready=music.health().ready&&(!stateOrigin||restored);
  return reply(res,200,{status:!configured?'configuration_required':ready?'ready':'starting',
    active:music.health().active,tracks:catalog.length,
    trackIds:catalog.map(track=>track.id),sounds:soundboard.length});
 }
 // The only duel voice endpoint. Worker-to-Node service credential must match
 // the existing private music bridge. This never joins an unoccupied VC.
 if(path==='/v1/duel-cue'){
  if(req.method!=='POST')return reply(res,405,{ok:false,reason:'method'});
  if(!configured)return reply(res,503,{ok:false,reason:'not_configured'});
  const token=String(req.headers.authorization??'').replace(/^Bearer /,'');
  if(!equal(token,MUSIC_BRIDGE_TOKEN))return reply(res,401,{ok:false,reason:'unauthorized'});
  let data;
  try{data=await readBody(req);}catch{
   return reply(res,400,{ok:false,reason:'invalid_cue_body'});
  }
  if(data?.guildId!==MUSIC_GUILD_ID||!validDuelCue(data))
   return reply(res,400,{ok:false,reason:'invalid_cue'});
  if(!client.isReady())return reply(res,503,{ok:false,reason:'bot_unavailable'});
  // Two Worker invocations for one committed transition must not repeat audio.
  const key=[data.guildId,data.matchId,data.version,data.kind].join(':');
  const now=Date.now();
  for(const [id,row] of duelCueReceipts)if(row.expiresAt<=now)duelCueReceipts.delete(id);
  let receipt=duelCueReceipts.get(key);
  if(!receipt){
   receipt={expiresAt:now+15*60_000,
    result:music.playDuelCue(data).catch(()=>({played:false,reason:'audio_unavailable'}))};
   duelCueReceipts.set(key,receipt);
   if(duelCueReceipts.size>200)duelCueReceipts.delete(duelCueReceipts.keys().next().value);
  }
  const outcome=await receipt.result;
  return reply(res,200,{ok:true,played:outcome.played,reason:outcome.reason});
 }
 // The soundboard. The Worker takes the KP only after {played:true}, so every refusal is an ordinary answer.
 if(path==='/v1/sound'){
  if(req.method!=='POST')return reply(res,405,{ok:false,reason:'method'});
  if(!configured)return reply(res,503,{ok:false,reason:'not_configured'});
  const token=String(req.headers.authorization??'').replace(/^Bearer /,'');
  if(!equal(token,MUSIC_BRIDGE_TOKEN))return reply(res,401,{ok:false,reason:'unauthorized'});
  let data;
  try{data=await readBody(req);}catch{return reply(res,400,{ok:false,reason:'invalid'});}
  const {guildId,userId,requestId,applicationId,sound}=data??{};
  if(guildId!==MUSIC_GUILD_ID||!/^\d{15,22}$/.test(userId??'')||!/^\d{15,22}$/.test(requestId??'')
    ||typeof sound!=='string'||sound.length>30)return reply(res,400,{ok:false,reason:'invalid'});
  if(!client.isReady()||(stateOrigin&&!restored)){
   if(stateOrigin)void beginRestore();
   return reply(res,503,{ok:false,reason:'bot_unavailable'});
  }
  if(applicationId!==client.user?.id)return reply(res,403,{ok:false,reason:'identity'});
  // One Discord press plays once, even if the Worker asks twice.
  const now=Date.now();
  for(const [id,row] of soundReceipts)if(row.expiresAt<=now)soundReceipts.delete(id);
  let receipt=soundReceipts.get(requestId);
  if(!receipt){
   receipt={expiresAt:now+15*60_000,result:music.playSound({guildId,userId,sound})};
   soundReceipts.set(requestId,receipt);
  }
  const outcome=await receipt.result;
  return reply(res,200,{ok:true,...outcome});
 }
 if(req.method!=='POST'||path!=='/v1/music')
  return reply(res,404,{ok:false,message:'Not found'});
 if(!configured)return reply(res,503,{ok:false,message:'Music voice service is not configured'});
 const token=String(req.headers.authorization??'').replace(/^Bearer /,'');
 if(!equal(token,MUSIC_BRIDGE_TOKEN))return reply(res,401,{ok:false,message:'Unauthorized'});
 try{
  const data=await readBody(req);
  const {guildId,userId,requestId,applicationId,action,track,volume,loop}=data??{};
  if(guildId!==MUSIC_GUILD_ID||!/^\d{15,22}$/.test(userId??'')
    ||!/^\d{15,22}$/.test(requestId??'')||typeof action!=='string'||action.length>20)
    return reply(res,400,{ok:false,message:'Invalid music request'});
  // Verify the voice credential belongs to the same KESO PLAY application that
  // received the signed slash interaction. A webhook or another Bot must not play.
  if(!client.isReady()||(stateOrigin&&!restored)){
   if(stateOrigin)void beginRestore();
   return reply(res,503,{ok:false,message:'Music voice bot is still connecting'});
  }
  if(!/^\d{15,22}$/.test(applicationId??'')||applicationId!==client.user?.id)
    return reply(res,403,{ok:false,message:'KESO PLAY Bot identity mismatch'});
  pruneReceipts(Date.now());
  const existing=receipts.get(requestId);
  if(existing){
   if(existing.fingerprint!==JSON.stringify([guildId,userId,applicationId,action,track,volume,loop]))
    return reply(res,409,{ok:false,message:'Interaction ID was already used'});
   const result=await existing.result;
   return reply(res,result.ok?200:400,result);
  }
  const fingerprint=JSON.stringify([guildId,userId,applicationId,action,track,volume,loop]);
  const pending=music.request({guildId,userId,action,track,volume,loop})
   .then(value=>({ok:true,message:value.message,view:value.view}),error=>({
     ok:false,message:error instanceof Error&&/[\u3040-\u30ff\u4e00-\u9faf]/.test(error.message)
      ?error.message.slice(0,180):'音楽再生を処理できなかった。',
   }));
  receipts.set(requestId,{fingerprint,result:pending,expiresAt:Date.now()+15*60_000});
  const result=await pending;
  return reply(res,result.ok?200:400,result);
 }catch(error){
  return reply(res,error instanceof Error&&error.message==='REQUEST_TOO_LARGE'?413:400,
    {ok:false,message:'音楽コマンドの形式を確認してほしい。'});
 }
});
server.requestTimeout=30_000;
server.listen(PORT,'0.0.0.0',()=>console.info('music_voice_http_ready'));
client.once('clientReady',()=>{
 console.info('music_voice_discord_ready');
 // After a restored song has started: decoding is cheap once, not while listeners wait.
 setTimeout(()=>void music.warmSounds(),15_000).unref();
 if(stateOrigin)void beginRestore();
});
// Login can wait silently when Discord limits the host's shared address. Record why, never the token.
client.rest.on('rateLimited',info=>console.warn('music_voice_discord_rate_limited',{route:info.route,global:info.global,scope:info.scope,retryMs:info.retryAfter??info.timeToReset}));
client.on('error',error=>console.warn('music_voice_discord_error',{code:error?.code??error?.name??'unknown'}));
client.on('shardDisconnect',event=>console.warn('music_voice_discord_closed',{code:event?.code??null}));
async function reportSlowLogin(){
 if(client.isReady())return;
 try{
  const response=await fetch('https://discord.com/api/v10/gateway/bot',{headers:{Authorization:'Bot '+DISCORD_BOT_TOKEN},signal:AbortSignal.timeout(8_000)});
  const body=await response.json().catch(()=>null);
  console.warn('music_voice_login_slow',{status:response.status,retryAfter:response.headers.get('retry-after'),global:body?.global??null,
   code:body?.code??null,logins:body?.session_start_limit?.remaining??null,resetMs:body?.session_start_limit?.reset_after??null});
 }catch(error){console.warn('music_voice_login_slow',{status:error?.name??'network'});}
}
if(configured)setTimeout(()=>void reportSlowLogin(),20_000).unref();
if(configured)client.login(DISCORD_BOT_TOKEN).catch(()=>{
 console.error('music_voice_discord_login_failed');
 process.exitCode=1;server.close();client.destroy();
});
else console.info('music_voice_configuration_required');
function shutdown(){
 server.close();client.destroy();
}
process.once('SIGTERM',shutdown);
process.once('SIGINT',shutdown);
