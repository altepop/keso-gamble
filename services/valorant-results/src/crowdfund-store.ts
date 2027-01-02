import type {KpEnv} from './kp.ts';
import {schemaMark} from './schema-marker.ts';
// クラウドファンディング (/kurafan): tables and triggers. A pledge and a claim are ordinary wallet operations, so the KP, the
// pledge, reaching the goal and the rewards of every backer change in one insert. Closing a project is one UPDATE whose
// trigger either pays the owner or refunds everyone. Nothing is ever paid twice: ledger ids are fixed per project and member.
/** One backer is enough. It was three; the trigger in the database carries the number, so an older one is replaced once. */
export const FUND_BACKERS=1;
const J=(path:string)=>`json_extract(NEW.response,'$.result.${path}')`;
const grantClaims=(at:string,which:string)=>`INSERT OR IGNORE INTO kp_fund_claims(id,project,guild,user,key,paid,share,at,expires_at) SELECT q.id||'-'||g.key,q.project,q.guild,q.user,json_extract(g.value,'$.k'),json_extract(g.value,'$.p'),json_extract(g.value,'$.s'),${at},${at}+json_extract(g.value,'$.d')*86400000 FROM kp_fund_projects p JOIN kp_fund_pledges q ON q.project=p.id JOIN json_each(q.grants) g WHERE ${which} AND p.status='funded'`;
const ready=new WeakSet<object>();
export async function ensureFund(env:KpEnv){
 if(ready.has(env.DB))return;
 const schema=[
  // posted: how far the 稼ぎch posts have come (1 opened, 2 funded, 3 closed).
  `CREATE TABLE IF NOT EXISTS kp_fund_projects(id TEXT PRIMARY KEY,guild TEXT NOT NULL,owner TEXT NOT NULL,title TEXT NOT NULL,goal INTEGER NOT NULL CHECK(goal>0),raised INTEGER NOT NULL DEFAULT 0,backers INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'open' CHECK(status IN('open','funded','done','failed')),month TEXT NOT NULL,created_at INTEGER NOT NULL,ends_at INTEGER NOT NULL,funded_at INTEGER,closed_at INTEGER,posted INTEGER NOT NULL DEFAULT 0,UNIQUE(guild,owner,month))`,
  `CREATE INDEX IF NOT EXISTS kp_fund_active ON kp_fund_projects(guild,ends_at) WHERE status IN('open','funded')`,
  `CREATE INDEX IF NOT EXISTS kp_fund_unposted ON kp_fund_projects(guild,created_at) WHERE posted<3`,
  // grants: one entry per reward, {k: reward key, p: KP paid for it, s: the owner's part of p, d: days until it expires}.
  `CREATE TABLE IF NOT EXISTS kp_fund_pledges(id TEXT PRIMARY KEY,project TEXT NOT NULL,guild TEXT NOT NULL,user TEXT NOT NULL,item TEXT NOT NULL,qty INTEGER NOT NULL,paid INTEGER NOT NULL CHECK(paid>0),share INTEGER NOT NULL CHECK(share BETWEEN 0 AND paid),grants TEXT NOT NULL,at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS kp_fund_pledges_project ON kp_fund_pledges(project,user)`,
  `CREATE INDEX IF NOT EXISTS kp_fund_pledges_user ON kp_fund_pledges(guild,user,at)`,
  `CREATE TABLE IF NOT EXISTS kp_fund_claims(id TEXT PRIMARY KEY,project TEXT NOT NULL,guild TEXT NOT NULL,user TEXT NOT NULL,key TEXT NOT NULL,paid INTEGER NOT NULL,share INTEGER NOT NULL,at INTEGER NOT NULL,expires_at INTEGER,used_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS kp_fund_claims_user ON kp_fund_claims(guild,user,used_at)`,
  `CREATE TABLE IF NOT EXISTS kp_fund_locks(id TEXT PRIMARY KEY,guild TEXT NOT NULL,user TEXT NOT NULL,symbol TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity>0),until INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS kp_fund_locks_user ON kp_fund_locks(guild,user,symbol,until)`,
  // Goods that work for a while: 'doll' and 'gold' cover VALORANT losses, 'cry' and 'cryx' post a line after wins,
  // 'sponsor' names a race a day and 'mayor' is a title. day and count belong to the daily limits; since is the last match credit already looked at.
  `CREATE TABLE IF NOT EXISTS kp_fund_effects(id TEXT PRIMARY KEY,guild TEXT NOT NULL,user TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN('doll','gold','cry','cryx','sponsor','mayor')),text TEXT,armed_at INTEGER NOT NULL,until INTEGER,since INTEGER NOT NULL,day INTEGER NOT NULL DEFAULT 0,count INTEGER NOT NULL DEFAULT 0,spent_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS kp_fund_effects_active ON kp_fund_effects(guild,user) WHERE spent_at IS NULL`,
  // One row per loss a doll covered. A match is covered once, whichever doll did it; the ordinary doll breaks with it.
  `CREATE TABLE IF NOT EXISTS kp_fund_covers(id TEXT PRIMARY KEY,effect TEXT NOT NULL,guild TEXT NOT NULL,user TEXT NOT NULL,match TEXT NOT NULL UNIQUE,amount INTEGER NOT NULL CHECK(amount>0),at INTEGER NOT NULL)`,
  `CREATE TRIGGER IF NOT EXISTS kp_fund_cover_apply AFTER INSERT ON kp_fund_covers BEGIN
   INSERT INTO kp_ledger(id,guild,user,delta,kind,at) VALUES('fund-doll:'||NEW.id,NEW.guild,NEW.user,NEW.amount,'crowdfund-doll',NEW.at);
   UPDATE kp_fund_effects SET spent_at=NEW.at WHERE id=NEW.effect AND kind='doll';
  END`,
  `CREATE TRIGGER IF NOT EXISTS kp_fund_pledge_apply AFTER INSERT ON kp_operations WHEN ${J('fundPledge.id')} IS NOT NULL BEGIN
   INSERT INTO kp_fund_pledges(id,project,guild,user,item,qty,paid,share,grants,at) SELECT ${J('fundPledge.id')},p.id,NEW.guild,NEW.user,${J('fundPledge.item')},${J('fundPledge.qty')},-NEW.delta,${J('fundPledge.share')},${J('fundPledge.grants')},NEW.at FROM kp_fund_projects p WHERE p.id=${J('fundPledge.project')} AND p.guild=NEW.guild AND p.owner!=NEW.user AND p.status IN('open','funded') AND p.ends_at>NEW.at;
   SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'fund_closed') END;
   UPDATE kp_fund_projects SET raised=raised+${J('fundPledge.share')},backers=(SELECT COUNT(DISTINCT user) FROM kp_fund_pledges WHERE project=${J('fundPledge.project')}) WHERE id=${J('fundPledge.project')};
   UPDATE kp_fund_projects SET status='funded',funded_at=NEW.at WHERE id=${J('fundPledge.project')} AND status='open' AND raised>=goal AND backers>=${FUND_BACKERS};
   ${grantClaims('NEW.at',`p.id=${J('fundPledge.project')}`)};
  END`,
  `CREATE TRIGGER IF NOT EXISTS kp_fund_claim_apply AFTER INSERT ON kp_operations WHEN ${J('fundClaim.id')} IS NOT NULL BEGIN
   UPDATE kp_fund_claims SET used_at=NEW.at WHERE id=${J('fundClaim.id')} AND guild=NEW.guild AND user=NEW.user AND used_at IS NULL AND (expires_at IS NULL OR expires_at>NEW.at);
   SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'fund_claim_used') END;
   UPDATE kp_directives SET status='exempted' WHERE id=${J('fundClaim.directive')} AND guild=NEW.guild AND target=NEW.user AND status='active' AND task IN('unrated','competitive');
   SELECT CASE WHEN ${J('fundClaim.directive')} IS NOT NULL AND changes()!=1 THEN RAISE(ABORT,'fund_directive_gone') END;
   INSERT INTO stock_lots(id,guild,user,symbol,quantity,remaining,price,at) SELECT 'fund:'||${J('fundClaim.id')},NEW.guild,NEW.user,${J('fundStock.symbol')},${J('fundStock.quantity')},${J('fundStock.quantity')},${J('fundStock.price')},NEW.at WHERE ${J('fundStock.symbol')} IS NOT NULL;
   INSERT INTO kp_fund_locks(id,guild,user,symbol,quantity,until) SELECT ${J('fundClaim.id')},NEW.guild,NEW.user,${J('fundStock.symbol')},${J('fundStock.quantity')},${J('fundStock.until')} WHERE ${J('fundStock.symbol')} IS NOT NULL;
   SELECT CASE WHEN ${J('fundEffect.kind')}='mayor' AND EXISTS(SELECT 1 FROM kp_fund_effects WHERE guild=NEW.guild AND kind='mayor' AND spent_at IS NULL AND until>NEW.at) THEN RAISE(ABORT,'fund_mayor_busy') END;
   INSERT INTO kp_fund_effects(id,guild,user,kind,text,armed_at,until,since) SELECT ${J('fundClaim.id')},NEW.guild,NEW.user,${J('fundEffect.kind')},${J('fundEffect.text')},NEW.at,${J('fundEffect.until')},NEW.at-1 WHERE ${J('fundEffect.kind')} IS NOT NULL;
  END`,
  `CREATE TRIGGER IF NOT EXISTS kp_fund_close AFTER UPDATE OF status ON kp_fund_projects WHEN NEW.status IN('done','failed') AND OLD.status IN('open','funded') BEGIN
   INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT 'fund-payout:'||NEW.id,NEW.guild,NEW.owner,NEW.raised,'crowdfund',NEW.closed_at WHERE NEW.status='done' AND NEW.raised>0 AND NEW.owner!='system-weekend';
   INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT 'fund-refund:'||NEW.id||':'||user,NEW.guild,user,SUM(paid),'crowdfund-refund',NEW.closed_at FROM kp_fund_pledges WHERE project=NEW.id AND NEW.status='failed' GROUP BY user;
  END`,
 ];
 const mark=await schemaMark(env,'crowdfund',schema);if(mark.done){ready.add(env.DB);return;}
 const old=await env.DB.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='kp_fund_pledge_apply'").first<{sql:string}>(),replace=!!old&&!old.sql.includes(`backers>=${FUND_BACKERS};`);
 const NOW=Date.now();
 await env.DB.batch([...[
  'DROP TRIGGER IF EXISTS kp_fund_close',
  ...(replace?['DROP TRIGGER IF EXISTS kp_fund_pledge_apply']:[]),
  ...schema,
  // A project that already had the KP but was waiting for more people reaches its goal now, with its rewards.
  ...(replace?[
   `UPDATE kp_fund_projects SET status='funded',funded_at=${NOW} WHERE status='open' AND raised>=goal AND backers>=${FUND_BACKERS} AND ends_at>${NOW}`,
   grantClaims('p.funded_at','1=1'),
  ]:[]),
 ].map(sql=>env.DB.prepare(sql)),...mark.record]);
 ready.add(env.DB);
}
/** 「ケソタウン市長」 during the term, and 「○○の支援者」 for everyone who backed a project that reached its goal; the latest one when there are several. */
export async function supporterTitles(env:KpEnv,guild:string){
 await ensureFund(env);
 const rows=(await env.DB.prepare("SELECT q.user,p.title FROM kp_fund_projects p JOIN kp_fund_pledges q ON q.project=p.id WHERE p.guild=? AND p.status IN('funded','done') GROUP BY p.id,q.user ORDER BY p.funded_at,p.id").bind(guild).all<{user:string;title:string}>()).results;
 const titles=new Map(rows.map(r=>[r.user,r.title+'の支援者'])),mayor=await mayorOf(env,guild);
 if(mayor)titles.set(mayor.user,'ケソタウン市長'+(titles.has(mayor.user)?'・'+titles.get(mayor.user):''));
 return titles;
}
export async function mayorOf(env:KpEnv,guild:string,now=Date.now()){
 await ensureFund(env);
 return env.DB.prepare("SELECT id,user,until,day FROM kp_fund_effects WHERE guild=? AND kind='mayor' AND spent_at IS NULL AND until>?").bind(guild,now).first<{id:string;user:string;until:number;day:number}>();
}
/** Shares from a crowdfunding reward that cannot be sold yet. */
export async function lockedShares(env:KpEnv,guild:string,user:string,symbol:string,now=Date.now()){
 await ensureFund(env);
 return (await env.DB.prepare('SELECT COALESCE(SUM(quantity),0) AS n,MAX(until) AS until FROM kp_fund_locks WHERE guild=? AND user=? AND symbol=? AND until>?').bind(guild,user,symbol,now).first<{n:number;until:number|null}>())!;
}
