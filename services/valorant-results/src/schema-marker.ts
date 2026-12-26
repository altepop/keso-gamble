import type {KpEnv} from './kp.ts';
// D1 bills every table, index and trigger it looks at, and sqlite_master has no index: one "is it there yet?" question reads
// about 580 rows, and every new isolate asked it (850,000 rows a day, 40% of all reads, 2026-12-25). Instead one row in
// kp_settings holds a fingerprint of the statements that were applied. Changing any statement changes the fingerprint, so the
// setup runs again by itself: nobody has to remember to raise a version number.
/** 53-bit cyrb53: not for security, only to notice that the text changed. */
export function schemaFingerprint(statements:readonly string[]){
 let a=0xdeadbeef,b=0x41c6ce57;
 for(const char of statements.join('\n;\n')){const code=char.codePointAt(0)!;a=Math.imul(a^code,2654435761);b=Math.imul(b^code,1597334677);}
 a=Math.imul(a^(a>>>16),2246822507)^Math.imul(b^(b>>>13),3266489909);
 b=Math.imul(b^(b>>>16),2246822507)^Math.imul(a^(a>>>13),3266489909);
 return (4294967296*(2097151&b)+(a>>>0)).toString(36);
}
type Store=Pick<KpEnv,'DB'>;
export interface SchemaMark {/** The database already has exactly these statements. */ done:boolean;
 /** Records them. Put it last in the batch that applies them, so that both happen or neither does. */ record:D1PreparedStatement[]}
/** One indexed read. Before the first setup there is no kp_settings yet: then nothing is skipped and nothing is recorded. */
export async function schemaMark(env:Store,name:string,statements:readonly string[]):Promise<SchemaMark>{
 const key='schema:'+name,value=schemaFingerprint(statements);
 try{
  const saved=await env.DB.prepare('SELECT value FROM kp_settings WHERE key=?').bind(key).first<{value:string}>();
  return {done:saved?.value===value,record:[env.DB.prepare('INSERT INTO kp_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key,value)]};
 }catch(error){
  if(!/no such table:\s*(?:main\.)?kp_settings\b/i.test(error instanceof Error?error.message:String(error)))throw error;
  return {done:false,record:[]};
 }
}
