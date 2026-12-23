import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import worker from './worker.js';
const origin='https://activity.example';
const env={SEIKAN_PUBLIC_ORIGIN:origin,SEIKAN_COOKIE_SECRET:'x'.repeat(44),
  SEIKAN_DISCORD_CLIENT_ID:'123456789012345678',SEIKAN_DISCORD_CLIENT_SECRET:'private'};
const pages=['/pachinko','/pachinko/seikan','/pachinko/seikan/','/pachinko/seikan/index.html'];
const forged='__Host-seikan=606119536697278464.9999999999999.'+'a'.repeat(32)+'.'+'b'.repeat(64);
const contentAndApi=[['HEAD','/pachinko/seikan/'],['GET','/pachinko/hall.js'],
  ['GET','/pachinko/seikan/assets/file.mp4'],['POST','/pachinko/api/draw'],['POST','/pachinko/api/recover'],['POST','/pachinko/api/resume']];

test('anonymous and forged page GETs receive a renderable OAuth redirect',async()=>{
  for(const path of pages)for(const cookie of ['',forged]){
    const res=await worker.fetch(new Request(origin+path,{headers:{Cookie:cookie}}),env);
    assert.equal(res.status,303);
    assert.equal(res.headers.get('Location'),'/seikan-auth');
    assert.equal(res.headers.get('Content-Type'),'text/html; charset=utf-8');
    assert.match(res.headers.get('Cache-Control'),/no-store/);
    assert.equal(res.headers.get('Set-Cookie'),null);
    assert.match(await res.text(),/認証先へ移動しています/);
  }
});

test('signed non-owner pages are HTML 404; content and API remain gated',async()=>{
  const value='123.9999999999999.'+'a'.repeat(32);
  const other='__Host-seikan='+value+'.'+createHmac('sha256',env.SEIKAN_COOKIE_SECRET).update(value).digest('hex');
  for(const path of pages){
    const res=await worker.fetch(new Request(origin+path,{headers:{Cookie:other}}),env);
    assert.equal(res.status,404);
    assert.equal(res.headers.get('Location'),null);
    assert.equal(res.headers.get('Content-Type'),'text/html; charset=utf-8');
    assert.match(await res.text(),/ページが見つかりません/);
  }
  for(const [method,path] of contentAndApi)for(const cookie of ['',forged,other]){
    const res=await worker.fetch(new Request(origin+path,{method,headers:{Cookie:cookie}}),env);
    assert.equal(res.status,404);
    assert.equal(res.headers.get('Location'),null);
    assert.match(res.headers.get('Cache-Control'),/no-store/);
    assert.equal(await res.text(),'');
  }
});
test('an application on an unexpected hostname cannot use this gate',async()=>{
  assert.equal((await worker.fetch(new Request('https://preview.example/pachinko'),env)).status,404);
});

