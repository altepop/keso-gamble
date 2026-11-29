-- Apply after pachinko-phase14.sql in an isolated database.
CREATE UNIQUE INDEX IF NOT EXISTS pachinko_history_start
  ON pachinko_operations(guild,user,session_id) WHERE action='start';
CREATE INDEX IF NOT EXISTS pachinko_history_settlement
  ON pachinko_operations(guild,user,at DESC,session_id DESC) WHERE action='settle';

CREATE VIEW IF NOT EXISTS pachinko_settled_records AS
SELECT s.guild, s.user, s.session_id, s.at, b.at AS started_at,
       MAX(0,MIN(s.at,json_extract(b.state,'$.expiresAt'))-b.at) AS duration_ms,
       -b.delta AS loan_kp, s.delta AS exchange_kp, s.delta+b.delta AS net_kp,
       json_extract(s.state,'$.authority.shotSeq') AS fired,
       json_extract(s.state,'$.authority.game.resolvedSpins') AS spins
FROM pachinko_operations s
JOIN pachinko_operations b ON b.guild=s.guild AND b.user=s.user AND b.session_id=s.session_id AND b.action='start'
WHERE s.action='settle';

CREATE TABLE IF NOT EXISTS pachinko_totals (
  guild TEXT NOT NULL,
  user TEXT NOT NULL,
  sessions INTEGER NOT NULL,
  loan_kp INTEGER NOT NULL,
  exchange_kp INTEGER NOT NULL,
  net_kp INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  fired INTEGER NOT NULL,
  spins INTEGER NOT NULL,
  PRIMARY KEY(guild,user)
);

CREATE TRIGGER IF NOT EXISTS pachinko_add_settlement_stats
AFTER INSERT ON pachinko_operations WHEN NEW.action='settle'
BEGIN
  INSERT INTO pachinko_totals(guild,user,sessions,loan_kp,exchange_kp,net_kp,duration_ms,fired,spins)
    SELECT guild,user,1,loan_kp,exchange_kp,net_kp,duration_ms,fired,spins
    FROM pachinko_settled_records WHERE guild=NEW.guild AND user=NEW.user AND session_id=NEW.session_id AND at=NEW.at
    ON CONFLICT(guild,user) DO UPDATE SET
      sessions=sessions+1, loan_kp=loan_kp+excluded.loan_kp,
      exchange_kp=exchange_kp+excluded.exchange_kp, net_kp=net_kp+excluded.net_kp,
      duration_ms=duration_ms+excluded.duration_ms, fired=fired+excluded.fired, spins=spins+excluded.spins;
END;

-- Seed once from settlements recorded before this schema was installed.
INSERT INTO pachinko_totals(guild,user,sessions,loan_kp,exchange_kp,net_kp,duration_ms,fired,spins)
  SELECT guild,user,COUNT(*),SUM(loan_kp),SUM(exchange_kp),SUM(net_kp),SUM(duration_ms),SUM(fired),SUM(spins)
  FROM pachinko_settled_records GROUP BY guild,user
  ON CONFLICT(guild,user) DO NOTHING;
