// Internal D1 adapter only. Never register an HTTP action directly against commit().
import {isHanchan,entryKP,payoutFor,TERMS_VERSION} from '../../../js/mahjong-east/terms.js';
function id(v){if(typeof v!=='string'||!/^[A-Za-z0-9-]{16,80}$/.test(v))throw Error('invalid id');return v;}
function subject(s){if(!/^\d{15,22}$/.test(s?.guild)||!/^\d{15,22}$/.test(s?.user))throw Error('invalid owner');return s;}
export function createEastEscrow(db){
 async function read(s,matchId){
  subject(s);id(matchId);
  return db.prepare('SELECT id,entry,terms,status,payout,created_at,closed_at FROM mahjong_east_matches WHERE guild=? AND user=? AND id=? UNION ALL SELECT id,entry,terms,status,payout,created_at,closed_at FROM mahjong_hanchan_matches WHERE guild=? AND user=? AND id=?').bind(s.guild,s.user,matchId,s.guild,s.user,matchId).first();
 }
 async function commit(s,{operationId,matchId,action,entry,rank=null,at}){
  subject(s);id(operationId);id(matchId);entryKP(entry);
  if(!Number.isSafeInteger(at)||at<0)throw Error('invalid time');
  const ops=isHanchan(entry)?'mahjong_hanchan_ops':'mahjong_east_ops';
  const prior=()=>db.prepare('SELECT match_id,action,entry,rank FROM '+ops+' WHERE guild=? AND user=? AND id=?').bind(s.guild,s.user,operationId).first();
  let row=await prior();
  if(!row){
   try{await db.prepare('INSERT INTO '+ops+'(terms,guild,user,id,match_id,action,entry,rank,at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(guild,user,id) DO NOTHING').bind(TERMS_VERSION,s.guild,s.user,operationId,matchId,action,entry,rank,at).run();}
   catch(e){row=await prior();if(!row)throw e;}
   row=await prior();
  }
  if(!row||row.match_id!==matchId||row.action!==action||row.entry!==entry||row.rank!==rank)throw Error('operation conflict');
  const result=await read(s,matchId);if(!result)throw Error('missing match');return result;
 }
 return {
  read,
  start(s,{operationId,matchId,entry,at}){return commit(s,{operationId,matchId,entry,at,action:'start'});},
  // Only a trusted server-created session can reach this method; never accept scores from a browser.
  settle(s,{operationId,matchId,session,at}){
   const end=session.snapshot();
   if(end.status!=='finished')throw Error('match not finished');
   const result=payoutFor(end.entry,end.scores);
   return commit(s,{operationId,matchId,entry:end.entry,rank:result.rank,at,action:'settle'});
  },
  // Recovery operator only. Never expose player-triggered refund after seeing the hand.
  refundFailed(s,{operationId,matchId,entry,at}){return commit(s,{operationId,matchId,entry,at,action:'refund'});}
 };
}
