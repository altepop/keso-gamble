import {ensureSpikeGrowth} from './spikerush-growth.ts';
import {ensureSpikeAwakening} from './spike-awakening.ts';
import type { KpEnv } from './kp.ts';
// The Activity's 入出金履歴: every wallet movement from the ledger (VALORANT, QUIZ, 通話, 雀魂, ユナイト, 手動調整,
// 賞金, 借KP返済, 配当, Activityの操作…), newest first. A VALORANT loss debit (penalty:<id>) is folded into its match
// so one game is one line with its net amount.
export interface HistoryEntry {id:string;kind:string;label:string;detail:string;delta:number;time:number}
const MODES:Record<string,string>={skirmish:'スカーミッシュ',competitive:'コンペ',unrated:'アンレ',swiftplay:'スイフト',spikerush:'スパイクラッシュ',deathmatch:'デスマッチ',teamdeathmatch:'チームデスマッチ',escalation:'エスカレーション',replication:'レプリケーション'};
export const modeName=(mode:string)=>MODES[mode]??mode;
const KINDS:Record<string,string>={'pachinko-start':'パチンコ 玉貸し','pachinko-settle':'パチンコ 精算',duel:'⚔️ 決闘・賭けKP','duel-bonus':'⚔️ 決闘のボーナス','duel-pve':'⚔️ CPU戦の報酬','mahjong-east-entry':'🀄 鬼神卓の参加費','mahjong-east-settle':'🀄 鬼神卓の払戻し','mahjong-east-refund':'🀄 鬼神卓の返金',pvp:'VALORANT直接対決',relic:'遺物による追加KP',steam:'Steam実績',loop:'KESO LOOP',arena:'KESO ARENA','arena-debut':'KESO ARENA 最初の1勝ボーナス','arena-first':'KESO ARENA 今日の初勝利','arena-trophy':'KESO ARENA トロフィーのごほうび',deck:'KESOMINION','deck-first':'KESOMINION 今日の初勝利','deck-debut':'KESOMINION 最初の1勝ボーナス','arena-gem':'KESO ARENA ケソ玉に交換',gift:'KPのプレゼント（もらった）',skirmish:'スカーミッシュの受取',quiz:'VCT QUIZ',voice:'通話',mahjong:'雀魂',unite:'ポケモンユナイト',grant:'手動調整',prize:'競馬の賞金（馬主）',debt:'借KP返済',dividend:'株の配当','stock-migration':'株の移行端数','spike-hint':'スパイク覚醒ヒント',test:'テスト',ichigeki:'一撃札（丁半）',sound:'サウンドボード','sound-pass':'サウンドボードの券',crowdfund:'クラウドファンディングの受取','crowdfund-refund':'クラウドファンディングの返金','crowdfund-doll':'身代わり人形'};
function gameLabel(id:string){
 const op=id.split(':').slice(3).join(':')||id;
 if(op.startsWith('race-settle:'))return '競馬の払戻し';
 if(op.startsWith('ml-settle:'))return 'Mリーグの精算';
 if(op.startsWith('mbet-'))return 'Mリーグ予想';
 if(op.startsWith('gift-'))return 'KPのプレゼント（贈った）';
 if(op.startsWith('fund-pledge-'))return 'クラウドファンディングの支援';
 if(op.startsWith('fund-claim-'))return 'クラウドファンディングのリターン';
 return 'Activityの操作（株・馬券・カジノなど）';
}
export async function ledgerHistory(env:KpEnv,guild:string,user:string,limit=100):Promise<HistoryEntry[]>{
 const rows=(await env.DB.prepare('SELECT id,delta,kind,at FROM kp_ledger WHERE guild=? AND user=? ORDER BY at DESC,id DESC LIMIT ?').bind(guild,user,limit+20).all<{id:string;delta:number;kind:string;at:number}>()).results;
 const matchIds=[...new Set(rows.filter(r=>r.kind==='match').map(r=>r.id.replace(/^(penalty:|esc-extra:)/,'')))];
 const events=new Map<string,{mode:string;match:string}>();
 for(let i=0;i<matchIds.length;i+=50){
  const ids=matchIds.slice(i,i+50);
  for(const e of (await env.DB.prepare(`SELECT id,mode,match FROM kp_events WHERE id IN (${ids.map(()=>'?').join(',')})`).bind(...ids).all<{id:string;mode:string;match:string}>()).results)events.set(e.id,e);
 }
 const spikeNotes=new Map<string,string>();
 const spikeIds=[...events].filter(([,e])=>e.mode==='spikerush').map(([id])=>id);
 if(spikeIds.length){
  await ensureSpikeGrowth(env);await ensureSpikeAwakening(env);
  for(let i=0;i<spikeIds.length;i+=50){const ids=spikeIds.slice(i,i+50);for(const r of (await env.DB.prepare(`SELECT id,note FROM (SELECT id,note,guild,user FROM spike_rewards UNION ALL SELECT id,note,guild,user FROM spike_overdrive_rewards UNION ALL SELECT id,note,guild,user FROM spike_dominion_rewards) WHERE id IN (${ids.map(()=>'?').join(',')}) AND guild=? AND user=?`).bind(...ids,guild,user).all<{id:string;note:string}>()).results)spikeNotes.set(r.id,r.note);}
 }
 const steamDetails=new Map<string,string>();
 const steamIds=rows.filter(r=>r.kind==='steam').map(r=>r.id);
 for(let i=0;i<steamIds.length;i+=50){const ids=steamIds.slice(i,i+50);for(const e of (await env.DB.prepare(`SELECT id,app,title,percent,requested,amount FROM kp_steam_events WHERE guild=? AND user=? AND id IN (${ids.map(()=>'?').join(',')})`).bind(guild,user,...ids).all<{id:string;app:number;title:string;percent:number;requested:number;amount:number}>()).results)steamDetails.set(e.id,e.title+'（App '+e.app+'・解除率 '+e.percent+'%'+(e.amount<e.requested?'・日上限により'+e.requested+'→'+e.amount+' KP':'')+'）');}
 const out:HistoryEntry[]=[],byEvent=new Map<string,HistoryEntry>();
 for(const r of rows){
  if(r.kind==='match'&&(events.has(r.id)||r.id.startsWith('penalty:')||r.id.startsWith('esc-extra:'))){
   const key=r.id.replace(/^(penalty:|esc-extra:)/,''),e=events.get(key),seen=byEvent.get(key);
   if(seen){seen.delta+=Number(r.delta);seen.time=Math.max(seen.time,r.at);continue;}
   const entry={id:key,kind:'match',label:'VALORANT '+(e?MODES[e.mode]??e.mode:'試合'),detail:(e?.match??'')+(spikeNotes.has(key)?' '+spikeNotes.get(key):''),delta:Number(r.delta),time:r.at};
   byEvent.set(key,entry);out.push(entry);continue;
  }
  const label=r.kind==='match'?(r.id.startsWith('rank-down:')?'VALORANT ランク降格':r.id.startsWith('rank-up:')?'VALORANT ランク昇格':'VALORANT'):r.kind==='game'?gameLabel(r.id):KINDS[r.kind]??r.kind;
  out.push({id:r.id,kind:r.kind,label,detail:steamDetails.get(r.id)??'',delta:Number(r.delta),time:r.at});
 }
 return out.sort((a,b)=>b.time-a.time).slice(0,limit);
}
