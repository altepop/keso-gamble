// Browser integration fixture. Browser requests are intercepted by Playwright.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {pachinkoApi,pachinkoSpecApi} from '../src/pachinko-api.ts';
import {pachinkoRecordsApi} from '../src/pachinko-records.ts';
import {communityFeed,feedRevision} from '../src/community-feed.ts';
import {createInitialState} from '../../../js/engine.js';

const root = new URL('../../../', import.meta.url);
const read = path => readFileSync(new URL(path,root),'utf8');
const json = path => JSON.parse(read(path));
const board = json('pachinko/boards/first-prototype.json');
const traces = json('pachinko/boards/first-prototype-traces.json');
const fixture = name => json('tests/fixtures/pachinko/'+name+'.json');
const config = JSON.stringify({
  bundle:{machine:{...fixture('machine'),board:traces.board},board,effects:fixture('effects'),assets:fixture('assets')},
  policy:{stOnJackpot:'renew',onMissedRush:'time-short',rightCarry:'drain'},traces,
});
const actor = {guild:'phase18-isolated',user:'phase18-fixture-owner'};
const names = new Map([[actor.user,'試験用メンバー']]);
const token = 'a'.repeat(48);
const origin = 'https://pachinko-e2e.invalid';

function seed(db) {
  const kp = read('services/valorant-results/src/kp.ts');
  const statements = [...kp.matchAll(/`(CREATE (?:TABLE|TRIGGER) IF NOT EXISTS (?:kp_wallets|kp_ledger|kp_operations|kp_settings|kp_ledger_apply)\b[^\x60]*)`/g)];
  assert.equal(statements.length,5,'KP wallet, ledger, operations, settings and wallet trigger');
  for (const [,sql] of statements) db.exec(sql);
  db.exec('CREATE TABLE kp_debts(guild TEXT,user TEXT,amount INTEGER,PRIMARY KEY(guild,user))');
  for (const phase of [14,15,16]) db.exec(read('services/valorant-results/schema/pachinko-phase'+phase+'.sql'));
  db.prepare('INSERT INTO kp_wallets(guild,user,balance) VALUES(?,?,100)').run(actor.guild,actor.user);
}

function adapter(db) {
  return {prepare(sql) {
    const statement = db.prepare(sql);
    function bound(values) {
      return {
        bind:(...args)=>bound(args),
        all:async()=>({results:statement.all(...values)}),
        run:async()=>statement.run(...values),
        first:async()=>statement.get(...values)??null,
      };
    }
    return bound([]);
  }};
}

export function isolatedPachinkoBrowser() {
  const db = new DatabaseSync(':memory:');
  try {seed(db);} catch(error) {db.close();throw error;}
  const env = {DB:adapter(db),KP_PACHINKO_MODE:'active',KP_PACHINKO_CONFIG:config};
  const headers = {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization,Content-Type',
    'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Cache-Control':'no-store'};
  const reply = (value,status=200)=>Response.json(value,{status,headers});
  let clock = Date.now();
  const settlements = [];
  let drop = false;
  const balance = () => db.prepare('SELECT balance FROM kp_wallets WHERE guild=? AND user=?').get(actor.guild,actor.user).balance;

  async function handle(request) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api\/kp\//,'');
    if (request.method === 'OPTIONS') return {response:new Response(null,{status:204,headers})};
    if (path === 'auth') return {response:reply({token})};
    if (path === 'activity/config') return {response:reply({available:false})};
    if (path === 'pachinko/spec') return {response:await pachinkoSpecApi(env,reply)};
    if (request.headers.get('Authorization') !== 'Bearer '+token) return {response:reply({},401)};
    if (path === 'state') return {response:reply({...createInitialState(),cash:balance(),serverWallet:true,selfUserId:actor.user,
      members:[],claims:[],directives:[]})};
    if (path === 'pulse') return {response:reply({pulse:'fixture-'+balance()})};
    if (path === 'feed') return {response:reply({...await communityFeed(env,actor.guild,names),revision:await feedRevision(env)})};
    if (path === 'pachinko/history'||path === 'pachinko/stats')
      return {response:await pachinkoRecordsApi(request,env,actor,reply)};
    if (path !== 'pachinko') return {response:reply({error:'Fixture endpoint unavailable'},404)};
    if (request.method === 'POST') {
      const input = await request.clone().json();
      if (input.action === 'settle') settlements.push(input.operationId);
      const response = await pachinkoApi(request,env,actor,reply,clock);
      if (input.action === 'settle' && drop && response.ok) {
        drop = false;
        return {response,loseResponse:true};
      }
      return {response};
    }
    return {response:await pachinkoApi(request,env,actor,reply,clock)};
  }

  return {handle,balance,settlements,feed:()=>communityFeed(env,actor.guild,names),
    advance(ms) {clock+=ms;},
    drain() {env.KP_PACHINKO_MODE='drain';},
    dropNextSettlement() {drop=true;},
    ledger() {return db.prepare("SELECT delta FROM kp_ledger WHERE guild=? AND user=? AND kind LIKE 'pachinko-%' ORDER BY delta")
      .all(actor.guild,actor.user).map(row=>row.delta);},
    close() {db.close();},
  };
}
