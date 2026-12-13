import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyConsent,dailyWindow,completeSlice,summarize,dailyBody,sendDaily,rankNoticeCandidate,rankNoticeBody,sendRankNotice,dailyCandidate,parseSavedPost,summarizeSaved,SAVED_REPORT_INDEX,SAVED_REPORT_QUERY,sendSavedDaily} from '../src/mahjong-daily.ts';
import type {MahjongRecord} from '../src/mahjong.ts';
import {VDK_RESCUE_CHANNEL} from '../src/vdk-rescue-press.ts';

const NOW=Date.parse('2026-12-14T00:15:00+09:00'),w=dailyWindow(NOW)!;
function game(id:string,end:number,scores:number[]):MahjongRecord{
 return {_id:id,modeId:scores.length===4?12:24,startTime:end/1000-1800,endTime:end/1000,
 players:scores.map((score,i)=>({accountId:i+1,nickname:'P'+i,score}))};
}
const slice=(records:MahjongRecord[]=[])=>({records,rawCount:records.length,since:w.start-86_400_000});
test('JST date boundary and bounded schedule',()=>{
 assert.equal(w.day,'2026-12-13');
 assert.equal(w.start,Date.parse('2026-12-13T00:00:00+09:00'));
 assert.equal(w.end,Date.parse('2026-12-14T00:00:00+09:00'));
 assert.equal(dailyWindow(w.end+9*60_000),null);
 assert.equal(dailyWindow(w.end+2*3600_000),null);
});
test('no inferred opt-in; explicit private configuration required',()=>{
 assert.equal(dailyConsent(),null);
 assert.equal(dailyConsent('{"account":1}'),null);
 assert.equal(dailyConsent('{"account":1,"consentedAt":0}'),null);
 assert.deepEqual(dailyConsent(JSON.stringify({account:1,consentedAt:w.start})),{account:1,consentedAt:w.start});
});
test('deduplicates, filters by end date and separates four and three players',()=>{
 const a=game('a',w.start,[40000,20000,20000,20000]),b=game('b',w.end-1000,[-1000,41000,30000,30000]);
 const rows=[a,a,b,game('next',w.end,[40000,20000,20000,20000]),game('old',w.start-1000,[40000,20000,20000,20000]),game('three',w.start,[40000,30000,30000])];
 assert.deepEqual(summarize(rows,1,w,4),{n:2,counts:[1,0,0,1],points:39000,busts:1,average:2.5,topRate:0.5,lastRate:0.5});
 assert.equal(summarize(rows,1,w,3).n,1);
});
test('incomplete query must never be reported as no games',()=>{
 assert.equal(completeSlice({...slice(),since:w.start},w),false);
 assert.equal(completeSlice({...slice(),rawCount:100},w),false);
 assert.equal(completeSlice({...slice([game('old',w.start-1000,[25000,25000,25000,25000])]),rawCount:100},w),true);
 assert.match(dailyBody('@everyone',w,1,slice(),slice()),/対局なし/);
 assert.doesNotMatch(dailyBody('@everyone',w,1,slice(),slice()),/@everyone/);
});
function fixture(account:number){
 const values=new Map<string,string>();let posts=0,checks=0;
 const db={prepare(sql:string){return {run:async()=>({meta:{changes:0}}),bind(...args:string[]){return {
 first:async()=>values.has(args[0]!)?{key:args[0]}:null,
 run:async()=>{
 if(sql.startsWith('INSERT')){if(values.has(args[0]!))return {meta:{changes:0}};values.set(args[0]!,args[1]!);return {meta:{changes:1}};}
 if(sql.startsWith('UPDATE'))values.set(args[1]!,args[0]!);
 return {meta:{changes:1}};
 }
 };}};}};
 const env={DB:db as unknown as D1Database,KESO_COACH_WEBHOOK_URL:'https://discord.com/api/webhooks/123456789012345678/abc',MAHJONG_DAILY_OPT_IN:JSON.stringify({account,consentedAt:w.start})};
 const fetcher=async(_url:unknown,init?:RequestInit)=>{
 if(init?.method==='POST'){posts++;const p=JSON.parse(String(init.body));assert.deepEqual(p.allowed_mentions,{parse:[]});return Response.json({id:'123456789012345679',channel_id:VDK_RESCUE_CHANNEL,content:p.content});}
 checks++;return Response.json({id:'123456789012345678',channel_id:VDK_RESCUE_CHANNEL});
 };
 return {env,values,fetcher:fetcher as typeof fetch,posts:()=>posts,checks:()=>checks};
}
test('one post per account and JST day; validated receipt',async()=>{
 const f=fixture(101);
 assert.equal(await sendDaily(f.env,101,'P',w,slice(),slice(),f.fetcher,NOW),true);
 assert.equal(await sendDaily(f.env,101,'P',w,slice(),slice(),f.fetcher,NOW),false);
 assert.equal(f.posts(),1);assert.equal(f.checks(),1);
 assert.equal(JSON.parse([...f.values.values()][0]!).state,'posted');
});
test('wrong channel and no consent never post',async()=>{
 const f=fixture(102);let calls=0;
 const wrong=async()=>{calls++;return Response.json({id:'123456789012345678',channel_id:'wrong'});};
 assert.equal(await sendDaily(f.env,102,'P',w,slice(),slice(),wrong as typeof fetch,NOW),false);
 assert.equal(calls,1);assert.equal(f.values.size,0);
 assert.equal(await sendDaily({...f.env,MAHJONG_DAILY_OPT_IN:undefined},102,'P',w,slice(),slice(),wrong as typeof fetch,NOW),false);
 assert.equal(calls,1);
});
test('ambiguous delivery is not automatically repeated',async()=>{
 const f=fixture(103);let posts=0;
 const lost=async(url:unknown,init?:RequestInit)=>{if(init?.method==='POST'){posts++;throw Error('lost');}return f.fetcher(url as string,init);};
 assert.equal(await sendDaily(f.env,103,'P',w,slice(),slice(),lost as typeof fetch,NOW),false);
 assert.equal(await sendDaily(f.env,103,'P',w,slice(),slice(),lost as typeof fetch,NOW),false);
 assert.equal(posts,1);assert.equal(JSON.parse([...f.values.values()][0]!).state,'unknown');
});

