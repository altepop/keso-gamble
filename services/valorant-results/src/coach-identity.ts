import {COACH_REPORT_SECTIONS_VERSION,COACH_ROUND_DETAIL_BODY_VERSION} from './coach-report-storage.ts';
import type {KpMapping} from './kp.ts';
import {kpHash} from './kp-session-hash.ts';
import {D1_OPTIONAL_DAY_KEY,d1OptionalModeActive} from './d1-optional-mode.ts';
export const COACH_PERSONS=[
 {key:'kobe',label:'神戸',accounts:[{riotId:'Abema#ttv',profile:'Abema'},{riotId:'Aquatopia#toppy',profile:'Aquatopia'}]},
 {key:'vdk',label:'VDK',accounts:[{riotId:'Dolly#SDGs',profile:'VDK'}]},
 {key:'ishihara',label:'石原',accounts:[{riotId:'h1d3g1g4s#1037',profile:'石原'}]},
 {key:'fujimura',label:'藤村',accounts:[{riotId:'frin#怖すぎ',profile:'藤村'}]},
 {key:'kobayashi',label:'小林',accounts:[{riotId:'mecael#2489',profile:'小林'}]},
] as const;
const lower=(v:string)=>v.toLowerCase();
const validId=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=128;
const definition=(riot:string)=>COACH_PERSONS.find(p=>p.accounts.some(a=>lower(a.riotId)===lower(riot)));
type Link={puuid:string;user:string;riot:string};
// Independent Cron provisioning. It never changes KP ownership or runs on a
// page read. All authority comes from the server mapping + immutable KP links.
export async function syncCoachProfiles(db:D1Database,mapping:KpMapping,now=Date.now()){
 const links=(await db.prepare('SELECT puuid,user,riot FROM kp_accounts WHERE guild=?').bind(mapping.guildId).all<Link>()).results;
 const sources=(await db.prepare('SELECT riot_id,puuid FROM coach_member_sources').all<{riot_id:string;puuid:string|null}>()).results;
 const personFor=(account:KpMapping['accounts'][number])=>{
  const primary=links.find(l=>l.user===account.discordUserId&&lower(l.riot)===lower(account.riotId));if(!primary)return undefined;
  const named=definition(account.riotId);if(named)return named;
  const found=COACH_PERSONS.filter(p=>p.accounts.some(a=>sources.some(s=>lower(s.riot_id)===lower(a.riotId)&&s.puuid===primary.puuid)));
  return found.length===1?found[0]:undefined;
 };
 const existing=(await db.prepare(`SELECT p.subject_id,p.owner_user,p.person_key,a.puuid,a.account_key
  FROM coach_profiles p LEFT JOIN coach_profile_accounts a ON a.guild=p.guild AND a.subject_id=p.subject_id WHERE p.guild=?`).bind(mapping.guildId).all<{subject_id:string;owner_user:string;person_key:string;puuid:string|null;account_key:string|null}>()).results;
 let added=0,conflicts=0,pending=0;
 for(const person of COACH_PERSONS){
  const configured=mapping.accounts.filter(a=>personFor(a)?.key===person.key);
  if(configured.length!==1){if(configured.length)conflicts++;continue;}
  const account=configured[0],primary=links.find(l=>l.user===account.discordUserId&&lower(l.riot)===lower(account.riotId));
  if(!primary||!validId(primary.puuid)){pending++;continue;}
  const prior=existing.find(p=>p.person_key===person.key||p.owner_user===account.discordUserId);
  if(prior&&(prior.person_key!==person.key||prior.owner_user!==account.discordUserId)){conflicts++;continue;}
  const subject=prior?.subject_id??crypto.randomUUID();
  const primaryAccount=person.accounts.find(a=>lower(a.riotId)===lower(primary.riot))??person.accounts.find(a=>sources.some(s=>lower(s.riot_id)===lower(a.riotId)&&s.puuid===primary.puuid));
  if(!primaryAccount){conflicts++;continue;}
  const candidates=person.accounts.flatMap(a=>{
   const puuid=a.riotId===primaryAccount.riotId?primary.puuid:sources.find(s=>lower(s.riot_id)===lower(a.riotId))?.puuid;
   return validId(puuid)?[{puuid,account_key:a.riotId}]:[];
  });
  if(candidates.length<person.accounts.length)pending++;
  if(candidates.some(a=>links.some(l=>l.puuid===a.puuid&&l.user!==account.discordUserId)||existing.some(e=>e.puuid===a.puuid&&e.subject_id!==subject||e.subject_id===subject&&e.account_key&&lower(e.account_key)===lower(a.account_key)&&e.puuid!==a.puuid))){conflicts++;continue;}
  const statements:D1PreparedStatement[]=[];
  if(!prior)statements.push(db.prepare(`INSERT OR IGNORE INTO coach_profiles(guild,subject_id,owner_user,person_key,display_name,updated_at)
    SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM kp_accounts WHERE guild=? AND user=? AND puuid=?)`)
    .bind(mapping.guildId,subject,account.discordUserId,person.key,person.label,now,mapping.guildId,account.discordUserId,primary.puuid));
  for(const a of candidates){
   if(existing.some(e=>e.subject_id===subject&&e.puuid===a.puuid&&e.account_key===a.account_key))continue;
   statements.push(db.prepare(`INSERT OR IGNORE INTO coach_profile_accounts(guild,subject_id,puuid,account_key,verified_at)
    SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM coach_profiles WHERE guild=? AND subject_id=? AND owner_user=?)
     AND NOT EXISTS(SELECT 1 FROM kp_accounts WHERE guild=? AND puuid=? AND user<>?)`)
    .bind(mapping.guildId,subject,a.puuid,a.account_key,now,mapping.guildId,subject,account.discordUserId,mapping.guildId,a.puuid,account.discordUserId));
  }
  if(statements.length){const results=await db.batch(statements);added+=results.reduce((sum,r)=>sum+(r.meta.changes??0),0);}
 }
 return {added,conflicts,pending};
}
export type CoachIdentity=Awaited<ReturnType<typeof resolveCoachIdentity>>;
type IdentityRow={
   subject_id:string;person_key:string;display_name:string;visibility:string;policy_version:number;shared_fields_json:string;puuid:string|null;account_key:string|null;primary_puuid:string|null;primary_riot:string|null;bound_owner:string|null
  };
