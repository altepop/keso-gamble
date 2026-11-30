// @ts-expect-error Shared browser quote arithmetic.
import {stockOrderQuote,STOCK_ORDER_VERSION,STOCK_PRICE_SCALE} from '../../../js/stock-order.js';
// One server market per guild. Quotes, dividends, lots and benefits never use the demo PRNG.
import type {KpEnv} from './kp.ts';
import {availableStockNewsTables} from './stock-news-sources.ts';
// @ts-expect-error Shared fictional event schedule.
import {VDK_CRASH_START,VDK_IPO_AT,vdkEventPrice,stockTradeRestriction} from '../../../js/vdk-bankruptcy.js';
// @ts-expect-error Shared pure browser engine.
import {MARKET,advanceMarket} from '../../../js/engine.js';
interface Stock {id:string;name:string;initialPrice:number}
const STOCKS=MARKET as Stock[];
const IDS=STOCKS.map(s=>s.id);
// A day's news can move a stock at most this far (bps); the luck stocks move with every game, so they get more room.
const DAY_BUDGET:Record<string,number>={msum:800,tnkn:800,vdk:800};
export const STOCK_INTERVAL=5*60_000,STOCK_HOLD=86400000,DIVIDEND_CAP=500;
// One-off fictional GODO market event, confined to KESO TOWN and a fixed JST window.
export const GODO_EVENT_GUILD='606131625084059674';
export const GODO_EVENT_START=Date.UTC(2026,10,25,6,40); // Nov 25 15:40 JST
export const GODO_EVENT_END=Date.UTC(2026,10,28,6,40); // Nov 28 15:40 JST
const GODO_TARGET=10500,GODO_FINAL_WINDOW=60*60_000;
export function godoEventQuote(before:number,normal:number,initial:number,begin:number,now:number):number{
 if(now<begin||now<GODO_EVENT_START||now>=GODO_EVENT_END)return normal;
 const finish=GODO_EVENT_END-GODO_FINAL_WINDOW;
 if(now>=finish)return Math.max(10000,Math.min(10999,normal));
 const p=Math.max(0,Math.min(1,(now-begin)/Math.max(1,finish-begin)));
 const trend=initial+(GODO_TARGET-initial)*p;
 // Five alternating waves, tapered at both ends. Keep ordinary noise/news and
 // trade impacts; nudge toward the reference by at most 0.75% per regular tick.
 const reference=trend*(1+0.075*Math.sin(10*Math.PI*p)*Math.sin(Math.PI*p));
 const limit=Math.max(1,Math.round(before*0.0075));
 const adjustment=Math.max(-limit,Math.min(limit,Math.round((reference-normal)*0.22)));
 return Math.max(20,Math.min(10000000,normal+adjustment));
}
// Continue the first phase without moving its original milestone. Anchor phase 2
// to the actual first quote after Nov 28; do not reset any existing holdings.
export const GODO_CHRISTMAS_END=Date.UTC(2026,11,25,15); // Dec 26 00:00 JST
export function godoChristmasQuote(before:number,normal:number,initial:number,begin:number,now:number):number{
 if(now<begin||now<GODO_EVENT_END||now>=GODO_CHRISTMAS_END)return normal;
 const finish=GODO_CHRISTMAS_END-GODO_FINAL_WINDOW;
 if(now>=finish)return Math.max(20000,Math.min(20200,normal));
 const p=Math.max(0,Math.min(1,(now-begin)/Math.max(1,finish-begin)));
 const trend=initial+(20000-initial)*p;
 // Six multi-day waves with pullbacks, plus normal market noise and news.
 const reference=trend*(1+0.085*Math.sin(12*Math.PI*p)*Math.sin(Math.PI*p));
 const limit=Math.max(1,Math.round(before*0.0035));
 const adjustment=Math.max(-limit,Math.min(limit,Math.round((reference-normal)*0.12)));
 return Math.max(20,Math.min(10000000,normal+adjustment));
}
// Temporary fictional market stabilization; shared by all holders of these symbols.
export const STOCK_STABILITY_START=Date.UTC(2026,10,30,3);
export const STOCK_STABILITY_END=GODO_CHRISTMAS_END;
export function stabilizeStockTick(guild:string,symbol:string,before:number,normal:number,now:number):number{
 if(guild!==GODO_EVENT_GUILD||now<STOCK_STABILITY_START||now>=STOCK_STABILITY_END||!['godo','koba'].includes(symbol))return normal;
 // Keep the existing final GODO event target band authoritative.
 if(symbol==='godo'&&now>=GODO_CHRISTMAS_END-GODO_FINAL_WINDOW)return normal;
 // Bound only regular downward ticks, not trade execution or operator shocks.
 return Math.max(normal,Math.ceil(before*995/1000));
}
export interface Market {guild:string;version:number;prices:Record<string,number>;history:Record<string,number[]>;at:number;startedAt:number;token:string}
export interface StockBenefits {eligibleValue:number;percent:number;heldHours:number}
interface RawMarket {guild:string;version:number;prices:string;history:string;at:number;started_at:number;token:string}
// D1 Insights 2026-11-07: alert lookups repeatedly scanned historic rows
// (about 70k + 29k Rows read / 24h). These covering indexes preserve the
// exact MAX(at) cooldown and UTC-day COUNT semantics without a query rewrite.
export const STOCK_ANNOUNCEMENT_LAST_INDEX_SQL='CREATE INDEX IF NOT EXISTS stock_announcements_latest ON stock_announcements(guild,symbol,at DESC)';
export const STOCK_ANNOUNCEMENT_DAY_INDEX_SQL='CREATE INDEX IF NOT EXISTS stock_announcements_day ON stock_announcements(guild,at)';
const ready=new WeakSet<object>();
// Coalesce concurrent cold-start schema checks on the same D1 binding.
// No cross-isolate cache: migrations and external writes remain authoritative.
const initializing=new WeakMap<object,Promise<void>>();
// A stock listed after the market started trades from its listing price; the next tick saves it.
const parse=(r:RawMarket):Market=>{
 const prices=JSON.parse(r.prices),history=JSON.parse(r.history);
 for(const s of STOCKS)if(!Number.isSafeInteger(prices[s.id])){prices[s.id]=s.initialPrice;history[s.id]=[s.initialPrice];}
 return {guild:r.guild,version:r.version,prices,history,at:r.at,startedAt:r.started_at,token:r.token};
};
export function stockDiscount(base:number,percent:number){
 if(!Number.isSafeInteger(base)||base<0||![0,3,5].includes(percent))throw Error('Invalid stock discount');
 const saved=Math.min(2000,Math.floor(base*percent/100));return {base,percent,saved,paid:base-saved};
}
export async function ensureStocks(env:KpEnv){
 if(ready.has(env.DB))return;
 const existing=initializing.get(env.DB);
 if(existing)return existing;
 const task=Promise.resolve(env.DB.batch([
 `CREATE TABLE IF NOT EXISTS stock_markets(guild TEXT PRIMARY KEY,version INTEGER NOT NULL,prices TEXT NOT NULL,history TEXT NOT NULL,at INTEGER NOT NULL,started_at INTEGER NOT NULL,token TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS stock_order_quotes(guild TEXT NOT NULL,symbol TEXT NOT NULL,units INTEGER NOT NULL,tick_at INTEGER NOT NULL,PRIMARY KEY(guild,symbol))`,
 `CREATE TABLE IF NOT EXISTS stock_accounts(guild TEXT NOT NULL,user TEXT NOT NULL,source_version INTEGER NOT NULL,holdings TEXT NOT NULL,old_value INTEGER NOT NULL,new_value INTEGER NOT NULL,refund INTEGER NOT NULL CHECK(refund>=0),at INTEGER NOT NULL,PRIMARY KEY(guild,user))`,
 `CREATE TABLE IF NOT EXISTS stock_lots(id TEXT PRIMARY KEY,guild TEXT NOT NULL,user TEXT NOT NULL,symbol TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity>=0),remaining INTEGER NOT NULL CHECK(remaining BETWEEN 0 AND quantity),price INTEGER NOT NULL CHECK(price>0),at INTEGER NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS stock_lots_owner ON stock_lots(guild,user,symbol,at,id)`,
 `CREATE TABLE IF NOT EXISTS stock_trades(id TEXT PRIMARY KEY,guild TEXT NOT NULL,user TEXT NOT NULL,symbol TEXT NOT NULL,side TEXT NOT NULL CHECK(side IN ('buy','sell')),quantity INTEGER NOT NULL CHECK(quantity>0),price INTEGER NOT NULL,at INTEGER NOT NULL)`,
 // Five-minute stock market scans use guild + event time, not account-owner primary keys.
 // Without these indexes, each tick can scan the full historical ledger/operation tables.
 `CREATE INDEX IF NOT EXISTS kp_ledger_guild_at ON kp_ledger(guild,at)`,
 `CREATE INDEX IF NOT EXISTS kp_operations_guild_at ON kp_operations(guild,at)`,
 // Only settlement operations produce racing market news; avoid expanding JSON from
 // unrelated casino, trade and other operations on every five-minute tick.
 `CREATE INDEX IF NOT EXISTS kp_operations_race_news ON kp_operations(guild,at) WHERE substr(lower(id),1,12)='race-settle:'`,
 `CREATE INDEX IF NOT EXISTS kp_events_guild_at ON kp_events(guild,at)`,
 `CREATE INDEX IF NOT EXISTS stock_trades_guild_at ON stock_trades(guild,at)`,
 `CREATE TABLE IF NOT EXISTS stock_sale_lots(sale TEXT NOT NULL,lot TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity>0),PRIMARY KEY(sale,lot))`,
 `CREATE TABLE IF NOT EXISTS stock_dividend_days(guild TEXT NOT NULL,day TEXT NOT NULL,prices TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(guild,day))`,
 // Separate completion marker: a previous release could save a dividend-day snapshot
 // but fail while crediting the wallets. Never mistake that snapshot for completion.
 `CREATE TABLE IF NOT EXISTS stock_dividend_runs(guild TEXT NOT NULL,day TEXT NOT NULL,PRIMARY KEY(guild,day))`,
 `CREATE TABLE IF NOT EXISTS stock_dividends(guild TEXT NOT NULL,user TEXT NOT NULL,day TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 500),eligible_value INTEGER NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(guild,user,day))`,
 `CREATE TABLE IF NOT EXISTS stock_news(guild TEXT NOT NULL,id TEXT NOT NULL,symbol TEXT NOT NULL,label TEXT NOT NULL,bps INTEGER NOT NULL,at INTEGER NOT NULL,applied_version INTEGER,applied_bps INTEGER NOT NULL DEFAULT 0,applied_at INTEGER,PRIMARY KEY(guild,id))`,
 `CREATE INDEX IF NOT EXISTS stock_news_pending ON stock_news(guild,applied_version,at)`,
 // The per-symbol daily impact budget used to scan *all historical news*
 // once per tick (539 rows/query in the 2026-11-01 13:55 D1 Insights).
 // Range on applied_at limits reads to today's events, with the remaining
 // GROUP BY fields inside a covering index; old history is not deleted.
 `CREATE INDEX IF NOT EXISTS stock_news_daily_budget ON stock_news(guild,applied_at,symbol,applied_bps,id)`,
 // Most applied news carry 0 bps once a symbol's budget is spent (fortune news arrives every tick), so the
 // budget sum reads only today's non-zero rows (455 rows/tick read on 2026-11-03 before this index).
 `CREATE INDEX IF NOT EXISTS stock_news_daily_used ON stock_news(guild,applied_at,symbol,applied_bps,id) WHERE applied_bps!=0`,
 // A partial time-sorted index supports the 12 newest public headlines without
 // scanning and sorting every historical market event on each wallet refresh.
 `CREATE INDEX IF NOT EXISTS stock_news_recent_public ON stock_news(guild,at DESC,id DESC) WHERE applied_version IS NOT NULL AND applied_bps!=0`,
 `CREATE TABLE IF NOT EXISTS stock_vdk_bankruptcy(guild TEXT PRIMARY KEY,begin_at INTEGER NOT NULL,start_price INTEGER NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS stock_godo_event_20261125(guild TEXT PRIMARY KEY,begin_at INTEGER NOT NULL,start_price INTEGER NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS stock_godo_event_20261225(guild TEXT PRIMARY KEY,begin_at INTEGER NOT NULL,start_price INTEGER NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS stock_ticks(guild TEXT NOT NULL,version INTEGER NOT NULL,prices TEXT NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(guild,version))`,
 `CREATE TABLE IF NOT EXISTS stock_announcements(guild TEXT NOT NULL,symbol TEXT NOT NULL,slot INTEGER NOT NULL,at INTEGER NOT NULL,PRIMARY KEY(guild,symbol,slot))`,
 STOCK_ANNOUNCEMENT_LAST_INDEX_SQL,
 STOCK_ANNOUNCEMENT_DAY_INDEX_SQL,
 `CREATE TABLE IF NOT EXISTS kp_posts(id TEXT PRIMARY KEY,body TEXT NOT NULL,at INTEGER NOT NULL,sent INTEGER NOT NULL DEFAULT 0)`,
 // One migration row changes holdings and returns only the conversion remainder, atomically.
 `CREATE TRIGGER IF NOT EXISTS stock_account_apply AFTER INSERT ON stock_accounts BEGIN
  UPDATE kp_state SET data=json_set(data,'$.holdings',json(NEW.holdings)),version=version+1 WHERE guild=NEW.guild AND user=NEW.user AND version=NEW.source_version;
  SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'stock migration changed') END;
  INSERT INTO kp_ledger(id,guild,user,delta,kind,at) SELECT 'stock-migration:'||NEW.guild||':'||NEW.user,NEW.guild,NEW.user,NEW.refund,'stock-migration',NEW.at WHERE NEW.refund>0;
  INSERT INTO stock_lots(id,guild,user,symbol,quantity,remaining,price,at)
   SELECT 'stock-migration:'||NEW.guild||':'||NEW.user||':'||j.key,NEW.guild,NEW.user,j.key,j.value,j.value,json_extract(m.prices,'$.'||j.key),NEW.at FROM json_each(NEW.holdings) j JOIN stock_markets m ON m.guild=NEW.guild WHERE j.value>0;
 END`,
 `CREATE TRIGGER IF NOT EXISTS stock_dividend_apply AFTER INSERT ON stock_dividends BEGIN
  INSERT INTO kp_ledger(id,guild,user,delta,kind,at) VALUES('stock-dividend:'||NEW.guild||':'||NEW.user||':'||NEW.day,NEW.guild,NEW.user,NEW.amount,'dividend',NEW.at);
 END`,
 // Apply the shared quote, precision and chart in the same operation transaction as the wallet/lots.
 `CREATE TRIGGER IF NOT EXISTS stock_order_impact AFTER INSERT ON kp_operations WHEN json_extract(NEW.response,'$.stockTrade.pricingVersion')=1 BEGIN
  INSERT OR IGNORE INTO stock_ticks(guild,version,prices,at) SELECT guild,version,prices,at FROM stock_markets WHERE guild=NEW.guild;
  UPDATE stock_markets SET prices=json_set(prices,'$.'||json_extract(NEW.response,'$.stockTrade.symbol'),json_extract(NEW.response,'$.stockTrade.priceAfter')),history=json_set(history,'$.'||json_extract(NEW.response,'$.stockTrade.symbol'),json(json_extract(NEW.response,'$.stockTrade.history'))),version=version+1,token='trade:'||NEW.user||':'||NEW.id WHERE guild=NEW.guild AND version=json_extract(NEW.response,'$.stockTrade.marketVersion');
  SELECT CASE WHEN changes()!=1 THEN RAISE(ABORT,'Stock quote changed') END;
  INSERT INTO stock_order_quotes(guild,symbol,units,tick_at) SELECT NEW.guild,json_extract(NEW.response,'$.stockTrade.symbol'),json_extract(NEW.response,'$.stockTrade.afterUnits'),at FROM stock_markets WHERE guild=NEW.guild ON CONFLICT(guild,symbol) DO UPDATE SET units=excluded.units,tick_at=excluded.tick_at;
  INSERT INTO stock_ticks(guild,version,prices,at) SELECT guild,version,prices,NEW.at FROM stock_markets WHERE guild=NEW.guild;
 END`,
 // The existing operation insert is already guarded by both wallet and state versions.
 // The market version is checked there too. Lots and the wallet settle in that same SQL statement.
 `CREATE TRIGGER IF NOT EXISTS stock_trade_apply AFTER INSERT ON kp_operations WHEN json_extract(NEW.response,'$.stockTrade.symbol') IS NOT NULL BEGIN
  INSERT INTO stock_trades(id,guild,user,symbol,side,quantity,price,at) VALUES('stock:'||NEW.guild||':'||NEW.user||':'||NEW.id,NEW.guild,NEW.user,json_extract(NEW.response,'$.stockTrade.symbol'),json_extract(NEW.response,'$.stockTrade.side'),json_extract(NEW.response,'$.stockTrade.quantity'),json_extract(NEW.response,'$.stockTrade.price'),NEW.at);
 END`,
 `CREATE TRIGGER IF NOT EXISTS stock_dividend_before_trade BEFORE INSERT ON stock_trades BEGIN
  INSERT OR IGNORE INTO stock_dividend_days(guild,day,prices,at) SELECT guild,strftime('%Y-%m-%d',(NEW.at/86400000)*86400,'unixepoch'),prices,NEW.at FROM stock_markets WHERE guild=NEW.guild AND started_at<(NEW.at/86400000)*86400000;
  INSERT OR IGNORE INTO stock_dividends(guild,user,day,amount,eligible_value,at)
   SELECT l.guild,l.user,strftime('%Y-%m-%d',(NEW.at/86400000)*86400,'unixepoch'),MIN(500,CAST(SUM(l.remaining*CAST(json_extract(m.prices,'$.'||l.symbol) AS INTEGER))/100 AS INTEGER)),SUM(l.remaining*CAST(json_extract(m.prices,'$.'||l.symbol) AS INTEGER)),NEW.at
   FROM stock_lots l JOIN stock_dividend_days m ON m.guild=l.guild AND m.day=strftime('%Y-%m-%d',(NEW.at/86400000)*86400,'unixepoch') WHERE l.guild=NEW.guild AND l.remaining>0 AND l.at<=(NEW.at/86400000)*86400000-86400000 GROUP BY l.guild,l.user HAVING SUM(l.remaining*CAST(json_extract(m.prices,'$.'||l.symbol) AS INTEGER))>=100;
 END`,
 `CREATE TRIGGER IF NOT EXISTS stock_lot_buy AFTER INSERT ON stock_trades WHEN NEW.side='buy' BEGIN
  INSERT INTO stock_lots(id,guild,user,symbol,quantity,remaining,price,at) VALUES(NEW.id,NEW.guild,NEW.user,NEW.symbol,NEW.quantity,NEW.quantity,NEW.price,NEW.at);
 END`,
 `CREATE TRIGGER IF NOT EXISTS stock_lot_sell AFTER INSERT ON stock_trades WHEN NEW.side='sell' BEGIN
  INSERT INTO stock_sale_lots(sale,lot,quantity)
   SELECT NEW.id,id,taken FROM (SELECT id,MIN(remaining,MAX(0,NEW.quantity-COALESCE(SUM(remaining) OVER(ORDER BY at,id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0))) AS taken FROM stock_lots WHERE guild=NEW.guild AND user=NEW.user AND symbol=NEW.symbol AND remaining>0) WHERE taken>0;
  SELECT CASE WHEN COALESCE((SELECT SUM(quantity) FROM stock_sale_lots WHERE sale=NEW.id),0)!=NEW.quantity THEN RAISE(ABORT,'stock holdings changed') END;
  UPDATE stock_lots SET remaining=remaining-(SELECT quantity FROM stock_sale_lots WHERE sale=NEW.id AND lot=stock_lots.id) WHERE id IN(SELECT lot FROM stock_sale_lots WHERE sale=NEW.id);
 END`,
 ].map(sql=>env.DB.prepare(sql)))).then(()=>{ready.add(env.DB);});
 initializing.set(env.DB,task);
 try{await task;}
 finally{if(initializing.get(env.DB)===task)initializing.delete(env.DB);}
}
async function read(env:KpEnv,guild:string){const row=await env.DB.prepare('SELECT * FROM stock_markets WHERE guild=?').bind(guild).first<RawMarket>();if(!row)throw Error('Stock market unavailable');return parse(row);}
export function convertStocks(data:{holdings?:Record<string,number>;prices?:Record<string,number>},prices:Record<string,number>){
 let oldValue=0,newValue=0;const holdings:Record<string,number>={};
 for(const id of IDS){const q=data.holdings?.[id]??0,p=data.prices?.[id]??prices[id];if(!Number.isSafeInteger(q)||q<0||!Number.isSafeInteger(p)||p<1||!Number.isSafeInteger(q*p))throw Error('Invalid legacy shares');const value=q*p;holdings[id]=Math.floor(value/prices[id]);oldValue+=value;newValue+=holdings[id]*prices[id];}
 if(!Number.isSafeInteger(oldValue)||!Number.isSafeInteger(newValue))throw Error('Invalid legacy stock value');
 return {holdings,oldValue,newValue,refund:oldValue-newValue};
}
export async function migrateStocks(env:KpEnv,market:Market,user:string,now=Date.now()){
 if(await env.DB.prepare('SELECT 1 FROM stock_accounts WHERE guild=? AND user=?').bind(market.guild,user).first())return;
 for(let i=0;i<4;i++){
  const old=await env.DB.prepare('SELECT data,version FROM kp_state WHERE guild=? AND user=?').bind(market.guild,user).first<{data:string;version:number}>();if(!old)return;
  const legacy=JSON.parse(old.data);advanceMarket(legacy,now);
  const converted=convertStocks(legacy,market.prices);
  const result=await env.DB.prepare(`INSERT INTO stock_accounts(guild,user,source_version,holdings,old_value,new_value,refund,at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM kp_state WHERE guild=? AND user=? AND version=?) AND EXISTS(SELECT 1 FROM stock_markets WHERE guild=? AND version=?) ON CONFLICT(guild,user) DO NOTHING`)
   .bind(market.guild,user,old.version,JSON.stringify(converted.holdings),converted.oldValue,converted.newValue,converted.refund,now,market.guild,user,old.version,market.guild,market.version).run();
  if(result.meta.changes||await env.DB.prepare('SELECT 1 FROM stock_accounts WHERE guild=? AND user=?').bind(market.guild,user).first())return;
  market=await read(env,market.guild);
 }
 throw Error('株の移行が他の操作と重なりました。もう一度お試しください。');
}
export async function payStockDividends(env:KpEnv,market:Market,now=Date.now()){
 // 00:00 UTC = 09:00 JST. A full 24-hour lot age is required at this boundary.
 const boundary=Math.floor(now/STOCK_HOLD)*STOCK_HOLD;
 if(boundary<=market.startedAt)return;
 const day=new Date(boundary).toISOString().slice(0,10);
 // Every open Activity previously rescanned *all* historical stock lots for today's
 // dividend, even after it had already been settled. A primary-key lookup now
 // skips repeat work. Keep the snapshot, payouts and completion marker in
 // a single atomic batch so a failed dividend
 // distribution never leaves a completion marker that suppresses a retry.
 if(await env.DB.prepare('SELECT 1 FROM stock_dividend_runs WHERE guild=? AND day=?').bind(market.guild,day).first())return;
 await env.DB.batch([
  env.DB.prepare('INSERT OR IGNORE INTO stock_dividend_days VALUES(?,?,?,?)').bind(market.guild,day,JSON.stringify(market.prices),now),
  env.DB.prepare(`INSERT OR IGNORE INTO stock_dividends(guild,user,day,amount,eligible_value,at)
   SELECT l.guild,l.user,?,MIN(500,CAST(SUM(l.remaining*CAST(json_extract(m.prices,'$.'||l.symbol) AS INTEGER))/100 AS INTEGER)),SUM(l.remaining*CAST(json_extract(m.prices,'$.'||l.symbol) AS INTEGER)),?
   FROM stock_lots l JOIN stock_dividend_days m ON m.guild=l.guild AND m.day=?
   WHERE l.guild=? AND l.remaining>0 AND l.at<=? AND (?=0 OR l.symbol!='vdk')
   GROUP BY l.guild,l.user HAVING SUM(l.remaining*CAST(json_extract(m.prices,'$.'||l.symbol) AS INTEGER))>=100`)
   .bind(day,now,day,market.guild,boundary-STOCK_HOLD,now>=VDK_IPO_AT?1:0),
  env.DB.prepare('INSERT OR IGNORE INTO stock_dividend_runs(guild,day) VALUES(?,?)').bind(market.guild,day),
 ]);
}
/** Race settlement operations are recorded at processing time. Re-reading 24h of
 * growing operations on every 5-minute tick expanded JSON needlessly (21k D1
 * rows/hour in 2026-10-31 Insights). Retain a 1h overlap behind the last
 * successful tick; after a long outage still honor the original last-24h cap. */
