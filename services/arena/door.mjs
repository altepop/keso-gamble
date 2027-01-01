// テスト版の入口。Discordで本人を確かめ、決めたサーバーに入っている人だけを通す。
// Discordの番号も、受け取った鍵（アクセストークン）も保存しない。通した印は署名つきのCookieだけに置く。
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

const API='https://discord.com/api/v10',WEEK=7*86400,BACK='/login/back';
/** 署名のある試合の通知、生存確認、中身のない飾りは、通した印がなくても受ける。 */
const OPEN=/^\/(?:health|robots\.txt|api\/kp\/arena\/(?:start|finish|boost)|arena\/manifest\.webmanifest|arena\/client\/icon-\d+\.png)$/;
const HEAD={'x-robots-tag':'noindex, nofollow','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'};
const cookie=(req,name)=>(req.headers.cookie??'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1)??'';
const same=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
const screen=(text,button='Discordで入る')=>`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>KESO ARENA テスト版</title><style>body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;background:#1c6fc4;color:#fff;font:700 16px/1.7 system-ui,sans-serif;text-align:center}main{padding:24px;max-width:26em}h1{font-size:30px;margin:0 0 8px}p{margin:0 0 20px}a{display:inline-block;padding:14px 28px;border:3px solid #111;border-radius:12px;background:#ffd21f;color:#111;text-decoration:none;font-size:18px}a:focus-visible{outline:4px solid #fff}</style><main><h1>KESO ARENA</h1><p>${text}</p>${button?`<a href="/login">${button}</a>`:''}</main></html>`;

/** 設定を環境変数から読む。1つもなければ認証なし(null)、足りなければ誰も通さない。 */
export function doorFrom(env,o={}){
 const c={id:env.ARENA_DISCORD_ID,secret:env.ARENA_DISCORD_SECRET,guild:env.ARENA_DISCORD_GUILD};
 if(!Object.values(c).some(Boolean))return null;return createDoor({...c,origin:env.ARENA_URL||env.RENDER_EXTERNAL_URL,...o});
}
export function createDoor({id,secret,guild,origin:site,request=fetch,now=Date.now,log=()=>{}}){
 const origin=site?.replace(/\/$/,'');const ready=/^\d{15,22}$/.test(id??'')&&/^\d{15,22}$/.test(guild??'')&&!!secret&&/^https?:\/\/[^/]+$/.test(origin??''),secure=origin?.startsWith('https:')?'; Secure':'';
 if(!ready)log('door: settings are incomplete, nobody can enter');
 // Discordの秘密の値から作るので、サーバーが眠っても入り直さなくてよい。対象のサーバーを変えると全員やり直しになる。
 const sign=(kind,text)=>createHmac('sha256',secret).update(`arena-door:${kind}:${guild}:${text}`).digest('hex');
 const html=(res,status,text,button,extra={})=>res.writeHead(status,{...HEAD,'content-type':'text/html; charset=utf-8',...extra}).end(screen(text,button));
 const bake=(name,value,age)=>`${name}=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${secure}`;
 /** 通した人だけに、その人の番号から作った名前を返す。元の番号には戻せない。 */
 const who=req=>{if(!ready)return null;const [user,until,mark]=cookie(req,'pass').split('.');return /^g[a-f0-9]{24}$/.test(user??'')&&/^\d{1,12}$/.test(until??'')&&until*1000>now()&&same(mark??'',sign('pass',user+'.'+until))?user:null;};
 async function member(code){
  const ask=async(path,init)=>request(API+path,{...init,signal:AbortSignal.timeout(10000)});
  const t=await ask('/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:id,client_secret:secret,grant_type:'authorization_code',code,redirect_uri:origin+BACK})});
  if(!t.ok)throw Error('token '+t.status);const token=(await t.json()).access_token;if(typeof token!=='string')throw Error('token');
  const r=await ask(`/users/@me/guilds/${guild}/member`,{headers:{Authorization:'Bearer '+token}});if(r.status===404||r.status===403)return null;
  if(!r.ok)throw Error('member '+r.status);const m=await r.json(),user=m.user?.id;if(!/^\d{15,22}$/.test(user??''))throw Error('member');return m.pending===true?null:user;
 }
 /** 通してよければfalse。通さない時は、ここで返事を済ませてtrueを返す。 */
 async function stop(req,res){
  const url=new URL(req.url,'http://x'),path=url.pathname;if(OPEN.test(path))return false;
  if(!ready){html(res,503,'入口の設定が終わっていません。',null);return true;}
  if(path==='/login'&&req.method==='GET'){
   const state=randomBytes(24).toString('hex'),to=new URL('https://discord.com/oauth2/authorize');
   for(const [k,v] of Object.entries({client_id:id,response_type:'code',redirect_uri:origin+BACK,scope:'identify guilds.members.read',state}))to.searchParams.set(k,v);
   res.writeHead(302,{...HEAD,location:to.href,'set-cookie':bake('knock',state,600)}).end();return true;
  }
  if(path===BACK&&req.method==='GET'){
   const state=url.searchParams.get('state')??'',code=url.searchParams.get('code')??'',mine=cookie(req,'knock'),clear=bake('knock','',0);
   if(url.searchParams.has('error')){html(res,403,'Discordで許可されなかったので、入れませんでした。','もう一度',{'set-cookie':clear});return true;}
   if(!/^[a-f0-9]{48}$/.test(mine)||!same(state,mine)||!code||code.length>512){html(res,400,'別のブラウザに切り替わったか、時間が切れました。SafariやChromeで開いて、もう一度お試しください。','もう一度',{'set-cookie':clear});return true;}
   let user;try{user=await member(code);}catch(e){log('door failed',e.message);html(res,502,'Discordに確認できませんでした。少し待って、もう一度お試しください。','もう一度',{'set-cookie':clear});return true;}
   if(!user){html(res,403,'仲間のDiscordサーバーに入っている人だけが遊べます。','別のアカウントで入る',{'set-cookie':clear});return true;}
   const name='g'+sign('user',user).slice(0,24),until=Math.floor(now()/1000)+WEEK,v=`${name}.${until}`;
   res.writeHead(302,{...HEAD,location:'/','set-cookie':[clear,bake('pass',`${v}.${sign('pass',v)}`,WEEK)]}).end();return true;
  }
  if(who(req))return false;
  if(req.method==='GET'&&(path==='/'||path==='/arena/'||path==='/arena/index.html'))html(res,401,'仲間内のテスト版です。Discordで本人を確かめてから入ります。');
  else res.writeHead(401,{...HEAD,'content-type':'application/json'}).end('{"error":"Discordで入り直してください。"}');
  return true;
 }
 return {who,stop};
}
