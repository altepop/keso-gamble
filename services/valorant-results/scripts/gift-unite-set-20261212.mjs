// Owner-authorized one-time present. Fixed recipient, fixed items, zero KP delta.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {NORMAL_RELIC_BY_ID} from '../src/relic-catalog.ts';
import {evaluateRelicBonus,relicWinFactor,relicFlags,RELIC_LOSS_MEMORY_MS} from '../src/relics.ts';
import {D1_PRODUCTION_ID} from '../../../scripts/duel-d1-backup.mjs';
const user='590461900907872266';
const ids=['normal.abyss.crown','normal.pact.eclipse','normal.pact.chain','normal.unite.transcendent'];
const hash=createHash('sha256').update('owner-gift:unite:2026-12-12:'+user).digest('hex');
const op=hash.slice(0,32);
function prepare(raw,now){
 const state=JSON.parse(raw),c=state.relics??(state.relics={totalSummons:0,items:{},equipped:[]});
 assert.ok(c.items&&Array.isArray(c.equipped));
 const before=c.equipped.map(id=>c.items[id]).filter(Boolean).map(x=>structuredClone(x));
 for(const id of ids){
  const d=NORMAL_RELIC_BY_ID.get(id);assert.ok(d);
  const prev=c.items[id];
  if(prev){assert.equal(prev.origin,'normal');assert.ok(Number.isSafeInteger(prev.count)&&prev.count>=1&&prev.count<Number.MAX_SAFE_INTEGER);}
  // One genuine gift copy each; never discard a pre-existing count or better foil.
  const count=(prev?.count??0)+1;
  c.items[id]={...prev,id,name:d.name,origin:'normal',rarity:d.rarity,power:d.power+Math.min(60,Math.floor(Math.log2(count))*5),ability:d.ability,mode:d.mode,skill:d.skill,percent:d.percent,cap:d.cap,count,
   mutation:prev?.mutation?.kind==='risk'&&prev.mutation.percent>=24?prev.mutation:{kind:'risk',percent:24,at:now},
   foil:prev?.foil&&prev.foil.percent>=3?prev.foil:{kind:'starlit',percent:3,at:now}};
 }
 // Retain the pre-gift equipped snapshot and enforce a fresh 90-minute lead even for first equipment.
 c.recentLoadouts=[{items:before,until:now+RELIC_LOSS_MEMORY_MS},...(c.recentLoadouts??[]).filter(x=>x.until>now)].slice(0,8);
 c.equipped=[...ids];c.loadoutChangedAt=now;
 const result={gift:'owner-present-2026-12-12',items:ids,counts:ids.map(id=>c.items[id].count)};
 const amount=8000,detail=evaluateRelicBonus(c,'unite',{amount,win:true});
 const full=amount+Math.floor(detail.bonus*relicWinFactor(relicFlags(c),false));
 assert.ok(full>amount*30);
 return {state,result,full};
}
function selfTest(){
 const raw=JSON.stringify({cash:123,holdings:{x:5},relics:{totalSummons:99,items:{'old':{id:'old',count:7},[ids[0]]:{id:ids[0],origin:'normal',count:12}},equipped:['old'],presets:{old:['old']}}});
 const p=prepare(raw,123456789);
 assert.equal(p.state.cash,123);assert.deepEqual(p.state.holdings,{x:5});assert.equal(p.state.relics.totalSummons,99);
 assert.equal(p.state.relics.items.old.count,7);assert.equal(p.state.relics.items[ids[0]].count,13);
 assert.equal(p.state.relics.recentLoadouts[0].items[0].id,'old');assert.deepEqual(p.state.relics.presets,{old:['old']});
 assert.deepEqual(p.state.relics.equipped,ids);assert.equal(p.state.relics.loadoutChangedAt,123456789);
 console.log('Gift fixture passed; verified payout calculation.');
}
selfTest();
if(process.argv.includes('--apply')){
 const token=process.env.CLOUDFLARE_API_TOKEN,account=process.env.CLOUDFLARE_ACCOUNT_ID;
 if(!token||!/^[a-f0-9]{32}$/i.test(account??''))throw Error('Production credentials unavailable');
 const url='https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database/'+D1_PRODUCTION_ID+'/query';
 async function query(sql,params){
  const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({sql,params}),signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw Error('D1 HTTP '+r.status);
  const p=await r.json(),x=p.result?.[0];if(!p.success||!x?.success)throw Error('D1 query failed');
  return x;
 }
 const select=()=>query('SELECT s.guild,s.data,s.version AS sv,w.version AS wv FROM kp_state s JOIN kp_wallets w ON w.guild=s.guild AND w.user=s.user WHERE s.user=? LIMIT 2',[user]);
 const rows=(await select()).results;
 if(rows.length!==1)throw Error('Recipient state not uniquely identified; no write');
 const guild=rows[0].guild;
 const receipt=()=>query('SELECT request_hash,response,delta,state FROM kp_operations WHERE guild=? AND user=? AND id=?',[guild,user,op]);
 let existing=(await receipt()).results[0];
 if(!existing){
  const before=rows[0],now=Date.now(),p=prepare(before.data,now);
  const inserted=await query('INSERT INTO kp_operations(id,guild,user,request_hash,response,delta,state,directive,at) SELECT ?,?,?,?,?,0,?,NULL,? WHERE EXISTS(SELECT 1 FROM kp_state s JOIN kp_wallets w ON w.guild=s.guild AND w.user=s.user WHERE s.guild=? AND s.user=? AND s.version=? AND w.version=?) ON CONFLICT(guild,user,id) DO NOTHING',[op,guild,user,hash,JSON.stringify({result:p.result}),JSON.stringify(p.state),now,guild,user,before.sv,before.wv]);
  existing=(await receipt()).results[0];
  if(!existing)throw Error('Concurrent state change; no gift committed');
  console.log('Operation write changes='+inserted.meta.changes);
 }
 assert.equal(existing.request_hash,hash);assert.equal(existing.delta,0);
 const saved=JSON.parse(existing.state).relics;
 const result=JSON.parse(existing.response).result;
 assert.deepEqual(saved.equipped,ids);assert.deepEqual(result.items,ids);
 for(const id of ids){assert.equal(saved.items[id].mutation.kind,'risk');assert.ok(saved.items[id].foil.percent>=3);}
 const after=(await select()).results;
 assert.equal(after.length,1);assert.equal(after[0].guild,guild);
 const actual=JSON.parse(after[0].data).relics;
 assert.deepEqual(actual.equipped,ids);
 for(const id of ids)assert.ok(actual.items[id].count>=saved.items[id].count);
 const a=8000,b=evaluateRelicBonus(actual,'unite',{amount:a,win:true});
 console.log(JSON.stringify({verified:true,recipientSuffix:user.slice(-4),items:ids.map(id=>({name:actual.items[id].name,count:actual.items[id].count,mutation:actual.items[id].mutation.kind,foil:actual.items[id].foil.kind})),unite8000:a+Math.floor(b.bonus*relicWinFactor(relicFlags(actual),false)),leadUntil:new Date(actual.loadoutChangedAt+90*60000).toISOString(),kpDelta:0}));
}
