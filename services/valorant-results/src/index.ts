import {notificationRoster,currentRiotId,subKey} from './riot-rename.ts';
import {refundDueDirectives} from './kp-directive-lifecycle.ts';
import {syncCoachProfiles} from './coach-identity.ts';
import {provisionConfirmedCoachRosterConsents} from './coach-team-default-consents.ts';
import {runCoachPositionArchiveSlot} from './coach-position-backfill.ts';
import {captureCompetitivePositions} from './coach-position-storage.ts';
import {coachPositionQuality} from './coach-position-quality.ts';
import {enrichExistingCoachEvidence} from './coach-evidence-enrichment.ts';
import {coachProviderShape} from './coach-provider-shape.ts';
import {vdkRescuePress,vdkRescueStatus} from './vdk-rescue-press.ts';
import {postCoachPersonalFeedback} from './coach-personal-feedback.ts';
import {replaySavedCoachFeedback} from './coach-feedback-replay.ts';
import {approvedEscalationPress,escaPressActive,escalationPressStatus} from './escalation-press.ts';
import {ensureRankCommand,rankRegistrationStatus} from './rank-command-registration.ts';
import {ESCALATION_SHIELD_VERSION,ESCALATION_RR_VERSION,matchAct,observeEscalationAct,syncEscalationPower} from './escalation-rating.ts';
import {runSpikeCompensation} from './spike-compensation.ts';
import {settlePredictions,expirePredictions,reconcilePredictionPosts,recoverPendingPredictions,predictionCardsDue} from './valo-predictions.ts';
import {ensurePredictionCommand,predictionRegistrationStatus} from './predict-registration.ts';
import {ensureGameCommands,gameCommandStatus} from './game-command-registration.ts';
import {MUSIC_COMMAND_VERSION,MUSIC_TRACKS} from './music-command.ts';
import {commandSlotDue} from './command-schedule.ts';
import {ensureMusicCommand,musicCommandStatus} from './music-command-registration.ts';
import {musicKeepalive,musicStateApi} from './music-session.ts';
export {MahjongEastMatch} from './mahjong-east-match.js';
export {MusicSession} from './music-session.ts';
import musicDiscord from '../discord-config.json' with {type:'json'};
import {pruneGameRecruits} from './game-recruit.ts';
import {storedMode} from './modes.ts';
import {queueCommunityNews} from './community-news.ts';
import {queueRelicPress} from './relic-press.ts';
import {queueVdkPearlRoast} from './vdk-pearl-roast.ts';
import {queueVdkLossPress} from './vdk-bankruptcy-loss-press.ts';
import {queueSteamPosts} from './steam-posts.ts';
import {ensureNotificationReadIndexes,prefetchMissingMatchNotices} from './notification-indexes.ts';
import {markDeliveredNotices} from './notification-delivery.ts';
import {pendingNotificationMatches} from './notification-pending.ts';
import {cleanupMonitorData} from './monitor-cleanup.ts';
import {recordCompetitiveRoster} from './match-rosters.ts';
import {recordCompetitiveRoundEvents} from './round-events.ts';
import {backfillRecordedVdkMatches} from './roster-backfill.ts';
import {backfillVdkRoundEvents} from './round-backfill.ts';
import {discoverCoachMemberPage} from './coach-member-archive.ts';
import {recoverVdkV2Kills,type LegacyV2} from './coach-v2-recovery.ts';
import {monitorSteam} from './steam-rewards.ts';
import {readModeNote} from './mode-rewards.ts';
import {skirmishResultButtons} from './skirmish.ts';
import {appWebhook,appWebhookApi,forgetAppWebhook} from './app-webhook.ts';
import {spikeNote} from './spikerush-growth.ts';
import {prepareRaceBroadcast} from './racing-broadcast.ts';
import {raceVideoApi} from './racing-video.ts';
export {RaceBroadcaster} from './racing-broadcast.ts';
import {prepareStocks,queueStockPosts} from './stock-market.ts';
import {migrateSilentEntryPoint,silentEntryStatus} from './discord-silent-entry.ts';
import {runGuerrillaMarket} from './stock-guerrilla.ts';
import {monitorMahjong, mahjongStatus, flushMahjongPosts} from './mahjong.ts';
import {sendLinkedReports} from './mahjong-daily.ts';
import {monitorUnite} from './unite.ts';
import {settleRankChange,rankChangeBlock,rankChangeFor} from './rank-change.ts';
import type {RankChange} from './rank-change.ts';
import {paipuApi} from './mahjong-paipu.ts';
export {VoiceGateway} from './voice-gateway.ts';
import {ensureVoice} from './voice-api.ts';
import { claimDeathMatch, mayClaim, openReservations } from './death-sessions.ts';
import type { OpenReservations } from './death-sessions.ts';
import {ensurePvpDuels,settlePvpDuels} from './pvp-duel.ts';
import {settleExpiredBoardDuels,cleanupBoardDuels} from './board-duels.ts';
import {duelOperationsAudit} from './duel-operations-audit.ts';
import {archivePreviousDuelSeason,shouldArchiveDuelSeason} from './duel-season-archive.ts';
import {shouldRunDuelDailyAudit} from './duel-season.ts';
import type { KpRun } from './kp.ts';
import { shouldRunRetention, cleanupExpiredCredentials } from './retention.ts';
import { initializeKp, syncKpAccounts, collectKpMatch, drainKpInbox, flushKpDirectives, prepareKpRun, loadKpRunMatch, preloadKpRunMatches, kpEventId, kpCreditLine, kpRelicBonus } from './kp.ts';
import { kpApi } from './kp-api.ts';
import { raceSeed,settleKpRaces } from './racing-kp.ts';
import { queueRacePosts, flushRacePosts, enqueue, ensurePosts } from './racing-posts.ts';
import { finishMl, shouldRunMlCron } from './mleague.ts';
import { scheduleCrowns } from './racing-crowns.ts';
import {keepMiaiAwake} from './mahjong-east-api.js';
import { ensureRaceField, maybeGiftHorse, settleHorsePrizes, shouldSettleHorsePrizes } from './racing-horses.ts';
import { recordMastery } from './mastery.ts';
import { roastLevelsOf } from './racing-posts.ts';
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import { openRaceStart } from '../../../js/racing.js';
import { lastDeathCheck } from './death-unrated.ts';
import { isDeathMode, isDeathNotice, sessionModeSQL } from './death-modes.ts';
import { discordInteractions } from './discord-interactions.ts';
import configuredPlayers from '../players.json' with { type: 'json' };
import { resultMessage, groupNotification } from './results.ts';
import { settleDebts, queueDebtPosts } from './kp-debt.ts';
import { ensureIchigeki } from './ichigeki.ts';
import { openWeekendFund, runFunds } from './crowdfund.ts';
import { runFundGoods } from './crowdfund-goods.ts';
import { queueIchigekiSale } from './ichigeki-launch.ts';
import { track } from './health.ts';
import type { Match, Notice } from './results.ts';
export { resultMessage } from './results.ts';

export interface Env {
  STEAM_WEB_API_KEY?:string;
  KP_STEAM_CONFIG?:string;
  VOICE_GATEWAY?:DurableObjectNamespace;
  RACE_BROADCAST?:DurableObjectNamespace;
  MUSIC_SESSION?:DurableObjectNamespace;
  KP_MAHJONG_EAST_MODE?:string;
  MAHJONG_EAST_C3?:Fetcher;
  MAHJONG_C3_ORIGIN?:string;
  MAHJONG_C3_SERVICE_TOKEN?:string;
  MAHJONG_EAST_MATCH?:DurableObjectNamespace;
  DISCORD_CLIENT_SECRET?: string;
  MUSIC_VOICE_URL?: string;
  MUSIC_BRIDGE_TOKEN?: string;
  KP_BOOTSTRAP_PRIVATE_KEY?: string;
  KP_BOOTSTRAP_PUBLIC_KEY?: string;
  DB: D1Database;
  HENRIK_API_KEY: string;
  DISCORD_WEBHOOK_URL: string;
  KP_EARNINGS_WEBHOOK_URL?: string;
  KESO_COACH_WEBHOOK_URL?: string;
  MAHJONG_DAILY_OPT_IN?: string;
  COACH_POSITION_CAPTURE_ENABLED?: string;
  MAHJONG_INGEST_KEY?: string;
  AMAE_KOROMO_TOKEN?: string;
  PAIPU_DISPATCH_TOKEN?: string;
}
export interface Player { riotId: string; name?: string }
interface Account { puuid: string; region: string; since: number }

