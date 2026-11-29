import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {kpSchema} from '../src/kp.ts';
import {pachinkoRecordsApi} from '../src/pachinko-records.ts';
import {kpApi} from '../src/kp-api.ts';

const schema = phase => readFileSync(new URL('../schema/pachinko-phase'+phase+'.sql',import.meta.url),'utf8');
const owner = {guild:'fixture-guild',user:'fixture-owner'};
const other = {...owner,user:'fixture-other'};
const reply = (body,status=200) => Response.json(body,{status});
const id = n => '00000000-0000-0000-0000-'+String(n).padStart(12,'0');

function fixture() {
  const db = new DatabaseSync(':memory:');
  for (const sql of kpSchema.filter(s => /CREATE TABLE IF NOT EXISTS kp_(?:ledger|wallets)\(|CREATE TRIGGER IF NOT EXISTS kp_ledger_apply /.test(s))) db.exec(sql);
  db.exec('CREATE TABLE kp_debts(guild TEXT,user TEXT,amount INTEGER)');
  db.exec(schema(14));
  for (const {guild,user} of [owner,other]) db.prepare('INSERT INTO kp_wallets(guild,user,balance) VALUES(?,?,100)').run(guild,user);
  const write = db.prepare('INSERT INTO pachinko_operations VALUES(?,?,?,?,?,?,?,?,?,?,?)');
  const start = (n,subject=owner) => write.run(subject.guild,subject.user,'start-'+n,id(n),'start',0,'start',
    JSON.stringify({expiresAt:3000}),'{}',-10,1000);
  const settle = (n,exchange,subject=owner) => write.run(subject.guild,subject.user,'settle-'+n,id(n),'settle',1,'settle',
    JSON.stringify({authority:{shotSeq:n,game:{resolvedSpins:1}}}),'{}',exchange,4000);
  const env = {DB: {prepare(sql) {
    return {bind(...values) {
      return {first:async()=>db.prepare(sql).get(...values)??null,all:async()=>({results:db.prepare(sql).all(...values)})};
    }};
  }}};
  const read = (query,subject=owner) => pachinkoRecordsApi(new Request('http://localhost/api/kp/pachinko/'+query),env,subject,reply);
  return {db,start,settle,read};
}

test('Phase 15 backfills once and paginates only the owner’s settlements', async () => {
  const {db,start,settle,read} = fixture();
  try {
    start(1); settle(1,5);
    db.exec(schema(15)); db.exec(schema(15));
    assert.equal((await (await read('stats')).json()).totals.sessions,1);
    start(2); settle(2,17);
    start(3,other); settle(3,21,other);
    start(4);
    assert.deepEqual((await (await read('stats')).json()).totals,
      {sessions:2,loanKp:20,exchangeKp:22,netKp:2,durationMs:4000,fired:3,spins:2});
    const first = await (await read('history?limit=1')).json();
    assert.equal(first.items[0].sessionId,id(2));
    assert.equal(first.items[0].netKp,7);
    const second = await (await read('history?limit=1&cursor='+encodeURIComponent(first.nextCursor))).json();
    assert.equal(second.items[0].sessionId,id(1));
    assert.equal(second.nextCursor,null);
    assert.deepEqual((await (await read('history',other)).json()).items.map(item=>item.sessionId),[id(3)]);
    assert.equal((await read('history?limit=31')).status,400);
    assert.equal((await read('history?cursor=invalid')).status,400);
    const plan = db.prepare('EXPLAIN QUERY PLAN SELECT session_id FROM pachinko_settled_records WHERE guild=? AND user=? ORDER BY at DESC,session_id DESC LIMIT 30')
      .all(owner.guild,owner.user).map(row=>row.detail).join('\n');
    assert.match(plan,/pachinko_history_settlement/);
  } finally {db.close();}
});

test('Phase 15 history and totals roll back if the ledger cannot commit', async () => {
  const {db,start,settle,read} = fixture();
  try {
    db.exec(schema(15)); start(1);
    db.prepare("INSERT INTO kp_ledger VALUES(?,?,?,0,'fixture',0)").run('pachinko:'+id(1)+':settle',owner.guild,owner.user);
    assert.throws(()=>settle(1,5),/UNIQUE/);
    assert.equal((await (await read('stats')).json()).totals.sessions,0);
    assert.deepEqual((await (await read('history')).json()).items,[]);
    assert.equal(db.prepare('SELECT status FROM pachinko_sessions WHERE id=?').get(id(1)).status,'open');
  } finally {db.close();}
});

test('Phase 15 spec exposes provisional conditions without reading a wallet', async () => {
  const read = path => JSON.parse(readFileSync(new URL('../../../'+path,import.meta.url),'utf8'));
  const traces = read('pachinko/boards/first-prototype-traces.json');
  const f = name => read('tests/fixtures/pachinko/'+name+'.json');
  const bundle = {machine:{...f('machine'),board:traces.board},board:read('pachinko/boards/first-prototype.json'),
    effects:f('effects'),assets:f('assets')};
  const policy = {stOnJackpot:'renew',onMissedRush:'time-short',rightCarry:'drain'};
  const endpoint = 'http://localhost/api/kp/pachinko/spec';
  const env = {DB:null,KP_PACHINKO_MODE:'drain',KP_PACHINKO_CONFIG:JSON.stringify({bundle,policy,traces})};
  assert.equal((await kpApi(new Request(endpoint),{DB:null})).status,404);
  assert.equal((await kpApi(new Request(endpoint,{headers:{Origin:'https://invalid.example'}}),env)).status,403);
  const response = await kpApi(new Request(endpoint),env);
  assert.equal(response.status,200);
  const spec = await response.json();
  assert.equal(spec.status,'provisional');
  assert.equal(spec.canStart,false);
  assert.deepEqual(spec.lottery.normal,bundle.machine.lottery.normal);
  assert.equal(spec.limits.additionalLoans,false);
  assert.equal(spec.traces,undefined);
  assert.equal(spec.session,undefined);
});