test('Discord OAuth gates the hall and unchanged asset stream before any upstream read',async t=>{
  const calls=[];
  let identity='123';
  t.mock.method(globalThis,'fetch',async (target,init)=>{
    const url=String(target);
    calls.push([url,init]);
    if(url.endsWith('/token'))return Response.json({access_token:'synthetic'});
    if(url.endsWith('/users/@me'))return Response.json({id:identity});
    return new Response('unmodified-fixture',{status:init.headers.Range?206:200,headers:{'Content-Type':'audio/mpeg'}});
  });
  const cookies=(response,name)=>response.headers.getSetCookie().find(x=>x.startsWith(name+'='))?.split(';')[0];
  const authorize=await worker.fetch(new Request(origin+'/seikan-auth'),env);
  const state=new URL(authorize.headers.get('Location')).searchParams.get('state');
  const oauth=cookies(authorize,'__Host-seikan-oauth');
  const callback=()=>worker.fetch(new Request(origin+'/seikan-auth/callback?code=demo&state='+state,
    {headers:{Cookie:oauth}}),env);
  const denied=await callback();
  assert.equal(denied.status,404);
  assert.match(denied.headers.get('Content-Type'),/^text\/html/);
  assert.match(await denied.text(),/ページが見つかりません/);
  assert.equal(denied.headers.get('Set-Cookie'),null);
  identity='606119536697278464';
  const signed=await callback();
  assert.equal(signed.status,303);
  const session=cookies(signed,'__Host-seikan');
  assert.match(session,/^__Host-seikan=/);
  const local={...env,HALL:{fetch:async()=>new Response('gated hall')},SEIKAN_ROOMS:{
    getByName:()=>({fetch:async()=>Response.json({balls:100})}),
  }};
  const hall=await worker.fetch(new Request(origin+'/pachinko',{headers:{Cookie:session}}),local);
  assert.equal(hall.status,200);
  assert.equal(await hall.text(),'gated hall');
  const open=await worker.fetch(new Request(origin+'/pachinko/api/open',{method:'POST',
    headers:{Cookie:session,Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({idem:'test-open-live'})}),local);
  assert.equal(open.status,200);
  const run=cookies(open,'__Host-seikan-run');
  const title=await worker.fetch(new Request(origin+'/pachinko/seikan/?server=1',{headers:{Cookie:session+'; '+run}}),local);
  assert.equal(title.status,200);
  assert.match(title.headers.get('Content-Type'),/^text\/html/);
  const media=await worker.fetch(new Request(origin+'/pachinko/seikan/assets/song.mp3',
    {headers:{Cookie:session+'; '+run,Range:'bytes=0-3'}}),local);
  assert.equal(media.status,206);
  assert.equal(await media.text(),'unmodified-fixture');
  assert.match(calls.at(-1)[0],/ce53dfbaf8d2f3e3272b309a0de30d02d1d4d509/);
});

test('OAuth callback exceptions are contained and report only the failed stage',async t=>{
  let kind='network';
  t.mock.method(globalThis,'fetch',async(target)=>{
    if(kind==='network')throw Error('private-oauth-code-should-not-leak');
    if(kind==='redirect')return new Response(null,{status:302,headers:{Location:'https://example.invalid'}});
    if(kind==='malformed')return new Response('not JSON');
    if(String(target).endsWith('/token'))return Response.json({access_token:'synthetic'});
    throw Error('private-identity-token-should-not-leak');
  });
  const start=await worker.fetch(new Request(origin+'/seikan-auth'),env);
  assert.equal(start.status,303);
  const state=new URL(start.headers.get('Location')).searchParams.get('state');
  const cookie=start.headers.getSetCookie()[0].split(';')[0];
  const callback=()=>worker.fetch(new Request(origin+'/seikan-auth/callback?code=secret-code&state='+state,{headers:{Cookie:cookie}}),env);
  for(const [k,stage] of [['network','TOKEN-NETWORK'],['redirect','TOKEN-HTTP-302'],['malformed','TOKEN-JSON'],['identity','IDENTITY-NETWORK']]){
    kind=k;
    const res=await callback();assert.equal(res.status,502);
    const body=await res.text();assert.match(body,new RegExp('SEIKAN-'+stage));
    assert.doesNotMatch(body,/private-|secret-code|synthetic/);
    assert.equal(res.headers.get('Set-Cookie'),null);
  }
});
test('malformed client id is reported without exposing configuration',async()=>{
  const res=await worker.fetch(new Request(origin+'/seikan-auth'),{...env,SEIKAN_DISCORD_CLIENT_ID:'wrong-value'});
  assert.equal(res.status,503);const body=await res.text();assert.match(body,/SEIKAN-CLIENT-ID/);assert.doesNotMatch(body,/wrong-value/);
});

test('Safari callback failures return a renderable HTML document, not a download',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw Error('must not call Discord on invalid state');});
  const start=await worker.fetch(new Request(origin+'/seikan-auth'),env);
  assert.match(start.headers.get('Content-Type'),/^text\/html/);
  const state=new URL(start.headers.get('Location')).searchParams.get('state');
  const cookie=start.headers.getSetCookie()[0].split(';')[0];
  for(const [query,header,stage] of [
    ['?code=secret&state='+state,'','STATE-COOKIE'],
    ['?code=secret&state=wrong',cookie,'STATE-MISMATCH'],
    ['?state='+state,cookie,'CODE-MISSING'],
    ['?error=access_denied',cookie,'ACCESS-DENIED']
  ]){
    const r=await worker.fetch(new Request(origin+'/seikan-auth/callback'+query,{headers:{Cookie:header}}),env);
    assert.equal(r.status,400);assert.match(r.headers.get('Content-Type'),/^text\/html/);
    assert.equal(r.headers.get('Content-Disposition'),null);
    assert.equal(r.headers.get('Set-Cookie'),null);
    const body=await r.text();assert.match(body,new RegExp('SEIKAN-'+stage));assert.doesNotMatch(body,/code=secret/);
  }
  const r=await worker.fetch(new Request(origin+'/seikan-auth'),{...env,SEIKAN_DISCORD_CLIENT_SECRET:undefined});
  assert.equal(r.status,503);assert.match(await r.text(),/SEIKAN-CONFIG/);
});