function parseId(id: string): [string, string] {
  const split = id.lastIndexOf('#');
  if (split < 1 || split === id.length - 1) throw new Error('Riot IDは「名前#タグ」で登録してください。');
  return [id.slice(0, split), id.slice(split + 1)];
}

function validatePlayers(players: Player[]): void {
  if (players.length > 5) throw new Error('登録上限は5人です。');
  const ids = players.map(p => {
    if (typeof p.riotId !== 'string' || (p.name !== undefined && typeof p.name !== 'string')) throw new Error('players.jsonの形式を確認してください。');
    parseId(p.riotId);
    return p.riotId.toLowerCase();
  });
  if (new Set(ids).size !== ids.length) throw new Error('Riot IDが重複しています。');
}

const runApiBudget=new WeakMap<Env,number>();
async function state(env: Env, key: string): Promise<number> {
  if(key==='api_after'&&runApiBudget.has(env))return runApiBudget.get(env)!;
  const row = await env.DB.prepare('SELECT value FROM monitor_state WHERE key=?').bind(key).first<{ value: string }>();
  const value=Number(row?.value??0);if(key==='api_after')runApiBudget.set(env,value);return value;
}

async function setState(env: Env, key: string, value: number | string): Promise<void> {
  await env.DB.prepare('INSERT INTO monitor_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .bind(key, String(value)).run();
  if(key==='api_after')runApiBudget.set(env,Number(value));
}

// Log fixed categories only: fetch errors can contain webhook URLs or credentials.
function diagnosticReason(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown_error';
  const status = /^Match API HTTP (\d{3})$/.exec(error.message);
  if (status) return 'henrik_http_' + status[1];
  if (/no such table|no column named|has no column/i.test(error.message)) return 'database_migration_missing';
  if (/D1_ERROR|SQLITE_/i.test(error.message)) return 'database_error';
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return 'request_timeout';
  const known: Record<string, string> = {
    'API cooldown': 'api_cooldown', 'Invalid account': 'invalid_account_data',
    'Invalid matches': 'invalid_match_list', 'Unexpected API data': 'invalid_api_data', 'Invalid match detail': 'invalid_match_detail',
    'Invalid match time': 'invalid_match_time', 'Invalid Discord message ID': 'invalid_discord_response',
  };
  return known[error.message] ?? 'unexpected_error';
}

export function retryAfter(response: Response, now = Date.now()): number {
  const number = (value: string | null) => value !== null && /^\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : NaN;
  const retry = response.headers.get('Retry-After');
  let seconds = number(retry);
  if (!Number.isFinite(seconds) && retry) seconds = (Date.parse(retry) - now) / 1000;
  if (!Number.isFinite(seconds)) seconds = number(response.headers.get('X-RateLimit-Reset-After'));
  if (!Number.isFinite(seconds)) {
    const reset = response.headers.get('X-RateLimit-Reset');
    const value = number(reset);
    // Providers use either remaining seconds or an absolute Unix timestamp.
    seconds = Number.isFinite(value) ? value >= 1e12 ? (value - now) / 1000
      : value >= 1e9 ? value - now / 1000 : value : reset ? (Date.parse(reset) - now) / 1000 : NaN;
  }
  return Math.min(3600, Math.max(1, Number.isFinite(seconds) ? Math.ceil(seconds) : 60)) * 1000;
}

async function api<T>(env: Env, path: string): Promise<T> {
  if (await state(env, 'api_after') > Date.now()) throw new Error('API cooldown');
  const requestedAt = Date.now();
  const response = await fetch(`https://api.henrikdev.xyz${path}`, {
    headers: { Authorization: env.HENRIK_API_KEY }, signal: AbortSignal.timeout(10_000),
  });
  const remaining = response.headers.get('X-RateLimit-Remaining');
  const headerNumber = (name: string) => { const value = response.headers.get(name); return value !== null && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : null; };
  console.info('henrik_response', { endpoint: path.includes('/match/') ? 'match_detail' : path.includes('/matches/') ? 'matches' : path.includes('/mmr-history/') ? 'mmr_history' : 'account', status: response.status,
    responseMs: Date.now() - requestedAt, cacheTTL: headerNumber('X-Cache-TTL'), cacheAge: headerNumber('Age'), remaining: headerNumber('X-RateLimit-Remaining') });
  if (response.status === 429 || (remaining !== null && Number(remaining) <= 1)) {
    const retryAt = Date.now() + retryAfter(response);
    await setState(env, 'api_after', retryAt);
    console.info('henrik_wait', { status: response.status, retryAt: new Date(retryAt).toISOString() });
  }
  if (!response.ok) throw new Error(`Match API HTTP ${response.status}`);
  const body = await response.json() as { data: T };
  if (body.data === undefined) throw new Error('Unexpected API data');
  try{if(path.startsWith('/valorant/v4/match/')||path.startsWith('/valorant/v4/matches/')||path.startsWith('/valorant/v4/by-puuid/matches/')){
    let observed:ReturnType<typeof coachProviderShape>=null;
    let positionEvidence:ReturnType<typeof coachPositionQuality>=null;
    for(const raw of (Array.isArray(body.data)?body.data:[body.data])){
      const shape=coachProviderShape(raw,path.startsWith('/valorant/v4/match/')?'detail':'history');if(shape&&raw&&typeof raw==='object'){
        Object.defineProperty(raw,'_coachProviderShape',{value:shape,enumerable:false,configurable:true});
        if(!observed||shape.queue==='competitive'&&observed.queue!=='competitive'||shape.queue===observed.queue&&shape.completed&&!observed.completed){observed=shape;positionEvidence=coachPositionQuality(raw,path.startsWith('/valorant/v4/match/')?'detail':'history');}
      }
    }
    if(observed)console.info('coach_provider_shape',observed);
    if(positionEvidence)console.info('coach_position_quality',positionEvidence);
  }}catch{console.info('coach_provider_shape_unavailable');}
  return body.data;
}


/** Per-cron rank lookup is indexed by monitor_state's key PRIMARY KEY.
 * A per-run map caches negative results too; future runs always recheck DB. */
export async function monitorRankState(db:D1Database,cache:Map<string,string>,key:string):Promise<string|undefined>{
 if(!cache.has(key)){
  const row=await db.prepare('SELECT value FROM monitor_state WHERE key=?').bind(key).first<{value:string}>();
  cache.set(key,row?.value??'');
 }
 return cache.get(key);
}
/** In `saved`: this run stored or changed a result that is not posted yet. Every other entry is a JSON array. */
const UNSENT = 'unsent';
async function saveMatch(env: Env, match: Match, player: Player, account: Account, kpRun:KpRun|null,reservations:OpenReservations,saved:Set<string>,ranks:Map<string,string>=new Map(),predictionTargets:ReadonlySet<string>=new Set()): Promise<'excluded' | 'beforeMonitoring' | 'newResults' | 'duplicates'> {
  const mode = match.metadata?.queue?.id;
  const predictionActive = typeof mode === 'string' && predictionTargets.has(JSON.stringify([player.riotId,storedMode(mode)]));
  const ordinary = resultMessage(match, account.puuid, player.name?.trim() || parseId(player.riotId)[0]);
  if (!ordinary) return 'excluded';
  if (ordinary.endedAt <= account.since) return 'beforeMonitoring';
  // Only the selected queue can consume a reservation; normal games stay normal.
  const death = isDeathMode(mode) && mayClaim(reservations,player.riotId,mode,match.metadata.match_id,Date.parse(match.metadata.started_at),ordinary.endedAt) && await claimDeathMatch(env.DB,player.riotId,match.metadata.match_id,Date.parse(match.metadata.started_at),ordinary.endedAt,mode);
  let previousLastDeath: boolean | undefined;
  if (death) {
    const check = lastDeathCheck(match, account.puuid);
    const key = 'death_last:' + match.metadata.match_id + ':' + account.puuid;
    if (check.value !== null) {
      // Persist only the verified boolean, not raw match data. A later partial
      // history response must not turn a resolved post back into "data missing".
      await env.DB.prepare('INSERT INTO monitor_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE value!=excluded.value')
        .bind(key, String(check.value)).run();
    } else {
      const saved = await env.DB.prepare('SELECT value FROM monitor_state WHERE key=?').bind(key).first<{ value: string }>();
      if (saved?.value === 'true' || saved?.value === 'false') previousLastDeath = saved.value === 'true';
      console.info('death_last_check', { matchId: match.metadata.match_id, reason: check.reason, finalRound: check.finalRound, usingSavedResult: previousLastDeath !== undefined });
    }
  }
  const result = death ? resultMessage(match,account.puuid,player.name?.trim() || parseId(player.riotId)[0],true,previousLastDeath)! : ordinary;
  let kpActive = false;
  const kpId=kpRun?kpEventId(kpRun.mapping.guildId,match.metadata.match_id,account.puuid):'';
  try {
    if (kpRun && Date.parse(match.metadata.started_at)>=kpRun.startsAt) {
      const act=matchAct(match);
      if(act&&(!kpRun.act||(act.id!==kpRun.act.id&&act.startedAt>kpRun.act.startedAt)||(act.id===kpRun.act.id&&((!kpRun.act.name&&act.name)||(!kpRun.act.episode&&act.episode))))){
        if(await observeEscalationAct(env,kpRun.mapping.guildId,act))kpRun.act=act;
      }
      await loadKpRunMatch(env,kpRun,kpId);
      const amount = kpRun.credits.get(kpId) ?? await collectKpMatch(env,kpRun.mapping,match,account.puuid);
      if (amount !== null) {
        kpRun.credits.set(kpId,amount);
        if(act&&kpRun.pendingPower?.has(kpId)){
          const owner=kpRun.mapping.accounts.find(a=>a.riotId===player.riotId)?.discordUserId;
          if(owner&&await syncEscalationPower(env,kpRun.mapping.guildId,owner,kpId,match,account.puuid)){
            kpRun.pendingPower.delete(kpId);
            const note=kpRun.notes?.get(kpId);if(note)kpRun.notes?.set(kpId,note.replace('（エスカランク：ACT・エピソード情報取得待ち）','（エスカランク：ACT情報を反映）'));
          }
        }
        // Existing events already have the relic delta in loadKpRunMatch.
        // A brand-new credit has no preloaded event: fetch its receipt once
        // by primary key AFTER settlement and reuse within this monitor run.
        let relic=kpRun.relicBonuses.get(kpId);
        if(relic===undefined){
          relic=await kpRelicBonus(env,kpRun.mapping.guildId,kpRun.mapping.accounts.find(a=>a.riotId===player.riotId)?.discordUserId??'',kpId);
          kpRun.relicBonuses.set(kpId,relic);
        }
        result.message=kpCreditLine(result.message,amount,mode==='spikerush'?await spikeNote(env,kpId):(kpRun.notes?.get(kpId)??await readModeNote(env,kpId)),relic);
        kpActive=kpRun.messages.get(kpId)!==result.message;
      }
    }
  } catch { console.warn('kp_match_pending'); }
  // Competitive rank change from the MMR history. The history can lag the match list, so a match ended in the
  // last 6 hours is looked up on each run until it appears, and given up 45 minutes after it ended. The result is
  // kept, so every rewrite of the post carries it. A demotion costs KP once, a promotion pays once.
  if (mode === 'competitive' && kpRun) try {
    const key = 'rank2:' + match.metadata.match_id + ':' + account.puuid, now = Date.now();
    // Load only ranks belonging to a match actually seen in this monitor run.
    // The previous cron read up to 300 historic rank rows every minute even
    // when no one played (224,483 D1 rows/day across monitor_state queries).
    // Cache misses within the run; a later cron reloads durable changes.
    const stored = await monitorRankState(env.DB,ranks,key);
    let change: RankChange | null = stored?.startsWith('{') ? JSON.parse(stored) as RankChange : null;
    // At most three lookups per run, and one history request per player per run.
    const lookups = Number(ranks.get('__lookups') ?? 0);
    if (!change && stored !== 'none' && result.endedAt > now - 6 * 3600_000 && lookups < 3) {
      ranks.set('__lookups', String(lookups + 1));
      const cached = ranks.get('__history:' + account.puuid);
      const history: unknown = cached !== undefined ? JSON.parse(cached) : await api<unknown>(env, `/valorant/v2/by-puuid/mmr-history/${account.region}/pc/${encodeURIComponent(account.puuid)}`);
      if (cached === undefined) ranks.set('__history:' + account.puuid, JSON.stringify(history));
      change = rankChangeFor(history, match.metadata.match_id);
      console.info('rank_change_lookup', { matchId: match.metadata.match_id, found: Boolean(change), before: change?.before, after: change?.after,
        entries: Array.isArray((history as { history?: unknown[] })?.history) ? (history as { history: unknown[] }).history.length : Array.isArray(history) ? history.length : null });
      const next = change ? JSON.stringify(change) : now > result.endedAt + 45 * 60_000 ? 'none' : 'pending';
      if (next !== stored) await env.DB.prepare('INSERT INTO monitor_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key, next).run();
      ranks.set(key, next);
      const user = kpRun.mapping.accounts.find(a => a.riotId === player.riotId)?.discordUserId;
      if (change && user) await settleRankChange(env, kpRun.mapping, user, change, match.metadata.match_id, account.puuid, Date.now());
      if (change && change.after !== change.before) {
        kpActive = true;
        // Found after the result was already posted: announce it again as its own post (result bot webhook).
        if (saved.has(JSON.stringify([player.riotId, match.metadata.match_id]))) {
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS mahjong_watch_posts(id TEXT PRIMARY KEY,body TEXT NOT NULL,at INTEGER NOT NULL,sent INTEGER NOT NULL DEFAULT 0,lease INTEGER NOT NULL DEFAULT 0,message_id TEXT)").run();
          const name = player.name?.trim() || parseId(player.riotId)[0];
          await env.DB.prepare('INSERT OR IGNORE INTO mahjong_watch_posts(id,body,at) VALUES(?,?,?)').bind('rank:' + key,
            JSON.stringify({ content: `📢 **${name}のランク速報**（${new Date(result.endedAt + 9 * 3600_000).toISOString().slice(11, 16)} 終了のコンペ）` + rankChangeBlock(change, match.metadata.match_id + ':' + account.puuid), allowed_mentions: { parse: [] } }), now).run();
        }
      }
    }
    if (change) result.message += rankChangeBlock(change, match.metadata.match_id + ':' + account.puuid);
  } catch { console.warn('rank_change_pending'); }
  const savedKey=JSON.stringify([player.riotId,match.metadata.match_id]);
  if(saved.has(savedKey)&&!kpActive&&!isDeathNotice(result.mode)) {
    if(predictionActive)try { await settlePredictions(env,match,player.riotId); } catch { console.warn('prediction_settlement_retry_pending'); }
    return 'duplicates';
  }
  // Draws must be delivered as match results too; no KP or rank RR is awarded without a confirmed winner.
  const inserted = await env.DB.prepare('INSERT OR IGNORE INTO notifications(riot_id,match_id,message,ended_at,mode,act_id,act_name,outcome,sent,team_id) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .bind(player.riotId, match.metadata.match_id, result.message, result.endedAt, result.mode, result.actId, result.actName,
      result.outcome, 0, result.teamId).run();
  saved.add(savedKey);
  if (inserted.meta.changes) saved.add(UNSENT);
  // The match's immutable start time is checked against each ticket at settlement.
  // A failure is retried from the duplicate-result path on the next monitor run.
  if(predictionActive)try { await settlePredictions(env,match,player.riotId); } catch { console.warn('prediction_settlement_pending'); }
  if(kpRun&&kpRun.credits.has(kpId))kpRun.messages.set(kpId,result.message);
  if (inserted.meta.changes) {
    // A compact roster is saved only for new competitive results; failures must
    // never block notices or KP, and duplicates never incur extra writes.
    try { await recordCompetitiveRoster(env.DB,match); } catch { console.warn('match_roster_save_pending'); }
    try { await recordCompetitiveRoundEvents(env.DB,match); } catch { console.warn('round_event_save_pending'); }
    if(env.COACH_POSITION_CAPTURE_ENABLED==='true')await captureCompetitivePositions(env.DB,match,'history');
    if(mode==='competitive'&&kpRun&&env.KESO_COACH_WEBHOOK_URL){
      try{const status=await postCoachPersonalFeedback(env,kpRun.mapping,match.metadata.match_id,account.puuid,result.endedAt);
        if(status!=='suppressed'&&status!=='incomplete'&&status!=='duplicate')console.info('coach_personal_feedback',{status});
      }catch{console.warn('coach_personal_feedback_pending');}
    }
    // Agent mastery counts new results only; a failure never blocks the result post.
    if (kpRun) try {
      const subject = match.players.find(p => p.puuid === account.puuid), mapping = kpRun.mapping;
      await recordMastery(env, mapping, player.riotId, match.metadata.match_id, subject?.agent?.name, result.outcome, result.endedAt, () => roastLevelsOf(env, mapping));
    } catch { console.warn('mastery_pending'); }
    await env.DB.prepare('INSERT OR IGNORE INTO monitor_state(key,value) VALUES(?,?)').bind('detected:' + match.metadata.match_id, String(Date.now())).run();
    console.info('result_saved', { player: player.name || player.riotId, outcome: result.outcome, endedAt: new Date(result.endedAt).toISOString(),
      finishToDetectionMs: Math.max(0, Date.now() - result.endedAt) });
    return 'newResults';
  }
  if (kpActive || isDeathNotice(result.mode)) { const edited = await env.DB.prepare("UPDATE notifications SET message=?,outcome=?,mode=CASE WHEN ?=1 THEN ? ELSE mode END,sent=0 WHERE riot_id=? AND match_id=? AND (message!=? OR (?=1 AND mode IS NOT ?))")
    .bind(result.message, result.outcome, isDeathNotice(result.mode)?1:0, result.mode, player.riotId, match.metadata.match_id, result.message, isDeathNotice(result.mode)?1:0, result.mode).run();
    if (edited.meta.changes) saved.add(UNSENT); }
  return 'duplicates';
}


interface DeathDetails {
  remaining: number;
  matches: Map<string, Match | null>;
  reservations:OpenReservations;
}

async function deathDetail(env: Env, match: Match, players: Player[], accounts: Map<string, Account>, details: DeathDetails): Promise<Match | null> {
  if (!isDeathMode(match.metadata?.queue?.id) || !match.metadata.is_completed || ![...details.reservations.values()].some(modes=>modes.get(match.metadata.queue.id)?.some(s=>s.match_id===null||s.match_id===match.metadata.match_id))) return null;
  const matchId = match.metadata.match_id;
  if (details.matches.has(matchId)) return details.matches.get(matchId) ?? null;
  details.matches.set(matchId, null);
  const sessions = await env.DB.prepare(`SELECT riot_id FROM death_unrated_sessions s WHERE match_id=? AND cancelled_at IS NULL AND ${sessionModeSQL}=?`)
    .bind(matchId, match.metadata.queue.id).all<{ riot_id: string }>();
  let unresolved = false;
  for (const session of sessions.results) {
    const account = accounts.get(session.riot_id);
    if (!account || !players.some(player => player.riotId === session.riot_id) || lastDeathCheck(match, account.puuid).value !== null) continue;
    const saved = await env.DB.prepare('SELECT value FROM monitor_state WHERE key=?')
      .bind('death_last:' + matchId + ':' + account.puuid).first<{ value: string }>();
    if (saved?.value !== 'true' && saved?.value !== 'false') unresolved = true;
  }
  if (!unresolved || details.remaining <= 0 || await state(env, 'death_detail_after:' + matchId) > Date.now() || await state(env, 'api_after') > Date.now()) return null;
  const account = players.map(player => accounts.get(player.riotId)).find(account => account && match.players.some(player => player.puuid === account.puuid));
  if (!account) return null;
  details.remaining--;
  // First send the available result; a slow details endpoint must not hold the initial post.
  await flushNotifications(env, players);
  await setState(env, 'death_detail_after:' + matchId, Date.now() + 5 * 60_000);
  try {
    const detail = await api<Match>(env, '/valorant/v4/match/' + account.region + '/' + encodeURIComponent(matchId));
    if (!detail || detail.metadata?.match_id !== matchId || detail.metadata.queue?.id !== match.metadata.queue.id
      || detail.metadata.is_completed !== true || Date.parse(detail.metadata.started_at) !== Date.parse(match.metadata.started_at)
      || !Number.isFinite(detail.metadata.game_length_in_ms) || detail.metadata.game_length_in_ms <= 0
      || !Array.isArray(detail.teams) || detail.teams.length !== 2
      || detail.teams.filter(team => team.won === true).length > 1
      || !detail.teams.every(team => typeof team.won === 'boolean' && match.teams.some(other => other.team_id === team.team_id))
      || new Set(detail.teams.map(team => team.team_id)).size !== 2
      || !Array.isArray(detail.players) || detail.players.length !== match.players.length
      || new Set(detail.players.map(player => player.puuid)).size !== detail.players.length
      || !match.players.every(player => detail.players.some(other => other.puuid === player.puuid && other.team_id === player.team_id))) throw new Error('Invalid match detail');
    details.matches.set(matchId, detail);
    console.info('death_detail_received', { matchId });
    return detail;
  } catch (error) {
    console.warn('death_detail_failed', { matchId, reason: diagnosticReason(error) });
    return null;
  }
}

export async function flushNotifications(env: Env, players: Player[]): Promise<void> {
  await ensureNotificationReadIndexes(env.DB);
  // Some Death-mode notices remain unsent until explicitly claimed. The old
  // sent=0 probe stayed positive forever, forcing Discord cooldown/monitor_state
  // checks on every Cron even though there was nothing deliverable.
  // Preserve the single indexed probe on quiet minutes. Only if some
  // unsent row exists do the two claim-aware queries need to run.
  const hasPending = await env.DB.prepare('SELECT 1 AS n FROM notifications WHERE sent=0 LIMIT 1').first();
  if (!hasPending) return;
  const pending = await pendingNotificationMatches(env.DB,10);
  if (!pending.length) return;
  const discordAfter = await state(env, 'discord_after');
  if (discordAfter > Date.now()) { console.info('discord_wait', { retryAt: new Date(discordAfter).toISOString() }); return; }
  const url = new URL(env.DISCORD_WEBHOOK_URL);
  if (url.protocol !== 'https:' || url.hostname !== 'discord.com' || !url.pathname.startsWith('/api/webhooks/')) throw new Error('Invalid Discord Webhook URL');
  url.searchParams.set('wait', 'true');
  for (const pendingMatch of pending) {
    try {
      // Include sent participants when another player's result arrives on a later poll.
      const notices = await env.DB.prepare(`SELECT * FROM notifications WHERE match_id=?
        AND (mode IS NULL OR (mode!='unrated' AND substr(mode,1,6)!='death_') OR EXISTS(SELECT 1 FROM death_unrated_sessions s
          WHERE s.riot_id=notifications.riot_id AND s.match_id=notifications.match_id AND s.cancelled_at IS NULL)) ORDER BY riot_id`).bind(pendingMatch.match_id).all<Notice>();
      if (!notices.results.length) continue;
      const payload = await groupNotification(env.DB, notices.results, new Map(players.map(player => [player.riotId, player.name?.trim() || parseId(player.riotId)[0]])));
      const saved = await env.DB.prepare('SELECT value FROM monitor_state WHERE key=?')
        .bind('post:' + pendingMatch.match_id).first<{ value: string }>();
      // Discord snowflakes must stay strings: conversion to Number loses precision.
      // A Skirmish win that opened a 受取／続行 choice carries its buttons. Interactive buttons need a webhook owned by the
      // application: the one set up through /api/discord/app-webhook/start, posting as あかんbot. Without it the plain
      // webhook is tried; if Discord refuses the buttons, the post goes out without (it still names /kp balance) for a day.
      const skirmish = notices.results.some(notice => notice.mode?.startsWith('skirmish'));
      const owned = skirmish ? await appWebhook(env) : null;
      const via = saved ? (await env.DB.prepare('SELECT value FROM monitor_state WHERE key=?').bind('via:' + pendingMatch.match_id).first<{ value: string }>())?.value : undefined;
      const buttons = skirmish && (owned || await state(env, 'skirmish_buttons_off_until') <= Date.now())
        ? await skirmishResultButtons(env, pendingMatch.match_id, notices.results, new Map(players.map(player => [player.riotId, player.name?.trim() || parseId(player.riotId)[0]]))) : [];
      // A message is always edited through the webhook that posted it.
      let useOwned = Boolean(owned && (saved ? via === 'app' : buttons.length));
      const base = () => { const target = new URL(useOwned ? owned!.url : url); target.searchParams.set('wait', 'true'); return target; };
      const edit = () => { const target = base(); target.pathname = target.pathname.replace(/\/$/, '') + '/messages/' + encodeURIComponent(saved?.value ?? ''); target.searchParams.delete('wait'); return target; };
      const send = (target: URL, method: string, components?: unknown[]) => {
        const to = new URL(target);
        if (components) to.searchParams.set('with_components', 'true');
        const identity = useOwned && method === 'POST' ? { ...(owned!.username ? { username: owned!.username } : {}), ...(owned!.avatarUrl ? { avatar_url: owned!.avatarUrl } : {}) } : {};
        return fetch(to, {
          method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, ...identity, ...(components ? { components } : {}) }), signal: AbortSignal.timeout(10_000),
        });
      };
      const components = skirmish ? buttons : undefined;
      let response = await send(saved ? edit() : base(), saved ? 'PATCH' : 'POST', components);
      if (useOwned && !saved && (response.status === 401 || response.status === 404)) {
        // The owned webhook was deleted in Discord: back to the plain webhook, without buttons.
        console.warn('app_webhook_gone');
        await forgetAppWebhook(env);
        useOwned = false;
        response = await send(base(), 'POST', []);
      }
      if (buttons.length && !useOwned && response.status === 400) {
        console.warn('skirmish_buttons_refused');
        await setState(env, 'skirmish_buttons_off_until', Date.now() + 86400_000);
        response = await send(saved ? edit() : base(), saved ? 'PATCH' : 'POST', []);
      }
      // A deleted original message can be replaced when a late result needs to be added.
      if (saved && response.status === 404) {
        useOwned = Boolean(owned && buttons.length);
        response = await send(base(), 'POST', components && (useOwned || await state(env, 'skirmish_buttons_off_until') <= Date.now() ? components : []));
      }
      if (!response.ok) {
        console.warn('discord_post_failed', { status: response.status });
        await setState(env, 'discord_after', Date.now() + retryAfter(response));
        break;
      }
      const message = await response.json() as { id?: string };
      if (typeof message.id !== 'string' || !/^\d+$/.test(message.id)) throw new Error('Invalid Discord message ID');
      await setState(env, 'post:' + pendingMatch.match_id, message.id);
      if (skirmish) await setState(env, 'via:' + pendingMatch.match_id, useOwned ? 'app' : 'plain');
      // A match can contain Death-mode participants excluded from this post.
      // Never acknowledge their undelivered notices as sent.
      await markDeliveredNotices(env.DB,pendingMatch.match_id,notices.results);
      let timing = null;
      try {
        const detected = await env.DB.prepare('SELECT value FROM monitor_state WHERE key=?')
          .bind('detected:' + pendingMatch.match_id).first<{ value: string }>();
        const detectedAt = Number(detected?.value ?? 0), deliveredAt = Date.now();
        const endedAt = Math.max(...notices.results.map(notice => notice.ended_at));
        timing = detectedAt > 0 ? { endedAt, detectedAt, deliveredAt,
          finishToDetectionMs: Math.max(0, detectedAt - endedAt), detectionToDiscordMs: Math.max(0, deliveredAt - detectedAt) } : null;
        // Late edits must not replace the timing of the initial notification.
        if (timing && !saved) await setState(env, 'delivery:last', JSON.stringify(timing));
      } catch { console.warn('delivery_timing_failed'); }
      console.info('discord_delivered', { matchId: pendingMatch.match_id, players: notices.results.length, updated: Boolean(saved), timing });
    } catch (error) { console.warn('discord_post_failed', { reason: diagnosticReason(error) }); await setState(env, 'discord_after', Date.now() + 60_000); break; }
  }
}

