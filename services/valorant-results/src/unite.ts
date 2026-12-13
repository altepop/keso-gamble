import rules from '../mode-rewards.json' with {type:'json'};
import {ensureUniteRewards,settleUnite} from './unite-rewards.ts';
// Pokémon UNITE results for members linked with /unitelink. UniteAPI (uniteapi.dev) shows a public
// profile's recent ranked matches; one profile is read per cron minute, at most every two minutes each.
// A first read only records what is already there, so linking never posts old games.
// New games are posted by the result bot (the Mahjong Soul post queue) and settled in KP:
// Wins grow from +4000 to +8000, losses from -100 to -500; verified contribution/close games add a bounded bonus, and gaps reset the streak.
import voice from '../unite-voice.json' with {type:'json'};
import names from '../unite-names.json' with {type:'json'};
import {initializeKp,newKpState,kpHash} from './kp.ts';
import type {KpEnv,KpMapping} from './kp.ts';
import {flushMahjongPosts} from './mahjong.ts';
import type {MahjongEnv} from './mahjong.ts';
import {enqueue,ensurePosts} from './racing-posts.ts';
import {borrowedBy,debtNote} from './kp-debt.ts';
import type {RelicCollection} from './relics.ts';

export interface UniteEnv extends KpEnv {DISCORD_WEBHOOK_URL?:string;KP_EARNINGS_WEBHOOK_URL?:string}
export interface UniteMatch {win:boolean;surrendered:boolean;map:string;party:string;pokemon:string;level:number;ours:number;theirs:number;ko:number;ast:number;int:number;dmg:string;tkn:string;heal:string;rockBuild?:boolean}
export const UNITE_WIN=rules.unite.win[0],UNITE_LOSS=-rules.unite.loss[0];
const GAP=2*60_000,PROFILE='https://uniteapi.dev/p/';
const initialized=new WeakSet<object>();
export async function ensureUnite(env:KpEnv){
 if(initialized.has(env.DB))return;
 await env.DB.batch([
  env.DB.prepare('CREATE TABLE IF NOT EXISTS unite_links(guild TEXT NOT NULL,user TEXT NOT NULL,uid TEXT NOT NULL,name TEXT,seen TEXT,checked_at INTEGER NOT NULL DEFAULT 0,error TEXT,PRIMARY KEY(guild,user),UNIQUE(guild,uid))'),
  // Same queue as the Mahjong Soul result posts: sent to the result bot's webhook.
  env.DB.prepare("CREATE TABLE IF NOT EXISTS mahjong_watch_posts(id TEXT PRIMARY KEY,body TEXT NOT NULL,at INTEGER NOT NULL,sent INTEGER NOT NULL DEFAULT 0,lease INTEGER NOT NULL DEFAULT 0,message_id TEXT)"),
 ]);await ensureUniteRewards(env);initialized.add(env.DB);
}
/** A UniteAPI profile link or its numeric id. */
export function uniteUid(value:unknown){
 const m=String(value??'').trim().match(/^(?:https?:\/\/(?:www\.)?uniteapi\.dev\/(?:[a-z]{2}\/)?p\/)?(\d{5,25})\/?$/);
 return m?m[1]:null;
}
const text=(html:string)=>html.replace(/<[^>]+>/g,'|').replace(/&amp;/g,'&').replace(/&#x27;/g,"'").replace(/&quot;/g,'"').split('|').map(s=>s.trim()).filter(Boolean);
const int=(s:string|undefined)=>Number(String(s??'').replace(/,/g,''));
/** Reads the profile page: the player's name and recent matches (newest first). Null when unreadable. */
export function parseUnite(html:string):{name:string;private:boolean;matches:UniteMatch[]}|null{
 const title=html.match(/<title>([^<]*)<\/title>/)?.[1]??'';
 if(/^Private Profile/.test(title))return {name:'',private:true,matches:[]};
 const name=title.replace(/ - UniteAPI$/,'');
 if(!name||name===title||/Not Found/.test(title))return null;
 const matches:UniteMatch[]=[];
 for(const card of html.split('<div class="group relative w-full min-h-[95px]').slice(1)){
  const result=card.match(/border-l-\[3px\] border-l-(emerald|red)-500/)?.[1];
  const t=text(card),vs=t.indexOf('vs'),slash=t.indexOf('/'),when=t.findIndex(s=>/\bago$|^just now$/i.test(s));
  if(!result||when<0||vs<when+3||slash<0||t[slash+2]!=='/')return null;
  const pokemon=card.match(/<img alt="([^"]+)"/)?.[1]??'';
  // Recognize the exact move combination when both names appear in UniteAPI's card.
  const moves=[...card.matchAll(/<img\b[^>]*\balt="([^"]+)"/gi)].map(m=>m[1].trim().replace(/\+$/,''));
  const rockBuild=pokemon==='Crustle'&&moves.some(x=>/^(Rock Tomb|がんせきふうじ)$/i.test(x))&&moves.some(x=>/^(Stealth Rock|ステルスロック)$/i.test(x));
  const at=(label:string)=>t[t.indexOf(label)-2];
  const m:UniteMatch={win:result==='emerald',surrendered:t.includes('Surrendered'),map:t[when+1]??'',party:t[when+2]??'',pokemon,level:int(t[vs-2]),ours:int(t[vs-1]),theirs:int(t[vs+1]),
   ko:int(t[slash-1]),ast:int(t[slash+1]),int:int(t[slash+3]),dmg:at('DMG')??'',tkn:at('TKN')??'',heal:at('HEAL')??'',...(rockBuild?{rockBuild:true}:{})};
  // Scores are shown purple vs orange; the winning side is coloured. Ours is the winner's when we won.
  const scores=[...card.matchAll(/leading-none (text-(?:purple|orange)-400|text-muted-foreground)[^"]*">(\d+)<\/div>/g)];
  if(scores.length!==2||scores.filter(x=>x[1]!=='text-muted-foreground').length!==1)return null;
  const winner=scores.findIndex(x=>x[1]!=='text-muted-foreground'),mine=m.win?winner:1-winner;
  m.ours=int(scores[mine][2]);m.theirs=int(scores[1-mine][2]);
  if(!pokemon||![m.level,m.ours,m.theirs,m.ko,m.ast,m.int].every(Number.isSafeInteger))return null;
  matches.push(m);
 }
 return {name,private:false,matches};
}
/** Identifies a match without its relative time, which changes between reads. */
export const matchKey=(m:UniteMatch)=>[m.win?'W':'L',m.map,m.pokemon,m.level,m.ours,m.theirs,m.ko,m.ast,m.int,m.dmg,m.tkn,m.heal].join('|');
function hash(s:string){let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;}
const clean=(s:string)=>s.replace(/[@`*_~<>|#\\\[\]()\r\n]/g,'').slice(0,32);
/** UniteAPI's English names in Japanese; unknown ones stay as they are. */
export function uniteJa(m:Pick<UniteMatch,'pokemon'|'map'|'party'>):{pokemon:string;map:string;party:string;boss:string}{
 const pokemon=(names.pokemon as Record<string,string>)[m.pokemon]??m.pokemon;
 const map=Object.entries(names.map as Record<string,string>).reduce((s,[en,ja])=>s.replaceAll(en,ja),m.map).replace(/\s*\(([^)]*)\)/,'（$1）');
 // The legendary of the final stretch, from the stage name, e.g. テイア蒼空遺跡（グラードン）.
 const boss=map.match(/（([^）]+)）/)?.[1]??'終盤のボス';
 return {pokemon,map,party:(names.party as Record<string,string>)[m.party]??m.party,boss};
}
export function unitePost(name:string,uid:string,m:UniteMatch,kp:number,note=''){
 const ja=uniteJa(m);
 const key=uid+':'+matchKey(m),pick=(list:string[],n:number)=>{const start=hash(key)%list.length;return Array.from({length:Math.min(n,list.length)},(_,i)=>list[(start+i)%list.length]);};
 const one=(list:string[],salt:string)=>list[hash(key+':'+salt)%list.length];
 const lines=m.win?pick(voice.win,2):[...m.surrendered?[one(voice.surrendered,'surrender')]:[],...m.ko===0?[one(voice.noKo,'ko')]:[],...pick(voice.loss,3)].slice(0,3);
 if(m.win&&m.ko>=10)lines.unshift(one(voice.bigKo,'big').replace('{n}',String(m.ko)));
 return [`🎮 **${clean(name)}｜ポケモンユナイト ランクマ ${m.win?'勝利':'敗北'}**${m.surrendered?m.win?'（相手が降参）':'（降参）':''}`,
  `-# ${clean(ja.pokemon)} Lv${m.level}・${clean(ja.map)}・${clean(ja.party)}`,
  `スコア ${m.ours} vs ${m.theirs}｜KO ${m.ko}・アシスト ${m.ast}・妨害 ${m.int}｜与ダメ ${clean(m.dmg)}・被ダメ ${clean(m.tkn)}・回復 ${clean(m.heal)}`,
  ...lines.map(l=>`🗯️ ${l.replaceAll('{pokemon}',clean(ja.pokemon)).replaceAll('{boss}',clean(ja.boss))}`),
  ...kp||note?[`${kp>0?'✅':kp<0||note.includes('借KP')?'💸':'🍀'} ${kp>0?'+':kp<0?'−':'±'}${Math.abs(kp).toLocaleString('ja-JP')} KP${note}`]:[],
  `戦績：<${PROFILE}${uid}>`].join('\n');
}
type PendingUnite={id:string;guild:string;user:string;uid:string;fingerprint:string;name:string;match_json:string;relic_json:string;at:number};
function compactUniteRelics(data:string):RelicCollection|null{
 const c=(JSON.parse(data) as {relics?:RelicCollection}).relics;
 if(!c?.equipped?.length)return null;
 return {totalSummons:c.totalSummons,equipped:c.equipped,items:Object.fromEntries(c.equipped.filter(id=>c.items[id]).map(id=>[id,c.items[id]!])),
  loadoutChangedAt:c.loadoutChangedAt,recentLoadouts:c.recentLoadouts?.slice(0,1)};
}
async function drainUnitePending(env:UniteEnv,guild:string,user:string,now:number){
 const pending=(await env.DB.prepare('SELECT id,guild,user,uid,fingerprint,name,match_json,relic_json,at FROM unite_pending_receipts WHERE guild=? AND user=? ORDER BY at,ordinal,id LIMIT 100').bind(guild,user).all<PendingUnite>()).results??[];
 for(const p of pending){
  try{
   const m=JSON.parse(p.match_json) as UniteMatch,observedRelics=JSON.parse(p.relic_json) as RelicCollection|null;
   const settled=await settleUnite(env,{id:p.id,guild:p.guild,user:p.user,uid:p.uid,fingerprint:p.fingerprint,seed:p.uid+':'+p.fingerprint,win:m.win,now:p.at,observedRelics,performance:{pokemon:m.pokemon,rockBuild:m.rockBuild===true,ko:m.ko,ast:m.ast,int:m.int,ours:m.ours,theirs:m.theirs,dmg:m.dmg,heal:m.heal,tkn:m.tkn,surrendered:m.surrendered}});
   const kp=settled.delta+settled.relicBonus;
   const rewardNote=settled.note+(settled.relicBonus>0?`（遺物 +${settled.relicBonus.toLocaleString('ja-JP')} KP・合計${(kp/settled.delta).toFixed(2)}倍）`:'');
   const note=rewardNote+debtNote(await borrowedBy(env,p.id));
   await env.DB.prepare('INSERT OR IGNORE INTO mahjong_watch_posts(id,body,at) VALUES(?,?,?)').bind(p.id,JSON.stringify({content:unitePost(p.name,p.uid,m,kp,note),allowed_mentions:{parse:[]}}),now).run();
   if(env.KP_EARNINGS_WEBHOOK_URL){await ensurePosts(env);await enqueue(env,'kp-'+p.id,`🎮 <@${p.user}> ユナイト ランクマ${m.win?'勝利':'敗北'} ${kp>0?'+':'−'}${Math.abs(kp).toLocaleString('ja-JP')} KP${rewardNote}`,now);}
   await env.DB.prepare('DELETE FROM unite_pending_receipts WHERE id=? AND guild=? AND user=?').bind(p.id,p.guild,p.user).run();
  }catch(error){
   // A persisted observation survives even if the source match scrolls out of the history.
   // No raw SQL, identifiers or credentials are emitted in logs.
   console.warn('unite_atomic_settlement_failed',{reason:error instanceof Error?error.name:'unknown'});
   await env.DB.prepare("UPDATE unite_links SET error='settlement_failed' WHERE guild=? AND user=?").bind(guild,user).run();
   throw error;
  }
 }
 return pending.length;
}
/** One profile per call: the linked member checked longest ago, if two minutes have passed. */
export async function monitorUnite(env:UniteEnv,now=Date.now(),request:typeof fetch=fetch,override?:KpMapping){
 if(!await initializeKp(env,override))return;
 await ensureUnite(env);
 const link=await env.DB.prepare('SELECT guild,user,uid,seen FROM unite_links WHERE checked_at<=? ORDER BY checked_at,uid LIMIT 1').bind(now-GAP).first<{guild:string;user:string;uid:string;seen:string|null}>();
 if(!link)return;
 // Claim the slot first so overlapping runs do not read the same profile twice.
 const claimed=await env.DB.prepare('UPDATE unite_links SET checked_at=? WHERE guild=? AND user=? AND checked_at<=?').bind(now,link.guild,link.user,now-GAP).run();
 if(!claimed.meta.changes)return;
 const recovered=await drainUnitePending(env,link.guild,link.user,now);
 if(recovered)await flushMahjongPosts(env as unknown as MahjongEnv,now,request);
 if(recovered===100)return; // Bounded drain; next poll handles the remainder before reading fresh history.
 let page:ReturnType<typeof parseUnite>=null;
 try{
  const response=await request(PROFILE+link.uid,{headers:{'User-Agent':'KESO-PLAY-bot (Discord friends group; one profile every few minutes)'},signal:AbortSignal.timeout(15_000)});
  page=response.ok?parseUnite(await response.text()):null;
  if(!response.ok)throw Error('uniteapi_http_'+response.status);
 }catch(error){
  await env.DB.prepare('UPDATE unite_links SET error=? WHERE guild=? AND user=?').bind(error instanceof Error?error.message.slice(0,60):'uniteapi_unavailable',link.guild,link.user).run();return;
 }
 if(!page||page.private){await env.DB.prepare('UPDATE unite_links SET error=? WHERE guild=? AND user=?').bind(page?'private_profile':'unreadable_profile',link.guild,link.user).run();return;}
 const keys=page.matches.map(matchKey),seen:string[]|null=link.seen?JSON.parse(link.seen):null;
 const owner=await env.DB.prepare('SELECT user FROM unite_streaks WHERE guild=? AND uid=?').bind(link.guild,link.uid).first<{user:string}>();
 if(owner&&owner.user!==link.user){await env.DB.prepare('UPDATE unite_links SET error=? WHERE guild=? AND user=?').bind('owner_mismatch',link.guild,link.user).run();return;}
 // First observation of this policy establishes a baseline, never a retrospective streak.
 if(!owner||!seen){
  await env.DB.batch([
   env.DB.prepare('INSERT INTO unite_streaks(guild,uid,user) VALUES(?,?,?) ON CONFLICT(guild,uid) DO UPDATE SET wins=0,losses=0,version=version+1').bind(link.guild,link.uid,link.user),
   env.DB.prepare('UPDATE unite_links SET name=?,seen=?,error=NULL WHERE guild=? AND user=?').bind(page.name,JSON.stringify(keys.slice(0,100)),link.guild,link.user),
  ]);return;
 }
 const known=keys.findIndex(k=>seen.includes(k));
 // Nothing on the page matches what was read before: the page format changed or the history was replaced. Paying
 // the whole page would credit old games again (at streak rates), so start a new baseline and show the gap instead.
 if(known===-1){
  await env.DB.batch([
   env.DB.prepare('UPDATE unite_streaks SET wins=0,losses=0,version=version+1 WHERE guild=? AND uid=? AND user=?').bind(link.guild,link.uid,link.user),
   env.DB.prepare('UPDATE unite_links SET name=?,seen=?,error=? WHERE guild=? AND user=?').bind(page.name,JSON.stringify([...new Set(keys)].slice(0,100)),'history_gap',link.guild,link.user),
  ]);return;
 }
 // Two games with identical stats share a fingerprint and are settled once; they never stop the profile.
 const fresh=[...new Map(page.matches.slice(0,known).map(m=>[matchKey(m),m])).values()].reverse();
 if(fresh.length){
  await env.DB.batch([
   env.DB.prepare('INSERT OR IGNORE INTO kp_wallets(guild,user) VALUES(?,?)').bind(link.guild,link.user),
   env.DB.prepare('INSERT OR IGNORE INTO kp_state(guild,user,data) VALUES(?,?,?)').bind(link.guild,link.user,JSON.stringify(newKpState())),
  ]);
  const state=await env.DB.prepare('SELECT data FROM kp_state WHERE guild=? AND user=?').bind(link.guild,link.user).first<{data:string}>();
  if(!state)throw Error('Unite observation state missing');
  const relicJson=JSON.stringify(compactUniteRelics(state.data));
  const inserts=[];
  for(let i=0;i<fresh.length;i++){
   const m=fresh[i]!,fingerprint=matchKey(m),id='unite-v3:'+await kpHash(link.guild+':'+link.uid+':'+fingerprint);
   inserts.push(env.DB.prepare(`INSERT INTO unite_pending_receipts(id,guild,user,uid,fingerprint,name,match_json,relic_json,at,ordinal)
    SELECT ?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM unite_rewards WHERE id=?)
    ON CONFLICT(id) DO NOTHING`).bind(id,link.guild,link.user,link.uid,fingerprint,page.name,JSON.stringify(m),relicJson,now,i,id));
  }
  await env.DB.batch(inserts);
  await drainUnitePending(env,link.guild,link.user,now);
 }
 // Advance only after all new records have been settled and queued. Failures keep the old cursor for a safe retry.
 // A history gap stays visible on システムの状態 until the next game is settled.
 await env.DB.prepare("UPDATE unite_links SET name=?,seen=?,error=CASE WHEN ?=0 AND error='history_gap' THEN error ELSE NULL END WHERE guild=? AND user=?").bind(page.name,JSON.stringify([...new Set([...keys,...seen])].slice(0,100)),fresh.length,link.guild,link.user).run();
 if(fresh.length)await flushMahjongPosts(env as unknown as MahjongEnv,now,request);
}
