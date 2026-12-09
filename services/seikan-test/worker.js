export {SeikanTestRoom} from './room.js';

const owner = '606119536697278464';
const sha = '24b8e11e114270abbe0b1c065df00644360ebd98';
const upstream = 'https://raw.githubusercontent.com/altepop/keso-gamble/'+sha+'/pachinko/seikan/';
const authPath = '/seikan-auth';
const entryPages = new Set(['/pachinko','/pachinko/seikan','/pachinko/seikan/','/pachinko/seikan/index.html']);
const sessionName = '__Host-seikan';
const stateName = '__Host-seikan-oauth';
const runName = '__Host-seikan-run';
const encoder = new TextEncoder();

const headers = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const notFound = () => new Response(null,{status:404,headers});
const pageNotFound = () => new Response(
  '<!doctype html><html lang="ja"><meta charset="utf-8"><title>ページが見つかりません</title><h1>ページが見つかりません。</h1></html>',
  {status:404,headers:{...headers,'Content-Type':'text/html; charset=utf-8',
    'Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'"}});

const cookie = (name,value,age) => name+'='+value+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Lax';
const readCookie = (request,name)=>request.headers.get('Cookie')?.split(';').map(s=>s.trim())
  .find(s=>s.startsWith(name+'='))?.slice(name.length+1);
function redirect(location, cookies=[]) {
  const h = new Headers({...headers,Location:location,'Content-Type':'text/html; charset=utf-8'});
  for(const value of cookies) h.append('Set-Cookie',value);
  return new Response('<!doctype html><html lang="ja"><meta charset="utf-8"><title>移動中</title><p>認証先へ移動しています。</p></html>',{status:303,headers:h});
}
function nonce() { return crypto.randomUUID().replaceAll('-',''); }
async function key(env) {
  return crypto.subtle.importKey('raw',encoder.encode(env.SEIKAN_COOKIE_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
function hex(buffer) {
  return [...new Uint8Array(buffer)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function issue(env) {
  const value = owner+'.'+(Date.now()+4*3600000)+'.'+nonce();
  return value+'.'+hex(await crypto.subtle.sign('HMAC',await key(env),encoder.encode(value)));
}
async function sessionOwner(request,env) {
  const value = readCookie(request,sessionName);
  const match = /^(\d+)\.(\d+)\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(value??'');
  if (!match || +match[2]<=Date.now()) return null;
  const signature = Uint8Array.from(match[4].match(/../g),b=>parseInt(b,16));
  const valid = await crypto.subtle.verify('HMAC',await key(env),signature,encoder.encode(match.slice(1,4).join('.')));
  return valid ? match[1] : null;
}
function loginError(stage,status=502) {
  console.warn('seikan_auth_failure',stage);
  const messages={
    'STATE-COOKIE':'認証開始時のCookieが見つかりません。同じSafariタブでログインを開始し直してください。',
    'STATE-MISMATCH':'認証の照合情報が一致しません。ログインを開始し直してください。',
    'CODE-MISSING':'Discordから認証コードが返りませんでした。もう一度認証してください。',
    'ACCESS-DENIED':'Discordでの認証がキャンセルされました。',
    'CLIENT-ID':'Discordログイン設定を管理者に確認してください。',
    'CONFIG':'Discordログイン設定を管理者に確認してください。'
  };
  const message=messages[stage]??'Discordログイン処理を完了できませんでした。もう一度ログインしてください。';
  const body='<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>星環機関 ログイン確認</title><body><main><h1>ログイン確認</h1><p>'+message+'</p><p>SEIKAN-'+stage+'</p><p><a href="/seikan-auth">最初からログインする</a></p></main></body></html>';
  return new Response(body,{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'"}});
}
async function login(request,env,url) {
  let stage='START';
  try{
    if(!/^[0-9]{15,22}$/.test(env.SEIKAN_DISCORD_CLIENT_ID))return loginError('CLIENT-ID',503);
    const callback = env.SEIKAN_PUBLIC_ORIGIN+authPath+'/callback';
    if (url.pathname===authPath) {
      const state=nonce();
      const auth=new URL('https://discord.com/oauth2/authorize');
      auth.search=new URLSearchParams({client_id:env.SEIKAN_DISCORD_CLIENT_ID,redirect_uri:callback,
        response_type:'code',scope:'identify',state}).toString();
      return redirect(auth.toString(),[cookie(stateName,state,600)]);
    }
    stage='STATE';
    const state=url.searchParams.get('state'), code=url.searchParams.get('code');
    if(url.searchParams.get('error'))return loginError('ACCESS-DENIED',400);
    const expected=readCookie(request,stateName);
    if(!expected)return loginError('STATE-COOKIE',400);
    if(!state||state!==expected)return loginError('STATE-MISMATCH',400);
    if(!code)return loginError('CODE-MISSING',400);
    stage='TOKEN-NETWORK';
    const token=await fetch('https://discord.com/api/v10/oauth2/token',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),
      headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({client_id:env.SEIKAN_DISCORD_CLIENT_ID,client_secret:env.SEIKAN_DISCORD_CLIENT_SECRET,
        grant_type:'authorization_code',redirect_uri:callback,code}).toString()});
    if(!token.ok)return loginError('TOKEN-HTTP-'+token.status);
    stage='TOKEN-JSON';
    const {access_token:access}=await token.json();
    if(typeof access!=='string'||!access||access.length>4096)return loginError('TOKEN-INVALID');
    stage='IDENTITY-NETWORK';
    const user=await fetch('https://discord.com/api/v10/users/@me',{redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+access}});
    if(!user.ok)return loginError('IDENTITY-HTTP-'+user.status);
    stage='IDENTITY-JSON';
    if((await user.json()).id!==owner)return pageNotFound();
    stage='SESSION-SIGN';
    const session=await issue(env);
    stage='SESSION-REDIRECT';
    return redirect('/pachinko',[cookie(sessionName,session,14400),cookie(stateName,'',0)]);
  }catch{
    // Do not log exception text, request URL, code, OAuth tokens, or secrets.
    return loginError(stage);
  }
}

const api = new Set(['status','exchange','open','reserve','draw','spin-start','sync','payout','settle','recover']);
function room(env, action,body,run) {
  return env.SEIKAN_ROOMS.getByName(owner).fetch('https://seikan-room.invalid/'+action,{method:'POST',
    headers:{'X-Seikan-Run':run??''},body:JSON.stringify(body)});
}

async function assets(request,url) {
  const incoming = url.pathname.slice('/pachinko/seikan/'.length);
  if (incoming && (!incoming.startsWith('assets/') || !incoming.split('/').every(segment=>{
    try { const decoded=decodeURIComponent(segment);return decoded && decoded!=='.' && decoded!=='..' && !/[\\/\u0000]/.test(decoded); }
    catch { return false; }
  }))) return notFound();
  const range=request.headers.get('Range');
  const upstreamResponse=await fetch(upstream+(incoming||'index.html'),{method:request.method,redirect:'manual',
    headers:range?{Range:range}:{},cf:{cacheTtl:0}});
  if (![200,206,416].includes(upstreamResponse.status)) return notFound();
  const out = new Headers(headers);
  for(const name of ['Content-Type','Content-Length','Content-Range','Accept-Ranges']) {
    if(upstreamResponse.headers.has(name)) out.set(name,upstreamResponse.headers.get(name));
  }
  const mime = {'.mp4':'video/mp4','.webm':'video/webm','.mp3':'audio/mpeg','.wav':'audio/wav',
    '.ogg':'audio/ogg','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
  const ext = /\.[a-z0-9]+$/i.exec(incoming)?.[0].toLowerCase();
  if (Object.hasOwn(mime,ext)) out.set('Content-Type',mime[ext]);
  if (!incoming) {
    out.set('Content-Type','text/html; charset=utf-8');
    out.set('Content-Security-Policy',"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'self'");
  }
  return new Response(upstreamResponse.body,{status:upstreamResponse.status,headers:out});
}

export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if(url.origin!==env.SEIKAN_PUBLIC_ORIGIN)return notFound();
    const isAuth=request.method==='GET'&&[authPath,authPath+'/callback'].includes(url.pathname);
    if(!env.SEIKAN_COOKIE_SECRET||env.SEIKAN_COOKIE_SECRET.length<32||!env.SEIKAN_DISCORD_CLIENT_ID||!env.SEIKAN_DISCORD_CLIENT_SECRET)return isAuth?loginError('CONFIG',503):notFound();
    if(isAuth)return login(request,env,url);
    const identity=await sessionOwner(request,env);
    if (identity!==owner) {
      if (request.method==='GET' && entryPages.has(url.pathname)) return identity===null ? redirect(authPath) : pageNotFound();
      return notFound();
    }
    if (request.method==='GET' && ['/pachinko','/pachinko/','/pachinko/hall.js'].includes(url.pathname)) {
      const isScript=url.pathname.endsWith('.js');
      const asset=await env.HALL.fetch(new Request(new URL(isScript?'/hall.js':'/index.html',url)));
      const out=new Headers(headers);
      out.set('Content-Type',isScript?'text/javascript; charset=utf-8':'text/html; charset=utf-8');
      out.set('Content-Security-Policy',"default-src 'self'; frame-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
      return new Response(asset.body,{status:asset.status,headers:out});
    }
    const run=readCookie(request,runName);
    if (request.method==='GET' && url.pathname==='/pachinko/seikan') {
      return redirect('/pachinko/seikan/'+url.search);
    }
    if (['GET','HEAD'].includes(request.method) && url.pathname.startsWith('/pachinko/seikan/')) {
      if (!run || (url.pathname==='/pachinko/seikan/' &&
          (url.searchParams.get('server')!=='1' || url.searchParams.has('api')))) return notFound();
      return assets(request,url);
    }
    const action=url.pathname.slice('/pachinko/api/'.length);
    if (request.method!=='POST' || !url.pathname.startsWith('/pachinko/api/') || !api.has(action) ||
        request.headers.get('Origin')!==url.origin || !/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')??'')) return notFound();
    const raw=await request.text();
    if (raw.length>2048) return Response.json({error:'invalid_request'},{status:400,headers});
    let data;
    try { data=JSON.parse(raw); } catch { return Response.json({error:'invalid_request'},{status:400,headers}); }
    if (!data || typeof data!=='object' || Array.isArray(data)) return Response.json({error:'invalid_request'},{status:400,headers});
    const nextRun=action==='open' ? hex(await crypto.subtle.sign('HMAC',await key(env),
      encoder.encode('run:'+String(data.idem??'')))) : run;
    const res=await room(env,action,{...data,run:action==='open'?nextRun:undefined},['open','recover'].includes(action)?null:run);
    const out=new Headers(res.headers);
    if (res.ok && action==='open') out.append('Set-Cookie',cookie(runName,nextRun,14400));
    if (res.ok && action==='settle') out.append('Set-Cookie',cookie(runName,'',0));
    return new Response(res.body,{status:res.status,headers:out});
  }
};
