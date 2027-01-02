import {casinoReview} from './casino-review.ts';
import {V8,bands} from './unrated-v8.ts';
import {directiveTransferResult} from './kp-directive-lifecycle.ts';
import {practiceMatches,savePracticeMatch,practiceReview,ownPracticeRow} from './coach-practice-review.ts';
import {readPrivateRecords,savePrivateRecord,readPrivateBody,privatePracticeState,PrivateRecordError} from './coach-private-records.ts';
import {readPveBuild,savePveBuild} from './duel-pve-build.ts';
import {duelRewardProfile} from './duel-rewards.ts';
import {duelHistoryRead} from './duel-history.ts';
import {duelOperationsAudit} from './duel-operations-audit.ts';
import {duelSeasonRead,duelSeasonEvent} from './duel-season.ts';
import {listDuelSeasonArchive} from './duel-season-archive.ts';
import {duelPreservationExport} from './duel-preservation-export.ts';
import {coachSharingSettings,saveCoachSharing,coachDirectory,coachSharedSummaries,SharingError} from './coach-sharing.ts';
import {readCoachTeamConsent,saveCoachTeamConsent,coachTeamRoster,CoachTeamError} from './coach-team-consent.ts';
import {readTeamPdca,writeTeamChallenge,writeTeamSelfStatus} from './coach-team-pdca.ts';
import {readCoachTeamNotice,saveCoachTeamNotice} from './coach-team-notifications.ts';
import {coachAuthorizedPartyMetrics} from './coach-team-metrics.ts';
import {readCoachGoals,parseCoachGoal,saveCoachGoal,GoalError} from './coach-goals.ts';
import {resolveCoachIdentity,publicCoachIdentity} from './coach-identity.ts';
import {projectCoachSelfReport} from './coach-self-report.ts';
import {escalationRatingView} from './escalation-rating.ts';
import {festivalTerms,publicFestivalResponse} from './race-festival.ts';
import {personalVerifiedRelicStats} from './relic-economy.ts';
import {hoyoApi} from './hoyo.ts';
import {boardDuelApi,boardDuelParticipantPreview} from './board-duels.ts';
import {readSpectatorMatch,listSpectatorMatches,isEligibleMainSpectator,SpectatorAccessError} from './duel-spectator-live.ts';
import {serverPveApi} from './duel-pve-sessions.ts';
import {steamApi,steamCallback} from './steam-auth.ts';
import {guildVerifiedRelicStats} from './relic-guild-stats.ts';
import {privateCasinoAllowed,privateCasinoRound} from './private-casino.ts';
import {memberNames} from './member-names.ts';
import {kpTargetMembers} from './kp-target-members.ts';
import {kpTrend} from './kp-trend.ts';
import {d1OptionalMode} from './d1-optional-mode.ts';
import {communityFeed,feedRevision,publicTrade} from './community-feed.ts';
import skirmishQueues from '../skirmish-queues.json' with {type:'json'};
import {SKIRMISH_POLICY} from './skirmish.ts';
import modeRewards from '../mode-rewards.json' with {type:'json'};
import {SPIKE_POLICY,SPIKE_ROSTER} from './spikerush-growth.ts';
import {STOCK_INTERVAL,prepareStocks,stockView,stockBenefits,stockDiscount,applyStockOrder,ensureStocks} from './stock-market.ts';
import {applyStockShock} from './stock-admin.ts';
import {guerrillaSettings,setGuerrillaEnabled} from './stock-guerrilla.ts';
import {kpCommands,KP_COMMAND_VERSION} from './kp-command.ts';
import {voiceControl,voiceStatus} from './voice-api.ts';
import {voiceRewardHistory,voicePolicy} from './voice-rewards.ts';
import {receiveLoopKp} from './loop-kp.ts';
import {summonRelics,grantSteamRelic,grantUniteRelic,equipRelic,autoEquipRelics,saveRelicPreset,loadRelicPreset,removeRelicPreset,renameRelicPreset,listRelicPresets,diagnoseRelicBuild,nativeRelicBonus,nativeRelicLoss,snapshotLoadout,rememberLoadout,evaluateRelicBonus,rarityRatesForLevel,summonLevel,SUMMON_MILESTONES,UNITE,UNITE_REQUIREMENTS,UNITE_STREAK_IDS,STEAM_RELIC_TIERS,steamRelicPool,STEAM_RELIC_POOL_GRADES,type UniteRelicId} from './relics.ts';
import {ALL_NORMAL_RELICS,RELIC_MODE_NAMES} from './relic-catalog.ts';
import {verifiedCasinoProfit,verifiedCasinoStake,verifiedStockProfit,verifiedCasinoNet,verifiedCasinoLossStake,verifiedStockLoss} from './relic-profit.ts';
import {ensureRelicMarket,activeRelicListings,listingById,prepareRelicListing,receiveRelicListing,cancelRelicListing,MARKET_MAX_ACTIVE_PER_PLAYER} from './relic-market.ts';
import {recycleNormalRelic,exchangeNormalRelic,exchangeMyHorseVoucher,SHARD_YIELDS,SHARD_PRICES,MY_HORSE_VOUCHER_PRICE} from './relic-exchange.ts';
import {NORMAL_CONSUMABLES,useNormalConsumable} from './relic-consumables.ts';
import {STEAM_RELIC_PROOF_SQL,STEAM_RELIC_LIST_SQL,steamRelicListParams,STEAM_RELIC_COMMIT_GUARD,steamRelicDay,requireSteamRelicEligibility,type SteamRelicEvidence} from './steam-relic-eligibility.ts';
import {relicCollection,type RelicCollection,type RelicItem} from './relics.ts';
import {ensureQuizKp,receiveQuizKp,isKpParticipant,quizKpRates,quizKpLimits} from './quiz-kp.ts';
import {arenaApi,arenaOffer,arenaTicket} from './arena-kp.ts';
import {activityAuthAvailable,createActivityChallenge,authenticateActivity}from './discord-activity-auth.ts';
import { initializeKp, exchangeKpCode, kpSession, revokeKpSession, kpHash } from './kp.ts';
import type { KpEnv, KpMapping } from './kp.ts';
import configuredPlayers from '../players.json' with { type: 'json' };
import discord from '../discord-config.json' with { type: 'json' };
import policy from '../kp-policy.json' with { type: 'json' };
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import { spin, spinNumbers, cryptoRouletteNumber, MARKET } from '../../../js/engine.js';
// @ts-expect-error The shared pure browser engine has no TypeScript declarations.
import { hydrateRacing, placeRaceBet, useExchange, exchangeDay, raceCard, raceOdds, raceResult } from '../../../js/racing.js';
// @ts-expect-error Shared browser engine.
import { hydrateCasino, playChinchiro, bjStart, bjHit, bjStand, bjDouble, cryptoDie, cryptoCard, cryptoInt } from '../../../js/casino.js';
// @ts-expect-error Shared pure browser module.
import { hydrateMoreCasino, minesStart, minesPick, minesCashout, playSlot, vpDeal, vpDraw, playBaccarat, VP_NAMES } from '../../../js/casino-more.js';
import {jackpotOf} from './casino-jackpot.ts';
import {ordinaryLiveSlotRng} from './slot-ordinary-odds.ts';
import { enqueue, ensurePosts } from './racing-posts.ts';
import {transcendentGodPullPost} from './relic-god-pull.ts';
// @ts-expect-error Shared browser engine.
import { hydrateMleague } from '../../../js/mleague.js';
import { kpRewardHistory } from './kp-reward-history.ts';
import { healthReport } from './health.ts';
import {invalidateCoachRoundReport} from './coach-round-analysis.ts';
import {resumeVdkRoundBackfill} from './round-backfill.ts';
import {enableAllMemberArchive,pauseAllMemberArchive,coachMemberCoverage} from './coach-member-archive.ts';
import {readCoachMemberReport} from './coach-member-report.ts';
import {ensureCoachMmr,mmrReportView} from './coach-mmr.ts';
import { racingView, raceSeed } from './racing-kp.ts';
import { defaultRoastLevel, validRoastLevel } from './racing-crowns.ts';
import { buyHorse, sellHorse, ownedHorses, raceEntries } from './racing-horses.ts';
import {allowedKpOperation} from './kp-operation-limit.ts';
import {mahjongEastApi,mahjongEastAvailable,reviewTable} from './mahjong-east-api.js';
import {pachinkoApi, pachinkoSpecApi} from './pachinko-api.ts';
import {pachinkoRecordsApi} from './pachinko-records.ts';
import { masteryOf, riotIdOf } from './mastery.ts';
import {latestTableNews} from './mahjong-news.ts';
import {duelCpuDay,readBrainStats} from './duel-cpu-kp.ts';
import {linkOwnUnite,uniteStatus} from './unite.ts';
import {DEBT_BLOCKED,DEBT_INTEREST_PERCENT,DEBT_INTEREST_TEXT,DEBT_INTERVAL_MINUTES,debtOf} from './kp-debt.ts';
import { buyLuxury, luxuryPosts, luxuryView } from './luxury.ts';
import { claimFund, fundBoard, fundPage, pledgeFund, shortId, startFund } from './crowdfund.ts';
import { itemsOf } from './items.ts';
import { recentWins } from './recent-wins.ts';
import { mayorPost, newsPost } from './crowdfund-goods.ts';
import { lockedShares } from './crowdfund-store.ts';
import { applyGift, ensureGift, giftPost } from './kp-gift.ts';
/** A few tiny reads that change whenever the full state would: the wallet and saved state versions (every ledger
 * row bumps the wallet), 借KP, directives naming the member, and the 5-minute stock tick. The Activity polls this
 * every 15 seconds and fetches the full state only when it changes (or once a minute for time-based screens). */
export async function kpPulse(env:KpEnv,guild:string,user:string,now=Date.now()){
 await ensureStocks(env);
 const row=await env.DB.prepare("SELECT w.version AS w,s.version AS s,(SELECT version FROM stock_markets WHERE guild=w.guild) AS m,(SELECT amount FROM kp_debts WHERE guild=w.guild AND user=w.user) AS debt,(SELECT COUNT(*)||'-'||COALESCE(MAX(at),0)||'-'||SUM(status='active') FROM kp_directives WHERE guild=w.guild AND (issuer=w.user OR target=w.user)) AS d FROM kp_wallets w JOIN kp_state s ON s.guild=w.guild AND s.user=w.user WHERE w.guild=? AND w.user=?").bind(guild,user).first<{w:number;s:number;d:string;m:number|null;debt:number|null}>();
 if(!row)throw Error('口座が見つかりません。');
 return `${row.w}.${row.s}.${row.d}.${row.debt??0}.${row.m??0}.${Math.floor(now/STOCK_INTERVAL)}`;
}
/** Read-only compatibility for wallets with today's legacy shared counter.
 * Receipts identify committed purchases (including voucher-funded horses).
 * No history query for migrated wallets or an earlier JST date. */
