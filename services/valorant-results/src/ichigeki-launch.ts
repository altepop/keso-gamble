import type {KpEnv} from './kp.ts';
import {earningsWebhook} from './racing-posts.ts';
import {RANK_COMMAND_VERSION,RANK_REGISTRATION_KEY} from './rank-command-registration.ts';
// The @everyone release post of 一撃札 (2026-12-24) said that only 借KP repayments could be played. The owner asked for that
// post to be rewritten in place once everyone can play. It is edited once, after Discord has the new /ichigeki; an edit
// sends no new notification, and repeating it after a lost answer writes the same text again.
export const ICHIGEKI_POST_EDIT_KEY='ichigeki-launch-edit:20261224';
export const ICHIGEKI_POST_EDIT_END=Date.parse('2026-12-28T00:00:00+09:00');
const MESSAGE='1585643470213746703';
export const ICHIGEKI_LAUNCH_BODY=[
 '@everyone',
 '🎴 **新アイテム「一撃札」が登場や！**',
 '',
 '**試合で稼いだKPを、丁半で倍にできる札やで。全員に2枚、もう配ってある！**',
 '',
 '🔥 **丁（偶数）** → 稼いだ額を、もう1回ゲット！',
 '💀 **半（奇数）** → 稼いだ額が没収……',
 '確率は50/50。勝負額に上限なし！',
 '',
 '💸 **借KPがある人は、返済した額で勝負！** 勝てばもう1回ぶん返済、負ければ借KPに逆戻りや。',
 '',
 '**使い方**',
 '① 試合でKPを稼ぐ（VALORANT・ユナイト・雀魂）',
 '② 15分以内に `/ichigeki` と打つ',
 '③ 額を確かめて、使う札のボタンを押す',
 '',
 '⏰ **勝負できるのは直前の試合だけ・15分以内！** 次の試合の結果が入ったら、前の分はもう勝負できへんで（札は減らへん）。',
 '',
 '-# 使えるのは1日1回・500 KP以上が対象。次の札は1月2日(土)0時に1枚（最大2枚）',
 '',
 '🎵 テーマ曲 **『一撃丁半』** も公開中！ `/music play` かKESO PLAYの音楽プレイヤーで聴いてな。',
].join('\n');
const done=new WeakSet<object>();
export async function editIchigekiLaunch(env:KpEnv&{KP_EARNINGS_WEBHOOK_URL?:string},now=Date.now(),request:typeof fetch=fetch){
 if(now>=ICHIGEKI_POST_EDIT_END||done.has(env.DB))return false;
 const url=earningsWebhook(env);if(!url)return false;
 const marks=(await env.DB.prepare('SELECT key,value FROM monitor_state WHERE key IN(?,?)').bind(RANK_REGISTRATION_KEY,ICHIGEKI_POST_EDIT_KEY).all<{key:string;value:string}>()).results;
 if(marks.some(m=>m.key===ICHIGEKI_POST_EDIT_KEY)){done.add(env.DB);return false;}
 if(!marks.some(m=>m.key===RANK_REGISTRATION_KEY&&m.value===RANK_COMMAND_VERSION))return false;
 url.pathname+='/messages/'+MESSAGE;
 const response=await request(url,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({content:ICHIGEKI_LAUNCH_BODY,allowed_mentions:{parse:['everyone']}}),signal:AbortSignal.timeout(10_000)});
 // Rate limits and server errors are tried again next minute; a refusal is final.
 if(!response.ok&&(response.status===429||response.status>=500)){console.warn('ichigeki_post_edit_pending',{status:response.status});return false;}
 if(!response.ok)console.warn('ichigeki_post_edit_refused',{status:response.status});
 await env.DB.prepare('INSERT OR IGNORE INTO monitor_state(key,value) VALUES(?,?)').bind(ICHIGEKI_POST_EDIT_KEY,response.ok?'edited':'refused:'+response.status).run();
 done.add(env.DB);
 return response.ok;
}
