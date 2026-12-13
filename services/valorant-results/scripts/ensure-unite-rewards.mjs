import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {UNITE_REWARD_SCHEMA} from '../src/unite-reward-schema.ts';
export async function ensureUniteSchema(directory,env=process.env,request=fetch){
 const config=JSON.parse(readFileSync(resolve(directory,'wrangler.jsonc'),'utf8')),db=config.d1_databases?.find(x=>x.binding==='DB');
 if(config.name!=='valorant-results'||!/^[0-9a-f]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID??'')||!/^[0-9a-f-]{36}$/i.test(db?.database_id??'')||!env.CLOUDFLARE_API_TOKEN)throw Error('Invalid Unite provisioning configuration');
 const query=async body=>{
  const r=await request('https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/d1/database/'+db.database_id+'/query',{method:'POST',headers:{Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Error('Unite schema HTTP '+r.status);
  const p=await r.json();if(!p.success||!p.result?.length||p.result.some(x=>!x.success))throw Error('Unite schema query failed');
  return p.result;
 };
 await query({batch:UNITE_REWARD_SCHEMA.map(sql=>({sql}))});
 const objects=(await query({sql:"SELECT name,sql FROM sqlite_master WHERE name IN ('unite_streaks','unite_rewards','unite_reward_apply','unite_relic_weekly','relic_effect_logs','unite_atomic_receipts','unite_atomic_receipts_at','unite_atomic_apply_v1','unite_pending_receipts','unite_pending_member')"}))[0].results;
 if(objects.length!==UNITE_REWARD_SCHEMA.length)throw Error('Unite schema incomplete');
 const normalize=s=>s.replace(/IF NOT EXISTS\s+/gi,'').replace(/\s+/g,' ').trim().replace(/;$/,'');
 for(const name of ['unite_reward_apply','unite_atomic_apply_v1']){
  const expected=UNITE_REWARD_SCHEMA.find(sql=>sql.includes('TRIGGER IF NOT EXISTS '+name+' '));
  if(normalize(objects.find(x=>x.name===name)?.sql??'')!==normalize(expected))throw Error('Unite trigger mismatch: '+name);
 }
 const columns=(await query({sql:"PRAGMA table_info('unite_atomic_receipts')"}))[0].results;
 if(columns.map(c=>c.name).join(',')!=='id,guild,uid,user,fingerprint,win,base,net,wins,losses,note,expected_version,state_version,at,week,raw_bonus,details')throw Error('Unite receipt columns incompatible');
 const pending=(await query({sql:"PRAGMA table_info('unite_pending_receipts')"}))[0].results;
 if(pending.map(c=>c.name).join(',')!=='id,guild,user,uid,fingerprint,name,match_json,relic_json,at,ordinal')throw Error('Unite pending columns incompatible');
 console.log('UNITE_ATOMIC_SCHEMA_READY objects='+objects.length);
}
export async function auditUniteSchema(directory,env=process.env,request=fetch,now=Date.now()){
 const config=JSON.parse(readFileSync(resolve(directory,'wrangler.jsonc'),'utf8')),db=config.d1_databases?.find(x=>x.binding==='DB');
 if(config.name!=='valorant-results'||!/^[0-9a-f]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID??'')||!/^[0-9a-f-]{36}$/i.test(db?.database_id??'')||!env.CLOUDFLARE_API_TOKEN)throw Error('Invalid Unite audit configuration');
 const sql=`SELECT COUNT(*) AS receipts,COALESCE(SUM(CASE WHEN l.id IS NULL OR r.id IS NULL OR l.guild<>a.guild OR l.user<>a.user OR l.kind<>'unite' OR (a.win=1 AND l.delta<>a.net) OR (a.raw_bonus>0 AND (w.receipt IS NULL OR b.id IS NULL OR b.guild<>a.guild OR b.user<>a.user OR b.kind<>'relic' OR e.id IS NULL OR e.guild<>a.guild OR e.user<>a.user OR e.mode<>'unite' OR e.base<>a.net OR e.bonus<>b.delta OR b.delta<>CASE WHEN w.receipt='relic:'||a.id THEN a.raw_bonus ELSE MIN(a.raw_bonus,a.net) END)) OR (a.raw_bonus=0 AND b.id IS NOT NULL) THEN 1 ELSE 0 END),0) AS anomalies
 FROM unite_atomic_receipts a LEFT JOIN unite_rewards r ON r.id=a.id LEFT JOIN kp_ledger l ON l.id=a.id
 LEFT JOIN kp_ledger b ON b.id='relic:'||a.id LEFT JOIN relic_effect_logs e ON e.id=b.id
 LEFT JOIN unite_relic_weekly w ON w.guild=a.guild AND w.user=a.user AND w.week=a.week WHERE a.at>=?`;
 const r=await request('https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/d1/database/'+db.database_id+'/query',{method:'POST',headers:{Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({sql,params:[now-86400000]}),signal:AbortSignal.timeout(30000)});
 if(!r.ok)throw Error('Unite audit HTTP '+r.status);const p=await r.json(),row=p.result?.[0]?.results?.[0];
 if(!p.success||!p.result?.[0]?.success||!row||!Number.isSafeInteger(row.anomalies))throw Error('Unite audit failed');
 console.log('UNITE_ATOMIC_AUDIT receipts='+row.receipts+' anomalies='+row.anomalies);
 if(row.anomalies!==0)throw Error('Unite atomic payout anomalies detected');
 const pending=await request('https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/d1/database/'+db.database_id+'/query',{method:'POST',headers:{Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({sql:"SELECT COUNT(*) AS n FROM unite_pending_receipts WHERE at<?",params:[now-15*60000]}),signal:AbortSignal.timeout(30000)});
 if(!pending.ok)throw Error('Unite pending audit HTTP '+pending.status);
 const p2=await pending.json(),n=p2.result?.[0]?.results?.[0]?.n;
 if(!p2.success||!p2.result?.[0]?.success||!Number.isSafeInteger(n))throw Error('Unite pending audit failed');
 console.log('UNITE_PENDING_OVER_15MIN '+n);
 if(n!==0)throw Error('Unite pending receipts need recovery');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)(process.argv.includes('--audit')?auditUniteSchema:ensureUniteSchema)(process.cwd()).catch(e=>{console.error(e.message);process.exitCode=1;});
