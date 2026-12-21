import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {murageNotice,resultMessage,notificationContent,MURAGE_STREAK_SQL} from '../src/results.ts';
import type {Match,Notice} from '../src/results.ts';

function game(first:string,second:string,offset=0,mode='competitive'):Match {
  const prefix=first.padEnd(12,'WL')+second.padEnd(3,'W');
  // A valid 13-X fixture with the first 15 outcomes specified.
  const sequence=prefix+'W'.repeat(13-[...prefix].filter(x=>x==='W').length);
  const wins=[...sequence].filter(x=>x==='W').length;
  return {metadata:{match_id:'fixture',is_completed:true,started_at:'2026-12-12T00:00:00Z',
    game_length_in_ms:1200000,queue:{id:mode},season:{id:'act'}},
    players:[{puuid:'p',team_id:'Blue'},{puuid:'q',team_id:'Red'}],
    teams:[{team_id:'Blue',won:true,rounds:{won:wins}},{team_id:'Red',won:false,rounds:{won:sequence.length-wins}}],
    rounds:[...sequence].map((x,i)=>({id:i+offset,winning_team:x==='W'?'Blue':'Red'}))};
}

test('front, back, double, complete and reversal are classified by team and actual round IDs',()=>{
  for(const offset of [0,1]){
    assert.match(murageNotice(game('WL','WW',offset),'Blue'),/ムラゲ：前半/);
    assert.match(murageNotice(game('WW','WL',offset),'Blue'),/裏ムラゲ/);
    const double=murageNotice(game('WLW','WLW',offset),'Blue');
    assert.match(double,/ダブルムラゲ/);assert.doesNotMatch(double,/完全ムラゲ/);
    const complete=game('WLL','WLL',offset);
    complete.rounds!.reverse();
    assert.match(murageNotice(complete,'Blue'),/完全ムラゲ/);
    assert.doesNotMatch(murageNotice(complete,'Blue'),/ダブルムラゲ/);
    assert.match(murageNotice(complete,'Red'),/ムラゲ返し.*R2・R14/);
    const mixed=murageNotice(game('WL','LW',offset),'Blue');
    assert.match(mixed,/ムラゲ：前半/);assert.match(mixed,/ムラゲ返し.*R14/);
    assert.equal(murageNotice(game('WW','WW',offset),'Blue'),'');
    assert.match(resultMessage(complete,'p','Player')!.message,/完全ムラゲ[\s\S]*💬/);
    assert.doesNotMatch(resultMessage(complete,'q','Opponent')!.message,/完全ムラゲ/);
  }
});

test('missing, contradictory and incompatible round data never invent events',()=>{
  const good=()=>game('WLL','WLL');
  let m=good();delete m.rounds;assert.equal(murageNotice(m,'Blue'),'');
  m=good();m.rounds!.pop();assert.equal(murageNotice(m,'Blue'),'');
  m=good();m.rounds![1].id=0;assert.equal(murageNotice(m,'Blue'),'');
  m=good();m.rounds![1].winning_team='unknown';assert.equal(murageNotice(m,'Blue'),'');
  m=good();m.rounds![1].winning_team='Blue';assert.equal(murageNotice(m,'Blue'),'');
  m=good();m.metadata.is_completed=false;assert.equal(murageNotice(m,'Blue'),'');
  m=good();m.teams[1].team_id='Blue';assert.equal(murageNotice(m,'Blue'),'');
  for(const mode of ['swiftplay','spikerush','deathmatch','custom'])assert.equal(murageNotice(game('WL','WL',0,mode),'Blue'),'');
  assert.match(murageNotice(game('WL','WW',0,'unrated'),'Blue'),/ムラゲ：前半/);
});

test('13-0 does not invent R14; overtime does not restart the pistol classification',()=>{
  const m=game('WW','WW');
  m.rounds=Array.from({length:13},(_,id)=>({id,winning_team:'Blue'}));
  m.teams[0].rounds={won:13};m.teams[1].rounds={won:0};
  assert.equal(murageNotice(m,'Blue'),'');
  const seq='WW'+'L'.repeat(10)+'WW'+'W'.repeat(8)+'LL'+'WLWW';
  m.rounds=[...seq].map((x,id)=>({id,winning_team:x==='W'?'Blue':'Red'}));
  m.teams[0].rounds={won:[...seq].filter(x=>x==='W').length};
  m.teams[1].rounds={won:[...seq].filter(x=>x==='L').length};
  assert.equal(murageNotice(m,'Blue'),'');
});

test('three recorded games only, scoped by player/mode/ACT and time; unknown breaks streak',async()=>{
  const sql=new DatabaseSync(':memory:');
  try{
    sql.exec('CREATE TABLE notifications(riot_id TEXT,match_id TEXT,message TEXT,ended_at INTEGER,mode TEXT,act_id TEXT,outcome TEXT); CREATE INDEX notifications_act_cover ON notifications(riot_id,act_id,mode,ended_at DESC,match_id DESC,outcome);');
    const add=sql.prepare('INSERT INTO notifications VALUES(?,?,?,?,?,?,?)');
    const message=resultMessage(game('WL','WW'),'p','Player')!.message;
    const notice:Notice={riot_id:'p',match_id:'c',message,ended_at:3,mode:'competitive',act_id:'act',act_name:null,outcome:'win'};
    const queries:string[]=[];
    const db={prepare:(q:string)=>{queries.push(q);return {bind:(...args:Array<string|number|null>)=>({
      first:async()=>sql.prepare(q).get(...args),
      all:async()=>({results:sql.prepare(q).all(...args)})
    })};}} as unknown as D1Database;
    add.run('p','a',message,1,'competitive','act','win');
    add.run('p','b',message,2,'competitive','act','loss');
    add.run('p','c',message,3,'competitive','act','win');
    add.run('p','later','unknown',4,'competitive','act','win');
    add.run('p','else','unknown',2,'unrated','act','win');
    assert.match(await notificationContent(db,notice),/ムラゲの意志/);
    assert.equal(queries.filter(q=>q===MURAGE_STREAK_SQL).length,1);
    const plan=sql.prepare('EXPLAIN QUERY PLAN '+MURAGE_STREAK_SQL).all('p','competitive','act',3,3,'c').map(r=>String(r.detail)).join(' ');
    assert.match(plan,/notifications_act_cover/);assert.doesNotMatch(plan,/TEMP B-TREE/);
    sql.prepare("UPDATE notifications SET message='unknown',outcome=NULL WHERE match_id='b'").run();
    assert.doesNotMatch(await notificationContent(db,notice),/ムラゲの意志/);
    queries.length=0;
    assert.doesNotMatch(await notificationContent(db,{...notice,message:'normal'}),/ムラゲの意志/);
    assert.ok(!queries.includes(MURAGE_STREAK_SQL));
  }finally{sql.close();}
});
