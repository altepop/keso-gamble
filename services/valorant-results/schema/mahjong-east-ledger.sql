-- Direct KP settlement only. Ordinary turns stay in the owner Durable Object.
CREATE TABLE IF NOT EXISTS mahjong_east_matches (
 id TEXT PRIMARY KEY,guild TEXT NOT NULL,user TEXT NOT NULL,
 entry INTEGER NOT NULL CHECK(entry IN (100,500,1000,5000)),
 terms TEXT NOT NULL CHECK(terms='east-miai-v3'),
 status TEXT NOT NULL CHECK(status IN ('open','settled','refunded')),
 payout INTEGER CHECK(payout IS NULL OR (typeof(payout)='integer' AND payout BETWEEN 0 AND entry*3)),
 created_at INTEGER NOT NULL,closed_at INTEGER,
 CHECK((status='open' AND payout IS NULL AND closed_at IS NULL) OR (status!='open' AND payout IS NOT NULL AND closed_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS mahjong_east_one_open ON mahjong_east_matches(guild,user) WHERE status='open';
CREATE TABLE IF NOT EXISTS mahjong_east_ops (
 terms TEXT NOT NULL CHECK(terms='east-miai-v3'),
 guild TEXT NOT NULL,user TEXT NOT NULL,id TEXT NOT NULL,match_id TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('start','settle','refund')),
 entry INTEGER NOT NULL CHECK(entry IN (100,500,1000,5000)),
 rank INTEGER, at INTEGER NOT NULL,
 PRIMARY KEY(guild,user,id),
 CHECK((action='settle' AND rank IS NOT NULL AND rank BETWEEN 1 AND 4) OR (action!='settle' AND rank IS NULL))
);
CREATE TRIGGER IF NOT EXISTS mahjong_east_commit AFTER INSERT ON mahjong_east_ops
BEGIN
 SELECT CASE WHEN NEW.action='start' AND EXISTS(SELECT 1 FROM kp_debts WHERE guild=NEW.guild AND user=NEW.user AND amount>0) THEN RAISE(ABORT,'mahjong debt') END;
 INSERT INTO mahjong_east_matches(id,guild,user,entry,terms,status,created_at)
 SELECT NEW.match_id,NEW.guild,NEW.user,NEW.entry,'east-miai-v3','open',NEW.at WHERE NEW.action='start';
 INSERT INTO kp_ledger(id,guild,user,delta,kind,at)
 SELECT 'mahjong-east:'||NEW.match_id||':start',NEW.guild,NEW.user,-NEW.entry,'mahjong-east-entry',NEW.at WHERE NEW.action='start';
 UPDATE mahjong_east_matches SET
 status=CASE NEW.action WHEN 'settle' THEN 'settled' ELSE 'refunded' END,
 payout=CASE WHEN NEW.action='refund' THEN entry WHEN NEW.rank=1 THEN entry*3 WHEN NEW.rank=2 THEN entry*3/2 WHEN NEW.rank=3 THEN entry*3/4 ELSE 0 END,
 closed_at=NEW.at
 WHERE NEW.action!='start' AND id=NEW.match_id AND guild=NEW.guild AND user=NEW.user AND entry=NEW.entry AND status='open';
 SELECT CASE WHEN NEW.action!='start' AND changes()!=1 THEN RAISE(ABORT,'mahjong match unavailable') END;
 INSERT INTO kp_ledger(id,guild,user,delta,kind,at)
 SELECT 'mahjong-east:'||NEW.match_id||':close',NEW.guild,NEW.user,payout,'mahjong-east-'||NEW.action,NEW.at
 FROM mahjong_east_matches WHERE NEW.action!='start' AND id=NEW.match_id AND payout>0;
END;

-- Additive: existing East records and open games stay in place.
CREATE TABLE IF NOT EXISTS mahjong_hanchan_matches (
 id TEXT PRIMARY KEY,guild TEXT NOT NULL,user TEXT NOT NULL,
 entry INTEGER NOT NULL CHECK(entry IN (10000,50000,100000,500000,1000000)),
 terms TEXT NOT NULL CHECK(terms='east-miai-v3'),
 status TEXT NOT NULL CHECK(status IN ('open','settled','refunded')),
 payout INTEGER CHECK(payout IS NULL OR (typeof(payout)='integer' AND payout BETWEEN 0 AND entry*3)),
 created_at INTEGER NOT NULL,closed_at INTEGER,
 CHECK((status='open' AND payout IS NULL AND closed_at IS NULL) OR (status!='open' AND payout IS NOT NULL AND closed_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS mahjong_hanchan_one_open ON mahjong_hanchan_matches(guild,user) WHERE status='open';
CREATE TABLE IF NOT EXISTS mahjong_hanchan_ops (
 terms TEXT NOT NULL CHECK(terms='east-miai-v3'),
 guild TEXT NOT NULL,user TEXT NOT NULL,id TEXT NOT NULL,match_id TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('start','settle','refund')),
 entry INTEGER NOT NULL CHECK(entry IN (10000,50000,100000,500000,1000000)),
 rank INTEGER, at INTEGER NOT NULL,
 PRIMARY KEY(guild,user,id),
 CHECK((action='settle' AND rank IS NOT NULL AND rank BETWEEN 1 AND 4) OR (action!='settle' AND rank IS NULL))
);
CREATE TRIGGER IF NOT EXISTS mahjong_hanchan_commit AFTER INSERT ON mahjong_hanchan_ops
BEGIN
 SELECT CASE WHEN NEW.action='start' AND EXISTS(SELECT 1 FROM kp_debts WHERE guild=NEW.guild AND user=NEW.user AND amount>0) THEN RAISE(ABORT,'mahjong debt') END;
 INSERT INTO mahjong_hanchan_matches(id,guild,user,entry,terms,status,created_at)
 SELECT NEW.match_id,NEW.guild,NEW.user,NEW.entry,'east-miai-v3','open',NEW.at WHERE NEW.action='start';
 INSERT INTO kp_ledger(id,guild,user,delta,kind,at)
 SELECT 'mahjong-east:'||NEW.match_id||':start',NEW.guild,NEW.user,-NEW.entry,'mahjong-east-entry',NEW.at WHERE NEW.action='start';
 UPDATE mahjong_hanchan_matches SET
 status=CASE NEW.action WHEN 'settle' THEN 'settled' ELSE 'refunded' END,
 payout=CASE WHEN NEW.action='refund' THEN entry WHEN NEW.rank=1 THEN entry*3 WHEN NEW.rank=2 THEN entry*3/2 WHEN NEW.rank=3 THEN entry*3/4 ELSE 0 END,
 closed_at=NEW.at
 WHERE NEW.action!='start' AND id=NEW.match_id AND guild=NEW.guild AND user=NEW.user AND entry=NEW.entry AND status='open';
 SELECT CASE WHEN NEW.action!='start' AND changes()!=1 THEN RAISE(ABORT,'mahjong match unavailable') END;
 INSERT INTO kp_ledger(id,guild,user,delta,kind,at)
 SELECT 'mahjong-east:'||NEW.match_id||':close',NEW.guild,NEW.user,payout,'mahjong-east-'||NEW.action,NEW.at
 FROM mahjong_hanchan_matches WHERE NEW.action!='start' AND id=NEW.match_id AND payout>0;
END;

-- The home's ticker reads the latest finished matches of a guild.
CREATE INDEX IF NOT EXISTS mahjong_east_recent ON mahjong_east_matches(guild,closed_at) WHERE status='settled';
CREATE INDEX IF NOT EXISTS mahjong_hanchan_recent ON mahjong_hanchan_matches(guild,closed_at) WHERE status='settled';

-- A wallet can have only one open game across both formats.
CREATE TRIGGER IF NOT EXISTS mahjong_east_exclusive BEFORE INSERT ON mahjong_east_matches
WHEN EXISTS(SELECT 1 FROM mahjong_hanchan_matches
 WHERE id=NEW.id OR (guild=NEW.guild AND user=NEW.user AND status='open'))
BEGIN
 SELECT RAISE(ABORT,'mahjong match conflict');
END;
CREATE TRIGGER IF NOT EXISTS mahjong_hanchan_exclusive BEFORE INSERT ON mahjong_hanchan_matches
WHEN EXISTS(SELECT 1 FROM mahjong_east_matches
 WHERE id=NEW.id OR (guild=NEW.guild AND user=NEW.user AND status='open'))
BEGIN
 SELECT RAISE(ABORT,'mahjong match conflict');
END;
