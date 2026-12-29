// Per-owner durable storage coordinator. Only internal authenticated callers.
import {createEastSession} from './mahjong-east-session.js';
import {newEastSecret} from './mahjong-east-random.js';
import {entryKP,TERMS_VERSION} from '../../../js/mahjong-east/terms.js';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9-]{16,80}$/.test(x);
const ownerKey=o=>{if(!/^\d{15,22}$/.test(o?.guild)||!/^\d{15,22}$/.test(o?.user))throw Error('invalid owner');return o.guild+':'+o.user;};
async function matchKey(owner,id){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('mahjong-east-v1:'+ownerKey(owner)+':'+id));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export function createDurableEast({storage,escrow,chooseCpu,ready=async()=>{},canStart=()=>true,clock=Date.now}){
 let tail=Promise.resolve();
 // The live game of the last durable move. Only an in-memory shortcut for replaying the journal: storage stays the authority.
 let hot=null;
 // The move being played right now, so the table can be followed while the others think. Never stored, never authoritative.
 let live=null;const watchers=new Set();
 const tell=()=>{for(const wake of [...watchers])wake();};
 const serial=fn=>{const next=tail.then(fn);tail=next.catch(()=>{});return next;};
 const save=async s=>{await storage.put('match',structuredClone(s));return s;};
 const read=async owner=>{
  const s=await storage.get('match');
  if(s&&s.owner!==ownerKey(owner))throw Error('owner mismatch');
  return s;
 };
 const result=s=>({matchId:s.matchId,...structuredClone(s.snapshot)});
 const restore=s=>createEastSession({seed:s.checkpoint.seed,entry:s.entry,checkpoint:s.checkpoint,chooseCpu,onFrame:tell});
 // Store intent BEFORE calling D1. Never acknowledge a settled result until its D1 receipt is durable.
 async function recover(owner,s){
  if(s.phase==='starting'){
   let row;
   try{row=await escrow.start(owner,{operationId:'start-'+s.matchId,matchId:s.matchId,entry:s.entry,at:s.createdAt});}
   catch(error){
    // An ambiguous network failure preserves the intent. Only a definitive atomic SQL rejection can clear it.
    if(/mahjong debt|CHECK constraint failed|mahjong_(?:east|hanchan)_matches.guild|mahjong match conflict/.test(String(error?.message??error))&&typeof escrow.read==='function'&&!await escrow.read(owner,s.matchId)){
     return save({...s,phase:'closed',checkpoint:null,snapshot:{status:'rejected',entry:s.entry,seq:0,version:TERMS_VERSION}});
    }
    throw error;
   }
   if(row.status!=='open'){
    // An expired/replayed start must never create a second charge or a playable hand.
    return save({...s,phase:'closed',checkpoint:null,snapshot:{status:'rejected',entry:s.entry,seq:0,version:TERMS_VERSION}});
   }
   s=await save({...s,phase:'playing'});
  }
  if(s.phase==='settling'){
   const session=await restore(s);
   if(session.snapshot().status!=='finished')throw Error('unfinished settlement');
   const row=await escrow.settle(owner,{operationId:'close-'+s.matchId,matchId:s.matchId,session,at:s.closedAt});
   if(row.status!=='settled'||row.payout!==s.snapshot.settlement.payout)throw Error('settlement mismatch');
   s=await save({...s,phase:'closed'});
  }
  return s;
 }
 return {
  get(owner){return serial(async()=>{
   const s=await read(owner);
   return s?result(await recover(owner,s)):null;
  });},
  start(owner,{operationId,entry,terms}={}){return serial(async()=>{
   if(!validId(operationId)||terms!==TERMS_VERSION)throw Error('invalid start');
   entryKP(entry);
   let s=await read(owner);
   if(s){
    if(s.startId===operationId){
     if(s.entry!==entry)throw Error('operation conflict');
     return result(await recover(owner,s));
    }
    s=await recover(owner,s);
    if(s.phase!=='closed')throw Error('active match');
   }
   if(!canStart())throw Error('new matches paused');
   await ready();
   if(!canStart())throw Error('new matches paused');
   const matchId=await matchKey(owner,operationId);
   if(typeof escrow.read==='function'&&await escrow.read(owner,matchId))throw Error('operation conflict');
   const session=await createEastSession({seed:newEastSecret(),entry,chooseCpu,onFrame:tell});
   // The match about to be replaced stays as its journal (seed and moves), enough to replay it later.
   if(s?.phase==='closed'&&s.checkpoint){await storage.put('game:'+s.matchId,{entry:s.entry,at:s.closedAt??null,checkpoint:s.checkpoint});await storage.put('game-last',s.matchId);}
   s=await save({owner:ownerKey(owner),matchId,startId:operationId,entry,phase:'starting',createdAt:clock(),checkpoint:session.exportCheckpoint(),snapshot:session.snapshot(),last:null});
   return result(await recover(owner,s));
  });},
  // The latest finished match as one line of text: enough to replay every hand. Never the open one, since it holds the walls.
  record(owner){return serial(async()=>{
   let s=await read(owner);
   if(s&&(s.phase!=='closed'||!s.checkpoint)){const id=await storage.get('game-last');s=id?await storage.get('game:'+id):null;}
   if(!s)throw Error('no finished match');
   const {last:_,...game}=s.checkpoint;
   const packed=new Response(new Blob([JSON.stringify(game)]).stream().pipeThrough(new CompressionStream('gzip')));
   const bytes=new Uint8Array(await packed.arrayBuffer());let text='';for(const b of bytes)text+=String.fromCharCode(b);
   return 'KISHIN1:'+btoa(text);
  });},
  // Waits outside the queue until something new happened in this move, it is over, or the time is up.
  async watch(owner,{matchId,sequence,have}={},limit=6000){
   const key=ownerKey(owner);
   const look=()=>{
    if(live?.owner!==key||live.matchId!==matchId||live.sequence<sequence)return null;
    if(live.sequence>sequence)return {frames:[],done:true};
    const frames=live.session.progress(),over=live.done||!!frames.at(-1)?.end;
    return frames.length>have||over?{frames:structuredClone(frames.slice(have)),done:over}:null;
   };
   const found=look();if(found)return found;
   return new Promise(resolve=>{
    const finish=value=>{clearTimeout(timer);watchers.delete(wake);resolve(value);};
    const wake=()=>{const value=look();if(value)finish(value);};
    const timer=setTimeout(()=>finish({frames:[],done:false}),limit);
    watchers.add(wake);
   });
  },
  move(owner,{operationId,matchId,sequence,choice}={}){return serial(async()=>{
   if(!validId(operationId)||typeof matchId!=='string'||!/^[a-f0-9]{64}$/.test(matchId)||!Number.isSafeInteger(sequence)||sequence<0||!Number.isSafeInteger(choice)||choice<0)throw Error('invalid move');
   let s=await read(owner);
   if(!s||s.matchId!==matchId)throw Error('match unavailable');
   s=await recover(owner,s);
   if(operationId===s.startId)throw Error('operation conflict');
   if(s.last?.id===operationId){
    if(!equal(s.last.command,[sequence,choice]))throw Error('operation conflict');
    return result(s);
   }
   if(s.phase!=='playing'||sequence!==s.snapshot.seq||!s.snapshot.choices?.[choice])throw Error('stale or invalid move');
   const session=hot?.matchId===matchId&&hot.seq===sequence?hot.session:await restore(s);
   // A failed inference or write leaves this game ahead of storage, so forget it until the save succeeds.
   hot=null;
   chooseCpu.begin?.();
   const playing=session.move({sequence,choice});
   live={owner:ownerKey(owner),matchId,sequence,session,done:false};tell();
   let snapshot;
   try{snapshot=await playing;}finally{live.done=true;tell();}
   const finished=snapshot.status==='finished';
   s=await save({...s,checkpoint:session.exportCheckpoint(),snapshot,last:{id:operationId,command:[sequence,choice]},phase:finished?'settling':'playing',...(finished?{closedAt:clock()}: {})});
   if(finished)s=await recover(owner,s);
   else hot={matchId,seq:snapshot.seq,session};
   return result(s);
  });}
 };
}
