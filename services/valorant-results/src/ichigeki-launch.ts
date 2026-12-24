import type {KpEnv} from './kp.ts';
import {earningsWebhook,enqueue,ensurePosts} from './racing-posts.ts';
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import {ICHIGEKI_SALE_START} from '../../../js/luxury.js';
// One post in the 稼ぎch when the three bought tickets go on sale, without a mention. The queue keeps sent rows, so its fixed
// ID is never posted twice. After a day the news is old and nothing is queued any more.
export const ICHIGEKI_SALE_END=ICHIGEKI_SALE_START+86_400_000;
export const ICHIGEKI_SALE_BODY=[
 '🏮 **高級品に「一撃札」3種が入荷や！**',
 '',
 '🔥 **業火の一撃札** 25,000 KP … 勝つ限り1日何度でも。負けたら燃え尽きる',
 '🎟️ **丁半の回数札（5回）** 50,000 KP … 1日1回、5回使える',
 '🏮 **壺振りの黒免状** 500,000 KP … 週2回ずっと使える。称号「壺振り」つき',
 '',
 'KESO PLAYの「高級品」で買って、試合のあと `/ichigeki` で使うてな。',
].join('\n');
const done=new WeakSet<object>();
export async function queueIchigekiSale(env:KpEnv&{KP_EARNINGS_WEBHOOK_URL?:string},now=Date.now()){
 if(now<ICHIGEKI_SALE_START||now>=ICHIGEKI_SALE_END||done.has(env.DB)||!earningsWebhook(env))return false;
 await ensurePosts(env);
 await enqueue(env,'ichigeki-sale:20261226',ICHIGEKI_SALE_BODY,now);
 done.add(env.DB);
 return true;
}