async function restoreLegacyExchange(env:KpEnv,guild:string,user:string,state:any,now:number){
 const old=state.exchange,day=exchangeDay(now);
 if(!old||old.day!==day||old.byCategory||!Number.isSafeInteger(old.count)||old.count<1||old.count>3)return;
 const start=Date.parse(day+'T00:00:00+09:00');
 const rows=(await env.DB.prepare(`SELECT CASE WHEN directive IS NOT NULL THEN 'directive'
 WHEN json_type(response,'$.result.horse')='object' THEN 'horse'
 WHEN json_type(response,'$.result.luxury')='object' THEN 'luxury' END AS category
 FROM kp_operations WHERE guild=? AND user=? AND at>=? AND at<?
 AND (directive IS NOT NULL OR json_type(response,'$.result.horse')='object' OR json_type(response,'$.result.luxury')='object') LIMIT 4`)
 .bind(guild,user,start,start+86400000).all<{category:'directive'|'horse'|'luxury'}>()).results;
 if(rows.length!==old.count)return; // incomplete evidence: preserve the legacy cap rather than reset it
 const byCategory={directive:0,horse:0,luxury:0};
 for(const row of rows){if(!Object.hasOwn(byCategory,row.category))return;byCategory[row.category]++;}
 state.exchange={day,count:old.count,byCategory};
}
export async function readKpState(env:KpEnv,mapping:KpMapping,user:string){
 const market=await prepareStocks(env,mapping.guildId,user);
 const wallet=await env.DB.prepare('SELECT balance,version FROM kp_wallets WHERE guild=? AND user=?').bind(mapping.guildId,user).first<{balance:number;version:number}>();
 const row=await env.DB.prepare('SELECT data,version FROM kp_state WHERE guild=? AND user=?').bind(mapping.guildId,user).first<{data:string;version:number}>();if(!wallet||!row)throw Error('口座が見つかりません。');
 const state=JSON.parse(row.data);if(state.relics)relicCollection(state);await restoreLegacyExchange(env,mapping.guildId,user,state,Date.now());state.cash=wallet.balance;state.serverWallet=true;state.walletVersion=wallet.version;state.stateVersion=row.version;state.prices=market.prices;state.history=market.history;state.holdings={...Object.fromEntries((MARKET as {id:string}[]).map(s=>[s.id,0])),...state.holdings};state.lastMarketAt=market.at;state.stockMarket=await stockView(env,market,user);state.stockBenefits=await stockBenefits(env,market,user);Object.assign(state,hydrateRacing(state),hydrateMleague(state),hydrateCasino(state),hydrateMoreCasino(state));state.jackpot=await jackpotOf(env,mapping.guildId);if(!validRoastLevel(state.roastLevel))state.roastLevel=defaultRoastLevel(mapping,user);state.racing=await racingView(env,mapping);state.horses=await ownedHorses(env,mapping,user);const riotId=riotIdOf(mapping,user);state.mastery=riotId?await masteryOf(env,riotId,state.roastLevel):[];const members=await kpTargetMembers(env,mapping);state.luxury=await luxuryView(env,mapping,user,Date.now(),new Map(members.map(m=>[m.id,m.name])));for(const h of state.horses)h.statue=state.luxury.statues.includes(h.id);
 // Immutable match/quiz/ledger history is cached across an isolate only
 // while kp_wallets.version is unchanged. Recalculate day-specific counters
 // below on every request to handle midnight without a D1 history scan.
 const {rewards,quiz,ledger}=await kpRewardHistory(env,mapping.guildId,user,wallet.version);
 const voice=await voiceRewardHistory(env,mapping.guildId,user,wallet.version);
 // Progress comes from the durable clock which certifies credited slots.
 // Avoid rescanning 288 voice history rows on each Activity refresh.
 const voiceState=await voiceStatus(env,user);
 state.voiceRewards={...voiceState,...voicePolicy,earned:Math.max(0,Math.min(voicePolicy.slots,voiceState.paidSlots??0))*voicePolicy.amount};
 state.unite=await uniteStatus(env,mapping.guildId,user);
 state.duelCpu=await duelCpuDay(env,mapping.guildId,user);
 state.arena=await arenaOffer(env,{guild:mapping.guildId,user});
 state.quizRates=quizKpRates;state.quizDay=new Date().toISOString().slice(0,10);state.quizLimits=quizKpLimits;state.quizCounts=Object.fromEntries(Object.keys(quizKpRates).map(mode=>[mode,quiz.filter(e=>e.day===state.quizDay&&e.mode===mode).length]));state.quizCompleted=Object.keys(quizKpLimits).filter(mode=>state.quizCounts[mode]>=quizKpLimits[mode]!);
 state.claims=rewards.map(e=>({id:e.id,activity:e.mode,reference:e.match,reward:e.amount,status:'approved',time:e.at})).concat(quiz.map(e=>({id:e.id,activity:'quiz.'+e.mode,reference:e.game,reward:e.amount,status:'approved',time:e.completed_at}))).concat(voice.map(e=>({id:e.id,activity:'voice',reference:'通話 '+e.slot+'回目',reward:e.amount,status:'approved',time:e.at}))).sort((a:{time:number},b:{time:number})=>b.time-a.time).slice(0,100);
 state.claims.push(...state.stockMarket.dividends.map((d:{day:string;amount:number;at:number})=>({id:'dividend:'+d.day,activity:'株配当',reference:d.day,reward:d.amount,status:'approved',time:d.at})));state.claims.sort((a:{time:number},b:{time:number})=>b.time-a.time);
 state.directives=(await env.DB.prepare(`SELECT d.id,d.issuer,d.target,d.task,d.game,d.achievement,d.cost,d.status,d.at AS time,t.at AS transferredAt,COALESCE(l1.delta,0)+COALESCE(l2.delta,0) AS refunded,COALESCE(b.delta,0) AS earlyBonus FROM kp_directives d LEFT JOIN kp_directive_transfers t ON t.directive_id=d.id LEFT JOIN kp_ledger l1 ON l1.id='directive-refund-1:'||d.id LEFT JOIN kp_ledger l2 ON l2.id='directive-refund-2:'||d.id LEFT JOIN kp_ledger b ON b.id='directive-early:'||d.id WHERE d.guild=? AND (d.issuer=? OR d.target=?) ORDER BY d.at DESC,d.id LIMIT 100`).bind(mapping.guildId,user,user).all()).results;
 state.members=members;
 state.escalationRating=await escalationRatingView(env,mapping.guildId,user);
 state.escalationSpins=(await env.DB.prepare("SELECT s.id,s.kind,s.tier,s.award,s.balance_before AS beforeBalance,s.balance_after AS afterBalance,s.at,COALESCE(e.mode,'escalation') AS mode FROM kp_escalation_spins s LEFT JOIN kp_events e ON e.id=s.id WHERE s.guild=? AND s.user=? ORDER BY s.at DESC LIMIT 12").bind(mapping.guildId,user).all()).results;
 // Every wallet movement, for the 入出金履歴 (claims stay for the older views).
 state.ledger=ledger;
 if(await privateCasinoAllowed(env,mapping.guildId,user)){state.privateCasino=true;state.marketEvents=await guerrillaSettings(env,mapping.guildId);}else{delete state.privateCasino;delete state.marketEvents;}
 state.selfUserId=user;state.rewardRates={...policy.modes,competitive:modeRewards.swing.competitive,unrated:{...policy.modes.unrated,win:1000,loss:-500,bottom:-6000}};state.modeRewards={...modeRewards,unrated:{version:V8,win:1000,lottery:bands.map(([weight,amount])=>({weight,amount}))}};state.debt={amount:await debtOf(env,mapping.guildId,user),interestPercent:DEBT_INTEREST_PERCENT,intervalMinutes:DEBT_INTERVAL_MINUTES,interestText:DEBT_INTEREST_TEXT,max:null};return state;
}
// Big casino moments go to the earnings channel so others can watch (a ピンゾロ either way, a natural, or ±5,000 KP).
const yen=(n:number)=>Math.abs(n).toLocaleString('ja-JP')+' KP';
export function casinoPost(user:string,action:string,result:unknown):string|null{
 if(action==='chinchiro'){
  const r=result as {net:number;oya:{hand:{kind:string}};ko:{hand:{kind:string}}|null};
  if(r.ko?.hand.kind==='pinzoro')return `🎲 <@${user}> チンチロで**ピンゾロ**！ 親から +${yen(r.net)}`;
  if(r.oya.hand.kind==='pinzoro')return `🎲 <@${user}> チンチロ、親のピンゾロを食らって −${yen(r.net)}`;
  if(r.net>=5000)return `🎲 <@${user}> チンチロで +${yen(r.net)}`;
  if(r.net<=-5000)return `🎲 <@${user}> チンチロで −${yen(r.net)} 溶かした`;
  return null;
 }
 const finished=(result as {done?:{game?:string;net:number;payout:number;bet:number;jackpot?:number;bonus?:{kind:string;total:number};hand?:string;multiplier?:number;reels?:string[]}|null})?.done;
 if(finished?.game==='slot'){
  if(finished.jackpot)return `💎💎💎 <@${user}> スロットで**ジャックポット**！！ +${yen(finished.jackpot)}（合計 +${yen(finished.net)}）`;
  if(finished.bonus?.kind==='temple'&&finished.net>=5000)return `🏛️✨ <@${user}> **黄金神殿ボーナス**突入！ 黄金コインで +${yen(finished.bonus.total)}、合計 +${yen(finished.net)}`;
  if(finished.net>=5000)return `🎰 <@${user}> スロットで ${finished.reels!.map(r=>({seven:'7️⃣',diamond:'💎',star:'⭐',bell:'🔔',lemon:'🍋',cherry:'🍒'} as Record<string,string>)[r]).join('')} +${yen(finished.net)}`;
  return null;
 }
 if(finished?.game==='mines'){
  if(finished.net>=5000)return `💣 <@${user}> マインズで ${finished.multiplier}倍まで粘って +${yen(finished.net)}`;
  if(finished.net<=-5000)return `💥 <@${user}> マインズで地雷を踏んで −${yen(finished.net)}`;
  return null;
 }
 if(finished?.game==='video-poker'){
  if(['royal','straight-flush','four'].includes(finished.hand!))return `🃏 <@${user}> ビデオポーカーで**${VP_NAMES[finished.hand!]}**！ +${yen(finished.net)}`;
  if(finished.net>=5000)return `🃏 <@${user}> ビデオポーカーで +${yen(finished.net)}`;
  return null;
 }
 if(finished?.game==='baccarat'){
  if(finished.net>=5000)return `🎴 <@${user}> バカラで +${yen(finished.net)}`;
  if(finished.net<=-5000)return `🎴 <@${user}> バカラで −${yen(finished.net)} 溶かした`;
  return null;
 }
 if(!action.startsWith('bj-'))return null;
 const done=(result as {done:{result:string;net:number}|null}).done;
 if(!done)return null;
 if(done.result==='blackjack'&&done.net>=1000)return `🃏 <@${user}> ブラックジャック！ +${yen(done.net)}`;
 if(done.net>=5000)return `🃏 <@${user}> ブラックジャック卓で +${yen(done.net)}`;
 if(done.net<=-5000)return `🃏 <@${user}> ブラックジャック卓で −${yen(done.net)} 溶かした`;
 return null;
}
// Only games whose round is wholly in kp_state use this path. Keep the
// common receipt, debt checks, relic effects and versioned commit below.
const walletCasinoActions=new Set([
 'spin','chinchiro','bj-start','bj-hit','bj-stand','bj-double',
 'mines-start','mines-pick','mines-cashout','vp-deal','vp-draw','slot','baccarat'
]);
async function readCasinoState(env:KpEnv,guild:string,user:string,action:string){
 // SQLite resolves stock_markets even for the disabled commit guard. Only
 // roulette needs actual prices for its safe-integer portfolio ceiling.
 await ensureStocks(env);
 const market=action==='spin'?await prepareStocks(env,guild,user):null;
 const [row,jackpot]=await Promise.all([
  env.DB.prepare(`SELECT s.data,s.version AS stateVersion,w.balance,w.version AS walletVersion
   FROM kp_state s JOIN kp_wallets w ON w.guild=s.guild AND w.user=s.user
   WHERE s.guild=? AND s.user=?`).bind(guild,user).first<{data:string;stateVersion:number;balance:number;walletVersion:number}>(),
  action==='slot'?jackpotOf(env,guild):undefined
 ]);
 if(!row)throw Error('口座が見つかりません。');
 const state=JSON.parse(row.data);
 if(state.relics)relicCollection(state);
 if(market){
  state.spins??=[];
  state.prices=market.prices;
  state.history=market.history;
  state.lastMarketAt=market.at;
  state.holdings={...Object.fromEntries((MARKET as {id:string}[]).map(s=>[s.id,0])),...state.holdings};
 }
 else if(action==='chinchiro'||action.startsWith('bj-'))Object.assign(state,hydrateCasino(state));
 else Object.assign(state,hydrateMoreCasino(state));
 if(jackpot)state.jackpot=jackpot;
 return Object.assign(state,{cash:row.balance,serverWallet:true,stateVersion:row.stateVersion,walletVersion:row.walletVersion});
}