const RECIPIENT='123456789012345680';
function mentionFixture(account:number,linked:boolean,extra:Record<string,unknown>={}){
 const f=fixture(account),db=f.env.DB,base=db.prepare.bind(db);
 db.prepare=((sql:string)=>{
  if(sql.includes('kp_mahjong_links'))return {bind:(a:number,u:string)=>({first:async()=>linked&&a===account&&u===RECIPIENT?{user:u}:null})} as unknown as D1PreparedStatement;
  return base(sql);
 }) as typeof db.prepare;
 f.env.MAHJONG_DAILY_OPT_IN=JSON.stringify({account,consentedAt:w.start,discordUser:RECIPIENT,...extra});
 let posts=0,body='';
 const fetcher=async(url:unknown,init?:RequestInit)=>{
  if(init?.method!=='POST')return f.fetcher(url as string,init);
  posts++;const p=JSON.parse(String(init.body));body=p.content;
  assert.deepEqual(p.allowed_mentions,{parse:[],users:[RECIPIENT]});
  assert.ok(body.startsWith('<@'+RECIPIENT+'>\n'));
  return Response.json({id:'123456789012345679',channel_id:VDK_RESCUE_CHANNEL,content:p.content});
 };
 return {...f,fetcher:fetcher as typeof fetch,posts:()=>posts,body:()=>body};
}
test('daily mention is explicit, limited to one linked Discord ID',async()=>{
 const f=mentionFixture(104,true,{mentionDaily:true});
 assert.equal(await sendDaily(f.env,104,'P',w,slice(),slice(),f.fetcher,NOW),true);
 assert.equal(f.posts(),1);
 const unlinked=mentionFixture(105,false,{mentionDaily:true});
 assert.equal(await sendDaily(unlinked.env,105,'P',w,slice(),slice(),unlinked.fetcher,NOW),false);
 assert.equal(unlinked.posts(),0);
});
test('one-time demotion notice requires explicit same-mode normalized rank evidence',async()=>{
 const n={mode:'four' as const,before:13,after:12,observedAt:w.end-1000};
 assert.match(rankNoticeBody('P',n),/四麻：雀聖★1 → 雀豪★3/);
 const f=mentionFixture(106,true,{rankNotice:n});
 assert.ok(rankNoticeCandidate(f.env,106,NOW));
 assert.equal(rankNoticeCandidate(f.env,107,NOW),null);
 assert.equal(await sendRankNotice(f.env,106,'P',f.fetcher,NOW),true);
 assert.equal(await sendRankNotice(f.env,106,'P',f.fetcher,NOW),false);
 assert.equal(f.posts(),1);
 assert.match(f.body(),/雀聖★1 → 雀豪★3/);
 assert.equal(dailyConsent(JSON.stringify({account:106,consentedAt:w.start,discordUser:RECIPIENT,rankNotice:{...n,after:14}})),null);
 assert.equal(dailyConsent(JSON.stringify({account:106,consentedAt:w.start,discordUser:RECIPIENT,rankNotice:{...n,mode:'unknown'}})),null);
 const unlinked=mentionFixture(108,false,{rankNotice:n});
 assert.equal(await sendRankNotice(unlinked.env,108,'P',unlinked.fetcher,NOW),false);
 assert.equal(unlinked.posts(),0);
});

