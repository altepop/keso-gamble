-- Apply only when provisioning an isolated Phase 14 database.
CREATE TABLE IF NOT EXISTS pachinko_sessions (
  id TEXT PRIMARY KEY,
  guild TEXT NOT NULL,
  user TEXT NOT NULL,
  version INTEGER NOT NULL CHECK(version >= 1),
  status TEXT NOT NULL CHECK(status IN ('open','settled')),
  state TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS pachinko_one_open
  ON pachinko_sessions(guild,user) WHERE status='open';

CREATE TABLE IF NOT EXISTS pachinko_operations (
  guild TEXT NOT NULL,
  user TEXT NOT NULL,
  id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('start','play','settle')),
  expected_version INTEGER NOT NULL,
  request_hash TEXT NOT NULL,
  state TEXT NOT NULL,
  response TEXT NOT NULL,
  delta INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY(guild,user,id)
);

CREATE TRIGGER IF NOT EXISTS pachinko_commit_operation
AFTER INSERT ON pachinko_operations
BEGIN
  SELECT CASE WHEN NEW.delta<0 AND EXISTS(SELECT 1 FROM kp_debts WHERE guild=NEW.guild AND user=NEW.user AND amount>0)
    THEN RAISE(ABORT,'pachinko_debt_blocks_spending') END;
  INSERT INTO pachinko_sessions(id,guild,user,version,status,state)
    SELECT NEW.session_id,NEW.guild,NEW.user,1,'open',NEW.state
    WHERE NEW.action='start';
  UPDATE pachinko_sessions SET version=version+1,
    status=CASE NEW.action WHEN 'settle' THEN 'settled' ELSE 'open' END,
    state=NEW.state
    WHERE NEW.action!='start' AND id=NEW.session_id AND guild=NEW.guild AND user=NEW.user
      AND status='open' AND version=NEW.expected_version;
  SELECT CASE WHEN NEW.action!='start' AND changes()!=1 THEN RAISE(ABORT,'pachinko_version_conflict') END;

  -- kp_ledger_apply updates the wallet once, in this same statement.
  SELECT CASE WHEN NEW.delta!=0 AND NOT EXISTS(
    SELECT 1 FROM kp_wallets WHERE guild=NEW.guild AND user=NEW.user
      AND balance+NEW.delta BETWEEN 0 AND 9007199254740991
  ) THEN RAISE(ABORT,'pachinko_wallet_balance') END;
  INSERT INTO kp_ledger(id,guild,user,delta,kind,at)
    SELECT 'pachinko:'||NEW.session_id||':'||NEW.action,NEW.guild,NEW.user,NEW.delta,
      'pachinko-'||NEW.action,NEW.at
    WHERE NEW.delta!=0;
END;