const priorOperation=(env:KpEnv,guild:string,user:string,id:string)=>
 env.DB.prepare('SELECT request_hash,response FROM kp_operations WHERE guild=? AND user=? AND id=?').bind(guild,user,id).first<{request_hash:string;response:string}>();
/** Everything a casino round needs, read side by side. The commit is still guarded by the wallet and state versions, so a
 * change between these reads makes it retry; it can never settle on a stale balance. */
type CasinoReads=[Awaited<ReturnType<typeof priorOperation>>,Awaited<ReturnType<typeof readCasinoState>>,number];
function casinoReads(env:KpEnv,guild:string,user:string,id:string,action:string):Promise<CasinoReads>{
 return Promise.all([priorOperation(env,guild,user,id),readCasinoState(env,guild,user,action),debtOf(env,guild,user)]);
}

// Post-commit view, never persisted in the idempotency receipt. Only return
// the requesting owner's casino fields. Never expose the raw kp_state row.
async function casinoView(env:KpEnv,guild:string,user:string,action=''){
 const [row,debt,jackpot]=await Promise.all([
  env.DB.prepare(`SELECT s.data,s.version AS stateVersion,w.balance,w.version AS walletVersion
   FROM kp_state s JOIN kp_wallets w ON w.guild=s.guild AND w.user=s.user
   WHERE s.guild=? AND s.user=?`).bind(guild,user).first<{data:string;stateVersion:number;balance:number;walletVersion:number}>(),
  debtOf(env,guild,user),(!action||action==='slot')?jackpotOf(env,guild):undefined
 ]);
 if(!row)throw Error('口座が見つかりません。');
 const raw=JSON.parse(row.data);
 const games={...hydrateCasino(raw),...hydrateMoreCasino(raw),spins:(raw.spins??[]).slice(0,30)};
 const fields:Record<string,string[]>={
  spin:['spins'],chinchiro:['chinchiro'],bj:['blackjack','bjHistory'],mines:['mines','minesHistory'],
  vp:['vp','vpHistory'],baccarat:['baccarat'],slot:['slots']
 };
 const keys=action?fields[action.split('-')[0]]:Object.keys(games);
 return {owner:user,cash:row.balance,walletVersion:row.walletVersion,stateVersion:row.stateVersion,
  debt,jackpot,lastNativeEffect:raw.relics?.lastNativeEffect??null,
  games:Object.fromEntries(keys.map(key=>[key,games[key as keyof typeof games]]))};
}