export function raceNewsSince(market:Pick<Market,'startedAt'|'at'>,now:number){
 return Math.max(market.startedAt,now-86400000,market.at-3600000);
}
async function captureNews(env:KpEnv,market:Market,now:number){
 const since=Math.max(market.startedAt,now-86400000),raceSince=raceNewsSince(market,now),guild=market.guild;
 const tables=await availableStockNewsTables(env.DB);
 // Fixed source tables only; no display names, webhook text or browser-submitted events.
 if(tables.has('kp_events'))await env.DB.prepare(`INSERT OR IGNORE INTO stock_news(guild,id,symbol,label,bps,at) SELECT guild,'valo:'||match||':'||outcome,'keso',CASE WHEN outcome='win' THEN 'VALORANTで勝利' ELSE 'VALORANTで敗戦' END,CASE WHEN outcome='win' THEN 40 ELSE -30 END,MAX(at) FROM kp_events WHERE guild=? AND at>=? AND outcome IN('win','loss') GROUP BY guild,match,outcome`).bind(guild,since).run();
 for(const table of ['kp_quiz_events','kp_quiz_ranked_extra'])if(tables.has(table))await env.DB.prepare(`INSERT OR IGNORE INTO stock_news(guild,id,symbol,label,bps,at) SELECT guild,'quiz:'||game,'riso','QUIZのプレイを記録',15,completed_at FROM ${table} WHERE guild=? AND completed_at>=?`).bind(guild,since).run();
 // Settlement delta is gross payout; the stake was debited when the ticket was bought.
 // Match only the bets settled by this operation, then subtract their stakes.
 await env.DB.prepare(`INSERT OR IGNORE INTO stock_news(guild,id,symbol,label,bps,at)
  SELECT guild,'race:'||user||':'||id,'yuya',CASE WHEN net>0 THEN '競馬で大きな利益' ELSE '競馬で大きな損失' END,CASE WHEN net>0 THEN 50 ELSE -40 END,at FROM (
   SELECT o.guild,o.user,o.id,o.at,SUM(CAST(json_extract(b.value,'$.payout') AS INTEGER)-CAST(json_extract(b.value,'$.amount') AS INTEGER)) AS net
   FROM kp_operations o INDEXED BY kp_operations_race_news JOIN json_each(o.response,'$.result.settled') r JOIN json_each(o.state,'$.raceBets') b ON json_extract(b.value,'$.id')=json_extract(r.value,'$.id')
   WHERE o.guild=? AND o.at>=? AND o.id LIKE 'race-settle:%' AND substr(lower(o.id),1,12)='race-settle:' GROUP BY o.guild,o.user,o.id,o.at
  ) WHERE ABS(net)>=5000`).bind(guild,raceSince).run();
 await env.DB.prepare(`INSERT OR IGNORE INTO stock_news(guild,id,symbol,label,bps,at) SELECT guild,'trades:'||CAST(at/300000 AS INTEGER),'yano','株の売買が活発',15,MAX(at) FROM stock_trades WHERE guild=? AND at>=? GROUP BY guild,CAST(at/300000 AS INTEGER) HAVING COUNT(*)>=5`).bind(guild,since).run();
 // メシウマ食堂／他人の金で焼肉: how many times someone lost or won KP since the last tick, whatever the amounts.
 const {minus,plus}=await fortuneCounts(env,guild,market.at,now);
 if(minus||plus)for(const [symbol,sign] of [['msum',1],['tnkn',-1]] as const){
  const bps=sign*FORTUNE_BPS*(minus-plus);if(!bps)continue;
  await env.DB.prepare('INSERT OR IGNORE INTO stock_news(guild,id,symbol,label,bps,at) VALUES(?,?,?,?,?,?)').bind(guild,`fortune:${symbol}:${market.version}`,symbol,`直近でKPを失った${minus}回・得た${plus}回`,bps,now).run();
 }
}
export const FORTUNE_BPS=20;
// A win or loss from play: VALORANT, ユナイト, 雀魂 (the ledger), casino rounds, and each settled race or Mリーグ ticket.
// Rewards that only ever add (QUIZ, 通話, 配当) and purchases are not luck, so they do not count.
const CASINO_NET=`CASE WHEN json_type(response,'$.result.units') IS NOT NULL THEN json_extract(response,'$.result.net')
 WHEN json_type(response,'$.result.done.net') IS NOT NULL THEN json_extract(response,'$.result.done.net')
 WHEN json_type(response,'$.result.outcome')='integer' AND json_type(response,'$.result.payout')='integer' THEN json_extract(response,'$.result.payout')-json_extract(response,'$.result.amount') END`;
