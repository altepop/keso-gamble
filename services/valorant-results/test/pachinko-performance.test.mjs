import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
import {readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {Miniflare} from 'miniflare';
import {kpSchema} from '../src/kp.ts';
import {createPhysicsProbe} from '../../../pachinko/physics-probe.js';

const root = new URL('../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root),'utf8');
const load = path => JSON.parse(read(path));
const fixture = kind => load('tests/fixtures/pachinko/'+kind+'.json');
const board = load('pachinko/boards/first-prototype.json');
const traces = load('pachinko/boards/first-prototype-traces.json');
const config = JSON.stringify({bundle:{machine:{...fixture('machine'),board:traces.board},
  board,effects:fixture('effects'),assets:fixture('assets')},
policy:{stOnJackpot:'renew',onMissedRush:'time-short',rightCarry:'drain'},traces});
const users = Array.from({length:10}, (_,i) => ({guild:'fixture-'+Math.floor(i/5),user:'tester-'+i}));
const percentile = (list,p) => [...list].sort((a,b)=>a-b)[Math.ceil(list.length*p)-1];

function cpuSnapshot() {
  if (process.platform !== 'linux') return null;
  try {
    const tasks = '/proc/'+process.pid+'/task/';
    const children = new Set(readdirSync(tasks).flatMap(tid=>{
      try{return readFileSync(tasks+tid+'/children','utf8').trim().split(/\s+/).filter(Boolean);}
      catch{return [];}
    }));
    const hz = Number(execFileSync('getconf',['CLK_TCK'],{encoding:'utf8'}));
    const workers = [...children].filter(pid=>{
      try{return readFileSync('/proc/'+pid+'/comm','utf8').trim()==='workerd';}
      catch{return false;}
    });
    if (!workers.length || !hz) return null;
    return Object.fromEntries(workers.map(pid=>{
      const stat = readFileSync('/proc/'+pid+'/stat','utf8');
      const fields = stat.slice(stat.lastIndexOf(')')+2).split(' ');
      return [pid,(Number(fields[11])+Number(fields[12]))*1000/hz];
    }));
  } catch {return null;}
}

function isolatedWorker() {
  const modules = {};
  for (const file of ['authority.js','engine.js','definitions.js']) {
    modules[file] = {type:'esm',contents:read('pachinko/'+file)};
  }
  for (const file of ['pachinko-api','kp-operation-limit','pachinko-records']) {
    const contents = stripTypeScriptTypes(read('services/valorant-results/src/'+file+'.ts'),{mode:'strip'})
      .replace('../../../pachinko/authority.js','./authority.js').replace('./kp-operation-limit.ts','./kp-operation-limit.mjs');
    modules[file+'.mjs'] = {type:'esm',contents};
  }
  modules['worker.mjs'] = {type:'esm',contents:`
import {pachinkoApi} from './pachinko-api.mjs';
import {pachinkoRecordsApi} from './pachinko-records.mjs';
const owners=${JSON.stringify(users)};
const config=${JSON.stringify(config)};
function metered(db, totals){
  function capture(result){
    if(!Number.isSafeInteger(result.meta.rows_read)||!Number.isSafeInteger(result.meta.rows_written))
      throw Error('Missing D1 measurement');
    totals.statements++; totals.rowsRead+=result.meta.rows_read; totals.rowsWritten+=result.meta.rows_written;
    return result;
  }
  function wrap(statement){
    return {bind:(...args)=>wrap(statement.bind(...args)),
      run:async()=>capture(await statement.run()),
      all:async()=>capture(await statement.all()),
      first:async()=>capture(await statement.all()).results[0]??null};
  }
  return {prepare:sql=>wrap(db.prepare(sql))};
}
export default {async fetch(request,env){
  const url=new URL(request.url);
  const owner=owners[Number(url.searchParams.get('fixture'))];
  const totals={statements:0,rowsRead:0,rowsWritten:0};
  const mode=url.searchParams.get('drain')==='1'?'drain':'active';
  const isolated={DB:metered(env.DB,totals),KP_PACHINKO_MODE:mode,KP_PACHINKO_CONFIG:config};
  const reply=(body,status=200)=>Response.json(body,{status});
  const at=Number(url.searchParams.get('clock'));
  const started=performance.now();
  const response=url.pathname.endsWith('/history')||url.pathname.endsWith('/stats')
    ?await pachinkoRecordsApi(request,isolated,owner,reply)
    :await pachinkoApi(request,isolated,owner,reply,at);
  return Response.json({status:response.status,body:await response.json(),totals,elapsed:performance.now()-started});
}};`};
  return new Miniflare({workers:[{config:{name:'pachinko-phase17',
    compatibilityDate:'2026-10-24',env:{DB:{type:'d1'}},manifest:{mainModule:'worker.mjs',modules}}}]});
}

async function provision(db) {
  const source = new DatabaseSync(':memory:');
  try {
    for (const sql of kpSchema.filter(sql=>/CREATE TABLE IF NOT EXISTS kp_(?:ledger|wallets)\(|CREATE TRIGGER IF NOT EXISTS kp_ledger_apply /.test(sql))) source.exec(sql);
    source.exec('CREATE TABLE kp_debts(guild TEXT,user TEXT,amount INTEGER,PRIMARY KEY(guild,user))');
    for (const phase of [14,15,16]) source.exec(read('services/valorant-results/schema/pachinko-phase'+phase+'.sql'));
    for (const {sql} of source.prepare("SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid").all())
      await db.prepare(sql).run();
  } finally {source.close();}
  await db.batch(users.map(({guild,user})=>db.prepare('INSERT INTO kp_wallets(guild,user,balance) VALUES(?,?,100)').bind(guild,user)));
}

test('Phase 17 isolated Worker/D1 load, rejected claims, replay and drain settlement', async () => {
  const runtime = isolatedWorker();
  try {
    const db = await runtime.getD1Database('DB','pachinko-phase17');
    await provision(db);
    const base=1712345678000, summaries={}, perUser=Array(10).fill(0);
    const request=async (i,path,body,options={})=>{
      const url = new URL('http://localhost/api/kp/pachinko'+path);
      url.searchParams.set('fixture',String(i));
      url.searchParams.set('clock',String(options.at??base));
      if (options.drain) url.searchParams.set('drain','1');
      if (options.id) url.searchParams.set('sessionId',options.id);
      const amount=await runtime.dispatchFetch(url.toString(),{...(body?{method:'POST',body:JSON.stringify(body)}:{})});
      assert.equal(amount.status,200);
      const result=await amount.json();
      assert.ok(result.totals.statements>=0);
      perUser[i]+=result.totals.rowsRead;
      return result;
    };
    const op=(i,action)=>'phase17-'+action+'-member-'+i;
    const ids=users.map((_,i)=>i);
    const startReq=i=>({action:'start',operationId:op(i,'start')});
    const cpuBefore=cpuSnapshot();
    const results=await Promise.all(ids.map(i=>request(i,'',startReq(i))));
    assert.ok(results.every(r=>r.status===200),JSON.stringify(results.map(x=>x.status)));
    summaries.start={rowsRead:results.reduce((a,r)=>a+r.totals.rowsRead,0),rowsWritten:results.reduce((a,r)=>a+r.totals.rowsWritten,0),
      p50Ms:percentile(results.map(r=>r.elapsed),0.5),p95Ms:percentile(results.map(r=>r.elapsed),0.95)};
    const sessions=results.map(r=>r.body.session.sessionId);
    const round=async (name,callback,expected)=>{
      const values=await Promise.all(ids.map(callback));
      assert.deepEqual(values.map(x=>x.status),Array(10).fill(expected),name);
      summaries[name]={
        rowsRead:values.reduce((a,v)=>a+v.totals.rowsRead,0),
        rowsWritten:values.reduce((a,v)=>a+v.totals.rowsWritten,0),
        p50Ms:percentile(values.map(v=>v.elapsed),0.5),p95Ms:percentile(values.map(v=>v.elapsed),0.95),
      };
      return values;
    };
    const saved=await round('startRetry',i=>request(i,'',startReq(i)),200);
    assert.deepEqual(saved.map(v=>v.body),results.map(v=>v.body));
    assert.equal(summaries.startRetry.rowsWritten,0);
    await round('foreignSession',i=>request(i,'',null,{id:sessions[(i+1)%10]}),404);
    await round('badInput',i=>request(i,'',{action:'play',operationId:op(i,'forged'),sessionId:sessions[i],version:1,
      shots:[{route:'left',power:25,pocketId:'starter'}]}),400);
    assert.equal(summaries.badInput.rowsWritten,0);
    assert.equal(summaries.foreignSession.rowsWritten,0);
    await round('play',i=>request(i,'',{action:'play',operationId:op(i,'play'),sessionId:sessions[i],version:1,
      shots:Array.from({length:4},()=>({route:'left',power:25}))},{at:base+2400}),200);
    const settleReq=i=>({action:'settle',operationId:op(i,'settle'),sessionId:sessions[i],version:2});
    const done=await round('settleDrain',i=>request(i,'',settleReq(i),{at:base+3000,drain:true}),200);
    assert.ok(done.every(v=>v.body.session.exchangeKp===3));
    const retry=await round('settleRetry',i=>request(i,'',settleReq(i),{at:base+3000,drain:true}),200);
    assert.deepEqual(retry.map(v=>v.body),done.map(v=>v.body));
    assert.equal(summaries.settleRetry.rowsWritten,0);
    await round('history',i=>request(i,'/history'),200);
    const stats=await round('stats',i=>request(i,'/stats'),200);
    assert.ok(stats.every(v=>v.body.totals.sessions===1&&v.body.totals.netKp===-7));
    const wallets=(await db.prepare('SELECT balance FROM kp_wallets').all()).results;
    assert.equal(wallets.length,10);
    assert.ok(wallets.every(w=>w.balance===93));
    const cpuAfter=cpuSnapshot();
    const processCpuMs=cpuBefore&&cpuAfter&&Object.keys(cpuBefore).every(pid=>Object.hasOwn(cpuAfter,pid))?
      Object.keys(cpuBefore).reduce((sum,pid)=>sum+cpuAfter[pid]-cpuBefore[pid],0):null;
    const maxFixtureReads=Math.max(...perUser);
    const assumedSessionsPerDay=60;
    assert.ok(maxFixtureReads*assumedSessionsPerDay<50000,'fixture projection exceeds provisional 50k reads/day');
    console.log('PACHINKO_PHASE17_LOAD '+JSON.stringify({members:10,processCpuMs,summaries,maxFixtureReads,
      assumedSessionsPerDay,projectedRowsPerDay:maxFixtureReads*assumedSessionsPerDay}));
  } finally {await runtime.dispose();}
});

test('Phase 17 fixed-step endurance maintains the ball cap and terminal accounting', () => {
  const probe = createPhysicsProbe(board);
  let accepted = 0;
  for (let tick = 0;tick < 30000;tick += 60) {
    if (probe.launch('left',25)) accepted++;
    probe.advance(60);
    assert.ok(probe.snapshot().balls.length<=board.physics.maxActiveBalls);
  }
  probe.advance(1500);
  const end = probe.snapshot();
  const terminal = end.counts.out+end.counts.expired+Object.values(end.pockets).reduce((a,b)=>a+b,0);
  assert.equal(end.balls.length,0);
  assert.equal(terminal,accepted);
  assert.equal(accepted,500);
});