export async function operateKp(env:KpEnv,mapping:KpMapping,user:string,id:string,action:string,args:Record<string,unknown>,deferPostCommit?:(job:Promise<void>)=>void,firstReads?:Promise<CasinoReads>){
 if(!/^[a-zA-Z0-9-]{16,80}$/.test(id))throw Error('操作IDが不正です。');
 // Owner-only stock manipulation is a market event, not a wallet transaction.
 // Keep the ordinary operation ID, allowing retry after lost responses without doubling the shock.
 if(action==='stock-guerrilla-toggle'){
  if(!await privateCasinoAllowed(env,mapping.guildId,user))throw Error('この操作は利用できません。');
  return {result:await setGuerrillaEnabled(env,mapping.guildId,args.enabled)};
 }
 if(action==='stock-shock'){
  if(!await privateCasinoAllowed(env,mapping.guildId,user))throw Error('この操作は利用できません。');
  return {result:await applyStockShock(env,mapping.guildId,user,id,args)};
 }
 const sourceAction=action;
 const ownerRound=action==='private-casino';
 if(ownerRound&&!await privateCasinoAllowed(env,mapping.guildId,user))throw Error('この操作は利用できません。');
 const requestHash=await kpHash(JSON.stringify({action:sourceAction,args}));
 const sourceArgs=args;
 for(let attempt=0;attempt<4;attempt++){
  action=sourceAction;args=sourceArgs;
  const casinoOnly=walletCasinoActions.has(action);
  const reads=casinoOnly?await(attempt===0&&firstReads||casinoReads(env,mapping.guildId,user,id,action)):null;
  const existing=reads?reads[0]:await priorOperation(env,mapping.guildId,user,id);
  if(existing){if(existing.request_hash!==requestHash)throw Error('同じ操作IDを別の操作には使えません。');return JSON.parse(existing.response);}
  const knownGiftTarget=action==='gift'&&/^\d{15,22}$/.test(String(args.to??''))&&await isKpParticipant(env,mapping,String(args.to))&&Boolean(await env.DB.prepare('SELECT 1 FROM kp_wallets WHERE guild=? AND user=?').bind(mapping.guildId,String(args.to)).first());
  const state=reads?reads[1]:await readKpState(env,mapping,user),before=state.cash;let result:unknown;
  const loadoutBefore=snapshotLoadout((state as {relics?:RelicCollection}).relics);let directive:Record<string,unknown>|null=null;let stockTrade:Record<string,unknown>|undefined;
  // 借KP: no bet or purchase at all while any is owed, decided before any draw. Checking the result instead would let a
  // winning roll through and refuse only the losing one. Selling, finishing a blackjack hand and settings stay open.
  const settles=['directive-transfer','horse-sell','roast-level','bj-hit','bj-stand','mines-pick','mines-cashout','vp-draw','relic-equip','relic-auto-equip','relic-claim-steam','relic-claim-unite','relic-save-preset','relic-overwrite-preset','relic-load-preset','relic-remove-preset','relic-rename-preset','relic-recycle','relic-shop','relic-voucher','relic-consumable-use','relic-market-list','relic-market-cancel','fund-claim'].includes(action)||(action==='trade'&&args.side==='sell');
  if(!settles&&(reads?reads[2]:await debtOf(env,mapping.guildId,user))>0)throw Error(DEBT_BLOCKED);
  if(ownerRound){const round=privateCasinoRound(state,args);action=round.action;args=round.args;result=round.result;}
  else if(action==='trade'){const order=applyStockOrder(state,args);result=order.result;stockTrade=order.stockTrade;}
  else if(action==='spin')result=args.type==='numbers'?spinNumbers(state,args.bets,cryptoRouletteNumber()):spin(state,args.type,args.amount,args.choice??0,cryptoRouletteNumber());
  else if(action==='directive-transfer')result=await directiveTransferResult(env,mapping,user,args);
  else if(action==='directive'){
   const costs:Record<string,number>={competitive:50000,unrated:25000,solo_competitive:300000,solo_death_unrated:360000},task=String(args.task),target=String(args.target),base=Object.hasOwn(costs,task)?costs[task]:0;
   const discount=stockDiscount(base,state.stockBenefits.percent),cost=discount.paid;
   if(!cost||!mapping.accounts.some(a=>a.discordUserId===target)||target===user)throw Error('指名する相手と課題を選んでください。');
   if(state.cash<cost)throw Error('KPが足りません。');
   useExchange(state,Date.now(),'directive');
   const game=task==='steam'?String(args.game??'').trim():'',achievement=task==='steam'?String(args.achievement??'').trim():'';
   if(task==='steam'&&(!game||!achievement||game.length>80||achievement.length>120))throw Error('ゲームと実績を入力してください。');
   directive={target,task,game,achievement,cost};state.cash-=cost;result={issued:true,discount};
  }else if(action==='race-bet'){
   const raceId=Number(args.raceId),entries=Number.isSafeInteger(raceId)?await raceEntries(env,mapping,raceId):[];
   const festival=await festivalTerms(env,mapping.guildId,raceId);
   const bet=placeRaceBet(state,{raceId:args.raceId,type:args.type,horse:args.horse,amount:args.amount},Date.now(),entries,festival?.factor);
   await raceSeed(env,mapping.guildId,bet.raceId); // the hash is fixed before betting closes
   result={bet};
  }else if(action==='ml-bet'){
   throw Error('Mリーグ予想は終了しました。');
  }else if(action==='horse-buy'){
   useExchange(state,Date.now(),'horse');result=await buyHorse(env,mapping,user,state,args);
  }else if(action==='horse-sell'){
   result=await sellHorse(env,mapping,user,state,args);
  }else if(action==='luxury'){
   useExchange(state,Date.now(),'luxury');result=await buyLuxury(env,mapping,user,state,args,Date.now(),state.stockBenefits.percent);
  }else if(action==='gift'){
   const to=String(args.to??'');await ensureGift(env);
   result=applyGift(state,user,args,id=>id===to&&knownGiftTarget);
  }else if(action==='fund-pledge')result=await pledgeFund(env,mapping,user,state,args,id);
  else if(action==='fund-claim')({result,directive}=await claimFund(env,mapping,user,state,args));
  else if(action==='chinchiro')result=playChinchiro(state,args.amount,cryptoDie);
  else if(action==='bj-start')result=bjStart(state,args.amount,cryptoCard);
  else if(action==='bj-hit')result=bjHit(state,cryptoCard);
  else if(action==='bj-stand')result=bjStand(state,cryptoCard);
  else if(action==='bj-double')result=bjDouble(state,cryptoCard);
  else if(action==='mines-start')result=minesStart(state,args.amount,args.mines);
  else if(action==='mines-pick')result=minesPick(state,args.cell,cryptoInt);
  else if(action==='mines-cashout')result=minesCashout(state,cryptoInt);
  else if(action==='slot')result=playSlot(state,args.amount,ordinaryLiveSlotRng(cryptoInt),{amount:state.jackpot.amount,version:state.jackpot.version});
  else if(action==='vp-deal')result=vpDeal(state,args.amount,cryptoInt);
  else if(action==='vp-draw')result=vpDraw(state,args.hold,cryptoInt);
  else if(action==='baccarat')result=playBaccarat(state,args.amount,args.side,cryptoCard);
  else if(action==='relic-summon') result=summonRelics(state,Number(args.count));
  else if(action==='relic-consumable-use') result=useNormalConsumable(state,String(args.consumable??''),String(args.relic??''));
  else if(action==='relic-recycle') result=recycleNormalRelic(state,String(args.relic??''),Number(args.count));
  else if(action==='relic-shop') result=exchangeNormalRelic(state,String(args.relic??''));
  else if(action==='relic-voucher') result=exchangeMyHorseVoucher(state);
   else if(action==='relic-market-list'){
    await ensureRelicMarket(env);
    const active=await env.DB.prepare("SELECT COUNT(*) AS n FROM kp_relic_listings WHERE guild=? AND seller=? AND status='active'")
     .bind(mapping.guildId,user).first<{n:number}>();
    if((active?.n??0)>=MARKET_MAX_ACTIVE_PER_PLAYER)throw Error('闇市の出品は1人4件までです。');
    result=prepareRelicListing(state,String(args.relic??''),Number(args.price),id,mapping.guildId,user);
   }else if(action==='relic-market-buy'){
    const listing=await listingById(env,mapping.guildId,String(args.listing??''));
    if(!listing)throw Error('出品が見つかりません。');
    result=receiveRelicListing(state,listing,user);
   }else if(action==='relic-market-cancel'){
    const listing=await listingById(env,mapping.guildId,String(args.listing??''));
    if(!listing)throw Error('出品が見つかりません。');
    result=cancelRelicListing(state,listing,user);
   }
  else if(action==='relic-equip') result=equipRelic(state,String(args.relic??''),Number(args.slot));
  else if(action==='relic-auto-equip') result=autoEquipRelics(state,String(args.goal??'all'));
  else if(action==='relic-save-preset'||action==='relic-overwrite-preset') result=saveRelicPreset(state,String(args.preset??''));
  else if(action==='relic-load-preset') result=loadRelicPreset(state,String(args.preset??''));
  else if(action==='relic-remove-preset') result=removeRelicPreset(state,String(args.preset??''));
  else if(action==='relic-rename-preset') result=renameRelicPreset(state,String(args.preset??''),String(args.newName??''));
  else if(action==='relic-claim-steam'){
   const event=String(args.event??'');
   if(event.length<20||event.length>250||!event.startsWith('steam:'))throw Error('Steam実績を選んでください。');
   const receipt=await env.DB.prepare(STEAM_RELIC_PROOF_SQL)
    .bind(steamRelicDay(),event,mapping.guildId,user).first<SteamRelicEvidence>();
   result=grantSteamRelic(state,requireSteamRelicEligibility(receipt));
  }else if(action==='relic-claim-unite'){
   const tier=String(args.tier??'') as UniteRelicId,required=UNITE_REQUIREMENTS[tier];
   if(!Object.hasOwn(UNITE_REQUIREMENTS,tier))throw Error('ユナイト遺物を選んでください。');
   // Only already-settled, server-verified ranked-match records count. The
   // Unite streak itself is capped at five; career tiers count individual verified wins.
   let confirmedWins=0;
   if(UNITE_STREAK_IDS.has(tier)){
    const proof=await env.DB.prepare('SELECT wins FROM unite_rewards WHERE guild=? AND user=? AND win=1 AND wins>=? LIMIT 1')
     .bind(mapping.guildId,user,required).first<{wins:number}>();
    confirmedWins=proof?.wins??0;
   }else{
    const proof=await env.DB.prepare('SELECT COUNT(*) AS n FROM unite_rewards WHERE guild=? AND user=? AND win=1')
     .bind(mapping.guildId,user).first<{n:number}>();
    confirmedWins=proof?.n??0;
   }
   if(confirmedWins<required)throw Error('ユナイトの検証済み勝利記録がまだ足りません。');
   result=grantUniteRelic(state,tier,confirmedWins);
  }
  else if(action==='roast-level'){
   if(!validRoastLevel(args.level))throw Error('煽りレベルを選んでください。');
   state.roastLevel=args.level;result={roastLevel:args.level};
  }else throw Error('この操作は本番口座では使えません。');
  // Unlimited stacking only on completed, positive, server-determined outcomes.
  // Stock buys and ticket purchases cannot manufacture KP via repeat buys/sells.
  // These mechanics never touch game RNG, odds, or past results.
  // Remember a loadout that this operation took off, so a later loss cannot dodge the relic penalty.
  rememberLoadout((state as {relics?:RelicCollection}).relics,loadoutBefore,Date.now());
  let relicBonus=0;
  const casino=['spin','chinchiro','bj-start','bj-hit','bj-stand','bj-double','mines-cashout','slot','vp-draw','baccarat'].includes(action);
  let relicPenalty=0;
  if(casino){const profit=verifiedCasinoProfit(result);if(profit>0)relicBonus=nativeRelicBonus(state,'casino',profit,Date.now(),verifiedCasinoStake(result));
   else{const net=verifiedCasinoNet(result);if(net<0)relicPenalty=nativeRelicLoss(state,'casino',-net,Date.now(),verifiedCasinoLossStake(result));}}
  // Selling shares only grants bonuses on REALIZED positive FIFO profit, never
  // from the gross proceeds or repeated buys. One owner-indexed query on sells.
  if(action==='trade'&&args.side==='sell'&&stockTrade){
   const sale=stockTrade as {symbol:string;quantity:number;total:number};
   const locked=await lockedShares(env,mapping.guildId,user,sale.symbol);
   if(locked.n>0&&state.holdings[sale.symbol]<locked.n)throw Error(`クラウドファンディングでもらった${locked.n.toLocaleString('ja-JP')}株は、受け取りから7日間は売れません。`);
   const lots=await env.DB.prepare(`WITH eligible AS (
     SELECT remaining,price,COALESCE(SUM(remaining) OVER (ORDER BY at,id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) AS already
     FROM stock_lots WHERE guild=? AND user=? AND symbol=? AND remaining>0)
     SELECT COALESCE(SUM(MIN(remaining,MAX(0,? - already))),0) AS shares,
            COALESCE(SUM(MIN(remaining,MAX(0,? - already))*price),0) AS cost FROM eligible`)
    .bind(mapping.guildId,user,sale.symbol,sale.quantity,sale.quantity).first<{shares:number;cost:number}>();
   if(Number(lots?.shares)===sale.quantity){
    // Acquired stock paid at least a 1% fee; include it in the break-even check.
    const profit=verifiedStockProfit(sale.total,Number(lots?.cost??0),Number(lots?.shares??0),sale.quantity);
    // Capped by the sale's gross proceeds (0.5%, 250/trade, 500/day): a price the seller pushed up with
    // their own buys can no longer turn an older cheap lot into a large "profit" bonus.
    if(profit>0)relicBonus=nativeRelicBonus(state,'market',profit,Date.now(),Number((stockTrade as {gross?:unknown}).gross));
    else{const loss=verifiedStockLoss(sale.total,Number(lots?.cost??0),Number(lots?.shares??0),sale.quantity);
     if(loss>0)relicPenalty=nativeRelicLoss(state,'market',loss,Date.now(),Number((stockTrade as {gross?:unknown}).gross));}
   }
  }
  if(relicBonus&&result&&typeof result==='object')result={...result,relicBonus};
  if(relicPenalty&&result&&typeof result==='object')result={...result,relicPenalty};
  // 借KP: nothing that costs KP while any is owed (the database refuses it too).
  if(state.cash<before&&!(reads&&!settles)&&await debtOf(env,mapping.guildId,user)>0)throw Error(DEBT_BLOCKED);
  if(casinoOnly&&result&&typeof result==='object'&&'done' in result&&result.done===null){
   result={...result,cashAfter:state.cash};
  }
  const activity=publicTrade(action,args,result);
  const response={result,...(ownerRound?{operationSource:'owner-casino'}:{}),...(stockTrade?{stockTrade}:{}),...(activity?{activity}:{})};const safeState={...state,claims:[],directives:[]};delete safeState.privateCasino;delete safeState.debt;delete safeState.jackpot;delete safeState.mleague;delete safeState.ledger;delete safeState.members;delete safeState.racing;delete safeState.horses;delete safeState.mastery;delete safeState.luxury;delete safeState.stockMarket;delete safeState.stockBenefits;
  let inserted;
  try{
   // Do not mention optional Steam tables in other actions' SQL. SQLite
   // resolves every table at prepare time even if a boolean branch is false.
   const steamClaim=action==='relic-claim-steam';
   const commitGuard=steamClaim?STEAM_RELIC_COMMIT_GUARD:'';
   const commitArgs=steamClaim?[String(sourceArgs.event??''),mapping.guildId,user,mapping.guildId,user,steamRelicDay()]:[];
   inserted=await env.DB.prepare(`INSERT INTO kp_operations(id,guild,user,request_hash,response,delta,state,directive,at)
   SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM kp_wallets w JOIN kp_state s ON w.guild=s.guild AND w.user=s.user WHERE w.guild=? AND w.user=? AND w.version=? AND s.version=?) AND (?=0 OR EXISTS(SELECT 1 FROM stock_markets WHERE guild=? AND version=?)) ${commitGuard} ON CONFLICT(guild,user,id) DO NOTHING`)
   .bind(id,mapping.guildId,user,requestHash,JSON.stringify(response),state.cash-before,JSON.stringify(safeState),directive?JSON.stringify(directive):null,Date.now(),mapping.guildId,user,state.walletVersion,state.stateVersion,['trade','directive','luxury','fund-claim'].includes(action)?1:0,mapping.guildId,casinoOnly?0:state.stockMarket.version,
    ...commitArgs).run();
  }catch(error){
   if(String((error as Error)?.message).includes('kp_festival_tickets'))throw Error('この祭りレースの馬券は1人1枚です。');
   // Someone else's 💎💎💎 changed the shared pool after this spin was drawn: nothing was saved, so draw again.
   if(action==='slot'&&String((error as Error)?.message).includes('Jackpot changed'))continue;
   throw error;
  }
  if(inserted.meta.changes){
   // An operation is already durable. Large win announcements are supplementary:
   // waiting for their D1 queue must not hold the settled bet response open.
   const postNotices=async()=>{
   if((action==='relic-summon'||(action==='fund-claim'&&(result as {draw?:unknown}).draw))&&(env as {KP_EARNINGS_WEBHOOK_URL?:string}).KP_EARNINGS_WEBHOOK_URL){
    // Other rarities, foil and mutation outcomes are private to the summon UI.
    // Queued only after the durable operation was committed, once per operation ID.
    const message=transcendentGodPullPost(user,(action==='fund-claim'?(result as {draw:unknown}).draw:result) as ReturnType<typeof summonRelics>);
    if(message)try{
     await ensurePosts(env);
     await enqueue(env,'relic-pull:'+mapping.guildId+':'+user+':'+id,message,Date.now());
    }catch{console.warn('relic_transcendent_notice_pending');}
   }
   if(action==='luxury'||(action==='fund-claim'&&(result as {luxury?:unknown}).luxury))try{await luxuryPosts(env,mapping,user,(result as {luxury:Parameters<typeof luxuryPosts>[3]}).luxury);}catch{console.warn('luxury_post_pending');}
   const news=action==='fund-claim'?(result as {fundNews?:{to:string;text:string}}).fundNews:undefined;
   if(news)try{await ensurePosts(env);await enqueue(env,'fund-news:'+id,newsPost(user,news,id),Date.now());}catch{console.warn('fund_news_pending');}
   if(action==='fund-claim'&&(result as {fundEffect?:{kind:string}}).fundEffect?.kind==='mayor'&&(env as {KP_EARNINGS_WEBHOOK_URL?:string}).KP_EARNINGS_WEBHOOK_URL)try{await ensurePosts(env);await enqueue(env,'fund-mayor:'+id,mayorPost(user),Date.now());}catch{console.warn('fund_mayor_pending');}
   if(action==='gift'&&(env as {KP_EARNINGS_WEBHOOK_URL?:string}).KP_EARNINGS_WEBHOOK_URL)try{await ensurePosts(env);await enqueue(env,'gift:'+user+':'+id,giftPost(user,(result as ReturnType<typeof applyGift>).gift),Date.now());}catch{console.warn('gift_post_pending');}
   const big=casinoPost(user,action,result);
   if(big&&(env as {KP_EARNINGS_WEBHOOK_URL?:string}).KP_EARNINGS_WEBHOOK_URL)try{await ensurePosts(env);await enqueue(env,'casino:'+user+':'+id,big,Date.now());}catch{console.warn('casino_post_pending');}
   };
   if(deferPostCommit){
    try{deferPostCommit(postNotices().catch(()=>console.warn('kp_post_pending')));}
    catch{console.warn('kp_post_schedule_failed');}
   }else await postNotices();
   return response;
  }
  // The daily limit may have filled after we loaded the proof. Do not write
  // the item if it became ineligible while awaiting another worker's credit.
  if(action==='relic-claim-steam'){
   const updated=await env.DB.prepare(STEAM_RELIC_PROOF_SQL).bind(steamRelicDay(),String(sourceArgs.event??''),mapping.guildId,user).first<SteamRelicEvidence>();
   requireSteamRelicEligibility(updated);
  }
 }
 throw Error('他の操作と重なりました。残高を更新してもう一度お試しください。');
}
export async function kpApi(request:Request,env:KpEnv,override?:KpMapping,deferPostCommit?:(job:Promise<void>)=>void):Promise<Response>{
 const origin=request.headers.get('Origin');const origins=['https://altepop.github.io','https://'+discord.applicationId+'.discordsays.com'];
 if(origin&&!origins.includes(origin))return new Response('Forbidden origin',{status:403});
 const headers:Record<string,string>={'Cache-Control':'no-store','Vary':'Origin'};
 if(origin)Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Max-Age':'7200'});
 const response=(body:unknown,status=200)=>Response.json(publicFestivalResponse(body),{status,headers});
 const coachStep=async<T>(step:'IDENTITY'|'GOALS'|'PRACTICE'|'COVERAGE'|'REPORT',load:()=>Promise<T>):Promise<T>=>{
  try{return await load();}catch(e){throw Object.assign(new Error('Coaching read failed'),{cause:e,coachReadStep:step});}
 };
 if(request.method==='GET'&&new URL(request.url).pathname==='/api/kp/commands')return response({applicationId:discord.applicationId,version:KP_COMMAND_VERSION,commands:kpCommands});
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 const path=new URL(request.url).pathname;
 const mahjongEast=path==='/api/kp/mahjong-east';
 if(mahjongEast&&!mahjongEastAvailable(env))return response({error:'麻雀の正式卓は準備中です。'},404);
 const pachinkoSpec=path==='/api/kp/pachinko/spec';
 const pachinkoRecords=path==='/api/kp/pachinko/history'||path==='/api/kp/pachinko/stats';
 if((path==='/api/kp/pachinko'||pachinkoSpec||pachinkoRecords)&&(!env.KP_PACHINKO_CONFIG||(env.KP_PACHINKO_MODE!=='active'&&env.KP_PACHINKO_MODE!=='drain')))
  return response({error:'パチンコは利用できません。'},404);
 try{
  if(request.method==='GET'&&new URL(request.url).pathname==='/api/kp/steam/callback')return steamCallback(request,env);
  if(request.method==='GET'&&pachinkoSpec)return await pachinkoSpecApi(env,response);
  const mapping=await initializeKp(env,override);if(!mapping)return response({error:'口座はまだ準備中です。'},503);
  if(path.startsWith('/api/kp/voice/'))return voiceControl(request,env);
  if(request.method==='POST'&&path==='/api/kp/loop/reward')return receiveLoopKp(request,env,mapping);
  if(request.method==='POST'&&path==='/api/kp/quiz/reward')return receiveQuizKp(request,env,mapping);
  if(path.startsWith('/api/kp/arena/')&&path!=='/api/kp/arena/ticket')return await arenaApi(request,env,mapping,path,response,deferPostCommit);
  if(request.method==='GET'&&path==='/api/kp/market'){const market=await prepareStocks(env,mapping.guildId);return response({...await stockView(env,market),prices:market.prices,history:market.history});}
  if(request.method==='GET'&&path==='/api/kp/status') {
    const linked=await env.DB.prepare('SELECT COUNT(*) AS n FROM kp_accounts WHERE guild=?').bind(mapping.guildId).first<{n:number}>();
    const start=await env.DB.prepare("SELECT value FROM kp_settings WHERE key='starts_at'").first<{value:string}>();
    const timing=(await env.DB.prepare("SELECT key,value FROM monitor_state WHERE key IN ('monitor_started','monitor_finished')").all<{key:string;value:string}>()).results;
    const spikeStart=await env.DB.prepare("SELECT value FROM kp_settings WHERE key='spikerush_growth_started_at'").first<{value:string}>();
    const modeStart=await env.DB.prepare("SELECT value FROM kp_settings WHERE key='mode_rewards_started_at'").first<{value:string}>();
    return response({modeRewards:{version:modeRewards.version,startsAt:Number(modeStart?.value??0)},skirmish:{version:SKIRMISH_POLICY,enabled:skirmishQueues.publicQueues.length>0},spikerushGrowth:{version:SPIKE_POLICY,rosterVersion:SPIKE_ROSTER.version,startsAt:Number(spikeStart?.value??0)},enabled:true,currency:'KP',startsAt:Number(start?.value??0),registered:mapping.accounts.length,linked:linked?.n??0,voiceEnabled:(await voiceStatus(env)).enabled,earningsPostsConfigured:Boolean((env as {KP_EARNINGS_WEBHOOK_URL?:string}).KP_EARNINGS_WEBHOOK_URL),sessionPolicy:'until_revoked',activityAuthAvailable:activityAuthAvailable(env),monitor:{lastStartedAt:Number(timing.find(r=>r.key==='monitor_started')?.value??0),lastFinishedAt:Number(timing.find(r=>r.key==='monitor_finished')?.value??0)}});
  }
  if(request.method==='GET'&&path==='/api/kp/activity/config')return response({available:activityAuthAvailable(env),applicationId:discord.applicationId});
  if(request.method==='POST'&&(path==='/api/kp/activity/challenge'||path==='/api/kp/activity/auth')){
   const text=await request.text();if(text.length>4096)return response({error:'入力が長すぎます。'},400);
   const body=JSON.parse(text);if(!body||typeof body!=='object'||Array.isArray(body))return response({error:'接続情報が不正です。'},400);
   const ip=request.headers.get('CF-Connecting-IP')??'unknown';
   if(path.endsWith('/challenge'))return response(await createActivityChallenge(env,body.codeChallenge,ip));
   const previous=/^Bearer ([a-f0-9]{48})$/.exec(request.headers.get('Authorization')??'')?.[1];
   return response(await authenticateActivity(env,mapping,body,ip,previous));
  }
  if(request.method==='POST'&&path==='/api/kp/auth'){
   const text=await request.text();if(text.length>1024)return response({error:'コードが長すぎます。'},400);
   const body=JSON.parse(text);if(typeof body.code!=='string'||! /^[a-f0-9]{48}$/.test(body.code))return response({error:'接続コードを確認してください。'},400);
   return response({token:await exchangeKpCode(env,body.code)});
  }
  const token=/^Bearer ([a-f0-9]{48})$/.exec(request.headers.get('Authorization')??'')?.[1];
  const owner=token?await kpSession(env,token):null;
  if(!owner||owner.guild!==mapping.guildId||!await isKpParticipant(env,mapping,owner.user))return response({error:'接続が切れました。/valo status のコードで接続してください。'},401);
  if(request.method==='POST'&&path==='/api/kp/arena/ticket'){const t=await arenaTicket(env,owner);return t?response(t):response({error:'アリーナのKPは準備中です。'},503);}
  if(mahjongEast)return await mahjongEastApi(request,env,owner,response);
  if(path==='/api/kp/pachinko')return pachinkoApi(request,env,owner,response);
  if(pachinkoRecords)return await pachinkoRecordsApi(request,env,owner,response);
  // The report remains read-only. Operational reactivation is an explicit
  // one-time user action restricted to the server-linked Dolly KP account.
  // Do not infer permission from a Riot ID typed by the browser.
  const coachOwner=mapping.accounts.some(a=>a.discordUserId===owner.user&&a.riotId.toLowerCase()==='dolly#sdgs');
  const memberHistoryOwner=mapping.accounts.some(a=>a.discordUserId===owner.user&&
    ['aquatopia#toppy','abema#ttv','dolly#sdgs'].includes(a.riotId.toLowerCase()));
  if((request.method==='GET'&&['/api/kp/coach/practice/matches','/api/kp/coach/practice/review'].includes(path))||(request.method==='POST'&&path==='/api/kp/coach/practice/match')){
    const identity=await resolveCoachIdentity(env.DB,mapping,owner.user);
    if(identity.status!=='linked')return response({error:'本人のアカウント対応を確認してください。'},identity.status==='conflict'?409:404);
    try{
      const q=new URL(request.url).searchParams;
      if(request.method==='POST')return response(await savePracticeMatch(env.DB,mapping.guildId,identity,await readPrivateBody(request)));
      const privateRow=await ownPracticeRow(env.DB,mapping.guildId,identity,q.get('record')??'',path.endsWith('/matches')?(q.get('kind')??'record'):'record');
      if(await d1OptionalMode(env))return response({error:'D1節約モード中です。記録やメモの保存は利用できます。観察は時間を置いて確認してください。'},429);
      return response(path.endsWith('/matches')?await practiceMatches(env.DB,mapping.guildId,identity,q.get('record')??'',q.get('kind')??'record',q.get('cursor'),Date.now(),privateRow):await practiceReview(env.DB,mapping.guildId,identity,q.get('record')??'',q.get('previous'),Date.now(),privateRow));
    }catch(e){if(e instanceof PrivateRecordError)return response({error:e.message},e.status);throw e;}
  }
  if(['/api/kp/coach/practice/records','/api/kp/coach/notes'].includes(path)&&(request.method==='GET'||request.method==='POST')){
    const identity=await resolveCoachIdentity(env.DB,mapping,owner.user);
    if(identity.status!=='linked')return response({error:'本人のアカウント対応を確認してください。'},identity.status==='conflict'?409:404);
    const kind=path.endsWith('/notes')?'notes':'records';
    try{return response(request.method==='GET'?await readPrivateRecords(env.DB,mapping.guildId,identity.subjectId,kind,new URL(request.url).searchParams.get('cursor')):await savePrivateRecord(env.DB,mapping.guildId,identity.subjectId,kind,await readPrivateBody(request)));}
    catch(e){if(e instanceof PrivateRecordError)return response({error:e.message},e.status);throw e;}
  }
  // KP-session + server-verified owner; never trust browser supplied guild/team/owner.
  if(['/api/kp/coach/team/consent','/api/kp/coach/team/roster','/api/kp/coach/team/metrics','/api/kp/coach/team/pdca','/api/kp/coach/team/challenge','/api/kp/coach/team/status','/api/kp/coach/team/notification'].includes(path)){
    const identity=await resolveCoachIdentity(env.DB,mapping,owner.user);
    if(identity.status!=='linked')return response({error:'この表示は利用できません。'},404);
    try{
      if(path.endsWith('/consent')&&(request.method==='GET'||request.method==='POST'))
       return response(request.method==='GET'?
        await readCoachTeamConsent(env.DB,mapping.guildId,identity,owner.user):
        await saveCoachTeamConsent(env.DB,mapping.guildId,identity,owner.user,request));
      if(path.endsWith('/roster')&&request.method==='GET')
       return response(await coachTeamRoster(env.DB,mapping,identity,owner.user));
      if(path.endsWith('/notification')&&(request.method==='GET'||request.method==='POST'))
       return response(request.method==='GET'?
        await readCoachTeamNotice(env.DB,mapping.guildId,identity,owner.user):
        await saveCoachTeamNotice(env.DB,mapping.guildId,identity,owner.user,request));
      if(path.endsWith('/pdca')&&request.method==='GET')
       return response(await readTeamPdca(env.DB,mapping,identity,owner.user));
      if(path.endsWith('/challenge')&&request.method==='POST')
       return response(await writeTeamChallenge(env.DB,mapping,identity,owner.user,request));
      if(path.endsWith('/status')&&request.method==='POST')
       return response(await writeTeamSelfStatus(env.DB,mapping,identity,owner.user,request));
      if(path.endsWith('/metrics')&&request.method==='GET'){
       if(await d1OptionalMode(env))return response({error:'D1節約モード中です。時間を置いてから確認してください。'},429);
       return response(await coachAuthorizedPartyMetrics(env.DB,mapping,identity,owner.user));
      }
      return response({error:'未対応の操作です。'},405);
    }catch(e){if(e instanceof CoachTeamError)return response({error:e.message},e.status);throw e;}
  }
  // Team metrics are aggregate-only, explicitly opted-in and reauthorized at the end of every read.
  // Personal reports, execution notes and round events remain inaccessible through this route.
  if(path==='/api/kp/coach/settings'&&(request.method==='GET'||request.method==='POST')){
    const identity=await resolveCoachIdentity(env.DB,mapping,owner.user);
    if(identity.status!=='linked')return response({error:'本人のアカウント対応を確認してください。'},identity.status==='conflict'?409:404);
    try{return response({settings:request.method==='GET'?coachSharingSettings(identity):await saveCoachSharing(env.DB,mapping.guildId,identity,request)});}
    catch(e){if(e instanceof SharingError)return response({error:e.message},e.status);throw e;}
  }
  if(path==='/api/kp/coach/goals'&&(request.method==='GET'||request.method==='POST')){
    const identity=await resolveCoachIdentity(env.DB,mapping,owner.user);
    if(identity.status!=='linked')return response({error:'本人のアカウント対応を確認してください。'},identity.status==='conflict'?409:404);
    if(request.method==='GET')return response(await readCoachGoals(env.DB,mapping.guildId,identity.subjectId));
    try{return response(await saveCoachGoal(env.DB,mapping.guildId,identity.subjectId,await parseCoachGoal(request)));}
    catch(e){if(e instanceof GoalError)return response({error:e.message},e.status);throw e;}
  }
  if(request.method==='GET'&&path.startsWith('/api/kp/coach/')){
    if(path==='/api/kp/coach/rounds')return response({error:'表示方法が更新されました。ページを再読み込みしてください。'},410);
    if(path==='/api/kp/coach/directory')return response(await coachDirectory(env.DB,mapping));
    if(path==='/api/kp/coach/summary'||path==='/api/kp/coach/comparison'){
      const params=new URL(request.url).searchParams;
      const ids=path.endsWith('/summary')?[params.get('subject')??'']:(params.get('subjects')??'').split(',');
      try{const shared=await coachSharedSummaries(env.DB,mapping,ids,async()=>!await d1OptionalMode(env));return response(path.endsWith('/summary')?shared.summaries[0]:shared);}
      catch(e){if(e instanceof SharingError)return response({error:e.message},e.status);throw e;}
    }
    if(['/api/kp/coach/me','/api/kp/coach/member','/api/kp/coach/members/status'].includes(path)){
      const identity=await coachStep('IDENTITY',()=>resolveCoachIdentity(env.DB,mapping,owner.user));
      if(identity.status==='conflict')return response({identity:{status:'conflict'},error:'本人のアカウント対応を確認する必要があります。'},409);
      if(identity.status!=='linked')return path==='/api/kp/coach/member'?response({error:'この表示は利用できません。'},404):response({identity:publicCoachIdentity(identity),memberHistory:null,report:null,canStartMemberHistory:false});
      const person=path==='/api/kp/coach/member'?(new URL(request.url).searchParams.get('person')??''):identity.person;
      if(person!==identity.person&&!identity.accounts.some(a=>a.profile===person))return response({error:'この表示は利用できません。'},404);
      if(path!=='/api/kp/coach/members/status'&&await d1OptionalMode(env))return response({error:'D1節約モード中です。時間を置いてから確認してください。'},429);
      const goals=path==='/api/kp/coach/member'?undefined:await coachStep('GOALS',()=>readCoachGoals(env.DB,mapping.guildId,identity.subjectId));
      const practiceState=path==='/api/kp/coach/member'?undefined:await coachStep('PRACTICE',()=>privatePracticeState(env.DB,mapping.guildId,identity.subjectId));
      const coverage=await coachStep('COVERAGE',()=>coachMemberCoverage(env.DB,identity.accounts.map(a=>a.riotId)));
      if(path==='/api/kp/coach/members/status')return response({identity:publicCoachIdentity(identity),settings:coachSharingSettings(identity),practiceState,goals,memberHistory:coverage,canStartMemberHistory:memberHistoryOwner,canResume:coachOwner});
      const report=await coachStep('REPORT',async()=>{
        const raw=await readCoachMemberReport(env.DB,person,coverage,identity.accounts);
        // MMR snapshots (current tier / RR / last change / peak) come from the
        // HenrikDev v2 MMR endpoint, cached in D1 and refreshed when stale.
        // A failure here must never break the report; the fields stay unset
        // and the display keeps its not-acquired state.
        try{
          const key=env.HENRIK_API_KEY;
          const fetcher=key?async(path:string)=>{const res=await fetch('https://api.henrikdev.xyz'+path,{headers:{Authorization:key}});if(!res.ok)throw new Error('henrik_mmr_'+res.status);return res.json();}:null;
          const snapshots=await ensureCoachMmr(env.DB,identity.accounts,fetcher,Date.now());
          (raw as unknown as Record<string,unknown>).mmr=mmrReportView(identity.accounts,snapshots);
        }catch{/* MMR is additive; the report renders without it */}
        return projectCoachSelfReport(raw);
      });
      return path==='/api/kp/coach/member'?response(report):response({identity:publicCoachIdentity(identity),settings:coachSharingSettings(identity),report,practiceState,goals,memberHistory:coverage,canStartMemberHistory:memberHistoryOwner,canResume:coachOwner});
    }
  }
  if(request.method==='POST'&&path==='/api/kp/coach/members/start'){
    if(!memberHistoryOwner)return response({error:'本人の紐づけ済みKP口座のみが履歴収集を開始できる。'},403);
    if(await d1OptionalMode(env))return response({error:'D1節約モード中のため開始できない。'},429);
    const result=await enableAllMemberArchive(env.DB);
    invalidateCoachRoundReport(env.DB);
    return response({status:'enabled',enabled:result.enabled,personsCount:result.persons.length,
      note:'各登録者のHenrik履歴で確認できる試合を段階的に収集。API側にない試合は完全保証できない。'});
  }
  if(request.method==='POST'&&path==='/api/kp/coach/members/pause'){
    if(!memberHistoryOwner)return response({error:'本人の紐づけ済みKP口座のみが履歴の追加収集を停止できる。'},403);
    const result=await pauseAllMemberArchive(env.DB);
    invalidateCoachRoundReport(env.DB);
    return response({status:'paused',...result,note:'次回から履歴の追加取得を停止。保存済み戦績と通常の速報・KPは維持する。'});
  }
  if(request.method==='POST'&&path==='/api/kp/coach/backfill/resume'){
    if(!coachOwner)return response({error:'VDK本人の連携口座からのみ再開できる。'},403);
    if(await d1OptionalMode(env))return response({error:'D1節約モード中のため再開できない。'},429);
    const result=await resumeVdkRoundBackfill(env.DB);
    if(result==='not_opted_in')return response({error:'過去に許可された補完設定がない。管理者による初回設定が必要だ。'},409);
    invalidateCoachRoundReport(env.DB);
    return response({status:result,note:'既存の5分間隔で、保存済みVDK競技試合のみを補完する。'});
  }
  if(path==='/api/kp/duels/spectator-lobby'){
   if(request.method!=='GET')return response({error:'未対応の操作です。'},405);
   if(await d1OptionalMode(env))return response({error:'D1節約モード中です。'},429);
   try{return response(await listSpectatorMatches(env,mapping,owner.user));}
   catch(e){if(e instanceof SpectatorAccessError)return response({error:'観戦する権限がありません。'},403);throw e;}
  }
  if(path==='/api/kp/duels/spectate'){
   if(request.method!=='GET')return response({error:'未対応の操作です。'},405);
   if(await d1OptionalMode(env))return response({error:'D1節約モード中です。'},429);
   const query=new URL(request.url).searchParams;
   const revision=query.get('version');
   if(revision!==null&&!/^(0|[1-9][0-9]{0,9})$/.test(revision))return response({error:'更新番号が不正です。'},400);
   try{return response(await readSpectatorMatch(env,mapping,owner.user,query.get('id')??'',revision===null?null:Number(revision)));}
   catch(e){if(e instanceof SpectatorAccessError)return response({error:'対象の試合は参照できません。'},e.status);throw e;}
  }
  if(path==='/api/kp/duels/spectator-preview'){
    // Authenticated owner session and verified guild mapping already required above.
    // Participant-only; never a public spectating endpoint.
    if(request.method!=='GET')return response({error:'未対応の操作です。'},405);
    const query=new URL(request.url).searchParams;
    const id=query.get('id')??'';
    const revision=query.get('version');
    if(revision!==null&&!/^(0|[1-9][0-9]{0,9})$/.test(revision))return response({error:'更新番号が不正です。'},400);
    try{
      return response(await boardDuelParticipantPreview(env,mapping.guildId,owner.user,id,revision===null?null:Number(revision)));
    }catch{
      return response({error:'対象の試合は参照できません。'},404);
    }
  }
  if(request.method==='GET'&&path==='/api/kp/duels/events'){
   // The same Bearer KP session and member authorization above protect this
   // stream. Eligible primary accounts receive all-match version hints, never secret hands or KP,
   // are sent. No additional D1 schema or per-event database reads.
   if(!env.RACE_BROADCAST)return response({error:'Real-time notifications unavailable; polling remains active.'},503);
   const hub=env.RACE_BROADCAST.get(env.RACE_BROADCAST.idFromName('duel:'+mapping.guildId));
   const stream=await hub.fetch('https://internal/duel/subscribe',{
    method:'POST',body:JSON.stringify({user:owner.user,observer:await isEligibleMainSpectator(env,mapping,owner.user)})
   });
   return new Response(stream.body,{status:stream.status,headers:{
    ...Object.fromEntries(stream.headers),...headers,'Cache-Control':'no-cache, no-transform'
   }});
  }
  // Public theme contains no member IDs or D1 data; KP authentication still applies.
  if(path==='/api/kp/duels/season/event'){
   if(request.method!=='GET')return response({error:'未対応の操作です。'},405);
   return response({event:duelSeasonEvent()});
  }
  if(path==='/api/kp/duels/season/archive'){
   if(request.method!=='GET')return response({error:'未対応の操作です。'},405);
   if(!await privateCasinoAllowed(env,mapping.guildId,owner.user))
    return response({error:'運営者以外は閲覧できません。'},403);
   if(await d1OptionalMode(env))
    return response({error:'D1節約モード中のため確定シーズン履歴は取得できません。'},429);
   return response(await listDuelSeasonArchive(env,mapping.guildId));
  }
  if(path==='/api/kp/duels/season'){
   if(request.method!=='GET')return response({error:'未対応の操作です。'},405);
   if(!await privateCasinoAllowed(env,mapping.guildId,owner.user))return response({error:'運営者以外は閲覧できません。'},403);
   if(await d1OptionalMode(env))return response({error:'D1節約モード中のためシーズン順位は取得できません。'},429);
   return response(await duelSeasonRead(env,mapping.guildId));
  }
  if(path==='/api/kp/duels/operations/access'){
   if(request.method!=='GET')return response({error:'未対応の操作です。'},405);
   return response({available:await privateCasinoAllowed(env,mapping.guildId,owner.user)});
  }
  if(path==='/api/kp/duels/operations'||path==='/api/kp/duels/operations/export'){
   if(request.method!=='GET')return response({error:'未対応の操作です。'},405);
   if(!await privateCasinoAllowed(env,mapping.guildId,owner.user))return response({error:'運営者以外は閲覧できません。'},403);
   if(await d1OptionalMode(env))return response({error:'D1節約モード中です。運営監査を一時停止しています。'},429);
   return response(path.endsWith('/export')?
     await duelPreservationExport(env,mapping.guildId):
     await duelOperationsAudit(env,mapping.guildId));
  }
  if(path==='/api/kp/duels/pve/build'){
   if(request.method==='GET')return response({build:await readPveBuild(env,mapping.guildId,owner.user)});
   if(request.method!=='POST')return response({error:'未対応の操作です。'},405);
   const text=await request.text();
   if(text.length>512)return response({error:'入力が長すぎます。'},400);
   return response(await savePveBuild(env,mapping.guildId,owner.user,JSON.parse(text)));
  }
  if(path==='/api/kp/duels/history'){
   if(request.method!=='GET')return response({error:'未対応の操作です。'},405);
   const q=new URL(request.url).searchParams;
   return response(await duelHistoryRead(env,mapping.guildId,owner.user,{mode:q.get('mode')??'all',game:q.get('game')??'all'}));
  }
  if(request.method==='GET'&&path==='/api/kp/duels/rewards')return response(await duelRewardProfile(env,mapping.guildId,owner.user));
  if(path==='/api/kp/duels/pve')return serverPveApi(request,env,mapping,owner.user,headers);
  if(path==='/api/kp/duels')return boardDuelApi(request,env,mapping,owner.user,headers,deferPostCommit);
  if(path.startsWith('/api/kp/steam/')){const r=await steamApi(request,env,owner,token!);return new Response(r.body,{status:r.status,headers:{...Object.fromEntries(r.headers),...headers}});}
  if(path.startsWith('/api/kp/hoyo/')){const r=await hoyoApi(request,env,owner);return new Response(r.body,{status:r.status,headers:{...Object.fromEntries(r.headers),...headers}});}
  if(request.method==='POST'&&path==='/api/kp/logout'){await revokeKpSession(env,token!);return response({disconnected:true});}
  if(request.method==='GET'&&path==='/api/kp/private/race'){
   if(!await privateCasinoAllowed(env,mapping.guildId,owner.user))return response({error:'この操作は利用できません。'},403);
   const view=await racingView(env,mapping);
   if(view.open.festival)return response({error:'祭りレースは先読みできません。全員同じ一発勝負です。'},403);
   const card=raceCard(view.open.id,undefined,view.open.entries),seed=await raceSeed(env,mapping.guildId,view.open.id),result=raceResult(card,seed.seed),odds=raceOdds(card);
   return response({id:card.id,name:card.name,closeAt:card.closeAt,hash:seed.hash,order:result.order.map((n:number)=>({number:n,name:card.horses.find((h:{number:number})=>h.number===n)?.name,win:odds.win[n],place:odds.place[n]}))});
  }
  const names=()=>memberNames(env,mapping.guildId,new Map(mapping.accounts.map(a=>[a.discordUserId,configuredPlayers.find(p=>p.riotId.toLowerCase()===a.riotId.toLowerCase())?.name??a.riotId.split('#')[0]])));
  if(request.method==='GET'&&path==='/api/kp/private/casino'){
   if(!await privateCasinoAllowed(env,mapping.guildId,owner.user))return response({error:'この操作は利用できません。'},403);
   return response(await casinoReview(env,mapping.guildId,await names(),Number(new URL(request.url).searchParams.get('days')??7)));
  }
  if(request.method==='GET'&&path==='/api/kp/private/mahjong'){
   if(!await privateCasinoAllowed(env,mapping.guildId,owner.user))return response({error:'この操作は利用できません。'},403);
   if(!mahjongEastAvailable(env)||!env.MAHJONG_EAST_MATCH)return response({error:'麻雀の正式卓は準備中です。'},404);
   const rows=(await env.DB.prepare("SELECT user,COUNT(*) AS n,MAX(closed_at) AS at FROM (SELECT user,closed_at FROM mahjong_east_matches WHERE guild=?1 AND status='settled' UNION ALL SELECT user,closed_at FROM mahjong_hanchan_matches WHERE guild=?1 AND status='settled') GROUP BY user ORDER BY at DESC LIMIT 60").bind(mapping.guildId).all<{user:string;n:number;at:number}>()).results;
   const known=await names(),members=rows.map(r=>({user:r.user,name:known.get(r.user)??'メンバー',matches:Number(r.n),at:Number(r.at)})),asked=new URL(request.url).searchParams.get('member');
   if(asked===null)return response({members});
   const member=members.find(m=>m.user===asked);if(!member)return response({error:'このメンバーの対局は見つかりません。'},404);
   return response({member,...await reviewTable(env,mapping.guildId,member.user)});
  }
  if(request.method==='GET'&&path==='/api/kp/feed'){
   // Soft D1 safety mode skips OPTIONAL community histories only.
   // Wallets, bets, cron settlements and public /kp ranking remain live.
   if(await d1OptionalMode(env))return response({unchanged:true,conserve:true});
   // Authorization above is required even for unchanged feeds. The client
   // polls every five seconds, but the forty latest actions need no re-read
   // when no new operation was committed since its previous response.
   const revision=await feedRevision(env);
   const since=new URL(request.url).searchParams.get('revision');
   if(since!==null&&/^\d{1,16}$/.test(since)&&Number(since)===revision)
    return response({unchanged:true,revision});
   const known=await names();
   return response({...await communityFeed(env,mapping.guildId,known),...await recentWins(env,mapping.guildId,known).catch(()=>({wins:[],losses:[]})),news:await latestTableNews(env,mapping.guildId,known).catch(()=>[]),funds:await fundBoard(env,mapping.guildId,known,owner.user).catch(()=>[]),revision});
  }
  if(request.method==='POST'&&path==='/api/kp/unite'){
   const text=await request.text();if(text.length>200)return response({error:'入力が長すぎます。'},400);
   return response({unite:await linkOwnUnite(env,mapping.guildId,owner.user,JSON.parse(text)?.trainer)});
  }
  if(request.method==='GET'&&path==='/api/kp/funds')return response(await fundPage(env,mapping.guildId,await names(),owner.user));
  if(request.method==='POST'&&path==='/api/kp/funds'){
   const text=await request.text();if(text.length>1024)return response({error:'入力が長すぎます。'},400);
   const body=JSON.parse(text);
   if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(body.id??'')))return response({error:'募集の内容が不正です。'},400);
   await startFund(env,mapping.guildId,owner.user,shortId(body.id),{title:body.title,goal:body.goal,days:body.days});
   return response(await fundPage(env,mapping.guildId,await names(),owner.user));
  }
  if(request.method==='GET'&&path==='/api/kp/trend'){
   if(await d1OptionalMode(env))return Response.json({error:'D1節約モード中です。資産推移は次のリセット後に確認できます。'},{status:429,headers:{...headers,'Retry-After':'120'}});
   return response(await kpTrend(env,mapping.guildId,await names(),Number(new URL(request.url).searchParams.get('days')??7)));
  }
  if(request.method==='GET'&&path==='/api/kp/relics'){
   // Called only when the relic screen opens. No new cron or D1 scan on regular wallet polling.
   const steam=await env.DB.prepare(STEAM_RELIC_LIST_SQL)
    .bind(...steamRelicListParams(steamRelicDay(),mapping.guildId,owner.user)).all<SteamRelicEvidence>().then(r=>r.results).catch(()=>[]);
   const row=await env.DB.prepare('SELECT data FROM kp_state WHERE guild=? AND user=?').bind(mapping.guildId,owner.user).first<{data:string}>();
   const ownedState=JSON.parse(row?.data??'{}') as {relics?:RelicCollection};
   // Indexed member lookup, only on explicit relic screen open. The game index
   // always comes from the server-owned Spike profile, never the client.
   const spikeProfile=await env.DB.prepare(`SELECT CAST(json_extract(s.data,'$.games') AS INTEGER) AS games
    FROM kp_accounts a JOIN spike_profiles s ON s.guild=a.guild AND s.puuid=a.puuid AND s.user=a.user
    WHERE a.guild=? AND a.user=?`).bind(mapping.guildId,owner.user)
    .first<{games:number}>().catch(()=>null);
   const spikeGamesBefore=Number.isSafeInteger(spikeProfile?.games)&&Number(spikeProfile?.games)>=0?Number(spikeProfile?.games):0;
    const level=summonLevel(ownedState.relics?.totalSummons??0);
   const nativeModes=new Set(['casino','market','racing','mleague']); // retained for UI grouping
   const currentDay=new Date().toISOString().slice(0,10);
   const usedToday=ownedState.relics?.dailyNativeBonus?.day===currentDay?ownedState.relics.dailyNativeBonus.amount:0;
   const logs=(await env.DB.prepare('SELECT id,mode,base,bonus,details,at FROM relic_effect_logs WHERE guild=? AND user=? ORDER BY at DESC,id DESC LIMIT 30').bind(mapping.guildId,owner.user).all<{id:string;mode:string;base:number;bonus:number;details:string;at:number}>().then(r=>r.results).catch(()=>[])).map(entry=>{
    let detail:{lines?:unknown[];sets?:unknown[];resonance?:number;spikeOpening?:{game:number;multiplier:number;flatPerRelic:number;eligible:number}}={};
    try{detail=JSON.parse(entry.details);}catch{}
    return {id:entry.id,mode:entry.mode,amount:entry.base,bonus:entry.bonus,at:entry.at,origin:'verified',lines:detail.lines??[],sets:detail.sets??[],resonance:detail.resonance??0,spikeOpening:detail.spikeOpening??null};
   });
   const ownEconomy=await personalVerifiedRelicStats(env.DB,mapping.guildId,owner.user).catch(()=>null);
   const guildEconomy=await guildVerifiedRelicStats(env.DB,mapping.guildId);
   const diagnosis=diagnoseRelicBuild(ownedState.relics as RelicCollection|undefined);
   const relicMarket=await activeRelicListings(env,mapping.guildId);
   const personalEconomy={nativeTotal:ownedState.relics?.nativeEarned??0,nativeCount:ownedState.relics?.nativeCount??0,
    verifiedTotal:ownEconomy?.total??0,verifiedCount:ownEconomy?.n??0,
    summonSpent:(ownedState.relics?.totalSummons??0)*200,
    mutationCount:ownedState.relics?.mutatedCount??0,foilCount:ownedState.relics?.foilCount??0,
    guild:{players:guildEconomy?.players??0,verifiedTotal:guildEconomy?.total??0,verifiedCount:guildEconomy?.n??0}};
   const previewModes=['competitive','unrated','swiftplay','spikerush','teamdeathmatch','escalation','deathmatch','skirmish','racing','casino','market','mleague','quiz','voice','mahjong','unite','steam','loop','dmchallenge'];
   const previewAmounts=(mode:string)=>mode==='spikerush'?[20,40,100,500]:mode==='loop'?[1000,50000,300000]:mode==='dmchallenge'?[5000]:[100,500,900,5000];
   // Computed from the exact same pure function as real KP payouts, with no extra DB queries.
   const previews=previewModes.flatMap(mode=>previewAmounts(mode).map(amount=>({
    mode,amount,...evaluateRelicBonus(ownedState.relics as RelicCollection|undefined,mode,{amount,win:true,...mode==='spikerush'?{spikeGamesBefore}:{}},0)
   })));
   return response({price:200,steam,steamPools:STEAM_RELIC_POOL_GRADES.map(grade=>({grade,variants:steamRelicPool(grade)})),unite:Object.entries(UNITE).map(([id,d])=>({id,name:d.name,power:d.power,condition:id.startsWith('unite.career_')?'累計'+d.wins+'勝':d.wins+'連勝'})),steamTiers:STEAM_RELIC_TIERS,level,
    rates:rarityRatesForLevel(level),maxRates:rarityRatesForLevel(10),ratesByLevel:Array.from({length:10},(_,i)=>rarityRatesForLevel(i+1)),
    modeNames:RELIC_MODE_NAMES,catalog:ALL_NORMAL_RELICS,consumableCatalog:NORMAL_CONSUMABLES,relicMarket,exchange:{yields:SHARD_YIELDS,prices:SHARD_PRICES,horseVoucherPrice:MY_HORSE_VOUCHER_PRICE},milestones:SUMMON_MILESTONES,previews,spikeGamesBefore,diagnosis,externalLogs:logs,presets:listRelicPresets(ownedState.relics),economy:personalEconomy,lastNativeEffect:ownedState.relics?.lastNativeEffect??null,nativeRemaining:null});
  }
  if(request.method==='GET'&&path==='/api/kp/state'&&new URL(request.url).searchParams.get('view')==='brain')
   return response(await readBrainStats(env,mapping.guildId,owner.user));
  if(request.method==='GET'&&path==='/api/kp/state'&&new URL(request.url).searchParams.get('view')==='casino')
   return response({casinoView:await casinoView(env,mapping.guildId,owner.user)});
  if(request.method==='GET'&&path==='/api/kp/state')return response(await readKpState(env,mapping,owner.user));
  // 監視状態: members only, aggregates only.
  if(request.method==='GET'&&path==='/api/kp/health')return response(await healthReport(env,mapping.guildId));
  if(request.method==='GET'&&path==='/api/kp/items')return response(await itemsOf(env,mapping.guildId,owner.user));
  if(request.method==='GET'&&path==='/api/kp/pulse')return response({pulse:await kpPulse(env,mapping.guildId,owner.user)});
  // A recovery check must not execute a previously submitted payment.
  // A missing receipt is inconclusive (in-flight or a special operation); never treat it as a rejection.
  if(request.method==='POST'&&path==='/api/kp/operation/receipt'){
   const text=await request.text();if(text.length>4096)return response({error:'入力が長すぎます。'},400);
   let body;try{body=JSON.parse(text);}catch{return response({error:'操作内容が不正です。'},400);}
   if(!body||typeof body.id!=='string'||!(/^[a-zA-Z0-9-]{16,80}$/).test(body.id)||typeof body.action!=='string'||!body.args||typeof body.args!=='object'||Array.isArray(body.args))return response({error:'操作内容が不正です。'},400);
   if(body.owner!=null&&body.owner!==owner.user)return response({status:'conflict'},409);
   const prior=await env.DB.prepare('SELECT request_hash FROM kp_operations WHERE guild=? AND user=? AND id=?').bind(mapping.guildId,owner.user,body.id).first<{request_hash:string}>();
   if(!prior)return response({status:'unknown'});
   const hash=await kpHash(JSON.stringify({action:body.action,args:body.args}));
   if(prior.request_hash!==hash)return response({status:'conflict'},409);
   return response({status:'committed'});
  }
  if(request.method==='POST'&&path==='/api/kp/operation'){
   const text=await request.text();if(text.length>4096)return response({error:'入力が長すぎます。'},400);
   const body=JSON.parse(text);if(typeof body.id!=='string'||typeof body.action!=='string'||!body.args||typeof body.args!=='object'||Array.isArray(body.args))return response({error:'操作内容が不正です。'},400);
   if(body.owner!=null&&body.owner!==owner.user)return response({error:'操作の口座が一致しません。'},409);
   // A casino round reads its account while the budget is being counted; nothing is drawn or settled until it is allowed.
   const reads=walletCasinoActions.has(body.action)&&/^[a-zA-Z0-9-]{16,80}$/.test(body.id)?casinoReads(env,mapping.guildId,owner.user,body.id,body.action):undefined;
   reads?.catch(()=>{});
   if(!await allowedKpOperation(env,mapping.guildId,owner.user)){
    // Return the exact persisted receipt during a quota burst. This is a
    // read-only lookup; never reroll or charge a second time.
    const prior=await env.DB.prepare('SELECT request_hash,response FROM kp_operations WHERE guild=? AND user=? AND id=?')
     .bind(mapping.guildId,owner.user,body.id).first<{request_hash:string;response:string}>();
    if(prior&&prior.request_hash===await kpHash(JSON.stringify({action:body.action,args:body.args})))
     return response(JSON.parse(prior.response));
    // The operation has not been accepted: the client must not retain a
    // phantom "payment pending" that locks all subsequent play.
    return response({error:'操作回数が多すぎます。1分後に再試行してください。',retryable:false},429);
   }
   const result=await operateKp(env,mapping,owner.user,body.id,body.action,body.args,deferPostCommit,reads);
   if(body.casinoView===true&&walletCasinoActions.has(body.action)&&
      (result as {result?:{done?:unknown}}).result?.done!==null){
    try{return response({...result,casinoView:await casinoView(env,mapping.guildId,owner.user,body.action)});}
    catch{/* Already committed. Return the receipt and let the client refresh. */}
   }
   return response(result);
  }
  return response({error:'Not found'},404);
 }catch(error){
  // A read-only coaching request must never suggest a KP payment or wallet
  // refresh. Only a fixed category enters logs; identifiers, SQL and tokens do not.
  if(request.method==='GET'&&new URL(request.url).pathname.startsWith('/api/kp/coach/')){
   const reason=error instanceof Error&&'cause' in error&&error.cause instanceof Error?error.cause.message:error instanceof Error?error.message:'';
   const step=error&&typeof error==='object'&&'coachReadStep' in error?String(error.coachReadStep):'UNEXPECTED';
   const safeStep=['IDENTITY','GOALS','PRACTICE','COVERAGE','REPORT'].includes(step)?step:'UNEXPECTED';
   console.warn('coach_read_failed',safeStep,/query result exceeded|maximum response size|too large|out of memory|too many resources|resource limit/i.test(reason)?'resource':'internal');
   return response({error:'コーチングの分析情報を読み込めませんでした。KP残高とは関係ありません。診断コード：COACH_'+safeStep,code:'COACH_'+safeStep},503);
  }
  const message=error instanceof Error?error.message:'';
  return response({retryable:!(/[ぁ-んァ-ヶ一-龯]/.test(message)&&!message.includes('SQL')),error:/[ぁ-んァ-ヶ一-龯]/.test(message)&&!message.includes('SQL')?message:message.includes('relic_market_sold')?'出品の状態が変わったため購入・取り下げできません。再読み込みしてください。':message.includes('directive_transfer_conflict')?'指令の状態が変わりました。再読み込みしてください。':message.includes('kp_directive_active')||message.includes('kp_directives.guild, kp_directives.target')?'その相手の未達成指令は2件までです。':message.includes('fund_closed')?'この募集は終わりました。KPは減っていません。':message.includes('kp_horse_limit')?'持てる馬は3頭までです。':message.includes('kp_crowns')?'その枠は埋まりました。もう一度お試しください。':message.includes('kp_horse_not_sellable')?'売れる馬が見つかりません。':'処理を確認できませんでした。残高を更新して確認してください。'},400);
 }
}
