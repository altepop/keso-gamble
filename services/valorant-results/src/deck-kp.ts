// KESOMINION の支払い。入場券と接続はKESO ARENAと同じものを使い、試合の終わりは対戦サーバーの署名つき通知だけを受け付ける。
// 二重払いは台帳のIDだけで防ぐ。同じ試合は何度届いても、1人1回しか入金しない。
import {ensurePosts,enqueue} from './racing-posts.ts';
import {queueDeckResult} from './deck-posts.ts';
import type {PostEnv} from './racing-posts.ts';
import type {KpEnv} from './kp.ts';
// @ts-expect-error The shared card game rules have no TypeScript declarations.
import {WIN,PLAY,FIRST,DEBUT,fee} from '../../../deck/shared/pay.js';
// @ts-expect-error The shared arena rules have no TypeScript declarations.
import {payDay} from '../../../arena/shared/pay.js';
interface Owner {guild:string;user:string}
interface Row {id:string;delta:number;at:number}
const debutId=(o:Owner)=>`deck-debut:${o.guild}:${o.user}`,firstId=(o:Owner,now:number)=>`deck-first:${o.guild}:${o.user}:${payDay(now)}`;
const yen=(n:number)=>n.toLocaleString('ja-JP');
/** 本人の残高と、まだ取れるボーナス。 */
export async function deckState(env:KpEnv,o:Owner,now:number){
 const [wallet,got]=await Promise.all([env.DB.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').bind(o.guild,o.user).first<{balance:number}>(),env.DB.prepare('SELECT id FROM kp_ledger WHERE id IN (?,?)').bind(debutId(o),firstId(o,now)).all<{id:string}>()]);
 const has=new Set(got.results.map(r=>r.id));return {balance:wallet?.balance??0,first:has.has(firstId(o,now))?0:FIRST as number,debut:has.has(debutId(o))?0:DEBUT as number};
}
/** body: {id, cpu:'easy'|'normal'|'hard'|null, short?:true, players:[{session,win,score}], cpus:[{who,score,win}]}。最後まで自分で遊んだ人だけが載っている。 */
export async function deckFinish(env:KpEnv,body:Record<string,unknown>,owner:(session:unknown)=>Promise<Owner|null>,now:number):Promise<{error:string}|{players:unknown[]}>{
 const list=body.players,cpu=body.cpu,short=body.short===true;
 if(!Array.isArray(list)||!list.length||list.length>4||!list.every(p=>p&&typeof p==='object'&&typeof p.win==='boolean')||cpu!==null&&!['easy','normal','hard'].includes(cpu as string))return {error:'Invalid players'};
 const owners:(Owner|null)[]=await Promise.all(list.map(p=>owner(p.session)));
 // 同じ人が2つの画面で入っても、相手の人数には数えない。
 const people=new Set(owners.filter(o=>o!==null).map(o=>o.user)).size,players:unknown[]=[];
 for(const [i,o] of owners.entries()){
  if(!o){players.push(null);continue;}
  const id=`deck:${body.id}:${o.user}`,win=list[i].win as boolean,foe=people>1?'human':cpu as string|null;
  // 相手がだれもKPにつながっておらずCPUもいない時は、いちばん弱いCPUと同じに扱う。
  const amount=fee(win?(WIN as Record<string,number>)[foe??'easy']!:PLAY as number,short) as number,first=firstId(o,now),debut=debutId(o),put='INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM kp_ledger WHERE id=?)';
  // ボーナスは、この通知で入金した時だけ付ける。mark は今回の入金を見分ける印。
  const paidNow=`${put} AND EXISTS(SELECT 1 FROM kp_ledger WHERE id=? AND at=?)`;
  const fresh=!await env.DB.prepare('SELECT 1 FROM kp_ledger WHERE id=?').bind(id).first();
  if(fresh)await env.DB.batch([
   env.DB.prepare(put).bind(id,o.guild,o.user,amount,'deck',now,id),
   ...(win?[env.DB.prepare(paidNow).bind(first,o.guild,o.user,FIRST,'deck-first',now,first,id,now),env.DB.prepare(paidNow).bind(debut,o.guild,o.user,DEBUT,'deck-debut',now,debut,id,now)]:[])
  ]);
  const mine=await env.DB.prepare('SELECT id,delta,at FROM kp_ledger WHERE id=?').bind(id).first<Row>();
  const extra=(await env.DB.prepare('SELECT id,delta,at FROM kp_ledger WHERE id IN (?,?) AND at=?').bind(firstId(o,mine?.at??now),debut,mine?.at??now).all<Row>()).results,got=(key:string)=>extra.find(r=>r.id.startsWith(key))?.delta??0;
  const paid={amount:mine?.delta??0,firstPaid:got('deck-first:'),debutPaid:got('deck-debut:')};
  if(fresh&&paid.debutPaid&&(env as PostEnv).KP_EARNINGS_WEBHOOK_URL)try{await ensurePosts(env);await enqueue(env,debut,`🃏 <@${o.user}> が **KESOMINION** で初勝利！　最初の1勝ボーナス **＋${yen(DEBUT)} KP**（1人1回）`,now);}catch{console.warn('deck_post_pending');}
  players.push({...paid,...await deckState(env,o,now)});
 }
 // 人どうしの試合だけ、結果をDiscordへ。同じ人の2画面は人どうしに数えない。
 if(people>1&&(env as PostEnv).KP_EARNINGS_WEBHOOK_URL)try{
  const seen=new Set<string>(),each=owners.flatMap((o,i)=>o&&!seen.has(o.user)&&seen.add(o.user)?[{user:o.user,score:list[i].score as unknown,win:list[i].win as boolean}]:[]);
  await queueDeckResult(env,String(body.id),each,body.cpus,short,now);
 }catch{console.warn('deck_post_pending');}
 return {players};
}
