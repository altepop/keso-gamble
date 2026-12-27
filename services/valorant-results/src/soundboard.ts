import sounds from '../../music-voice/soundboard.json' with {type:'json'};
import discord from '../discord-config.json' with {type:'json'};
import type {KpEnv} from './kp.ts';
import {debtOf} from './kp-debt.ts';
import {schemaMark} from './schema-marker.ts';
import {wakeVoice,type MusicBridgeEnv} from './music-command.ts';
// サウンドボード (/se): the bot plays a short sound in the member's VC. One press costs SE_PRICE, or nothing while a pass runs.
// The KP of a press is taken only after the voice server says the sound is playing, so a silent press never costs anything and
// nothing has to be refunded. The sounds themselves are one list, services/music-voice/soundboard.json.
export const SE_PRICE=300;
export type PassKind='day'|'week'|'forever';
const DAY=86_400_000;
/** until of 永久券; also far beyond every date a timed pass can reach. */
export const FOREVER=9_007_199_254_740_991;
export const SE_PASSES:Readonly<Record<PassKind,{name:string;price:number;ms:number}>>={
 day:{name:'1日券',price:10_000,ms:DAY},
 week:{name:'7日券',price:50_000,ms:7*DAY},
 forever:{name:'永久券',price:500_000,ms:FOREVER},
};
interface Sound {id:string;label:string;emoji?:string;file:string;gain?:number}
export const SOUNDS:readonly Sound[]=sounds;
const PER_PAGE=20;
export const SE_COMPONENT=/^se:(?:go:(\d{1,2})|play:([a-z0-9-]{1,30}):(\d{1,2})|ask:(day|week|forever):(\d{1,2})|buy:(day|week|forever):(\d{15,22}):(\d{1,2})(?::(\d{1,9}))?)$/;

const schema=[
 `CREATE TABLE IF NOT EXISTS kp_sound_passes(id TEXT PRIMARY KEY,guild TEXT NOT NULL,user TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('day','week','forever')),price INTEGER NOT NULL CHECK(typeof(price)='integer' AND price>0),until INTEGER NOT NULL,at INTEGER NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS kp_sound_passes_member ON kp_sound_passes(guild,user,until DESC)`,
 // The pass and its payment are one insert: a wallet that cannot pay aborts both.
 `CREATE TRIGGER IF NOT EXISTS kp_sound_pass_pay AFTER INSERT ON kp_sound_passes BEGIN
  INSERT INTO kp_ledger(id,guild,user,delta,kind,at) VALUES('sound-pass:'||NEW.id,NEW.guild,NEW.user,-NEW.price,'sound-pass',NEW.at);
 END`,
];
const ready=new WeakSet<object>();
export async function ensureSoundboard(env:KpEnv){
 if(ready.has(env.DB))return;
 const mark=await schemaMark(env,'soundboard',schema);
 if(!mark.done)await env.DB.batch([...schema.map(sql=>env.DB.prepare(sql)),...mark.record]);
 ready.add(env.DB);
}
const money=(n:number)=>n.toLocaleString('ja-JP')+' KP';
export interface SoundWallet {balance:number;debt:number;until:number}
export async function soundWallet(env:KpEnv,guild:string,user:string,now=Date.now()):Promise<SoundWallet>{
 await ensureSoundboard(env);
 const debt=await debtOf(env,guild,user);
 const row=await env.DB.prepare(`SELECT COALESCE((SELECT balance FROM kp_wallets WHERE guild=?1 AND user=?2),0) AS balance,
  COALESCE((SELECT until FROM kp_sound_passes WHERE guild=?1 AND user=?2 ORDER BY until DESC LIMIT 1),0) AS until`).bind(guild,user).first<{balance:number;until:number}>();
 const until=Number(row?.until??0);
 return {balance:Number(row?.balance??0),debt,until:until>now?until:0};
}
// Spending is refused while 借KP is owed, like every other purchase; a pass that was already paid keeps working.
const NO_DEBT='NOT EXISTS(SELECT 1 FROM kp_debts WHERE guild=?2 AND user=?3 AND amount>0)';
const DEBT_TEXT='借KPを返し終わるまで、KPでは鳴らせません。入ったKPから自動で返済されます。';
const cannotPay=(w:SoundWallet,price:number)=>w.debt>0?DEBT_TEXT:w.balance<price?`KPが足りません（必要 ${money(price)}・残高 ${money(w.balance)}）。`:null;