const identityFields=`p.subject_id,p.person_key,p.display_name,p.visibility,p.policy_version,p.shared_fields_json,
 a.puuid,a.account_key,k.puuid AS primary_puuid,k.riot AS primary_riot,b.user AS bound_owner`;
const identityJoins=`LEFT JOIN coach_profile_accounts a ON a.guild=p.guild AND a.subject_id=p.subject_id
 LEFT JOIN kp_accounts k ON k.guild=p.guild AND k.user=p.owner_user
 LEFT JOIN kp_accounts b ON b.guild=a.guild AND b.puuid=a.puuid`;
function identityFromRows(rows:IdentityRow[],configuredRiotId:string,user:string){
 if(!rows.length)return {status:'unregistered' as const};
 const first=rows[0],person=COACH_PERSONS.find(p=>p.key===first.person_key);
 if(!person||!first.primary_puuid||lower(first.primary_riot??'')!==lower(configuredRiotId)||!rows.some(r=>r.puuid===first.primary_puuid)||
 rows.some(r=>r.subject_id!==first.subject_id||!validId(r.puuid)||!r.account_key||!person.accounts.some(a=>lower(a.riotId)===lower(r.account_key!))||r.bound_owner!==null&&r.bound_owner!==user))return {status:'conflict' as const};
 const accounts=rows.map(r=>({riotId:r.account_key!,puuid:r.puuid!,profile:person.accounts.find(a=>lower(a.riotId)===lower(r.account_key!))!.profile}));
 return {status:'linked' as const,subjectId:first.subject_id,displayName:first.display_name,summaryVisibility:first.visibility,policyVersion:first.policy_version,sharedFieldsJson:first.shared_fields_json,person:person.label,accounts,pendingAccounts:person.accounts.length-accounts.length};
}
export async function resolveCoachIdentity(db:D1Database,mapping:KpMapping,user:string){
 const configured=mapping.accounts.filter(a=>a.discordUserId===user);
 if(configured.length!==1)return {status:'unregistered' as const};
 const result=await db.prepare(`SELECT ${identityFields} FROM coach_profiles p
  ${identityJoins} WHERE p.guild=? AND p.owner_user=?`).bind(mapping.guildId,user).all<IdentityRow>();
 return identityFromRows(result.results,configured[0].riotId,user);
}
/** Indexed session, owner, aliases and optional-read policy in one D1 round trip. */
export async function readCoachSession(db:D1Database,mapping:KpMapping,token:string,now=Date.now(),section?:{person:string|null;kind?:'rounds'|'round-detail'}){
 const profile=section?.person,detail=section?.kind==='round-detail';
 const personKey=section?COACH_PERSONS.find(p=>p.label===profile)?.key??null:null;
 const alias=section?COACH_PERSONS.flatMap(p=>[...p.accounts]).find(a=>a.profile===profile)?.riotId??null:null;
 const sectionFields=section?`, saved.scope AS section_scope,${detail?'saved.body':'saved.rounds'} AS section_payload,saved.stamp AS section_revision`:'';
 const sectionJoin=section?`LEFT JOIN ${detail?'coach_round_detail_bodies':'coach_report_sections'} saved ON saved.version=?
  ${detail?`AND saved.body_version=${COACH_ROUND_DETAIL_BODY_VERSION} AND s.expires=-1
   AND EXISTS(SELECT 1 FROM coach_profile_accounts own
    WHERE own.guild=p.guild AND own.subject_id=p.subject_id AND own.puuid=k.puuid)
   AND NOT EXISTS(SELECT 1 FROM coach_profile_accounts own JOIN kp_accounts other
    ON other.guild=own.guild AND other.puuid=own.puuid AND other.user<>s.user
    WHERE own.guild=p.guild AND own.subject_id=p.subject_id)`:''} AND a.puuid=(
   SELECT MIN(owned.puuid) FROM coach_profile_accounts owned WHERE owned.guild=p.guild AND owned.subject_id=p.subject_id
  ) AND (saved.scope,saved.stamp)=(
   SELECT json_group_array(puuid),json_group_array(revision) FROM (
    SELECT owned.puuid,COALESCE(r.revision,0) AS revision
    FROM coach_profile_accounts owned LEFT JOIN coach_report_revisions r ON r.puuid=owned.puuid
    WHERE owned.guild=p.guild AND owned.subject_id=p.subject_id AND (? IS NULL OR p.person_key=? OR owned.account_key=? COLLATE NOCASE)
    ORDER BY owned.puuid COLLATE BINARY
   )
  )`:'';
 const result=await db.prepare(`SELECT s.user AS session_user,s.expires AS session_expiry,
  (SELECT value FROM kp_settings WHERE key=?) AS d1_day,${identityFields}${sectionFields}
  FROM kp_sessions s
  LEFT JOIN coach_profiles p ON p.guild=s.guild AND p.owner_user=s.user
  ${identityJoins}
  ${sectionJoin}
  WHERE s.hash=? AND s.guild=? AND (s.expires=-1 OR s.expires>?)`)
  .bind(D1_OPTIONAL_DAY_KEY,...(section?[COACH_REPORT_SECTIONS_VERSION,profile??null,personKey,alias]:[]),await kpHash(token),mapping.guildId,now)
  .all<IdentityRow&{session_user:string;session_expiry:number;d1_day:string|null;
   section_scope?:string|null;section_payload?:string|null;section_revision?:string|null}>();
 const first=result.results[0];
 if(!first)return {kind:'unauthorized'} as const;
 const configured=mapping.accounts.filter(a=>a.discordUserId===first.session_user);
 // Existing KP participants outside the configured list and finite sessions
 // retain the legacy participant check and one-time session upgrade.
 if(first.session_expiry!==-1||configured.length!==1)return {kind:'legacy'} as const;
 const optionalMode=d1OptionalModeActive(first.d1_day,now);
 const identity=identityFromRows(result.results.filter(row=>row.subject_id!==null),configured[0].riotId,first.session_user);
 const ids=section&&!optionalMode&&identity.status==='linked'?(profile==null||profile===identity.person?identity.accounts:identity.accounts.filter(a=>a.profile===profile)).map(a=>a.puuid):[];
 const scope=JSON.stringify([...new Set(ids)].sort());
 const saved=section&&!optionalMode&&ids.length?result.results.find(row=>row.section_scope===scope):undefined;
 const snapshot=saved&&typeof saved.section_payload==='string'&&typeof saved.section_revision==='string'
  ?{payload:saved.section_payload,revision:saved.section_revision}:null;
 return {kind:'verified',owner:{user:first.session_user,guild:mapping.guildId},identity,optionalMode,savedRounds:detail?null:snapshot,
  savedRoundDetail:detail&&snapshot?{body:snapshot.payload,revision:snapshot.revision}:null} as const;
}

export function publicCoachIdentity(identity:CoachIdentity){
 if(identity.status!=='linked')return {status:identity.status};
 return {status:'linked',subjectId:identity.subjectId,displayName:identity.displayName,defaultProfile:identity.person,view:'self',visibility:'private',pendingAccounts:identity.pendingAccounts,
  accountOptions:identity.accounts.map(a=>({profile:a.profile,label:a.riotId}))};
}