async function signedIn(t,upstreamReply,hall) {
  const calls=[];
  t.mock.method(globalThis,'fetch',async(target,init)=>{calls.push([String(target),init]);return upstreamReply(calls.length);});
  const value='606119536697278464.9999999999999.'+'a'.repeat(32);
  const session='__Host-seikan='+value+'.'+createHmac('sha256',env.SEIKAN_COOKIE_SECRET).update(value).digest('hex');
  const get=(path,extra={})=>worker.fetch(new Request(origin+'/pachinko/seikan/'+path,
    {headers:{Cookie:session+'; __Host-seikan-run=r',...extra}}),{...env,HALL:{fetch:hall}});
  return {calls,get};
}
test('pictures come from the Worker bundle and may be kept by the browser',async t=>{
  const asked=[];
  const {calls,get}=await signedIn(t,()=>new Response('upstream'),async r=>{asked.push(new URL(r.url).pathname);
    return new Response('picture',{headers:{'Content-Type':'image/webp'}});});
  const res=await get('assets/medal-7.webp');
  assert.equal(await res.text(),'picture');
  assert.deepEqual(asked,['/machine/assets/medal-7.webp']);
  assert.equal(calls.length,0);
  assert.equal(res.headers.get('Cache-Control'),'private, max-age=86400');
});
test('a picture absent from the bundle falls back to the pinned commit',async t=>{
  const {calls,get}=await signedIn(t,()=>new Response('upstream'),async()=>new Response(null,{status:404}));
  assert.equal(await (await get('assets/new.webp')).text(),'upstream');
  assert.equal(calls.length,1);
});
test('a rate limited upstream is retried, and a lasting refusal is an uncached 503',async t=>{
  const hall=async()=>new Response(null,{status:404});
  const once=await signedIn(t,n=>n<3?new Response('slow down',{status:429}):new Response('song'),hall);
  const ok=await once.get('assets/audio/song.mp3');
  assert.equal(ok.status,200);assert.equal(await ok.text(),'song');assert.equal(once.calls.length,3);
  t.mock.restoreAll();
  const never=await signedIn(t,()=>new Response('slow down',{status:429}),hall);
  const bad=await never.get('assets/audio/song.mp3');
  assert.equal(bad.status,503);assert.match(bad.headers.get('Cache-Control'),/no-store/);assert.equal(never.calls.length,3);
});
test('a missing file is still an uncached 404 and the page itself is never stored',async t=>{
  const {get}=await signedIn(t,n=>n===1?new Response('no',{status:404}):new Response('<!doctype html>'),async()=>new Response(null,{status:404}));
  const gone=await get('assets/audio/none.mp3');
  assert.equal(gone.status,404);assert.match(gone.headers.get('Cache-Control'),/no-store/);
  const page=await get('?server=1');
  assert.equal(page.status,200);assert.match(page.headers.get('Cache-Control'),/no-store/);
});
test('phones receive the light picture, other devices the full one, and a missing light one falls back',async t=>{
  const hall=async r=>{const p=new URL(r.url).pathname;return p==='/machine/m/none.webp'?new Response(null,{status:404}):new Response(p,{headers:{'Content-Type':'image/webp'}});};
  const {get}=await signedIn(t,()=>new Response('upstream'),hall);
  const session={Cookie:'__Host-seikan='+(v=>v+'.'+createHmac('sha256',env.SEIKAN_COOKIE_SECRET).update(v).digest('hex'))('606119536697278464.9999999999999.'+'a'.repeat(32))};
  const ask=(file,agent)=>get('assets/'+file,{...session,'User-Agent':agent}).then(r=>r.text());
  const iphone='Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)';
  assert.equal(await ask('medal-7.webp',iphone),'/machine/m/medal-7.webp');
  assert.equal(await ask('none.webp',iphone),'/machine/assets/none.webp');
  assert.equal(await ask('medal-7.webp','Mozilla/5.0 (Windows NT 10.0)'),'/machine/assets/medal-7.webp');
  // Without an open run only bundled pictures are readable; the page and media are not.
  assert.equal((await get('assets/song.mp3',session)).status,404);
  assert.equal((await get('?server=1',session)).status,404);
});
test('the page is sent compressed with its security policy when the browser accepts it',async t=>{
  const {calls,get}=await signedIn(t,()=>new Response('plain page'),async()=>new Response('packed',{headers:{'Content-Type':'application/octet-stream'}}));
  const value='606119536697278464.9999999999999.'+'a'.repeat(32);
  const Cookie='__Host-seikan='+value+'.'+createHmac('sha256',env.SEIKAN_COOKIE_SECRET).update(value).digest('hex')+'; __Host-seikan-run=r';
  const res=await get('?server=1',{Cookie,'Accept-Encoding':'gzip, br'});
  assert.equal(res.headers.get('Content-Encoding'),'br');assert.match(res.headers.get('Content-Security-Policy'),/frame-ancestors 'self'/);
  assert.match(res.headers.get('Cache-Control'),/no-store/);assert.equal(calls.length,0);
  assert.equal(await (await get('?server=1',{Cookie})).text(),'plain page');
});