test('disabled feature performs no D1 reads or network operations',async()=>{
 let calls=0;
 const env={DB:{prepare(){calls++;throw Error('unexpected D1 access');}} as unknown as D1Database,KESO_COACH_WEBHOOK_URL:'https://discord.com/api/webhooks/123456789012345678/abc'};
 const request=async()=>{calls++;throw Error('unexpected network access');};
 assert.equal(dailyCandidate(env,110,NOW),null);
 assert.equal(rankNoticeCandidate(env,110,NOW),null);
 assert.equal(await sendDaily(env,110,'P',w,slice(),slice(),request as typeof fetch,NOW),false);
 assert.equal(await sendRankNotice(env,110,'P',request as typeof fetch,NOW),false);
 assert.equal(calls,0);
});

test('saved daily report selects only delivered posts for one account and JST end date',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync(':memory:');
 try{
  db.exec('CREATE TABLE mahjong_watch_posts(id TEXT PRIMARY KEY,body TEXT NOT NULL,at INTEGER NOT NULL,sent INTEGER NOT NULL)');
  db.exec(SAVED_REPORT_INDEX);
  const body=(seats:3|4,rank:number,score:string)=>JSON.stringify({content:'🀄 **Player｜'+rank+'着／'+seats+'人**\n'+(seats===4?'四麻':'三麻')+'・玉の間 半荘｜'+score+'点｜12/13 12:00 終了\nコメント'});
  const put=db.prepare('INSERT INTO mahjong_watch_posts VALUES(?,?,?,?)');
  put.run('mahjong:110:a',body(4,1,'40,000'),w.start,1);
  put.run('mahjong:110:b',body(4,4,'-1,000'),w.end-1,1);
  put.run('mahjong:110:c',body(3,2,'28,000'),w.start+1000,1);
  put.run('mahjong:110:pending',body(4,2,'30,000'),w.start,0);
  put.run('mahjong:110:next',body(4,2,'30,000'),w.end,1);
  put.run('mahjong:110:old',body(4,2,'30,000'),w.start-1,1);
  put.run('mahjong:1100:other',body(4,2,'30,000'),w.start,1);
  put.run('unite:110:other',body(4,2,'30,000'),w.start,1);
  const args=[w.start,w.end,'mahjong:110:','mahjong:110:~'] as const;
  const plan=db.prepare('EXPLAIN QUERY PLAN '+SAVED_REPORT_QUERY).all(...args).map(x=>String(x.detail)).join(' ');
  assert.match(plan,/SEARCH mahjong_watch_posts USING INDEX mahjong_watch_report_at/);
  const rows=db.prepare(SAVED_REPORT_QUERY).all(...args).map(x=>parseSavedPost(x as unknown as Parameters<typeof parseSavedPost>[0],110,w)!);
  assert.equal(rows.length,3);
  assert.deepEqual(summarizeSaved(rows,4),{n:2,counts:[1,0,0,1],points:39000,busts:1,average:2.5,topRate:0.5,lastRate:0.5});
  assert.equal(summarizeSaved(rows,3).n,1);
  assert.equal(parseSavedPost({id:'mahjong:110:bad',at:w.start,body:'{}'},110,w),null);
 }finally{db.close();}
});
test('stored daily report is disabled without explicit opt-in',async()=>{
 let calls=0;
 const env={DB:{prepare(){calls++;throw Error('unexpected D1 access');}} as unknown as D1Database,KESO_COACH_WEBHOOK_URL:'https://discord.com/api/webhooks/123456789012345678/abc'};
 assert.equal(await sendSavedDaily(env,NOW,async()=>{calls++;throw Error('unexpected request');}),false);
 assert.equal(calls,0);
});
