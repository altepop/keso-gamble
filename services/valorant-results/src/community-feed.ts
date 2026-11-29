import type {KpEnv} from './kp.ts';
// Public facts only. Never serialize saved wallet state, cards in play, sessions or request hashes.
export interface PublicTrade {label:string;detail:string;amount:number;payout?:number;net?:number}
const games:Record<string,string>={'chinchiro':'チンチロ','bj-start':'ブラックジャック','bj-hit':'ブラックジャック','bj-stand':'ブラックジャック','bj-double':'ブラックジャック','mines-start':'マインズ','mines-pick':'マインズ','mines-cashout':'マインズ','slot':'スロット','vp-deal':'ビデオポーカー','vp-draw':'ビデオポーカー','baccarat':'バカラ'};
const bets:Record<string,string>={red:'赤',black:'黒',even:'偶数',odd:'奇数',low:'1〜18',high:'19〜36',dozen1:'1〜12',dozen2:'13〜24',dozen3:'25〜36',column1:'1列目',column2:'2列目',column3:'3列目',win:'単勝',place:'複勝',player:'プレイヤー',banker:'バンカー',tie:'引き分け'};
export function publicTrade(action:string,args:Record<string,unknown>,result:any):PublicTrade|null{
 if(action==='trade')return {label:args.side==='buy'?'株を購入':'株を売却',detail:`${args.symbol} · ${args.quantity}株`,amount:0};
 const b=result?.bet;
 if(action==='race-bet'&&b)return {label:'競馬にベット',detail:`${new Date(b.raceId).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}発 · ${bets[b.type]??b.type} · ${b.horse}番`,amount:b.amount};
 if(action==='ml-bet'&&b)return {label:'Mリーグにベット',detail:`${b.player} · ${b.type==='last'?'ラス':'トップ'} · ${b.match}`,amount:b.amount};
 if(action==='spin')return {label:'ルーレット',detail:`${result.type==='numbers'?result.bets.map((b:any)=>`${b.number}番 ${b.amount} KP`).join(' / '):result.type==='number'?result.choice+'番':bets[result.type]??result.type} → ${result.outcome}`,amount:result.amount,payout:result.payout};
 if(action==='chinchiro')return {label:games[action],detail:'決着',amount:result.amount,net:result.net};
 if(!games[action])return null;
 if(result?.done){const d=result.done;return {label:games[action],detail:'決着',amount:d.bet*(d.doubled?2:1),payout:d.payout};}
 if(['bj-start','mines-start','vp-deal','bj-double'].includes(action))return {label:games[action],detail:'ベット成立',amount:Number(args.amount??result.hand?.bet??result.game?.bet)};
 return null;
}
export const feedIndex=`CREATE INDEX IF NOT EXISTS kp_public_activity_recent ON kp_operations(guild,at DESC,user,id) WHERE json_extract(response,'$.activity') IS NOT NULL OR json_extract(response,'$.stockTrade') IS NOT NULL`;
/** Cheap monotonic change marker for append-only activity records.
 * MAX(rowid) is a fast lookup in SQLite's table B-tree, independent of the
 * number of historical rows. False positives (other guild/private actions)
 * just cause an extra full refresh; false negatives are avoided for inserts.
 * The client also forces a full refresh every 60 seconds for changed aliases.
 */
function pachinkoFeedEnabled(env:KpEnv){
 return Boolean(env.KP_PACHINKO_CONFIG&&(env.KP_PACHINKO_MODE==='active'||env.KP_PACHINKO_MODE==='drain'));
}
export async function feedRevision(env:KpEnv):Promise<number>{
 const row=await env.DB.prepare('SELECT MAX(rowid) AS latest FROM kp_operations').first<{latest:number|null}>();
 if(!pachinkoFeedEnabled(env))return row?.latest??0;
 const pachinko=await env.DB.prepare('SELECT MAX(rowid) AS latest FROM pachinko_operations').first<{latest:number|null}>();
 return (row?.latest??0)+(pachinko?.latest??0);
}
// An optional account-scoped time window only filters public stock entries. Receipts, lots and ledgers remain immutable.
// The interval applies to trade timestamps, so ending it does not republish those trades.
export async function communityFeed(env:KpEnv,guild:string,names:Map<string,string>){
 const rows=(await env.DB.prepare(`SELECT id,user,at,json_extract(response,'$.activity') AS activity,json_extract(response,'$.stockTrade') AS stock FROM kp_operations AS o WHERE guild=? AND (json_extract(response,'$.activity') IS NOT NULL OR json_extract(response,'$.stockTrade') IS NOT NULL)
 AND CASE WHEN json_extract(response,'$.stockTrade') IS NOT NULL OR json_extract(response,'$.activity.label') IN ('株を購入','株を売却')
 THEN NOT EXISTS(SELECT 1 FROM kp_settings AS s WHERE s.key='stock-feed-private:'||o.guild||':'||o.user
  AND CASE WHEN json_valid(s.value) THEN
   json_type(s.value,'$.from')='integer' AND json_type(s.value,'$.until')='integer'
   AND o.at>=json_extract(s.value,'$.from') AND o.at<json_extract(s.value,'$.until')
  ELSE 0 END)
 ELSE 1 END
 ORDER BY at DESC,user,id LIMIT 40`).bind(guild).all<{id:string;user:string;at:number;activity:string|null;stock:string|null}>()).results;
 const entries=rows.map(r=>{
  const stock=r.stock?JSON.parse(r.stock):null,activity:PublicTrade=r.activity?JSON.parse(r.activity):{label:stock.side==='buy'?'株を購入':'株を売却',detail:`${stock.symbol} · ${stock.quantity}株`,amount:0};
  if(stock){activity.detail=`${stock.symbol} · ${stock.quantity}株 × ${stock.price.toLocaleString('ja-JP')} KP`;activity.amount=stock.gross??stock.quantity*stock.price;}
  return {id:r.user+':'+r.id,name:names.get(r.user)??'メンバー '+r.user.slice(-4),time:r.at,...activity};
 });
 if(!pachinkoFeedEnabled(env))return {entries};
 const settled=(await env.DB.prepare(`SELECT recent.rowid AS event_id,recent.user,recent.at,
  -opening.delta AS loan, recent.delta AS exchange
  FROM (SELECT rowid,guild,user,session_id,at,delta FROM pachinko_operations
    WHERE guild=? AND action='settle' ORDER BY at DESC,user,session_id LIMIT 40) AS recent
  JOIN pachinko_operations AS opening ON opening.guild=recent.guild AND opening.user=recent.user
    AND opening.session_id=recent.session_id AND opening.action='start'`).bind(guild)
   .all<{event_id:number;user:string;at:number;loan:number;exchange:number}>()).results;
 for(const row of settled){
  entries.push({id:'pachinko:'+row.event_id,name:names.get(row.user)??'メンバー '+row.user.slice(-4),time:row.at,
   label:'パチンコ',detail:'精算済み',amount:row.loan,payout:row.exchange,net:row.exchange-row.loan});
 }
 entries.sort((a,b)=>b.time-a.time);
 return {entries:entries.slice(0,40)};
}
