// 鬼神卓の成績: kept in the member's own table storage, so a hand costs D1 nothing.
import type {TableSession} from './mahjong-news.ts';
// @ts-expect-error The shared browser module has no TypeScript declarations.
import {isHanchan} from '../../../js/mahjong-east/terms.js';
export interface Kind {ranks:number[];net:number;hands:number;wins:number;dealt:number;riichi:number;called:number;wonPoints:number;dealtPoints:number}
export interface Stats {since:number;last:string;east:Kind;hanchan:Kind;best:{total:number;yaku:string[]}|null;streak:number;bestStreak:number;habit?:Habit}
/** 打ち方: sums over hands since `since`. `yaku` counts the member's own wins by yaku. */
export interface Habit {since:number;sums:Record<string,number>;yaku:Record<string,number>}
export interface Bests {points?:number;streak?:number}
const kind=():Kind=>({ranks:[0,0,0,0],net:0,hands:0,wins:0,dealt:0,riichi:0,called:0,wonPoints:0,dealtPoints:0});
export const newStats=(now:number):Stats=>({since:now,last:'',east:kind(),hanchan:kind(),best:null,streak:0,bestStreak:0});
/** Adds one answered move. The same move never counts twice. */
export function addMove(old:Stats,s:TableSession,key:string,now=Date.now()):{stats:Stats;bests:Bests}{
 if(old.last===key)return {stats:old,bests:{}};
 const stats=structuredClone(old),k=isHanchan(s.entry)?stats.hanchan:stats.east,bests:Bests={};stats.last=key;
 const counted=s.habits??[],ended=(s.frames??[]).filter(f=>f.end);
 if(counted.length){
  const h=stats.habit??={since:now,sums:{},yaku:{}},add=(name:string,n:number)=>{h.sums[name]=(h.sums[name]??0)+n;};
  counted.forEach((c,i)=>{
   const e=ended[i]?.end;if(!e)return;
   for(const [name,n] of Object.entries(c))add(name,n);
   add('hands',1);
   if(e.winner===0){add('wins',1);add('points',e.total??0);for(const y of e.yaku??[])if(!y.endsWith('ドラ'))h.yaku[y]=(h.yaku[y]??0)+1;}
   else if(e.loser===0)add('dealt',1);
  });
 }
 for(const f of s.frames??[]){
  const e=f.end;if(!e)continue;
  k.hands++;
  if(f.view.riichi?.[0])k.riichi++;
  if(f.view.melds?.[0]?.some(m=>m.type!=='ankan'))k.called++;
  if(e.winner===0){
   const total=e.total??0;k.wins++;k.wonPoints+=total;
   if(total>(stats.best?.total??0)){stats.best={total,yaku:(e.yaku??[]).slice(0,14)};bests.points=total;}
  }else if(e.loser===0){k.dealt++;k.dealtPoints+=e.total??0;}
 }
 if(s.status==='finished'&&s.settlement){
  k.ranks[s.settlement.rank-1]++;k.net+=s.settlement.net;
  stats.streak=s.settlement.rank===1?stats.streak+1:0;
  if(stats.streak>stats.bestStreak){stats.bestStreak=stats.streak;bests.streak=stats.streak;}
 }
 return {stats,bests};
}
/** Matches from before the table counted: places and KP only, read once per member. */
export async function pastMatches(db:D1Database,owner:{guild:string;user:string},except:string,stats:Stats):Promise<Stats>{
 const read=(table:string)=>`SELECT id,entry,payout FROM ${table} WHERE guild=? AND user=? AND status='settled'`;
 const rows=(await db.prepare(read('mahjong_east_matches')+' UNION ALL '+read('mahjong_hanchan_matches')).bind(owner.guild,owner.user,owner.guild,owner.user).all<{id:string;entry:number;payout:number}>()).results;
 for(const r of rows){
  const rank=[12,6,3,0].findIndex(x=>x*r.entry/4===r.payout);
  if(r.id===except||rank<0)continue;
  const k=isHanchan(r.entry)?stats.hanchan:stats.east;k.ranks[rank]++;k.net+=r.payout-r.entry;
 }
 return stats;
}
/** The group's record moves only upwards. True when this member just took it from an earlier holder. */
export async function takeRecord(db:D1Database,guild:string,name:'points'|'streak',value:number,user:string):Promise<boolean>{
 const key='mj-record:'+guild+':'+name;
 const old=await db.prepare('SELECT value FROM kp_settings WHERE key=?').bind(key).first<{value:string}>();
 if(old&&Number(JSON.parse(old.value).n)>=value)return false;
 const saved=await db.prepare("INSERT INTO kp_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(json_extract(kp_settings.value,'$.n') AS INTEGER)<CAST(json_extract(excluded.value,'$.n') AS INTEGER)").bind(key,JSON.stringify({n:value,user})).run();
 return !!old&&saved.meta.changes>0;
}
