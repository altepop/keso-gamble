import type {KpEnv} from './kp.ts';
import {enqueue,ensurePosts} from './racing-posts.ts';
import {RANK_COMMAND_VERSION,RANK_REGISTRATION_KEY} from './rank-command-registration.ts';
import {MUSIC_REGISTRATION_KEY,MUSIC_REGISTRATION_VERSION} from './music-command-registration.ts';
// One @everyone post in 稼ぎch for the release of 一撃札 and 『一撃丁半』, asked for by the owner on 2026-12-24.
// It waits until Discord has confirmed both /ichigeki and the new /music list, and is never sent between 0:00 and 9:00 JST.
export const ICHIGEKI_LAUNCH_ID='ichigeki-launch:20261224';
export const ICHIGEKI_LAUNCH_END=Date.parse('2026-12-28T00:00:00+09:00');
export const ICHIGEKI_LAUNCH_BODY=[
 '@everyone',
 '🎴 **新アイテム「一撃札」が登場や！**',
 '',
 '借KPの返済を、丁半で勝負できる札やで。**全員に2枚、もう配ってある！**',
 '',
 '🔥 **丁（偶数）** → 返済した額を、もう1回ぶん返済！',
 '💀 **半（奇数）** → 返済した額が、借KPに逆戻り……',
 '確率は50/50。勝負額に上限なし！',
 '',
 '**使い方**',
 '① 借KPがある時に試合で稼ぐ（自動で返済される）',
 '② `/ichigeki` と打つ',
 '③ 返済額を確かめて、使う札のボタンを押す',
 '',
 '⏰ **返済されたらすぐ決めや！** 勝負できるのは**直前の返済だけ・30分以内**。次の返済が入ったら、前の分はもう勝負できへんで（札は減らへん）。',
 '',
 '-# 使えるのは1日1回・500 KP以上の返済が対象。次の札は1月2日(土)0時に1枚（最大2枚）',
 '',
 '🎵 テーマ曲 **『一撃丁半』** も同時公開！ `/music play` かKESO PLAYの音楽プレイヤーで聴いてな。',
].join('\n');
const queued=new WeakSet<object>();
export async function queueIchigekiLaunch(env:KpEnv&{KP_EARNINGS_WEBHOOK_URL?:string},now=Date.now()){
 if(now>=ICHIGEKI_LAUNCH_END||!env.KP_EARNINGS_WEBHOOK_URL||queued.has(env.DB)||new Date(now+9*3_600_000).getUTCHours()<9)return false;
 const marks=(await env.DB.prepare('SELECT key,value FROM monitor_state WHERE key IN(?,?)').bind(RANK_REGISTRATION_KEY,MUSIC_REGISTRATION_KEY).all<{key:string;value:string}>()).results;
 const is=(key:string,value:string)=>marks.some(m=>m.key===key&&m.value===value);
 if(!is(RANK_REGISTRATION_KEY,RANK_COMMAND_VERSION)||!is(MUSIC_REGISTRATION_KEY,MUSIC_REGISTRATION_VERSION))return false;
 await ensurePosts(env);await enqueue(env,ICHIGEKI_LAUNCH_ID,ICHIGEKI_LAUNCH_BODY,now);queued.add(env.DB);
 return true;
}
