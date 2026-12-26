// Read-only Cloudflare D1 Insights report. Never logs SQL text, query literals, IDs, or tokens.
// Summary totals cover the returned TOP entries, not necessarily all queries.
import {execFileSync} from 'node:child_process';
import {appendFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {rankReadHotspots} from './d1-read-hotspots.mjs';
const databases=[
 ['D1-A','93625c27-74b4-4154-a0a5-2d7485083f33'],
 ['D1-B','bf23ab40-814f-4626-9e0b-36739ac41750'],
];
const out=['# D1 1-hour and 24-hour read audit','','Values are sourced from Cloudflare D1 Insights (GraphQL Analytics). They are not D1 queries and do not consume D1 rows.','',
'**Warning:** These are top-50 *lower bounds*, not an account total, because query types outside the top 50 are not listed. Queries after the read cap is exceeded may be blocked.','',
'| Window | Database | Top SQL forms returned | Calls (top 50) | Rows read (top 50) | Avg rows/call |',
'|:---|:---|---:|---:|---:|---:|'];
const hourlyHotspots=['','## Highest 1-hour SQL shapes (top-50 lower bound, sanitized)','',
 '| Database | Rank | Operation | Tables | Calls | Rows read | Share of returned top-50 |',
 '|:---|---:|:---|:---|---:|---:|---:|'];
const detail=['','## Top 20 shapes per window','','| Window | Database | Rank | Tables | Calls | Rows read | Rows/call | SQL type |','|:---|:---|---:|:---|---:|---:|---:|:---|'];
// Identifies a statement in this repository (sha256 of its text) without printing it.
const fingerprint=sql=>createHash('sha256').update(sql).digest('hex').slice(0,10);
const fmt=n=>Number(n).toLocaleString('en-US');
// 80k Rows read/h is an early-warning ceiling (~1.92M/day if sustained).
// It is not Cloudflare's 5M hard quota, and Insights top-50 undercounts totals.
let errors=0,success=0,read1h=0,oneHourOk=0;
const WARN_ROWS_PER_HOUR=80000;
if(!process.env.CLOUDFLARE_API_TOKEN||!process.env.CLOUDFLARE_ACCOUNT_ID){
 console.log('D1_READ_REPORT_UNAVAILABLE: Cloudflare Analytics credentials absent');
 out.push('| Both | Both | no analytics credentials | - | - | - |');
} else for(const period of ['1h','1d'])for(const [label,id] of databases){
 try{
  const text=execFileSync('npx',['--no-install','wrangler','d1','insights',id,
   '--time-period='+period,'--sort-by=reads','--sort-type=sum',
   '--sort-direction=DESC','--limit=50','--json'],
   {cwd:'services/valorant-results',encoding:'utf8',timeout:90000,
    env:process.env,stdio:['ignore','pipe','pipe']});
  const rows=JSON.parse(text);if(!Array.isArray(rows))throw Error('unexpected JSON');
  const num=(value)=>Number.isFinite(Number(value))?Number(value):0;
  const totalRead=rows.reduce((n,x)=>n+num(x.totalRowsRead),0);
  const totalCalls=rows.reduce((n,x)=>n+num(x.numberOfTimesRun),0);
  if(period==='1h'){
   read1h+=totalRead;oneHourOk++;
   for(const [rank,hotspot] of rankReadHotspots(rows,5).entries()){
    const safe=[label,rank+1,hotspot.operation,hotspot.tables,
     fmt(hotspot.calls),fmt(hotspot.read),hotspot.sharePercent+'%'];
    hourlyHotspots.push('| '+safe.join(' | ')+' |');
    console.log('D1_READ_HOTSPOT_1H '+label+' rank='+(rank+1)+
     ' op='+hotspot.operation+' tables='+hotspot.tables.replace(/\\s/g,'_')+
     ' calls='+hotspot.calls+' rows='+hotspot.read+
     ' share_top50_percent='+hotspot.sharePercent);
   }
  }
  out.push('| '+[period,label,rows.length,fmt(totalCalls),fmt(totalRead),
   totalCalls?fmt(Math.round(totalRead/totalCalls)):'0'].join(' | ')+' |');
  for(const [index,row] of rows.slice(0,20).entries()){
   const sql=String(row.query??'');
   const op=sql.match(/^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE|REPLACE|WITH|PRAGMA)\b/i)?.[1]?.toUpperCase()??'OTHER';
   // Table names are fixed code structure, never include query predicate values.
   const tables=[...sql.matchAll(/\b(?:FROM|JOIN|UPDATE|INTO)\s+["`]?([A-Za-z_][\w]*)/gi)]
    .map(x=>x[1]).filter((v,i,a)=>a.indexOf(v)===i).slice(0,5).join(', ')||'-';
   detail.push('| '+[period,label,index+1,tables,
    fmt(num(row.numberOfTimesRun)),fmt(num(row.totalRowsRead)),
    fmt(Math.round(num(row.avgRowsRead))),op].join(' | ')+' |');
   if(period==='1d')console.log('D1_READ_TOP_24H '+label+' rank='+(index+1)+
    ' op='+op+' tables='+tables.replace(/\\s/g,'_')+' calls='+num(row.numberOfTimesRun)+
    ' rows='+num(row.totalRowsRead)+' avg='+Math.round(num(row.avgRowsRead))+' sql='+fingerprint(sql));
  }
  console.log('D1_READ_AUDIT '+period+' '+label+' top='+rows.length+
   ' calls='+totalCalls+' read_lower_bound='+totalRead);
  success++;
 }catch(e){errors++;
  const stderr=String(e?.stderr??'');
  const reason=/permission|forbidden|unauthoriz|403|authentication/i.test(stderr)
   ?'Missing Account Analytics Read permission':'Analytics CLI failed';
  out.push('| '+[period,label,reason,'-','-','-'].join(' | ')+' |');
  console.warn('D1_READ_AUDIT_UNAVAILABLE '+period+' '+label+': '+reason);
 }
}

// The daily write allowance is much smaller than the read one (100,000 rows). Extra evidence only: a failure here never
// changes the result of the read audit.
if(process.env.CLOUDFLARE_API_TOKEN&&process.env.CLOUDFLARE_ACCOUNT_ID)for(const [label,id] of databases)try{
 const rows=JSON.parse(execFileSync('npx',['--no-install','wrangler','d1','insights',id,'--time-period=1d','--sort-by=writes','--sort-type=sum','--sort-direction=DESC','--limit=15','--json'],
  {cwd:'services/valorant-results',encoding:'utf8',timeout:90000,env:process.env,stdio:['ignore','pipe','pipe']}));
 for(const [index,row] of rows.entries()){
  const sql=String(row.query??''),written=Number(row.totalRowsWritten)||0;if(!written)continue;
  const tables=[...sql.matchAll(/\b(?:UPDATE|INTO|DELETE\s+FROM)\s+(?!SET\b)["`]?([A-Za-z_][\w]*)/gi)].map(x=>x[1]).filter((v,i,a)=>a.indexOf(v)===i).slice(0,3).join(',')||'-';
  console.log('D1_WRITE_TOP_24H '+label+' rank='+(index+1)+' tables='+tables+' calls='+(Number(row.numberOfTimesRun)||0)+' written='+written+' sql='+fingerprint(sql));
 }
}catch{console.warn('D1_WRITE_TOP_UNAVAILABLE '+label);}

if(oneHourOk===databases.length){
 out.push('','**1h account top-50 lower bound:** '+fmt(read1h)+' / early-warning '+fmt(WARN_ROWS_PER_HOUR)+' Rows read/h. Goal: maintain substantial headroom below Cloudflare\'s 5M daily limit.');
 if(read1h>WARN_ROWS_PER_HOUR){
  console.error('::error::D1 read budget warning: top-50 SQL already read '+read1h+' rows in 1h across D1 databases, exceeding the 80,000-row early-warning threshold.');
  process.exitCode=2;
 }else console.log('D1_READ_BUDGET_OK 1h_lower_bound='+read1h+' threshold='+WARN_ROWS_PER_HOUR);
}
console.log('D1_READ_AUDIT_DONE successes='+success+' errors='+errors);
if(!success||oneHourOk<databases.length)process.exitCode=1;

if(process.env.GITHUB_STEP_SUMMARY)
 appendFileSync(process.env.GITHUB_STEP_SUMMARY,out.concat(hourlyHotspots,detail).join('\n')+'\n');
// Retain a minimal, sanitized machine-readable incident report for a separate
// GitHub-only notification step. Never print SQL, credentials, guild/user IDs,
// raw D1 results, or treat top-50 lower bounds as account-wide totals.
if(process.env.D1_READ_AUDIT_REPORT){
 const state=oneHourOk===databases.length && read1h>WARN_ROWS_PER_HOUR
  ?'warning':success===4&&errors===0&&oneHourOk===databases.length
   ?'healthy':'unknown';
 writeFileSync(process.env.D1_READ_AUDIT_REPORT,JSON.stringify({
  state,ok:state==='healthy',threshold:WARN_ROWS_PER_HOUR,
  readLowerBound:oneHourOk===databases.length?Math.floor(read1h):null,
  oneHourSources:oneHourOk,insightsWindows:success,insightsErrors:errors,
  source:'top-50-insights-lower-bound',hardCapConfigured:false
 }),{mode:0o600});
}