export async function monitor(env: Env, players: Player[] = configuredPlayers): Promise<void> {
  validatePlayers(players);
  players=notificationRoster(players);
  runApiBudget.delete(env);
  console.info('monitor_start', { players: players.length, time: new Date().toISOString() });
  const lease = Date.now() + 5 * 60_000;
  const lock = await env.DB.prepare(`INSERT INTO monitor_state(key,value) VALUES('lock',?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(monitor_state.value AS INTEGER)<?`)
    .bind(String(lease), Date.now()).run();
  if (!lock.meta.changes) { console.info('monitor_skipped', { reason: 'previous_run_active' }); return; }
  try {
    await setState(env, 'monitor_started', Date.now());
    // Cleanup is maintenance only: avoid walking both growing tables each minute.
    // A changed monitored-player roster is always cleaned immediately.
    await cleanupMonitorData(env.DB, players.map(p => p.riotId));
    const accounts = new Map<string, Account>((await env.DB.prepare('SELECT riot_id,puuid,region,since FROM tracked_players')
      .all<Account & { riot_id: string }>()).results.map(account => [account.riot_id, account]));
    let kpRun:KpRun|null=null;
    try { const mapping = await initializeKp(env); if (mapping) { await syncKpAccounts(env,mapping); await drainKpInbox(env); await flushKpDirectives(env,mapping);kpRun=await prepareKpRun(env,mapping);await ensurePvpDuels(env); } }
    catch { console.warn('kp_setup_pending'); }
    // Bound extra API traffic: one reserved match per run, one attempt per match per five minutes.
    // A player may have an old claimed match in one queue and a waiting reservation in another.
    // Keep every non-cancelled queue; one Map value used to silently overwrite the others.
    const reservations=await openReservations(env.DB);
    // Which (player, match) results are already stored. Filled per player from the five matches the API returned
    // (index on match_id), instead of reading the latest 200 results on every run (~250k rows a day).
    const saved=new Set<string>();
    // Never read a growing rank-history table eagerly. Competitive matches
    // load only their own rank2:<match>:<puuid> via indexed key lookup.
    const ranks=new Map<string,string>();
    const vpMarker=await env.DB.prepare("SELECT 1 FROM monitor_state WHERE key='vp_open' LIMIT 1").first();
    const vpTargets=new Set(vpMarker ? (await env.DB.prepare("SELECT riot,mode FROM vp_events WHERE status='open'").all<{riot:string;mode:string}>()).results
      .map(e=>JSON.stringify([e.riot,e.mode])) : []);
    const deathDetails: DeathDetails = { remaining: 1, matches: new Map(),reservations };
    const pvpSeen=new Set<string>();
    let coachEvidenceBudget=2;
    let pvpExtraDetail=1;
    // Deliver a previously queued result before spending time polling the API again.
    if (players.length) await flushNotifications(env, players);
    const offset = await state(env, 'cursor') % Math.max(1, players.length);
    // Rotate the first player so a shared API limit cannot starve later players.
    for (let n = 0; n < players.length; n++) {
      const index = (offset + n) % players.length;
      const player = players[index];
      const apiAfter = await state(env, 'api_after');
      if (apiAfter > Date.now()) { console.info('henrik_wait', { retryAt: new Date(apiAfter).toISOString() }); break; }
      await setState(env, 'cursor', (index + 1) % players.length);
      let stage = 'account';
      try {
        let account = accounts.get(player.riotId);
        const newlyTracked=!account;
        if (!account) {
          const [name, tag] = parseId(currentRiotId(player.riotId));
          const found = await api<Account>(env, `/valorant/v2/account/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`);
          if (!found.puuid || !['ap', 'na', 'eu', 'kr', 'br', 'latam'].includes(found.region)) throw new Error('Invalid account');
          if(currentRiotId(player.riotId)!==player.riotId){
            const prior=await env.DB.prepare('SELECT puuid FROM coach_member_sources WHERE riot_id=?').bind(subKey).first<{puuid:string|null}>();
            if((prior?.puuid && prior.puuid!==found.puuid)||[...accounts.values()].some(a=>a.puuid===found.puuid))
              throw Error('Conflicting sub-account PUUID');
          }
          account = { puuid: found.puuid, region: found.region, since: Date.now() };
          await env.DB.prepare('INSERT INTO tracked_players(riot_id,puuid,region,since) VALUES(?,?,?,?)')
            .bind(player.riotId, account.puuid, account.region, account.since).run();
          console.info('player_registered', { player: player.name || player.riotId, since: new Date(account.since).toISOString() });
        }
        accounts.set(player.riotId, account);
        try { if(newlyTracked&&kpRun){await syncKpAccounts(env,kpRun.mapping);kpRun=await prepareKpRun(env,kpRun.mapping);} }
        catch { console.warn('kp_link_pending'); }
        stage = 'match_history';
        const matches = await api<Match[]>(env, `/valorant/v4/by-puuid/matches/${account.region}/pc/${encodeURIComponent(account.puuid)}?size=5`);
        if (!Array.isArray(matches)) throw new Error('Invalid matches');
        // Each cron observes fresh ledger/notice state. Batch only the match IDs
        // returned by this poll; never reuse a snapshot across cron invocations.
        if(kpRun){
          const ids=new Set<string>();
          for(const match of matches){
            if(!match?.metadata?.match_id||Date.parse(match.metadata.started_at)<kpRun.startsAt)continue;
            for(const linked of kpRun.mapping.accounts){
              const linkedAccount=accounts.get(linked.riotId);
              if(linkedAccount&&match.players?.some(member=>member.puuid===linkedAccount.puuid))
                ids.add(kpEventId(kpRun.mapping.guildId,match.metadata.match_id,linkedAccount.puuid));
            }
          }
          try{await preloadKpRunMatches(env,kpRun,[...ids]);}
          catch{console.warn('kp_batch_read_pending');}
        }
        const counts = { fetched: matches.length, newResults: 0, duplicates: 0, beforeMonitoring: 0, excluded: 0 };
        const noticeCandidates=matches.flatMap(m=>{
          const matchId=m?.metadata?.match_id;
          if(typeof matchId!=='string')return [];
          // saveMatch also processes registered peers; detail validation requires
          // the same participants. Keep every relevant positive receipt.
          if(!Array.isArray(m.players))return [{matchId,riotIds:[]}];
          const riotIds=players.filter(p=>p.riotId===player.riotId||
            m.players.some(member=>member.puuid===accounts.get(p.riotId)?.puuid)).map(p=>p.riotId);
          return [{matchId,riotIds}];
        });
        await prefetchMissingMatchNotices(env.DB,noticeCandidates,saved);
        stage = 'save_result';
        for (const match of [...matches].sort((a, b) => Date.parse(a.metadata.started_at) - Date.parse(b.metadata.started_at))) {
          if(coachEvidenceBudget>0){
            coachEvidenceBudget--;
            try{if(await enrichExistingCoachEvidence(env.DB,match)==='skipped')coachEvidenceBudget++;
              else if(env.COACH_POSITION_CAPTURE_ENABLED==='true')await captureCompetitivePositions(env.DB,match,'history');}
            catch{console.warn('coach_evidence_enrichment_pending');}
          }
          if(kpRun&&match.metadata?.match_id&&!pvpSeen.has(match.metadata.match_id)){
            pvpSeen.add(match.metadata.match_id);
            try {
              const names=new Map(players.map(p=>[p.riotId,p.name?.trim()||parseId(p.riotId)[0]]));
              const attempt=await settlePvpDuels(env,kpRun.mapping,match,accounts,names);
              // At most one extra detailed request per minute, with a per-match cooldown.
              if(attempt.missingDetails&&pvpExtraDetail>0
                && await state(env,'api_after')<=Date.now()
                && await state(env,'pvp_detail_after:'+match.metadata.match_id)<=Date.now()){
                pvpExtraDetail--;
                await setState(env,'pvp_detail_after:'+match.metadata.match_id,Date.now()+5*60_000);
                const entry=kpRun.mapping.accounts.find(link=>accounts.get(link.riotId)?.puuid
                  && match.players.some(p=>p.puuid===accounts.get(link.riotId)!.puuid));
                const account=entry?accounts.get(entry.riotId):undefined;
                if(account){
                  try{
                    const detail=await api<Match>(env,'/valorant/v4/match/'+account.region+'/'+encodeURIComponent(match.metadata.match_id));
                    if(detail.metadata?.match_id===match.metadata.match_id
                      && detail.metadata.queue?.id===match.metadata.queue?.id
                      && detail.metadata.started_at===match.metadata.started_at
                      && detail.metadata.is_completed===true
                      && Array.isArray(detail.players)&&detail.players.length===match.players.length
                      && match.players.every(p=>detail.players.some(q=>p.puuid===q.puuid&&p.team_id===q.team_id)))
                      await settlePvpDuels(env,kpRun.mapping,detail,accounts,names);
                  }catch{console.warn('pvp_detail_pending');}
                }
              }
            }catch{console.warn('pvp_settlement_pending');}
          }
          counts[await saveMatch(env, match, player, account,kpRun,reservations,saved,ranks,vpTargets)]++;
          // A full match already contains other registered players; do not wait for their history to catch up.
          for (const other of players) {
            if (other.riotId === player.riotId) continue;
            const otherAccount = accounts.get(other.riotId);
            if (otherAccount && match.players?.some(member => member.puuid === otherAccount.puuid)) await saveMatch(env, match, other, otherAccount,kpRun,reservations,saved,ranks,vpTargets);
          }
          const detail = await deathDetail(env, match, players, accounts, deathDetails);
          if (detail) for (const target of players) {
            const targetAccount = accounts.get(target.riotId);
            if (targetAccount && detail.players.some(member => member.puuid === targetAccount.puuid)) await saveMatch(env, detail, target, targetAccount,kpRun,reservations,saved,ranks,vpTargets);
          }
        }
        await setState(env, 'checked:' + player.riotId, Date.now());
        console.info('player_checked', { player: player.name || player.riotId, ...counts });
      } catch (error) { console.warn('player_poll_failed', { player: player.name || player.riotId, stage, reason: diagnosticReason(error) }); }
      // The run already looked for older unsent results before the first player and looks again after the last one.
      if (saved.delete(UNSENT)) await flushNotifications(env, players);
    }
    if (vpTargets.size && Math.floor(Date.now()/60000)%5===0) try {
      const recovered=await recoverPendingPredictions(env,(region,id)=>
        api<Match>(env,'/valorant/v4/match/'+encodeURIComponent(region)+'/'+encodeURIComponent(id)));
      if(recovered)console.info('prediction_recovered_from_result',{count:recovered});
    } catch(error) {console.warn('prediction_recovery_pending',{reason:diagnosticReason(error)});}
    if (!players.length) return;
    await flushNotifications(env, players);
    try {const mapping=await initializeKp(env);if(mapping){if(kpRun?.directiveRefundDue)await refundDueDirectives(env,mapping);await flushKpDirectives(env,mapping);}}catch{console.warn('kp_directive_delivery_pending');}

  } finally {
    runApiBudget.delete(env);
    await env.DB.prepare("DELETE FROM monitor_state WHERE key='lock' AND value=?").bind(String(lease)).run();
    await setState(env, 'monitor_finished', Date.now());
    console.info('monitor_finish');
  }
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    if(new URL(request.url).pathname.startsWith('/api/racing/'))return raceVideoApi(request,env).catch(()=>new Response('Unavailable',{status:503}));
    if(request.method==='GET'&&new URL(request.url).pathname==='/api/mahjong/status')return mahjongStatus(env).then(status=>Response.json(status,{headers:{'Cache-Control':'no-store'}})).catch(()=>Response.json({enabled:false,error:'configuration_unavailable'},{status:503}));
    if(request.method==='GET'&&new URL(request.url).pathname==='/api/discord/vdk-rescue-press/status')
      return vdkRescueStatus(env).then(info=>Response.json(info,{headers:{'Cache-Control':'no-store'}})).catch(()=>Response.json({posted:false,error:'status_unavailable'},{status:503}));
    if(request.method==='GET'&&new URL(request.url).pathname==='/api/discord/escalation-press/status')
      return escalationPressStatus(env).then(info=>Response.json(info,{headers:{'Cache-Control':'no-store'}})).catch(()=>Response.json({posted:false,error:'status_unavailable'},{status:503}));
    if(request.method==='GET'&&new URL(request.url).pathname==='/api/discord/rank/status')
      return rankRegistrationStatus(env.DB).then(info=>Response.json({...info,ratingSystem:ESCALATION_RR_VERSION,rankShieldSystem:ESCALATION_SHIELD_VERSION},{headers:{'Cache-Control':'no-store'}}))
        .catch(()=>Response.json({registered:false,error:'status_unavailable'},{status:503}));
    if(new URL(request.url).pathname==='/api/discord/music/state')return musicStateApi(request,env);
    if(request.method==='GET'&&new URL(request.url).pathname==='/api/discord/music/status')
      return musicCommandStatus(env.DB).then(registration=>Response.json({
        version:MUSIC_COMMAND_VERSION,tracks:MUSIC_TRACKS.length,
        registered:registration.registered,
        bridgeConfigured:Boolean(env.MUSIC_VOICE_URL&&env.MUSIC_BRIDGE_TOKEN),
        recoveryConfigured:Boolean(env.MUSIC_SESSION),status:'voice_service_separate'},
        {headers:{'Cache-Control':'no-store'}}))
        .catch(()=>Response.json({registered:false,error:'status_unavailable'},{status:503}));
    if(request.method==='GET'&&new URL(request.url).pathname==='/api/discord/games/status')
      return gameCommandStatus(env.DB).then(info=>Response.json(info,{headers:{'Cache-Control':'no-store'}}))
        .catch(()=>Response.json({registered:false,error:'status_unavailable'},{status:503}));
    if(request.method==='GET'&&new URL(request.url).pathname==='/api/discord/predict/status')
      return predictionRegistrationStatus(env.DB).then(s=>Response.json(s,{headers:{'Cache-Control':'no-store'}}))
        .catch(()=>Response.json({command:'predict',registered:false,error:'status_unavailable'},{status:503}));
    if(request.method==='GET'&&new URL(request.url).pathname==='/api/discord/activity-entry/status')return silentEntryStatus(env).then(info=>Response.json(info,{headers:{'Cache-Control':'no-store'}})).catch(()=>Response.json({handlerConfirmed:false},{status:503}));
    if(new URL(request.url).pathname.startsWith('/api/discord/app-webhook/'))return appWebhookApi(request,env).catch(()=>new Response('Unavailable',{status:503}));
    if(new URL(request.url).pathname.startsWith('/api/mahjong/paipu/'))return paipuApi(request,env).catch(()=>new Response('Unavailable',{status:503}));
    return new URL(request.url).pathname.startsWith('/api/kp/') ? kpApi(request, env, undefined, job=>ctx.waitUntil(job)) : discordInteractions(request, env, ctx);
  },
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    if(escaPressActive(Date.now()))ctx.waitUntil(approvedEscalationPress(env).catch(()=>console.warn('approved_escalation_press_unknown')));
    if(env.KESO_COACH_WEBHOOK_URL)ctx.waitUntil(vdkRescuePress(env).catch(()=>console.warn('vdk_rescue_press_unknown')));
    ctx.waitUntil(keepMiaiAwake(env,_event.scheduledTime??Date.now()));
    // Separate, idempotent identity provisioning from trusted KP links. Never
    // changes rewards or fails the monitor, and page reads remain read-only.
    if(Math.floor((_event.scheduledTime??Date.now())/60000)%5===0)
      ctx.waitUntil(track(env,'coach_identity',async()=>{
        const mapping=await initializeKp(env);if(!mapping)return;
        console.info('coach_identity_sync',await syncCoachProfiles(env.DB,mapping));
        console.info('coach_roster_consent_defaults',await provisionConfirmedCoachRosterConsents(env.DB,mapping));
      }));
    // The archival backfill is DB-opt-in and strictly isolated from notices and KP.
    // At most one extra Henrik detail call per five minutes; stop automatically when complete.
    if(Math.floor((_event.scheduledTime??Date.now())/60000)%5===2)
      ctx.waitUntil(track(env,'roster_backfill',async()=>{
        const outcome=await backfillRecordedVdkMatches(env.DB,
          (region,id)=>api<Match>(env,'/valorant/v4/match/'+encodeURIComponent(region)+'/'+encodeURIComponent(id)));
        if(outcome.status!=='disabled')console.info('roster_backfill_result',{status:outcome.status});
      }));
    // Bounded multi-member archive, separately opted in by the authenticated owner.
    // Henrik lifetime has incomplete historical coverage: report actual status, never "all games".
    if(Math.floor((_event.scheduledTime??Date.now())/60000)%5===1)
      ctx.waitUntil(track(env,'coach_member_discovery',async()=>{
        const step=await discoverCoachMemberPage(env.DB,async riotId=>{
          const account=await env.DB.prepare('SELECT puuid,region FROM tracked_players WHERE riot_id=?')
           .bind(riotId).first<{puuid:string;region:string}>();
          if(account?.puuid&&account?.region)return account;
          riotId=currentRiotId(riotId);
          const at=riotId.lastIndexOf('#');
          if(at<=0)throw Error('Invalid Riot ID');
          return api<{puuid:string;region:string}>(env,
           '/valorant/v2/account/'+encodeURIComponent(riotId.slice(0,at))+'/'+encodeURIComponent(riotId.slice(at+1)));
        },(region,puuid,page,size)=>api<unknown>(env,
         '/valorant/v1/by-puuid/lifetime/matches/'+encodeURIComponent(region)+'/'+encodeURIComponent(puuid)+
         '?mode=competitive&size='+size+'&page='+page));
        if(step!=='disabled'&&step!=='idle')console.info('coach_member_discovery',{status:step});
      }));
    if(Math.floor((_event.scheduledTime??Date.now())/60000)%5===3)
      ctx.waitUntil(track(env,'coach_member_archive',async()=>{
        const step=await runCoachPositionArchiveSlot(env.DB,
         (region,id)=>api<Match>(env,'/valorant/v4/match/'+encodeURIComponent(region)+'/'+encodeURIComponent(id)),
         {capturePositions:env.COACH_POSITION_CAPTURE_ENABLED==='true'});
        if(step.archive!=='disabled'&&step.archive!=='idle')console.info('coach_member_archive',{status:step.archive});
        if(step.positions&&step.positions!=='disabled'&&step.positions!=='idle')console.info('coach_position_backfill',{status:step.positions});
      }));
    // Dedicated opt-in historical round replay: at most one match detail call per five minutes.
    // Uses a different minute than the roster backfill and cannot modify notices or KP.
    if(Math.floor((_event.scheduledTime??Date.now())/60000)%5===4)
      ctx.waitUntil(track(env,'coach_round_backfill',async()=>{
        const outcome=await backfillVdkRoundEvents(env.DB,
          (region,id)=>api<Match>(env,'/valorant/v4/match/'+encodeURIComponent(region)+'/'+encodeURIComponent(id)));
        if(outcome.status!=='disabled')console.info('coach_round_backfill_result',{status:outcome.status});
        // The v4 source lacked kills for one already-opted-in archived match.
        // Run at most one v2 lookup from the same Cron slot after v4 is sealed.
        const legacy=await recoverVdkV2Kills(env.DB,
          (id)=>api<LegacyV2>(env,'/valorant/v2/match/'+encodeURIComponent(id)));
        if(legacy!=='disabled')console.info('coach_v2_recovery_result',{status:legacy});
      }));
    // Read-only ping on the existing Cron, no D1 and no new scheduled trigger.
    if(Math.floor((_event.scheduledTime??Date.now())/60_000)%5===0)
      ctx.waitUntil(musicKeepalive(env,musicDiscord.workerUrl)
        .then(ready=>{if(!ready&&env.MUSIC_VOICE_URL)console.warn('music_voice_keepalive_unready');})
        .catch(()=>console.warn('music_voice_keepalive_failed')));
    // Existing minute cron: a single small cleanup window each JST day; no additional schedule.
    if(shouldRunRetention(_event.scheduledTime??Date.now())){
      ctx.waitUntil(cleanupExpiredCredentials(env,Date.now()).catch(()=>console.warn('credential_retention_pending')));
      ctx.waitUntil((async()=>{const mapping=await initializeKp(env);if(mapping)await cleanupBoardDuels(env,mapping.guildId);})()
       .catch(()=>console.warn('board_duel_retention_pending')));
    }
    // Phase 12: use the existing cron once daily for an owner-safe, read-only
    // retention count. Never delete duel records or trigger KP rewards.
    if(shouldRunDuelDailyAudit(_event.scheduledTime??Date.now()))
      ctx.waitUntil((async()=>{
        const mapping=await initializeKp(env);if(!mapping)return;
        const audit=await duelOperationsAudit({DB:env.DB},mapping.guildId);
        console.info('duel_daily_readonly_audit',{
          staleFinishedPve:audit.counts.staleFinishedPve,
          staleFinishedPvp:audit.counts.staleFinishedPvp,
          activePve:audit.counts.activePve,
          activePvp:audit.counts.activePvp,
          reviewRecommended:audit.reviewRecommended,
          deletionAuthorized:false
        });
      })().catch(()=>console.warn('duel_daily_readonly_audit_pending')));
    // One immutable weekly snapshot on the existing cron. No payouts or KP writes.
    // A bounded result is required; partial rankings are never persisted.
    if(shouldArchiveDuelSeason(_event.scheduledTime??Date.now()))
      ctx.waitUntil((async()=>{
        const mapping=await initializeKp(env);if(!mapping)return;
        const result=await archivePreviousDuelSeason(env,mapping.guildId,_event.scheduledTime);
        console.info('duel_weekly_season_archive',{
          seasonId:result.seasonId,status:result.status,
          ...(result.status==='archived'?{sampledMatches:result.sampledMatches}:{})
        });
      })().catch(()=>console.warn('duel_weekly_season_archive_pending')));
    // Register only /predict through scoped client credentials. No new Bot Token secret is needed.
    if(commandSlotDue('prediction',_event.scheduledTime??Date.now()))
      ctx.waitUntil(track(env,'prediction_command',()=>ensurePredictionCommand(env).then(ok=>{
        if(!ok)throw Error('Prediction command credentials unavailable');
      })));
    // Sync the owned /music guild command when its nine-song catalog changes.
    // An indexed D1 version check runs every ten minutes; Discord is updated once per version.
    if(commandSlotDue('music',_event.scheduledTime??Date.now()))
      ctx.waitUntil(track(env,'music_commands',()=>ensureMusicCommand(env).then(ok=>{
        if(!ok)throw Error('Music command credentials unavailable');
      })));
    // Upsert only the three new game commands using the existing scoped OAuth setup.
    if(commandSlotDue('games',_event.scheduledTime??Date.now()))
      ctx.waitUntil(track(env,'game_commands',()=>ensureGameCommands(env).then(ok=>{
        if(!ok)throw Error('Game center credentials unavailable');
      })));
    // Refresh only the owned /kp command; existing /death, /valo and Activity commands stay intact.
    if(commandSlotDue('rank',_event.scheduledTime??Date.now()))
      ctx.waitUntil(track(env,'rank_command',()=>ensureRankCommand(env).then(ok=>{if(!ok)throw Error('Rank command credentials unavailable');})));
    // Repair result notices missed after wallet settlement (bounded, indexed, every five minutes).
    if(Math.floor((_event.scheduledTime??Date.now())/60000)%5===0)
      ctx.waitUntil(track(env,'prediction_posts',()=>reconcilePredictionPosts(env)));
    // Expire unanswered prediction cards and refund reserved KP without another match API poll.
    if(Math.floor((_event.scheduledTime??Date.now())/60000)%5===0)
      ctx.waitUntil(track(env,'prediction_expiry',async()=>{
        if(!await env.DB.prepare("SELECT 1 FROM monitor_state WHERE key='vp_open' LIMIT 1").first())return;
        await expirePredictions(env);
        if(env.VOICE_GATEWAY&&await predictionCardsDue(env.DB)){
          const stub=env.VOICE_GATEWAY.get(env.VOICE_GATEWAY.idFromName('guild:'+musicDiscord.guildId));
          const updated=await stub.fetch('https://voice/predict/sync',{method:'POST'});
          if(!updated.ok)throw Error('Prediction card sync pending');
        }
      }));
    if(Math.floor((_event.scheduledTime??Date.now())/60000)%30===0)
      ctx.waitUntil(track(env,'game_recruit_cleanup',()=>pruneGameRecruits(env.DB)));
    // Every five minutes, finish abandoned KP board matches; indexed and skipped until first use.
    if(Math.floor((_event.scheduledTime??Date.now())/60000)%5===0)
      ctx.waitUntil(track(env,'board_duel_timeout',async()=>{const mapping=await initializeKp(env);if(mapping)await settleExpiredBoardDuels(env,mapping.guildId);}));
    ctx.waitUntil(track(env,'mahjong_watch',()=>monitorMahjong(env)));
    // Independent of provider polling/backoff; disabled unless explicitly opted in.
    if(env.KESO_COACH_WEBHOOK_URL)ctx.waitUntil(sendLinkedReports(env,musicDiscord.guildId).catch(()=>console.warn('mahjong_daily_saved_unavailable')));
    ctx.waitUntil(track(env,'unite_watch',()=>monitorUnite(env)));
    ctx.waitUntil(track(env,'voice',()=>ensureVoice(env)));
    ctx.waitUntil(track(env,'steam',async()=>{const mapping=await initializeKp(env);if(mapping)await monitorSteam(env,mapping.guildId);}));
    ctx.waitUntil(track(env,'steam_posts',async()=>{const mapping=await initializeKp(env);if(!mapping)return;await queueSteamPosts(env,mapping.guildId);await flushMahjongPosts(env);}));
    // Replay recent stored competitive results with no personal feedback receipt.
    // The original sender still checks identity, consent, preferences, swing
    // evidence and an atomic receipt claim. Never reset claimed/unknown receipts.
    if(Math.floor((_event.scheduledTime??Date.now())/60000)%5===2)
      ctx.waitUntil(track(env,'coach_personal_feedback_replay',async()=>{
        const mapping=await initializeKp(env);
        if(!mapping)return;
        const result=await replaySavedCoachFeedback(env,mapping);
        if(result.attempted)console.info('coach_personal_feedback_replay',{
          attempted:result.attempted,posted:result.posted,statuses:result.statuses
        });
      }));
    ctx.waitUntil(track(env,'valorant',()=>monitor(env)));
    ctx.waitUntil(track(env,'spike_compensation',async()=>{
      const mapping=await initializeKp(env);if(!mapping)return;
      await runSpikeCompensation(env,mapping,async(region,id)=>{
        if(await state(env,'api_after')>Date.now())throw Error('Henrik rate-limit wait');
        try{return await api<Match>(env,'/valorant/v4/match/'+encodeURIComponent(region)+'/'+encodeURIComponent(id));}
        catch(error){if(error instanceof Error&&/HTTP 404|API 404/.test(error.message))return null;throw error;}
      });
    }));
    ctx.waitUntil((async()=>{
      const mapping=await initializeKp(env);if(!mapping)return;
      // Independent one-shot OAuth credential migration; never delays race or wallet jobs.
      ctx.waitUntil(migrateSilentEntryPoint(env).catch(()=>console.warn('discord_entrypoint_pending')));
      await track(env,'stock_market',async()=>{await runGuerrillaMarket(env,mapping.guildId);const market=await prepareStocks(env,mapping.guildId);await queueStockPosts(env,market);});
      // Owned horses run even when nobody opens the Activity.
      await track(env,'horse_race',async()=>{const now=Date.now(),open=openRaceStart(now);
       // A horse can run without anyone opening the Activity. Lock its random
       // seed when its field opens, never only when a viewer/bettor is present.
       const created=await ensureRaceField(env,mapping,open,now);
       if(created)await raceSeed(env,mapping.guildId,open);
       if(shouldSettleHorsePrizes(now))await settleHorsePrizes(env,mapping,now);
      });
      // A very rare free horse for someone, drawn once per race slot and announced in the earnings channel.
      await track(env,'horse_gift',async()=>{const gift=await maybeGiftHorse(env,mapping,openRaceStart(Date.now()));if(gift&&env.KP_EARNINGS_WEBHOOK_URL){await ensurePosts(env);await enqueue(env,'horse-gift:'+gift.horse.id,gift.text,Date.now());}});
      await track(env,'race_settlement',async()=>{await settleKpRaces(env,mapping);});
      // Before the 借KP repayment, so a payout to an owner who owes is repaid in the same run.
      await track(env,'crowdfund',async()=>{await runFunds(env,mapping.guildId);await openWeekendFund(env,mapping.guildId);});
      await track(env,'crowdfund_goods',async()=>{await runFundGoods(env,mapping.guildId);});
      // 借KP: repay from what came in, then the day's interest. Reaching the cap and paying it all back go to 稼ぎch.
      await track(env,'debt_settlement',async()=>{await ensureIchigeki(env).catch(()=>console.warn('ichigeki_setup_pending'));await settleDebts(env,mapping.guildId);if(env.KP_EARNINGS_WEBHOOK_URL){await ensurePosts(env);await queueDebtPosts(env,mapping.guildId);}});
      await track(env,'ichigeki_sale',async()=>{await queueIchigekiSale(env);});
      // Results are queued after settlement in the same run, then sent.
      let crowns:Awaited<ReturnType<typeof scheduleCrowns>>=[];
      await track(env,'crown_schedule',async()=>{crowns=await scheduleCrowns(env,mapping);});
      // M.LEAGUE ended: only predictions bought before still get their result, settlement and post.
      // The main cron still runs every minute, but M.LEAGUE only needs DB
      // reads around its 19:00 JST matches. A single 18:00 check also catches
      // stale results and seeds next-day cards following an off-day.
      // Cloudflare may execute a cron a little late; use its intended minute for the 18:00 catch-up.
      if(shouldRunMlCron(_event.scheduledTime??Date.now()))
        await track(env,'mleague',async()=>{await finishMl(env,mapping);});
      await track(env,'earnings_post',async()=>{await queueRacePosts(env,mapping,Date.now(),crowns);await queueVdkPearlRoast(env,mapping).catch(()=>console.warn('vdk_pearl_roast_pending'));await queueVdkLossPress(env).catch(()=>console.warn('vdk_loss_press_pending'));await queueCommunityNews(env).catch(()=>console.warn('community_news_pending'));await queueRelicPress(env).catch(()=>console.warn('relic_press_pending'));await flushRacePosts(env);});
      await track(env,'race_broadcast',async()=>{await prepareRaceBroadcast(env,mapping);});
    })().catch(()=>console.warn('race_settlement_pending')));
  },
};
