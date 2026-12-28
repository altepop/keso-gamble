-- Isolated provisioning only. Do not put in automatic production migrations.
-- System payouts use the KP ledger directly. Provision fresh after draining any pool-backed matches.
CREATE TABLE IF NOT EXISTS mahjong_east_matches (
 id TEXT PRIMARY KEY,guild TEXT NOT NULL,user TEXT NOT NULL,
 entry INTEGER NOT NULL CHECK(entry IN (100,500,1000,5000,10000,50000,100000,500000,1000000)),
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
 entry INTEGER NOT NULL CHECK(entry IN (100,500,1000,5000,10000,50000,100000,500000,1000000)),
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

-- Prototype journal persistence: only isolated database; not for production move traffic.
CREATE TABLE IF NOT EXISTS mahjong_east_progress (
 match_id TEXT PRIMARY KEY, guild TEXT NOT NULL,user TEXT NOT NULL,
 seq INTEGER NOT NULL CHECK(seq>=0), checkpoint TEXT NOT NULL,response TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS mahjong_east_commands (
 terms TEXT NOT NULL CHECK(terms='east-miai-v3'),
 guild TEXT NOT NULL,user TEXT NOT NULL,id TEXT NOT NULL,match_id TEXT NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('start','move')),
 expected_seq INTEGER NOT NULL CHECK(expected_seq>=0),
 entry INTEGER NOT NULL CHECK(entry IN (100,500,1000,5000,10000,50000,100000,500000,1000000)),
 rank INTEGER CHECK(rank BETWEEN 1 AND 4),
 request_hash TEXT NOT NULL,checkpoint TEXT NOT NULL,response TEXT NOT NULL,at INTEGER NOT NULL,
 PRIMARY KEY(guild,user,id),
 CHECK(action!='start' OR (expected_seq=0 AND rank IS NULL))
);
CREATE TRIGGER IF NOT EXISTS mahjong_east_command_commit AFTER INSERT ON mahjong_east_commands
BEGIN
 INSERT INTO mahjong_east_ops(terms,guild,user,id,match_id,action,entry,rank,at)
 SELECT NEW.terms,NEW.guild,NEW.user,'api-start:'||NEW.id,NEW.match_id,'start',NEW.entry,NULL,NEW.at WHERE NEW.action='start';
 INSERT INTO mahjong_east_progress(match_id,guild,user,seq,checkpoint,response)
 SELECT NEW.match_id,NEW.guild,NEW.user,0,NEW.checkpoint,NEW.response WHERE NEW.action='start';
 UPDATE mahjong_east_progress SET seq=seq+1,checkpoint=NEW.checkpoint,response=NEW.response
 WHERE NEW.action='move' AND match_id=NEW.match_id AND guild=NEW.guild AND user=NEW.user AND seq=NEW.expected_seq
 AND EXISTS(SELECT 1 FROM mahjong_east_matches m WHERE m.id=NEW.match_id AND m.guild=NEW.guild AND m.user=NEW.user AND m.entry=NEW.entry AND m.status='open');
 SELECT CASE WHEN NEW.action='move' AND changes()!=1 THEN RAISE(ABORT,'mahjong stale move') END;
 INSERT INTO mahjong_east_ops(terms,guild,user,id,match_id,action,entry,rank,at)
 SELECT NEW.terms,NEW.guild,NEW.user,'api-close:'||NEW.match_id,NEW.match_id,'settle',NEW.entry,NEW.rank,NEW.at
 WHERE NEW.action='move' AND NEW.rank IS NOT NULL;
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