/** Buys a pass once per `id`. A running timed pass is extended, so no paid time is lost. Returns what happened, in words. */
export async function buyPass(env:KpEnv,guild:string,user:string,kind:PassKind,id:string,now=Date.now()):Promise<string>{
 const pass=SE_PASSES[kind],key=guild+':'+user+':'+id;
 const before=await soundWallet(env,guild,user,now);
 const bought=()=>env.DB.prepare('SELECT until FROM kp_sound_passes WHERE id=?').bind(key).first<{until:number}>();
 if(await bought())return `${pass.name}は、もう買ってあります。`;
 if(before.until===FOREVER)return '永久券を持っています。いつでも鳴らせます。';
 const refused=cannotPay(before,pass.price);if(refused)return refused;
 await env.DB.prepare(`INSERT OR IGNORE INTO kp_sound_passes(id,guild,user,kind,price,until,at)
  SELECT ?1,?2,?3,?4,?5,CASE WHEN ?4='forever' THEN ${FOREVER} ELSE MAX(?7,COALESCE((SELECT MAX(until) FROM kp_sound_passes WHERE guild=?2 AND user=?3),0))+?6 END,?7
  WHERE (SELECT balance FROM kp_wallets WHERE guild=?2 AND user=?3)>=?5 AND ${NO_DEBT}
  AND NOT EXISTS(SELECT 1 FROM kp_sound_passes WHERE guild=?2 AND user=?3 AND until=${FOREVER})`).bind(key,guild,user,kind,pass.price,pass.ms,now).run();
 if(!await bought())return '買えませんでした。残高を確かめて、もう一度押してください。KPは引かれていません。';
 return `🎟️ ${pass.name}を買いました（−${money(pass.price)}）。`;
}
const REFUSED:Record<string,string>={
 not_in_voice:'先にボイスチャンネルへ入ってください。',
 other_voice:'Botは別のボイスチャンネルにいます。同じチャンネルから押してください。',
 connect_failed:'Botがボイスチャンネルに入れませんでした。',
 unknown_sound:'この音はまだ音楽Botに届いていません。少し待ってください。',
 bot_unavailable:'音楽Botを起動中です。1分ほどしてから、もう一度押してください。',
};
type Env=KpEnv&MusicBridgeEnv;
/** Plays one sound, then takes the KP for it. `id` is the Discord press: it plays once and is paid once. */
export async function playSound(env:Env,guild:string,user:string,soundId:string,id:string,request:typeof fetch=fetch,origin?:string,now=Date.now()):Promise<string>{
 const sound=SOUNDS.find(s=>s.id===soundId);
 if(!sound)return 'この音はなくなりました。/se を開き直してください。';
 const wallet=await soundWallet(env,guild,user,now);
 const free=wallet.until>now;
 if(!free){const refused=cannotPay(wallet,SE_PRICE);if(refused)return refused;}
 const unpaid=free?'':' KPは引かれていません。';
 const awake=await wakeVoice(env,request,origin);
 if(!('base' in awake))return (awake.pending?REFUSED.bot_unavailable:awake.message)+unpaid;
 let answer:{played?:unknown;reason?:unknown;waitSec?:unknown};
 try{
  const response=await request(new URL('/v1/sound',awake.base),{method:'POST',
   headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.MUSIC_BRIDGE_TOKEN},
   body:JSON.stringify({guildId:guild,userId:user,requestId:id,applicationId:discord.applicationId,sound:sound.id}),
   signal:AbortSignal.timeout(18_000)});
  // A voice server that has not been updated yet does not know this address.
  if(response.status===404)return REFUSED.unknown_sound+unpaid;
  answer=await response.json() as typeof answer;
 }catch{return '音楽Botから返事がありませんでした。'+unpaid;}
 if(answer.played!==true){
  if(answer.reason==='too_soon')return `連続では鳴らせません。あと${Math.max(1,Math.min(60,Number(answer.waitSec)||10))}秒待ってください。${unpaid}`;
  return (REFUSED[String(answer.reason)]??'鳴らせませんでした。')+unpaid;
 }
 const name=`${sound.emoji??'🔊'} ${sound.label}`;
 if(free)return `${name} を鳴らしました（券で無料）。`;
 const receipt='sound:'+guild+':'+user+':'+id;
 // Someone who spent the last KP while the sound was starting gets that one for free rather than an error.
 const paid=await env.DB.prepare(`INSERT OR IGNORE INTO kp_ledger(id,guild,user,delta,kind,at) SELECT ?1,?2,?3,-?4,'sound',?5
  WHERE (SELECT balance FROM kp_wallets WHERE guild=?2 AND user=?3)>=?4 AND ${NO_DEBT}`).bind(receipt,guild,user,SE_PRICE,now).run();
 return paid.meta.changes?`${name} を鳴らしました（−${money(SE_PRICE)}）。`:`${name} を鳴らしました。`;
}
type Card={content:string;components:unknown[]};
const button=(label:string,custom_id:string,style=2,emoji?:string,disabled=false)=>({type:2,style,label,custom_id,...(emoji?{emoji:{name:emoji}}:{}),...(disabled?{disabled:true}:{})});
const row=(components:unknown[])=>({type:1,components});
/** The panel: passes (and page buttons) on the first row, up to 20 sounds below. */
export function soundPanel(wallet:SoundWallet,page=0,notice='',list:readonly Sound[]=SOUNDS):Card{
 const pages=Math.max(1,Math.ceil(list.length/PER_PAGE)),at=Math.min(Math.max(0,page),pages-1);
 const shown=list.slice(at*PER_PAGE,(at+1)*PER_PAGE),forever=wallet.until===FOREVER;
 const status=forever?'🎟️ 永久券：いつでも鳴らし放題':wallet.until?`🎟️ <t:${Math.floor(wallet.until/1000)}:f> まで鳴らし放題`:`1回 ${money(SE_PRICE)}（鳴った時だけ引かれます）`;
 const passes=forever?[]:(Object.keys(SE_PASSES) as PassKind[]).map(kind=>button(`${SE_PASSES[kind].name} ${money(SE_PASSES[kind].price)}`,`se:ask:${kind}:${at}`,1));
 const turn=pages>1?[button('前へ',`se:go:${at-1}`,2,undefined,at===0),button('次へ',`se:go:${at+1}`,2,undefined,at===pages-1)]:[];
 const top=[...passes,...turn];
 const rows=[...(top.length?[row(top)]:[])];
 for(let i=0;i<shown.length;i+=5)rows.push(row(shown.slice(i,i+5).map(s=>button(s.label,`se:play:${s.id}:${at}`,2,s.emoji))));
 return {content:[...(notice?[notice,'']:[]),`🔊 **サウンドボード**${pages>1?`（${at+1}/${pages}ページ）`:''}`,status,
  `残高 ${money(wallet.balance)}${wallet.debt>0?`・借KP ${money(wallet.debt)}`:''}`,
  ...(shown.length?['ボイスチャンネルに入って、音のボタンを押してください。']:['音はまだありません。'])].join('\n'),components:rows};
}
/** Before a pass is paid: what it costs and until when it runs. `nonce` makes a double tap on 「買う」 one purchase. */
export function passConfirm(wallet:SoundWallet,kind:PassKind,nonce:string,page:number,now=Date.now()):Card{
 const pass=SE_PASSES[kind],refused=wallet.until===FOREVER?'永久券を持っています。いつでも鳴らせます。':cannotPay(wallet,pass.price);
 if(refused)return soundPanel(wallet,page,'⚠️ '+refused);
 const end=kind==='forever'?'期限なし':`<t:${Math.floor((Math.max(now,wallet.until)+pass.ms)/1000)}:f> まで`;
 return {content:[`🎟️ **${pass.name}を買いますか？**`,`${money(pass.price)}・${end}鳴らし放題`,`残高 ${money(wallet.balance)} → ${money(wallet.balance-pass.price)}`,
   ...(kind!=='forever'&&wallet.until?['いまの券の終わりから延びます。']:[]),'買ったあとの取り消しはできません。'].join('\n'),
  components:[row([button(`買う（−${money(pass.price)}）`,`se:buy:${kind}:${nonce}:${page}:${pass.price}`,3),button('やめる',`se:go:${page}`)])]};
}
/** The command and every button of its panel. */
export async function runSoundboard(env:Env,guild:string,user:string,interactionId:string,custom?:string,request:typeof fetch=fetch,origin?:string,now=Date.now()):Promise<Card>{
 const m=custom===undefined?null:SE_COMPONENT.exec(custom);
 const page=Number(m?.[1]??m?.[3]??m?.[5]??m?.[8]??0);
 // The button carries the price it showed: a confirmation opened before a price change never charges the new one unseen.
 const stale=Boolean(m?.[6])&&Number(m![9])!==SE_PASSES[m![6] as PassKind].price;
 let notice='';
 if(m?.[2])notice=await playSound(env,guild,user,m[2],interactionId,request,origin,now);
 else if(m?.[6]&&!stale)notice=await buyPass(env,guild,user,m[6] as PassKind,m[7],now);
 const wallet=await soundWallet(env,guild,user,now);
 if(stale){
  const card=passConfirm(wallet,m![6] as PassKind,interactionId,page,now);
  return {...card,content:'値段が変わりました。まだ買っていません。\n\n'+card.content};
 }
 return m?.[4]?passConfirm(wallet,m[4] as PassKind,interactionId,page,now):soundPanel(wallet,page,notice);
}
