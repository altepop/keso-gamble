# Cron CPU stages 0–1 — release hold (2026-12-12)

Decision: stage 0 + stage 1 authorized. Production activation NOT authorized. No change to live schedule, deployment, D1 schema/data, external messages, paid tier, cadence, or feature availability. Existing main push deploys automatically; do not merge runtime changes into main before a separate release decision. Use PR CI and isolated integration branches if necessary.

## G-0c evidence
Base source: 5091e846171913d80e135ec4aff5ed98f7db24c6.
The existing deployment workflow reconstructs private configuration from Cloudflare via scripts/live-settings.mjs. It expects one '* * * * *' schedule, one DB and preserves existing secrets/vars, and provisions three named DO bindings in generated config. These are source expectations, NOT proof of current live state.
The new GET-only audit records sanitized compatibility metadata, target schedules, account script and cron counts if complete, hashed D1 identity, secret/binding names, deployment-version candidates, subscription/queue counts. No raw responses. Missing credentials/403/partial inventory is not a pass. The pinned PR evidence workflow is isolated from deployment and tests the script before API access. No D1 query or mutation. Entitlement, complete inventory, effective generated Wrangler configuration, actual active version, Henrik plan/rate limits and Discord route remain independently verified requirements. Count of subscriptions is not proof of Free. The report must remain UNPROVEN until all are satisfied.

## Stage 1 task inventory (source, not a completed executable registry)
All existing conditions use intended scheduled time where currently used; preserve wall-time-dependent semantics as-is until equivalence is proven.
- Every minute/conditional: escalation press, VDK rescue press, mahjong_watch, unite_watch, voice, steam, steam_posts (includes shared Mahjong flush), valorant, spike_compensation, KP/market chain, silent entrypoint migration, stock_market, horse_race, horse_gift, race_settlement, debt_settlement, crown_schedule, earnings_post (includes race/community/relic notices and flush), race_broadcast.
- Every five minutes slot 0: coach_identity, music_keepalive, prediction_posts, prediction_expiry, board_duel_timeout. Slot 1: coach_member_discovery. Slot 2: roster_backfill, coach_personal_feedback_replay. Slot 3: coach_member_archive. Slot 4: coach_round_backfill + legacy v2 recovery.
- Every ten minutes slot 0: prediction_command, music_commands, game_commands, rank_command.
- Every thirty minutes slot 0: game_recruit_cleanup.
- Existing calendar predicates: credential_retention, board_duel_retention, duel_daily_readonly_audit, duel_weekly_season_archive, mleague.
This list distinguishes wrappers/side effects and chains rather than assuming the estimate of 25 is exhaustive. Must compare actual execution traces, ordering, and dependencies, not just counts.

## Seven P0 obligations
1. Initial route only accepts the exact legacy Cron expression; unknown/equivalent-but-unproven expressions return before any work. Test first-statement guard. Runtime route registry extraction is still pending.
2. Discovery must enumerate until a proven overlap with durable watermark; details separate, durable IDs and retries. No fixed size=2 or quiet gate without continuity proof; test burst, delay, reorder, pagination, 429, loss of overlap, restart.
3. Transactional outbox: settle and persist event in same D1 transaction/batch; archive roster/rounds with notice or durable state transitions DISCOVERED → DETAIL_READY → ARCHIVED → SETTLED → NOTIFIED, with independently idempotent rank/relic settlement. Existing records need reconciliation.
4. Leases require monotonic fencing tokens; every durable commit guarded by owner token, expiry recovery and stale-owner negative tests, including flushRacePosts. Lease alone does not establish external exactly-once.
5. Equivalent Cron dispatch remains unproven: account-wide count, observed distinct invocation events and scheduled times in isolation, including overlap, propagation and missing slots. Alternative candidates A, D-revised, E remain candidates; no B default.
6. Discord response-loss ambiguity: persist stable event ID and delivery state before sending; nonce only short-window aid, reconcile actual message IDs where supported. Do not claim exactly-once without proof of external reconciliation; unresolved outcomes stay visible.
7. CPU evidence: platform cpuTimeMs, CPU profile or paired process CPU differences; performance.now() is not a CPU timer in Workers. Report p50/p95/max/sample counts, cold/warm, quiet/busy/burst, outcome, bytes, D1 read/write, queue/DO/request costs. Killed invocations count as failures, not censored successes.

## Gate and sequencing
Baseline report (user-provided): 50 ms CPU exceeded, 2609 ms wall; 10 ms free CPU limit. Target total reduction about 60% to ~20 ms before partitioning, every final invocation <10 ms and p95 <=5 ms. D1 write estimate 51,880/100,000 per UTC day is not a fresh observation. No increase beyond account free limits. Cron count <=5 account-wide; reserve propagation and rollback evidence.
Next: complete G-0c read-only evidence; extract complete executable ScheduledTask registry with cadence/dependencies/CPU targets/item caps/KP/lease/idempotency/checkpoints, and prove legacy equivalence. Measure initializeKp cold/warm and schema readiness separately; monitor_meta updates must avoid lost updates. Then isolated discovery/outbox/fencing/replay proofs; no live migration or feature switches.
Status at first PR: started, not complete; no new CPU measurement or live verification claim.
