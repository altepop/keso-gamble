import type {KpEnv} from './kp.ts';
// @ts-expect-error The shared pure browser view has no TypeScript declarations.
import {gameOf} from '../../../js/earn-view.js';
import {modeName} from './kp-history.ts';
// Members' latest wins and losses outside the casino (matches, 雀魂, ユナイト, 決闘, 鬼神卓, 競馬) for the home's ticker.
// Only finished games: a stake alone is not a loss yet. Bounded reads, once every two minutes per isolate.
export interface RecentWin {id:string;name:string;label:string;net:number;time:number}
interface Row {id:string;user:string;delta:number;kind:string;at:number;mode:string|null}
export const RECENT_LEDGER=`SELECT l.id,l.user,l.delta,l.kind,l.at,e.mode FROM (SELECT id,user,delta,kind,at FROM kp_ledger WHERE guild=? ORDER BY at DESC LIMIT 100) l
   LEFT JOIN kp_events e ON l.kind='match' AND e.id=replace(replace(l.id,'penalty:',''),'esc-extra:','')`;
export const RECENT_MATCHES=`SELECT l.id,l.user,l.delta,l.kind,l.at,e.mode FROM (SELECT id,mode FROM kp_events INDEXED BY kp_events_guild_at WHERE guild=? ORDER BY at DESC LIMIT 40) e
   CROSS JOIN kp_ledger l ON l.id IN (e.id,'penalty:'||e.id,'esc-extra:'||e.id,'relic:'||e.id)`;
export const RECENT_UNITE=`SELECT l.id,l.user,l.delta,l.kind,l.at,NULL AS mode FROM (SELECT id,guild FROM unite_atomic_receipts ORDER BY at DESC LIMIT 10) u
   CROSS JOIN kp_ledger l ON l.id IN (u.id,'relic:'||u.id) WHERE u.guild=?`;
export const RECENT_DUELS=`SELECT l.id,l.user,l.delta,l.kind,l.at,NULL AS mode FROM (SELECT id,user_a,user_b FROM kp_board_duels INDEXED BY kp_board_duels_retention WHERE guild=? AND status='finished' ORDER BY updated_at DESC LIMIT 10) d
   CROSS JOIN kp_ledger l ON l.id IN ('duel:stake:a:'||d.id,'duel:stake:b:'||d.id,'duel:payout:a:'||d.id,'duel:payout:b:'||d.id,
    'duel-bonus:'||d.id||':'||d.user_a,'duel-bonus:'||d.id||':'||d.user_b,'relic:duel-bonus:'||d.id||':'||d.user_a,'relic:duel-bonus:'||d.id||':'||d.user_b)`;
// 鬼神卓: read from its own tables, because a 4th place pays nothing and so leaves no settling row in the ledger.
const TABLES=['mahjong_east','mahjong_hanchan'].map(t=>`SELECT * FROM (SELECT id,user,entry,payout,created_at,closed_at FROM ${t}_matches INDEXED BY ${t}_recent WHERE guild=?1 AND status='settled' ORDER BY closed_at DESC LIMIT 10)`).join(' UNION ALL ');
export const RECENT_TABLES=`WITH m AS (SELECT * FROM (${TABLES}) ORDER BY closed_at DESC LIMIT 10)
   SELECT 'mahjong-east:'||id||':start' AS id,user,-entry AS delta,'mahjong-east-entry' AS kind,created_at AS at,NULL AS mode FROM m
   UNION ALL SELECT 'mahjong-east:'||id||':close',user,payout,'mahjong-east-settle',closed_at,NULL FROM m
   UNION ALL SELECT l.id,l.user,l.delta,l.kind,l.at,NULL FROM m CROSS JOIN kp_ledger l ON l.id='relic:mahjong-east:'||m.id`;
const KEEP=120_000,cache=new Map<string,{at:number;rows:Row[]}>();
export async function recentWins(env:KpEnv,guild:string,names:Map<string,string>,now=Date.now()):Promise<{wins:RecentWin[];losses:RecentWin[]}>{
 let hit=cache.get(guild);
 if(!hit||now-hit.at>=KEEP||now<hit.at){
  const db=env.DB,read=async(sql:string)=>(await db.prepare(sql).bind(guild).all<Row>()).results;
  // Long slot sessions and calls write a ledger row each time, so the newest ledger rows alone can miss every match:
  // the latest matches, ユナイト results and duels come from their own (…, at) indexes and pick up their ledger rows by primary key.
  const parts=await Promise.allSettled([read(RECENT_LEDGER),read(RECENT_MATCHES),read(RECENT_UNITE),read(RECENT_DUELS),read(RECENT_TABLES)]);
  if(parts.every(p=>p.status==='rejected'))throw (parts[0] as PromiseRejectedResult).reason;
  const rows=[...new Map(parts.flatMap(p=>p.status==='fulfilled'?p.value:[]).map(r=>[r.id,r])).values()];
  hit={at:now,rows};cache.set(guild,hit);
 }
 return resultsFrom(hit.rows,names);
}
export function resultsFrom(rows:Row[],names:Map<string,string>):{wins:RecentWin[];losses:RecentWin[]}{
 const known=new Map(),games=new Map<string,{user:string;label:string;net:number;time:number}>();
 const items=rows.map(r=>({...r,id:r.kind==='match'?r.id.replace(/^(penalty:|esc-extra:)/,''):r.id,label:r.kind==='mahjong'?'雀魂':r.kind==='unite'?'ポケモンユナイト':r.kind==='skirmish'?'スカーミッシュ':r.mode?modeName(r.mode):''}));
 const race=(r:Row)=>r.kind==='game'&&r.id.split(':').slice(3).join(':').startsWith('race-settle:')?{key:r.id,label:'競馬の的中'}:null;
 // 決闘 and 鬼神卓 write the stake first. Count one only with its stake and its result both read.
 const staked=new Set<string>(),settled=new Set<string>(),mine=(r:Row,key:string)=>r.user+' '+key;
 for(const r of items)if(r.kind!=='relic'){const g=gameOf(r,known);if(!g)continue;known.set(r.id,g);
  if(r.id.startsWith('duel:stake:')||r.kind==='mahjong-east-entry')staked.add(mine(r,g.key));
  if(r.id.startsWith('duel:payout:')||r.kind==='mahjong-east-settle')settled.add(g.key);}
 for(const r of items){
  const g=race(r)??gameOf(r,known);if(!g?.label)continue; // rank changes and unknown rows have no label
  const key=r.user+' '+g.key,x=games.get(key)??{user:r.user,label:g.label,net:0,time:0};
  x.net+=Number(r.delta);x.time=Math.max(x.time,r.at);games.set(key,x);
 }
 const done=[...games].filter(([key,g])=>g.label!=='決闘'&&g.label!=='鬼神卓'||staked.has(key)&&settled.has(key.slice(g.user.length+1)));
 const list=(sign:1|-1)=>done.filter(([,g])=>g.net*sign>=1000).map(([key,g])=>({id:(sign>0?'win:':'loss:')+key,name:names.get(g.user)??'メンバー '+g.user.slice(-4),label:g.label,net:g.net,time:g.time})).sort((a,b)=>b.time-a.time).slice(0,12);
 return {wins:list(1),losses:list(-1)};
}
