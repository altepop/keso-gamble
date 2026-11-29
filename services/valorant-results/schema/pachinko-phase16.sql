-- Apply after the Phase 14 and 15 schemas, before enabling the integration.
CREATE INDEX IF NOT EXISTS pachinko_feed_recent
  ON pachinko_operations(guild,at DESC,user,session_id) WHERE action='settle';
