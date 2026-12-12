// Encrypt only the dedicated resource IDs and rehearsal gate, never fixture
// contents. The existing Actions secret remains in the runner environment.
import {createCipheriv,createDecipheriv,hkdfSync,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const context=Buffer.from('keso-coach-950-rehearsal-state-v1');
function key(token,salt){
 if(typeof token!=='string'||token.length<16)throw Error('Missing existing runner credential');
 return Buffer.from(hkdfSync('sha256',Buffer.from(token),salt,context,32));
}
export function seal(state,token){
 const salt=randomBytes(32),iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(token,salt),iv);c.setAAD(context);
 const body=Buffer.concat([c.update(state),c.final()]);
 return JSON.stringify({v:1,salt:salt.toString('base64'),iv:iv.toString('base64'),tag:c.getAuthTag().toString('base64'),body:body.toString('base64')});
}
export function unseal(value,token){
 const x=JSON.parse(value);
 if(x.v!==1)throw Error('Unknown encrypted state version');
 const salt=Buffer.from(x.salt,'base64'),iv=Buffer.from(x.iv,'base64'),tag=Buffer.from(x.tag,'base64');
 if(salt.length!==32||iv.length!==12||tag.length!==16)throw Error('Invalid encrypted state envelope');
 const d=createDecipheriv('aes-256-gcm',key(token,salt),iv);d.setAAD(context);d.setAuthTag(tag);
 return Buffer.concat([d.update(Buffer.from(x.body,'base64')),d.final()]);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const [action,input,output]=process.argv.slice(2),token=process.env.CLOUDFLARE_API_TOKEN;
  if(!input||!output||!['seal','unseal'].includes(action))throw Error('Expected seal/unseal input output');
  const result=action==='seal'?seal(readFileSync(input),token):unseal(readFileSync(input,'utf8'),token);
  writeFileSync(output,result,{mode:0o600,flag:'wx'});
 }catch{console.error('Encrypted rehearsal state operation failed');process.exitCode=1;}
}
