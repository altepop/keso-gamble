import type {KpEnv} from './kp.ts';

// Derive earned tickets from the authoritative peak, including pre-release matches.
export const ticketSchema=[
 'CREATE TABLE IF NOT EXISTS kp_esca_exemptions(directive_id TEXT PRIMARY KEY,interaction TEXT NOT NULL UNIQUE,guild TEXT NOT NULL,user TEXT NOT NULL,act TEXT NOT NULL,at INTEGER NOT NULL)',
 'CREATE INDEX IF NOT EXISTS kp_esca_spent ON kp_esca_exemptions(guild,user,act)',
 `CREATE TRIGGER IF NOT EXISTS kp_esca_exempt_apply AFTER INSERT ON kp_esca_exemptions BEGIN
 UPDATE kp_directives SET status='exempted' WHERE id=NEW.directive_id AND guild=NEW.guild AND target=NEW.user AND status='active';
 SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'directive_conflict') END;
 END`
];
const balance=`SELECT r.guild,r.user,r.act,
 CASE WHEN r.peak_rating>=2400 THEN 5 WHEN r.peak_rating>=2100 THEN 3 WHEN r.peak_rating>=1800 THEN 2 ELSE 1 END
 -(SELECT count(*) FROM kp_esca_exemptions e WHERE e.guild=r.guild AND e.user=r.user AND e.act=r.act) AS remaining
 FROM kp_escalation_current_acts a JOIN kp_escalation_ratings r ON r.guild=a.guild AND r.act=a.act
 WHERE r.guild=? AND r.user=? AND r.measured=1 AND r.peak_rating>=1200`;
export const spendTicket=`INSERT INTO kp_esca_exemptions(directive_id,interaction,guild,user,act,at)
 SELECT d.id,?,b.guild,b.user,b.act,? FROM (${balance}) b JOIN kp_directives d ON d.guild=b.guild AND d.target=b.user
 WHERE d.id=? AND b.act=? AND d.status='active' AND b.remaining>0 ON CONFLICT DO NOTHING`;
type Directive={id:string;task:string;game:string;issuer:string;at:number};
const names:Record<string,string>={competitive:'コンペ',unrated:'アンレ',solo_competitive:'ソロコンペ',solo_death_unrated:'ソロデスアンレ'};
const title=(d:Directive)=>(names[d.task]||d.game||'実績').slice(0,30);
const details=(d:Directive)=>title(d)+' ｜ 発行者 <@'+d.issuer+'> ｜ <t:'+Math.floor(d.at/1000)+':f>';
export const ticketButton=/^et:(pick|use|back):(\d{1,14}):([a-f0-9]{32})$/;
async function key(parts:unknown[]){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(parts)));
 return Array.from(new Uint8Array(bytes).slice(0,16),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function escaTicket(env:KpEnv,guild:string,user:string,interaction:string,custom?:string){
 const db=env.DB;
 await db.batch(ticketSchema.map(sql=>db.prepare(sql)));
 const state=()=>db.prepare(balance).bind(guild,user).first<{remaining:number;act:string}>();
 const b=await state(),left=b?.remaining??0;
 const rows=(await db.prepare("SELECT id,task,game,issuer,at FROM kp_directives WHERE guild=? AND target=? AND status='active' ORDER BY at,id LIMIT 2").bind(guild,user).all<Directive>()).results;
 const match=custom?ticketButton.exec(custom):null;
 const now=Date.now(),expires=match?Number(match[2]):now+300000;
 const keys=await Promise.all(rows.map(d=>key([guild,user,b?.act,d.id,expires])));
 const button=(action:string,k:string,label:string,style:number)=>({type:2,style,label,custom_id:['et',action,expires,k].join(':')});
 const finish=(content:string)=>({content,components:[]});
 const stale=()=>finish('この操作は無効になったで。/esca ticket で最新の指令と残数を確認してな。');
 if(custom&&(!match||expires<=now))return stale();
 if(match&&match[1]!=='back'){
  const k=match[3]!,d=rows[keys.indexOf(k)];
  if(!d||!b||left<1)return stale();
  if(match[1]==='pick')return {
   content:'**この指令を免除する？**\n'+details(d)+'\n🎟️ '+left+'枚 → '+(left-1)+'枚\n取り消し不可。発行者への追加返金はないで。',
   components:[{type:1,components:[button('use',k,'1枚使って免除する',4),button('back',k,'戻る',2)]}]
  };
  const result=await db.prepare(spendTicket).bind(interaction,now,guild,user,d.id,b.act).run();
  if(!result.meta.changes)return stale();
  const after=await state();
  return finish('✅ '+details(d)+' を免除したで。'+(after?.act===b.act?'\n🎟️ 残り **'+after.remaining+'枚**':''));
 }
 const show=left>0&&rows.length>0;
 return {content:['🎟️ 指名免除券 残り **'+left+'枚**（今ACT限り）',
 '最高ランクで合計 プラチナ・ダイヤ1枚／アセンダント2枚／イモータル3枚／レディアント5枚',
 ...rows.map((d,i)=>(i+1)+'. '+details(d)),
 show?'免除したい指令を選んでな。次の画面で確認できるで。':rows.length?'使える免除券がないで。':'受けている指令はないで。'].join('\n'),
 components:show?[{type:1,components:rows.map((d,i)=>button('pick',keys[i]!, (i+1)+'. '+title(d)+'を免除',1))}]:[]};
}