export async function fortuneCounts(env:KpEnv,guild:string,from:number,to:number){
 const count=(sign:'<'|'>',status:string)=>`(SELECT COUNT(*) FROM kp_ledger WHERE guild=?1 AND at>=?2 AND at<?3 AND kind IN('match','unite','mahjong') AND delta${sign}0)
  +(SELECT COUNT(*) FROM kp_operations WHERE guild=?1 AND at>=?2 AND at<?3 AND ${CASINO_NET}${sign}0)
  +(SELECT COUNT(*) FROM kp_operations o,json_each(o.response,'$.result.settled') b WHERE o.guild=?1 AND o.at>=?2 AND o.at<?3 AND (o.id LIKE 'race-settle:%' OR o.id LIKE 'ml-settle:%') AND json_extract(b.value,'$.status')='${status}')`;
 const row=await env.DB.prepare(`SELECT ${count('<','lost')} AS minus,${count('>','won')} AS plus`).bind(guild,from,to).first<{minus:number;plus:number}>();
 return {minus:Number(row?.minus??0),plus:Number(row?.plus??0)};
}
// 架空の会社のニュース: on a tick, each has a small chance of a headline that moves it a lot.
const FICTION:Record<string,{chance:number;bps:number;up:string[];down:string[]}>={
 komi:{chance:0.04,bps:200,up:['パキスタンでバイクが爆売れ','社長がまた海外出張で大型契約','新興国に現地工場が完成'],down:['出張先の税関で足止め','為替で大損','現地でバイクが盗まれまくる']},
 ishi:{chance:0.03,bps:150,up:['官公庁の大型システムを受注','スパコンが世界一に','新型ノートPCが軽すぎると話題'],down:['システム障害で窓口が止まる','新型PCが重すぎる','納期がまた延びる']},
 vdk:{chance:0.04,bps:300,up:['情報商材が飛ぶように売れる','怪しいセミナーが満員御礼','謎の投資話で大儲け'],down:['当局の立ち入り検査','被害者の会が発足','社長が雲隠れ']},
 godo:{chance:0.04,bps:200,up:['返礼品の和牛がバズる','ふるさと納税が過去最高','ゆるキャラがグランプリ受賞'],down:['返礼品の規制が強化','ゆるキャラの中の人が退職','予算が議会で否決']},
 ngya:{chance:0.03,bps:200,up:['自動で謝るロボットが大ヒット','空気の缶詰が完売','猫語翻訳機がなぜか売れる'],down:['全自動ふとん叩き機が暴走','発明品が全部リコール','また誰も使わない機械を作った']},
 koba:{chance:0.03,bps:120,up:['北海道物産展が大盛況','福袋が即完売','屋上遊園地が復活'],down:['閉店セールが1年続いている','外商の顧客が全員引退','エスカレーターが逆走']},
};
export function fictionNews(draw:()=>number){
 const out:Array<{symbol:string;label:string;bps:number}>=[];
 for(const [symbol,f] of Object.entries(FICTION)){
  if(symbol==='vdk'&&Date.now()>=VDK_CRASH_START)continue;
  if(draw()>=f.chance)continue;
  const up=draw()<0.5,pool=up?f.up:f.down;
  out.push({symbol,label:pool[Math.min(pool.length-1,Math.floor(draw()*pool.length))],bps:up?f.bps:-f.bps});
 }
 return out;
}
export function nextStockPrices(prices:Record<string,number>,news:Array<{symbol:string;bps:number}>,draw:()=>number){
 const volatility:Record<string,number>={keso:120,riso:200,yuya:400,yano:100,msum:80,tnkn:80,komi:300,ishi:160,vdk:500,vdkc:160,godo:160,ngya:300,koba:120};
 return Object.fromEntries(IDS.map(id=>{
  const impact=Math.max(-250,Math.min(250,news.filter(n=>n.symbol===id).reduce((sum,n)=>sum+n.bps,0)));
  const noise=Math.round((draw()*2-1)*volatility[id]);
  return [id,Math.max(20,Math.min(10000000,Math.round(prices[id]*Math.exp((impact+noise)/10000))))];
 }));
}
const random=()=>{const v=new Uint32Array(1);crypto.getRandomValues(v);return v[0]/4294967296;};
export async function tickStocks(env:KpEnv,market:Market,now=Date.now(),draw:()=>number=random){
 if(now-market.at<STOCK_INTERVAL)return market;
 await ensureStocks(env);
 await captureNews(env,market,now);
 for(const n of fictionNews(draw))await env.DB.prepare('INSERT OR IGNORE INTO stock_news(guild,id,symbol,label,bps,at) VALUES(?,?,?,?,?,?)').bind(market.guild,`fiction:${n.symbol}:${market.version}`,n.symbol,n.label,n.bps,now).run();
 const pending=(await env.DB.prepare('SELECT id,symbol,label,bps,at FROM stock_news WHERE guild=? AND applied_version IS NULL ORDER BY at,id LIMIT 40').bind(market.guild).all<{id:string;symbol:string;label:string;bps:number;at:number}>()).results;
 const used=(await env.DB.prepare("SELECT symbol,SUM(ABS(applied_bps)) AS total,SUM(CASE WHEN id LIKE 'trades:%' THEN ABS(applied_bps) ELSE 0 END) AS trades FROM stock_news INDEXED BY stock_news_daily_used WHERE guild=? AND applied_at>=? AND applied_bps!=0 AND id NOT LIKE 'admin:%' GROUP BY symbol").bind(market.guild,Math.floor(now/STOCK_HOLD)*STOCK_HOLD).all<{symbol:string;total:number;trades:number}>()).results;
 const budgets=new Map(IDS.map(id=>[id,{day:(DAY_BUDGET[id]??300)-(used.find(r=>r.symbol===id)?.total??0),tick:250,trades:30-(used.find(r=>r.symbol===id)?.trades??0)}]));
 const effective=pending.map(n=>{const b=budgets.get(n.symbol);if(!b)return {...n,bps:0};const trading=n.id.startsWith('trades:');const size=Math.max(0,Math.min(Math.abs(n.bps),b.day,b.tick,trading?b.trades:Infinity));b.day-=size;b.tick-=size;if(trading)b.trades-=size;return {...n,bps:Math.sign(n.bps)*size};});
 const prices=nextStockPrices(market.prices,effective,draw);
 const godoActive=market.guild===GODO_EVENT_GUILD&&now>=GODO_EVENT_START&&now<GODO_CHRISTMAS_END;
 const godoPhase2=now>=GODO_EVENT_END;
 // The table name is selected from two internal constants, never client input.
 const godoTable=godoPhase2?'stock_godo_event_20261225':'stock_godo_event_20261125';
 const godoStart=godoActive?await env.DB.prepare(`SELECT begin_at,start_price FROM ${godoTable} WHERE guild=?`).bind(market.guild).first<{begin_at:number;start_price:number}>():null;
 if(godoActive)prices.godo=(godoPhase2?godoChristmasQuote:godoEventQuote)(market.prices.godo,prices.godo,godoStart?.start_price??market.prices.godo,godoStart?.begin_at??now,now);
 for(const symbol of ['godo','koba'])prices[symbol]=stabilizeStockTick(market.guild,symbol,market.prices[symbol],prices[symbol],now);
 // Remember the real starting quote from the first active 5-minute tick.
 if(now>=VDK_CRASH_START){
  await env.DB.prepare('INSERT OR IGNORE INTO stock_vdk_bankruptcy(guild,begin_at,start_price) VALUES(?,?,?)')
   .bind(market.guild,now,market.prices.vdk).run();
  const event=await env.DB.prepare('SELECT begin_at,start_price FROM stock_vdk_bankruptcy WHERE guild=?')
   .bind(market.guild).first<{begin_at:number;start_price:number}>();
  if(event)prices.vdk=Math.min(market.prices.vdk,vdkEventPrice(event.start_price,event.begin_at,now));
 }
 if(now<VDK_IPO_AT)prices.vdkc=500; // Dormant pre-IPO quote.
 const history=Object.fromEntries(IDS.map(id=>[id,[...(market.history[id]??[]),prices[id]].slice(-48)]));
 const token=crypto.randomUUID(),version=market.version+1,guard='EXISTS(SELECT 1 FROM stock_markets WHERE guild=? AND token=?)';
 const commands=[env.DB.prepare('UPDATE stock_markets SET version=?,prices=?,history=?,at=?,token=? WHERE guild=? AND version=?').bind(version,JSON.stringify(prices),JSON.stringify(history),now,token,market.guild,market.version),
  env.DB.prepare(`INSERT OR IGNORE INTO stock_ticks SELECT ?,?,?,? WHERE ${guard}`).bind(market.guild,version,JSON.stringify(prices),now,market.guild,token)];
 if(godoActive&&!godoStart)commands.push(env.DB.prepare(`INSERT OR IGNORE INTO ${godoTable}(guild,begin_at,start_price) SELECT ?,?,? WHERE ${guard}`).bind(market.guild,now,market.prices.godo,market.guild,token));
 if(now>=VDK_IPO_AT){
  const announcement=JSON.stringify({content:'📉 **【速報】VDKブラック商事、ついに倒産！**\n株価1 KPで上場廃止。旧VDK株の売買は終了。\n🏢 **VDKブラックコンサル（VDKC）新規上場！** 初値500 KP。旧株とは別銘柄として再出発。',allowed_mentions:{parse:[]}});
  commands.push(env.DB.prepare("INSERT OR IGNORE INTO kp_posts(id,body,at) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM stock_markets WHERE guild=? AND token=?)")
   .bind('vdk-bankruptcy-ipo:20261121:'+market.guild,announcement,now,market.guild,token));
  for(const [id,symbol,label] of [
   ['vdk-bankruptcy-20261121','vdk','【倒産・上場廃止】VDKブラック商事は1 KPで取引終了'],
   ['vdkc-ipo-20261121','vdkc','【新規上場】VDKブラックコンサル、初値500 KP']
  ])commands.push(env.DB.prepare("INSERT OR IGNORE INTO stock_news(guild,id,symbol,label,bps,at,applied_version,applied_bps,applied_at) SELECT ?,?,?,?,0,?,?,1,? WHERE EXISTS(SELECT 1 FROM stock_markets WHERE guild=? AND token=?)")
   .bind(market.guild,id,symbol,label,now,version,now,market.guild,token));
 }
 for(const n of effective)commands.push(env.DB.prepare(`UPDATE stock_news SET applied_version=?,applied_bps=?,applied_at=? WHERE guild=? AND id=? AND applied_version IS NULL AND ${guard}`).bind(version,n.bps,now,market.guild,n.id,market.guild,token));
 await env.DB.batch(commands);
 return read(env,market.guild);
}
export async function prepareStocks(env:KpEnv,guild:string,user?:string,now=Date.now()){
 await ensureStocks(env);
 const prices=Object.fromEntries(STOCKS.map(s=>[s.id,s.initialPrice])),history=Object.fromEntries(STOCKS.map(s=>[s.id,[s.initialPrice]]));
 // Common case: the shared market already exists. Do not issue an ignored
 // INSERT on every 1-minute full-state refresh or scheduled stock update.
 const existing=await env.DB.prepare('SELECT * FROM stock_markets WHERE guild=?').bind(guild).first<RawMarket>();
 if(!existing)await env.DB.prepare('INSERT OR IGNORE INTO stock_markets VALUES(?,0,?,?,?,?,?)').bind(guild,JSON.stringify(prices),JSON.stringify(history),now,now,'initial').run();
 let market=existing?parse(existing):await read(env,guild);
 const missing=(await env.DB.prepare('SELECT s.user FROM kp_state s LEFT JOIN stock_accounts a ON a.guild=s.guild AND a.user=s.user WHERE s.guild=? AND a.user IS NULL LIMIT 25').bind(guild).all<{user:string}>()).results;
 for(const row of missing)await migrateStocks(env,market,row.user,now);
 if(user&&!missing.some(r=>r.user===user))await migrateStocks(env,market,user,now);
 await payStockDividends(env,market,now);
 market=await tickStocks(env,market,now);
 return market;
}
export async function stockBenefits(env:KpEnv,market:Market,user:string,now=Date.now()):Promise<StockBenefits>{
 const lots=(await env.DB.prepare('SELECT symbol,remaining FROM stock_lots WHERE guild=? AND user=? AND remaining>0 AND at<=?').bind(market.guild,user,now-STOCK_HOLD).all<{symbol:string;remaining:number}>()).results;
 const value=lots.reduce((sum,l)=>sum+(now>=VDK_IPO_AT&&l.symbol==='vdk'?0:l.remaining*market.prices[l.symbol]),0);
 return {eligibleValue:value,percent:value>=50000?5:value>=10000?3:0,heldHours:24};
}
export function applyStockOrder(state:Record<string,any>,args:Record<string,unknown>){
 const stock=STOCKS.find(s=>s.id===args.symbol);if(!stock)throw Error('存在しない銘柄です。');
 const restriction=stockTradeRestriction(stock.id,args.side,Date.now());if(restriction)throw Error(restriction);
 if(args.pricingVersion!==STOCK_ORDER_VERSION||!Number.isSafeInteger(args.limit)||Number(args.limit)<0)throw Error('株式売買の仕様が更新されました。Activityを開き直してください。');
 const quote=stockOrderQuote({priceUnits:state.stockMarket.orderQuotes[stock.id],initialPrice:stock.initialPrice,side:args.side,quantity:args.quantity,minPrice:stock.id==='vdk'?1:20});
 const quantity=Number(args.quantity),buy=args.side==='buy';
 if(buy&&quote.total>Number(args.limit)||!buy&&quote.total<Number(args.limit))throw Error('株価が変わったため注文していません。最新の見込額を確認して、もう一度注文してください。');
 if(buy&&state.cash<quote.total)throw Error('保有KPが不足しています。');
 if(!buy&&state.holdings[stock.id]<quantity)throw Error('保有株数が不足しています。');
 const cash=state.cash+(buy?-quote.total:quote.total),holdings=state.holdings[stock.id]+(buy?quantity:-quantity);
 if(!Number.isSafeInteger(cash)||cash<0||!Number.isSafeInteger(holdings)||holdings<0)throw Error('取引額が大きすぎます。');
 state.cash=cash;state.holdings[stock.id]=holdings;state.prices[stock.id]=quote.priceAfter;
 state.history[stock.id]=[...(state.history[stock.id]??[]),quote.priceAfter].slice(-48);
 state.trades.unshift({id:crypto.randomUUID(),symbol:stock.id,side:args.side,quantity,price:quote.price,fee:quote.fee,gross:quote.gross,time:Date.now()});state.trades=state.trades.slice(0,50);
 return {result:quote,stockTrade:{symbol:stock.id,side:args.side,quantity,...quote,pricingVersion:STOCK_ORDER_VERSION,marketVersion:state.stockMarket.version,history:state.history[stock.id]}};
}
// The last 48 ticks only change when the market moves (every 5 minutes), but every full wallet read asked for them
// (~2,000 times a day). Kept per isolate for the market version they belong to.
const tickCache=new WeakMap<object,Map<string,{version:number;ticks:Promise<Array<{prices:Record<string,number>;at:number}>>}>>();
function recentTicks(env:KpEnv,market:Market){
 let byGuild=tickCache.get(env.DB);if(!byGuild){byGuild=new Map();tickCache.set(env.DB,byGuild);}
 const cached=byGuild.get(market.guild);if(cached&&cached.version===market.version)return cached.ticks;
 const ticks=Promise.resolve(env.DB.prepare('SELECT prices,at FROM stock_ticks WHERE guild=? ORDER BY version DESC LIMIT 48').bind(market.guild).all<{prices:string;at:number}>())
  .then(r=>r.results.reverse().map(r=>({prices:JSON.parse(r.prices) as Record<string,number>,at:r.at})));
 byGuild.set(market.guild,{version:market.version,ticks});
 ticks.catch(()=>{if(byGuild!.get(market.guild)?.ticks===ticks)byGuild!.delete(market.guild);});
 return ticks;
}
export async function stockView(env:KpEnv,market:Market,user?:string,now=Date.now()){
 const quotes=(await env.DB.prepare('SELECT symbol,units,tick_at FROM stock_order_quotes WHERE guild=?').bind(market.guild).all<{symbol:string;units:number;tick_at:number}>()).results;
 const orderQuotes=Object.fromEntries(STOCKS.map(s=>{const row=quotes.find(q=>q.symbol===s.id&&q.tick_at===market.at&&Math.round(q.units/STOCK_PRICE_SCALE)===market.prices[s.id]);return [s.id,row?.units??market.prices[s.id]*STOCK_PRICE_SCALE];}));
 const news=(await env.DB.prepare('SELECT symbol,label,applied_bps AS bps,at FROM stock_news WHERE guild=? AND applied_version IS NOT NULL AND applied_bps!=0 ORDER BY at DESC,id DESC LIMIT 12').bind(market.guild).all()).results;
 const ticks=[...await recentTicks(env,market)];
 if(!ticks.length)ticks.push({prices:market.prices,at:market.at});
 const dividends=user?(await env.DB.prepare('SELECT day,amount,eligible_value AS eligibleValue,at FROM stock_dividends WHERE guild=? AND user=? ORDER BY day DESC LIMIT 7').bind(market.guild,user).all()).results:[];
 return {orderQuotes,pricingVersion:STOCK_ORDER_VERSION,volatilityMultiplier:2,version:market.version,at:Math.max(market.at,...ticks.map(t=>t.at)),startedAt:market.startedAt,intervalMinutes:5,dividendPercent:1,dividendCap:DIVIDEND_CAP,holdHours:24,discountCap:2000,ticks,news,dividends};
}
export async function queueStockPosts(env:KpEnv&{KP_EARNINGS_WEBHOOK_URL?:string},market:Market,now=Date.now()){
 // A dedicated breaking bulletin already covers a special price shock.
 // The generic ±3% alert must not duplicate it or consume the daily alert quota.
 if(!env.KP_EARNINGS_WEBHOOK_URL||market.version===0||market.token.startsWith('admin:'))return;
 const previous=await env.DB.prepare('SELECT prices FROM stock_ticks WHERE guild=? AND version=?').bind(market.guild,market.version-1).first<{prices:string}>();
 const old=previous?JSON.parse(previous.prices):Object.fromEntries(STOCKS.map(s=>[s.id,s.initialPrice]));
 const slot=Math.floor(now/(30*60_000));
 // One bounded day-count lookup per market tick, regardless of how many symbols move.
 let dailyCount:number|null=null;
 for(const s of STOCKS){
  if(s.id==='vdk'&&now>=VDK_IPO_AT)continue;
  const change=(market.prices[s.id]/old[s.id]-1)*100;
  if(Math.abs(change)<3)continue;
  const info=await env.DB.prepare('SELECT MAX(at) AS last FROM stock_announcements WHERE guild=? AND symbol=?').bind(market.guild,s.id).first<{last:number|null}>();if(info?.last&&now-info.last<30*60_000)continue;
  if(dailyCount===null){const count=await env.DB.prepare('SELECT COUNT(*) AS n FROM stock_announcements WHERE guild=? AND at>=?').bind(market.guild,Math.floor(now/86400000)*86400000).first<{n:number}>();dailyCount=Number(count?.n??0);}
  if(dailyCount>=8)return;
  const body=JSON.stringify({content:`📈 **${s.name} ${change>0?'急騰':'急落'}**\n${market.prices[s.id].toLocaleString('ja-JP')} KP（${change>0?'+':''}${change.toFixed(1)}%）\nKESO PLAYの「株」で確認できます。`,allowed_mentions:{parse:[]}});
  const inserted=await env.DB.batch([
   env.DB.prepare('INSERT OR IGNORE INTO stock_announcements VALUES(?,?,?,?)').bind(market.guild,s.id,slot,now),
   env.DB.prepare("INSERT OR IGNORE INTO kp_posts(id,body,at) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM stock_announcements WHERE guild=? AND symbol=? AND slot=?)").bind('stock:'+market.guild+':'+s.id+':'+slot,body,now,market.guild,s.id,slot),
  ]);
  // An ignored duplicate does not consume another slot or trigger the next alert.
  if(inserted[0]?.meta.changes)dailyCount++;
 }
}
