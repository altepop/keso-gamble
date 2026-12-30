import type {KpEnv} from './kp.ts';
// @ts-expect-error The shared pure rules have no TypeScript declarations.
import {MINES_CELLS} from '../../../js/casino-more.js';
// Operator only: what the casino really took and paid, from the committed receipts. Read-only, and only when opened.
// A round counts once, when it is settled; an open stake is not a loss yet.
export const CASINO_REVIEW_DAYS=[1,7,30];
const GAMES=['ルーレット','チンチロ','ブラックジャック','マインズ','スロット','ビデオポーカー','バカラ'];
const SETTLED=`FROM kp_operations WHERE guild=? AND at>=? AND json_extract(response,'$.activity') IS NOT NULL
 AND json_extract(response,'$.activity.label') IN (${GAMES.map(g=>`'${g}'`).join(',')})
 AND (json_extract(response,'$.activity.detail')='決着' OR json_extract(response,'$.activity.label')='ルーレット')`;
export const CASINO_TOTALS=`SELECT user,json_extract(response,'$.activity.label') AS game,json_extract(response,'$.operationSource') IS NOT NULL AS forced,COUNT(*) AS rounds,
 SUM(json_extract(response,'$.activity.amount')) AS bet,
 SUM(COALESCE(json_extract(response,'$.activity.payout')-json_extract(response,'$.activity.amount'),json_extract(response,'$.activity.net'),0)) AS net ${SETTLED} GROUP BY user,game,forced`;
export const CASINO_MINES=`SELECT user,at,json_extract(response,'$.result.done.bet') AS bet,json_extract(response,'$.result.done.mines') AS mines,
 json_array_length(response,'$.result.done.opened') AS opened,json_extract(response,'$.result.done.net') AS net ${SETTLED}
 AND json_extract(response,'$.result.done.game')='mines' AND json_extract(response,'$.operationSource') IS NULL ORDER BY at DESC LIMIT 20000`;
interface Total {user:string;game:string;forced:number;rounds:number;bet:number;net:number}
export interface MinesRow {user:string;at:number;bet:number;mines:number;opened:number;net:number}
/** Every cell carries a known chance of a mine, whatever the player does with stakes or when they stop. So the mines
 * actually hit can be held against the number expected; nobody can move that by playing well. */
export function minesLuck(rows:readonly MinesRow[]){
 let expected=0,spread=0,hits=0,cells=0;
 for(const r of rows){
  const hit=r.net<0?1:0;hits+=hit;
  for(let i=0;i<r.opened+hit;i++){const p=r.mines/(MINES_CELLS-i);expected+=p;spread+=p*(1-p);cells++;}
 }
 return {rounds:rows.length,cells,hits,expected:Math.round(expected*10)/10,sigma:spread>0?Math.round((expected-hits)/Math.sqrt(spread)*10)/10:0};
}
export async function casinoReview(env:KpEnv,guild:string,names:Map<string,string>,days:number,now=Date.now()){
 if(!CASINO_REVIEW_DAYS.includes(days))throw Error('期間を選んでください。');
 const since=now-days*86400_000,name=(u:string)=>names.get(u)??'メンバー '+u.slice(-4);
 const [totals,mines]=await Promise.all([
  env.DB.prepare(CASINO_TOTALS).bind(guild,since).all<Total>(),env.DB.prepare(CASINO_MINES).bind(guild,since).all<MinesRow>()]);
 const add=(map:Map<string,{name:string;rounds:number;bet:number;net:number}>,key:string,label:string,t:Total)=>{
  const x=map.get(key)??{name:label,rounds:0,bet:0,net:0};x.rounds+=Number(t.rounds);x.bet+=Number(t.bet);x.net+=Number(t.net);map.set(key,x);};
 const games=new Map(),members=new Map(),forced=new Map();
 for(const t of totals.results){if(t.forced){add(forced,'forced','裏モード',t);continue;}add(games,t.game,t.game,t);add(members,t.user,name(t.user),t);}
 const list=(m:Map<string,{name:string;rounds:number;bet:number;net:number}>)=>[...m.values()].sort((a,b)=>b.net-a.net);
 const rows=mines.results.map(r=>({user:r.user,at:Number(r.at),bet:Number(r.bet),mines:Number(r.mines),opened:Number(r.opened),net:Number(r.net)}));
 const by=new Map<string,MinesRow[]>();for(const r of rows)by.set(r.user,[...(by.get(r.user)??[]),r]);
 return {days,games:list(games),members:list(members),forced:forced.get('forced')??null,
  mines:[...by].map(([user,own])=>({name:name(user),bet:own.reduce((n,r)=>n+r.bet,0),net:own.reduce((n,r)=>n+r.net,0),...minesLuck(own)})).sort((a,b)=>b.net-a.net),
  top:[...rows].filter(r=>r.net>0).sort((a,b)=>b.net-a.net).slice(0,8).map(r=>({name:name(r.user),at:r.at,bet:r.bet,mines:r.mines,opened:r.opened,net:r.net}))};
}
