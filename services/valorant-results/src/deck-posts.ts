// KESOMINION のDiscord投稿。公開のお知らせ（1回だけ）、対戦相手の募集、人どうしの試合の結果。
// 中身は対戦サーバーの署名つき通知から作る。だれにも通知音は鳴らさない（allowed_mentions は空のまま）。
import {ensurePosts,enqueue} from './racing-posts.ts';
import type {KpEnv} from './kp.ts';
// @ts-expect-error The shared card game rules have no TypeScript declarations.
import {WIN,PLAY,FIRST,DEBUT} from '../../../deck/shared/pay.js';
// @ts-expect-error The shared card game rules have no TypeScript declarations.
import {resident} from '../../../deck/shared/residents.js';
export const DECK_PAGE='https://keso-arena-lab.keso-arena.workers.dev/deck';
/** 同じ人の募集は、この間に1回だけ。 */
export const CALL_EVERY=180000;
const yen=(n:number)=>n.toLocaleString('ja-JP');
const button=(label:string,url:string)=>[{type:1,components:[{type:2,style:5,label,emoji:{name:'🃏'},url}]}];
const count=(n:unknown,min:number,max:number):n is number=>Number.isInteger(n)&&(n as number)>=min&&(n as number)<=max;

export const DECK_RELEASE_ID='deck-release:20270102',DECK_RELEASE_FROM=Date.parse('2027-01-02T00:00:00+09:00'),DECK_RELEASE_UNTIL=Date.parse('2027-01-10T00:00:00+09:00');
export const DECK_RELEASE=[
 '🃏 **新作カードゲーム『KESOMINION（ケソミニオン）』公開！**',
 '小銭7枚と空き家3枚から始めて、カードを買い足し、集落を丸ごと買い占めるデッキ構築ゲーム。',
 '',
 '・住民13人がカードになって登場。CPUの相手もこの13人',
 '・ひとりでも、みんなで（4人まで）でも遊べる。短い試合なら約12周',
 '・使うカードは毎回ランダム。自分で10種を決めてもOK',
 '',
 `💰 はじめての1勝 **＋${yen(DEBUT)} KP**、毎日の初勝利 **＋${yen(FIRST)} KP**、1勝ごとに最大 **＋${yen(WIN.human)} KP**。負けても **＋${yen(PLAY)} KP**（短い試合は1勝ごとと負けが半分）`,
 '📍 下のボタンか、KESO PLAYの「遊ぶ → 遊技場」から',
].join('\n');
export async function queueDeckRelease(env:KpEnv,now:number){
 if(now>=DECK_RELEASE_FROM&&now<DECK_RELEASE_UNTIL)await enqueue(env,DECK_RELEASE_ID,DECK_RELEASE,now,undefined,button('KESOMINIONで遊ぶ',DECK_PAGE));
}
/** 募集を1件ためる。続けて押された時は投稿しない。 */
export async function queueDeckCall(env:KpEnv,user:string,body:Record<string,unknown>,now:number):Promise<{error:string}|{posted:boolean}>{
 if(typeof body.code!=='string'||! /^[A-HJ-NP-Z]{5}$/.test(body.code)||!count(body.seats,1,3))return {error:'Invalid room'};
 await ensurePosts(env);const key=`deck-call:${user}:`;
 if(await env.DB.prepare('SELECT 1 FROM kp_posts WHERE id>=? AND id<? AND at>? LIMIT 1').bind(key,`deck-call:${user};`,now-CALL_EVERY).first())return {posted:false};
 await enqueue(env,key+Math.floor(now/CALL_EVERY),`🃏 <@${user}> が **KESOMINION** の対戦相手を募集中！　あと **${body.seats}人**${body.short===true?'（短い試合）':''}\n下のボタンで、そのまま部屋に入れる。部屋コードは \`${body.code}\``,now,undefined,button('部屋に入る',`${DECK_PAGE}?room=${body.code}`));
 return {posted:true};
}
interface Line {name:string;score:number;win:boolean}
/** 人どうしの試合の結果を1件ためる。点がそろっていない古い通知では投稿しない。 */
export async function queueDeckResult(env:KpEnv,id:string,people:Array<{user:string;score:unknown;win:boolean}>,cpus:unknown,short:boolean,now:number){
 const lines:Line[]=[];for(const p of people){if(!count(p.score,-200,500))return;lines.push({name:`<@${p.user}>`,score:p.score,win:p.win});}
 for(const c of Array.isArray(cpus)?cpus.slice(0,3) as Array<Record<string,unknown>>:[]){const name=resident(c?.who)?.name;if(name&&count(c.score,-200,500))lines.push({name:`${name}（CPU）`,score:c.score,win:c.win===true});}
 lines.sort((a,b)=>Number(b.win)-Number(a.win)||b.score-a.score);await ensurePosts(env);
 await enqueue(env,'deck-result:'+id,[`🃏 **KESOMINION** 対戦結果${short?'（短い試合）':''}`,...lines.map(l=>`${l.win?'🏆':'▫️'} ${l.name}　**${l.score}点**`)].join('\n'),now,undefined,button('KESOMINIONで遊ぶ',DECK_PAGE));
}
