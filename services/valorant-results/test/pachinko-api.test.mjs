import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {Miniflare} from 'miniflare';
import {pachinkoApi} from '../src/pachinko-api.ts';
import {kpApi} from '../src/kp-api.ts';
import {createKpSession, initializeKp} from '../src/kp.ts';

const read = path => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8');
const json = path => JSON.parse(read(path));
const fixtures = name => json('tests/fixtures/pachinko/' + name + '.json');
const board = json('pachinko/boards/first-prototype.json');
const traces = json('pachinko/boards/first-prototype-traces.json');
const config = JSON.stringify({
  bundle: {machine: {...fixtures('machine'), board: traces.board}, board, effects: fixtures('effects'), assets: fixtures('assets')},
  policy: {stOnJackpot: 'renew', onMissedRush: 'time-short', rightCarry: 'drain'}, traces,
});
const guild = '100000000000000100';
const user = '100000000000000101';
const owner = {guild, user};
const other = {...owner, user: '100000000000000102'};
const mapping = {guildId: guild, accounts: [{riotId: 'Pachinko#JP1', discordUserId: user}]};
const endpoint = 'http://localhost/api/kp/pachinko';
const initialTime = 1712345678000;
const reply = (value, status = 200) => Response.json(value, {status});
const op = value => 'operation-' + String(value).padStart(10, '0');

async function isolated(callback) {
  const worker = new Miniflare({workers: [{config: {
    name: 'pachinko-phase14',
    compatibilityDate: '2026-10-24',
    env: {DB: {type: 'd1'}},
    manifest: {mainModule: 'worker.mjs', modules: {'worker.mjs': {
      type: 'esm', contents: 'export default {fetch(){return new Response("fixture only")}}',
    }}},
  }}]});
  try {
    const DB = await worker.getD1Database('DB', 'pachinko-phase14');
    const env = {DB, KP_PACHINKO_MODE: 'active', KP_PACHINKO_CONFIG: config};
    await initializeKp(env, mapping);
    const schema = new DatabaseSync(':memory:');
    try {
      schema.exec(read('services/valorant-results/schema/pachinko-phase14.sql'));
      for (const {sql} of schema.prepare("SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid").all()) {
        await DB.prepare(sql).run();
      }
    } finally { schema.close(); }
    await DB.prepare('UPDATE kp_wallets SET balance=50 WHERE guild=? AND user=?').bind(guild, user).run();
    const request = (body, subject = owner, at = initialTime, id) => pachinkoApi(
      new Request(endpoint + (id ? '?sessionId=' + id : ''), body ? {method: 'POST', body: JSON.stringify(body)} : {}),
      env, subject, reply, at);
    const balance = async () => (await DB.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?')
      .bind(guild,user).first()).balance;
    await callback({env, DB, request, balance});
  } finally { await worker.dispose(); }
}

test('Phase 14 Worker route is off by default and isolates existing KP authentication', async () => {
  const disabled = await kpApi(new Request(endpoint), {DB: null}, mapping);
  assert.equal(disabled.status, 404);
  await isolated(async ({env}) => {
    assert.equal((await kpApi(new Request(endpoint), env, mapping)).status, 401);
    const token = await createKpSession(env, guild, user);
    assert.equal((await kpApi(new Request(endpoint, {headers: {Authorization: 'Bearer '+token, Origin: 'https://invalid.example'}}), env, mapping)).status, 403);
    const response = await kpApi(new Request(endpoint, {headers: {Authorization: 'Bearer '+token}}), env, mapping);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {session: null, canStart: true});
  });
});

