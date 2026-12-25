import type {KpEnv} from './kp.ts';
// @ts-expect-error The shared pure browser view has no TypeScript declarations.
import {gameOf} from '../../../js/earn-view.js';
import {modeName} from './kp-history.ts';
// Members' latest wins outside the casino (matches, 雀魂, ユナイト, 決闘, 鬼神卓, 競馬) for the home's ticker. Winnings only:
// the same results are already posted to the earnings channel. Bounded reads, once every two minutes per isolate.
export interface RecentWin {id:string;name:string;label:string;net:number;time:number}
interface Row {id:string;user:string;delta:number;kind:string;at:number;mode:string|null}
export const RECENT_LEDGER=`SELECT l.id,l.user,l.delta,l.kind,l.at,e.mode FROM (SELECT id,user,delta,kind,at FROM kp_ledger WHERE guild=? ORDER BY at DESC LIMIT 100) l
   LEFT JOIN kp_events e ON l.kind='match' AND e.id=replace(replace(l.id,'penalty:',''),'esc-extra:','')`;
export const RECENT_MATCHES=`SELECT l.id,l.user,l.delta,l.kind,l.at,e.mode FROM (SELECT id,mode FROM kp_events INDEXED BY kp_events_guild_at WHERE guild=? ORDER BY at DESC LIMIT 40) e
   CROSS JOIN kp_ledger l ON l.id IN (e.id,'penalty:'||e.id,'esc-extra:'||e.id,'relic:'||e.id)`;
export const RECENT_UNITE=`SELECT l.id,l.user,l.delta,l.kind,l.at,NULL AS mode FROM (SELECT id,guild FROM unite_atomic_receipts ORDER BY at DESC LIMIT 10) u
   CROSS JOIN kp_ledger l ON l.id IN (u.id,'relic:'||u.id) WHERE u.guild=?`;
const KEEP=120_000,cache=new Map<string,{at:number;rows:Row[]}>();
export async function recentWins(env:KpEnv,guild:string,names:Map<string,string>,now=Date.now()):Promise<RecentWin[]>{
 let hit=cache.get(guild);
 if(!hit||now-hit.at>=KEEP||now<hit.at){
  const db=env.DB,read=async(sql:string)=>(await db.prepare(sql).bind(guild).all<Row>()).results;
  // Long slot sessions and calls write a ledger row each time, so the newest ledger rows alone can miss every match:
  // the latest matches and ユナイト results come from their own (…, at) indexes and pick up their ledger rows by primary key.
  const parts=await Promise.allSettled([read(RECENT_LEDGER),read(RECENT_MATCHES),read(RECENT_UNITE)]);
  if(parts.every(p=>p.status==='rejected'))throw (parts[0] as PromiseRejectedResult).reason;
  const rows=[...new Map(parts.flatMap(p=>p.status==='fulfilled'?p.value:[]).map(r=>[r.id,r])).values()];
  hit={at:now,rows};cache.set(guild,hit);
 }
 return winsFrom(hit.rows,names);
}
export function winsFrom(rows:Row[],names:Map<string,string>):RecentWin[]{
 const known=new Map(),games=new Map<string,{user:string;label:string;net:number;time:number}>();
 const items=rows.map(r=>({...r,id:r.kind==='match'?r.id.replace(/^(penalty:|esc-extra:)/,''):r.id,label:r.kind==='mahjong'?'雀魂':r.kind==='unite'?'ポケモンユナイト':r.kind==='skirmish'?'スカーミッシュ':r.mode?modeName(r.mode):''}));
 const race=(r:Row)=>r.kind==='game'&&r.id.split(':').slice(3).join(':').startsWith('race-settle:')?{key:r.id,label:'競馬の的中'}:null;
 for(const r of items)if(r.kind!=='relic'){const g=gameOf(r,known);if(g)known.set(r.id,g);}
 for(const r of items){
  const g=race(r)??gameOf(r,known);if(!g?.label)continue; // rank changes and unknown rows have no label
  const key=r.user+' '+g.key,x=games.get(key)??{user:r.user,label:g.label,net:0,time:0};
  x.net+=Number(r.delta);x.time=Math.max(x.time,r.at);games.set(key,x);
 }
 return [...games].filter(([,g])=>g.net>=1000).map(([key,g])=>({id:'win:'+key,name:names.get(g.user)??'メンバー '+g.user.slice(-4),label:g.label,net:g.net,time:g.time})).sort((a,b)=>b.time-a.time).slice(0,12);
}
