// Shared exact SQL for deployment provisioning and runtime fallback.
export const UNITE_REWARD_SCHEMA=[
  'CREATE TABLE IF NOT EXISTS unite_streaks(guild TEXT NOT NULL,uid TEXT NOT NULL,user TEXT NOT NULL,wins INTEGER NOT NULL DEFAULT 0,losses INTEGER NOT NULL DEFAULT 0,version INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(guild,uid))',
  'CREATE TABLE IF NOT EXISTS unite_rewards(id TEXT PRIMARY KEY,guild TEXT NOT NULL,uid TEXT NOT NULL,user TEXT NOT NULL,fingerprint TEXT NOT NULL,win INTEGER NOT NULL,base INTEGER NOT NULL,net INTEGER NOT NULL,wins INTEGER NOT NULL,losses INTEGER NOT NULL,note TEXT NOT NULL,expected_version INTEGER NOT NULL,at INTEGER NOT NULL,UNIQUE(guild,uid,fingerprint))',
  `CREATE TRIGGER IF NOT EXISTS unite_reward_apply AFTER INSERT ON unite_rewards BEGIN
   UPDATE unite_streaks SET wins=NEW.wins,losses=NEW.losses,version=version+1 WHERE guild=NEW.guild AND uid=NEW.uid AND user=NEW.user AND version=NEW.expected_version;
   SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'Unite streak conflict') END;
   INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT NEW.id,NEW.guild,NEW.user,CASE WHEN NEW.net>=0 THEN NEW.net ELSE -MIN(-NEW.net,balance) END,'unite',NEW.at FROM kp_wallets WHERE guild=NEW.guild AND user=NEW.user;
   INSERT OR IGNORE INTO kp_debt_events(id,guild,user,amount,kind,at) SELECT 'borrow:'||NEW.id,NEW.guild,NEW.user,-NEW.net+delta,'borrow',NEW.at FROM kp_ledger WHERE id=NEW.id AND NEW.net<0 AND -NEW.net+delta>0;
  END`,

 `CREATE TABLE IF NOT EXISTS unite_relic_weekly(guild TEXT NOT NULL,user TEXT NOT NULL,week INTEGER NOT NULL,receipt TEXT NOT NULL,PRIMARY KEY(guild,user,week))`,
 `CREATE TABLE IF NOT EXISTS relic_effect_logs(id TEXT PRIMARY KEY,guild TEXT NOT NULL,user TEXT NOT NULL,mode TEXT NOT NULL,base INTEGER NOT NULL,bonus INTEGER NOT NULL,details TEXT NOT NULL,at INTEGER NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS unite_atomic_receipts(
  id TEXT PRIMARY KEY,guild TEXT NOT NULL,uid TEXT NOT NULL,user TEXT NOT NULL,fingerprint TEXT NOT NULL,
  win INTEGER NOT NULL,base INTEGER NOT NULL,net INTEGER NOT NULL,wins INTEGER NOT NULL,losses INTEGER NOT NULL,
  note TEXT NOT NULL,expected_version INTEGER NOT NULL,state_version INTEGER NOT NULL,at INTEGER NOT NULL,
  week INTEGER NOT NULL,raw_bonus INTEGER NOT NULL CHECK(typeof(raw_bonus)='integer' AND raw_bonus>=0),
  details TEXT NOT NULL,UNIQUE(guild,uid,fingerprint),
  CHECK(raw_bonus=0 OR (win=1 AND net>0)))`,
 `CREATE INDEX IF NOT EXISTS unite_atomic_receipts_at ON unite_atomic_receipts(at)`,
 `CREATE TRIGGER IF NOT EXISTS unite_atomic_apply_v1 AFTER INSERT ON unite_atomic_receipts BEGIN
  SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kp_state WHERE guild=NEW.guild AND user=NEW.user AND version=NEW.state_version)
   THEN RAISE(ABORT,'Unite relic state conflict') END;
  INSERT INTO unite_rewards(id,guild,uid,user,fingerprint,win,base,net,wins,losses,note,expected_version,at)
   VALUES(NEW.id,NEW.guild,NEW.uid,NEW.user,NEW.fingerprint,NEW.win,NEW.base,NEW.net,NEW.wins,NEW.losses,NEW.note,NEW.expected_version,NEW.at);
  SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM kp_ledger WHERE id=NEW.id AND guild=NEW.guild AND user=NEW.user AND kind='unite')
   THEN RAISE(ABORT,'Unite base ledger missing') END;
  INSERT INTO unite_relic_weekly(guild,user,week,receipt)
   SELECT NEW.guild,NEW.user,NEW.week,'relic:'||NEW.id WHERE NEW.raw_bonus>0
   ON CONFLICT(guild,user,week) DO NOTHING;
  INSERT INTO kp_ledger(id,guild,user,delta,kind,at)
   SELECT 'relic:'||NEW.id,NEW.guild,NEW.user,
    CASE WHEN EXISTS(SELECT 1 FROM unite_relic_weekly WHERE guild=NEW.guild AND user=NEW.user AND week=NEW.week AND receipt='relic:'||NEW.id)
    THEN NEW.raw_bonus ELSE MIN(NEW.raw_bonus,NEW.net) END,'relic',NEW.at WHERE NEW.raw_bonus>0;
  INSERT INTO relic_effect_logs(id,guild,user,mode,base,bonus,details,at)
   SELECT 'relic:'||NEW.id,NEW.guild,NEW.user,'unite',NEW.net,l.delta,NEW.details,NEW.at
   FROM kp_ledger l WHERE NEW.raw_bonus>0 AND l.id='relic:'||NEW.id;
  SELECT CASE WHEN NEW.raw_bonus>0 AND NOT EXISTS(SELECT 1 FROM kp_ledger WHERE id='relic:'||NEW.id AND guild=NEW.guild AND user=NEW.user AND kind='relic' AND delta>0)
   THEN RAISE(ABORT,'Unite relic ledger missing') END;
 END`,
 `CREATE TABLE IF NOT EXISTS unite_pending_receipts(
  id TEXT PRIMARY KEY,guild TEXT NOT NULL,user TEXT NOT NULL,uid TEXT NOT NULL,fingerprint TEXT NOT NULL,
  name TEXT NOT NULL,match_json TEXT NOT NULL,relic_json TEXT NOT NULL,at INTEGER NOT NULL,ordinal INTEGER NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS unite_pending_member ON unite_pending_receipts(guild,user,at,ordinal,id)`,
] as const;