test('Phase 14 reserves start once, handles resends and settles pending results during drain', async () => {
  await isolated(async ({env, DB, request, balance}) => {
    await DB.prepare('INSERT INTO kp_debts(guild,user,amount,since) VALUES(?,?,1,?)').bind(guild,user,initialTime).run();
    assert.equal((await request({action:'start',operationId:op(0)})).status, 409);
    assert.equal(await balance(), 50);
    await DB.prepare('DELETE FROM kp_debts WHERE guild=? AND user=?').bind(guild,user).run();
    const command = {action: 'start', operationId: op(1)};
    const starts = await Promise.all([request(command), request(command)]);
    assert.deepEqual(starts.map(r => r.status), [200, 200]);
    assert.equal((await request({...command, operationId: op(2)})).status, 409);
    const [s1,s2] = await Promise.all(starts.slice(0,2).map(r => r.json()));
    assert.deepEqual(s1,s2);
    const sessionId = s1.session.sessionId;
    assert.equal(await balance(), 40);
    assert.equal((await request(null, other, initialTime, sessionId)).status, 404);
    assert.equal((await request({action: 'play', operationId: op(1), sessionId, version: 1, shots: []})).status, 409);
    assert.equal((await request({action: 'play', operationId: op(5), sessionId, version: 1,
      shots: [{route:'left',power:25,pocketId:'starter'}]})).status, 400);

    const mutation = operationId => request({action: 'play', operationId, sessionId, version: 1, shots: [{route:'left',power:25}]});
    const results = await Promise.all([mutation(op(3)), mutation(op(4))]);
    assert.deepEqual(results.map(x => x.status).sort(), [200, 409]);
    const restored = await (await request(null, owner, initialTime, sessionId)).json();
    assert.equal(restored.session.inFlight, 1);
    assert.equal(restored.session.version, 2);
    assert.equal(restored.session.balls, 9);
    assert.equal(restored.session.authority, undefined);

    env.KP_PACHINKO_MODE = 'drain';
    assert.equal((await request({action:'start',operationId:op(6)})).status, 423);
    assert.equal((await request({action:'play',operationId:op(7),sessionId,version:2,shots:[{route:'left',power:25}]})).status, 423);
    const settle = {action:'settle',operationId:op(8),sessionId,version:2};
    const results2 = await Promise.all([request(settle), request(settle)]);
    assert.deepEqual(results2.map(r => r.status), [200, 200]);
    const [done,retry] = await Promise.all(results2.map(r => r.json()));
    assert.deepEqual(done,retry);
    assert.equal(done.session.status, 'settled');
    assert.equal(done.session.exchangeKp, 4);
    assert.equal(done.session.inFlight, 0);
    assert.equal(done.session.resolvedSpins, 1);
    assert.equal(await balance(), 44);
    assert.equal((await request({...settle,operationId:op(9)})).status, 409);
    const ledger = await DB.prepare("SELECT delta FROM kp_ledger WHERE guild=? AND user=? AND kind LIKE 'pachinko-%' ORDER BY id")
      .bind(guild,user).all();
    assert.deepEqual(ledger.results.map(row=>row.delta).sort((a,b)=>a-b), [-10,4]);
  });
});

test('Phase 14 rolls back session and wallet if the atomic ledger insertion fails', async () => {
  await isolated(async ({DB, request, balance}) => {
    const {session} = await (await request({action:'start', operationId:op(1)})).json();
    const id = 'pachinko:' + session.sessionId + ':settle';
    await DB.prepare("INSERT INTO kp_ledger(id,guild,user,delta,kind,at) VALUES(?,?,?,0,'fault-fixture',0)").bind(id,guild,user).run();
    const command = {action:'settle',operationId:op(2),sessionId:session.sessionId,version:1};
    assert.equal((await request(command)).status, 503);
    const {session: restored} = await (await request(null,owner,initialTime,session.sessionId)).json();
    assert.equal(restored.status, 'open');
    assert.equal(restored.version, 1);
    assert.equal(await balance(), 40);
    assert.equal(await DB.prepare('SELECT id FROM pachinko_operations WHERE guild=? AND user=? AND id=?').bind(guild,user,op(2)).first(), null);
    await DB.prepare('DELETE FROM kp_ledger WHERE id=?').bind(id).run();
    const retry = await request(command);
    assert.equal(retry.status, 200);
    assert.equal(await balance(), 45);
  });
});
