import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const NAME='keso-coach-position-archive',BINDING='COACH_POSITION_ARCHIVE';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export async function attachArchiveBinding(directory,env=process.env,request=fetch){
 const file=resolve(directory,'wrangler.jsonc'),config=JSON.parse(readFileSync(file,'utf8'));
 const primary=config.d1_databases?.find(d=>d.binding==='DB'),existing=config.d1_databases?.find(d=>d.binding===BINDING);
 if(config.name!=='valorant-results'||!UUID.test(primary?.database_id??'')||!env.CLOUDFLARE_API_TOKEN||!/^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID??''))throw Error('Invalid archive binding configuration');
 const response=await request('https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/d1/database?per_page=100',{headers:{Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN},signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw Error('Archive D1 inventory unavailable');
 const body=await response.json();
 if(body.success!==true||!Array.isArray(body.result)||body.result.length>=100||Number(body.result_info?.total_pages??1)>1)throw Error('Archive D1 inventory incomplete');
 const matches=body.result.filter(d=>d.name===NAME);
 if(matches.length!==1||!UUID.test(matches[0].uuid??'')||matches[0].uuid===primary.database_id)throw Error('Distinct existing private archive D1 not verified');
 const id=matches[0].uuid;
 if(existing&&existing.database_id!==id)throw Error('Existing archive D1 binding mismatch');
 if(!existing){
  config.d1_databases.push({binding:BINDING,database_name:NAME,database_id:id});
  writeFileSync(file,JSON.stringify(config,null,2)+'\n',{mode:0o600});
 }
 console.log('Verified existing distinct coaching archive D1; no DB mutation or coordinate capture enabled.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)attachArchiveBinding(process.cwd()).catch(()=>{console.error('Private coach archive binding could not be verified; refusing this configuration change.');process.exitCode=1;});
