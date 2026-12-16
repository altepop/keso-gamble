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
 WHERE d.id=? AND d.status='active' AND b.remaining>0 ON CONFLICT DO NOTHING`;
export async function escaTicket(env:KpEnv,guild:string,user:string,interaction:string,id?:string){
 const db=env.DB;
 await db.batch(ticketSchema.map(sql=>db.prepare(sql)));
 const result=id?await db.prepare(spendTicket).bind(interaction,Date.now(),guild,user,id).run():null;
 const left=(await db.prepare(balance).bind(guild,user).first<{remaining:number}>())?.remaining??0;
 const rows=(await db.prepare("SELECT id,task,game,issuer FROM kp_directives WHERE guild=? AND target=? AND status='active' ORDER BY at,id LIMIT 2").bind(guild,user).all<{id:string;task:string;game:string;issuer:string}>()).results;
 const names:Record<string,string>={competitive:'コンペ',unrated:'アンレ',solo_competitive:'ソロコンペ',solo_death_unrated:'ソロデスアンレ'};
 return [result?(result.meta.changes?'指名免除券を1枚使用。指令を免除したで。発行者への追加返金なし。':'使用できなかったで。残数と有効な指令を確認してな。'):'',
 '🎟️ 指名免除券 残り **'+left+'枚**（今ACT限り）',
 '最高ランクで合計 プラチナ・ダイヤ1枚／アセンダント2枚／イモータル3枚／レディアント5枚',
 rows.length?'免除するには /esca ticket の id に対象IDを入力。発行者への追加返金なし。':'受けている指令はないで。',
 ...rows.map(d=>(names[d.task]||d.game||'実績')+' 発行者 <@'+d.issuer+'> ID `'+d.id+'`')].filter(Boolean).join('\n');
}
