// Live wallet state is never written to the local demo save.
const browserStorage=name=>{try{return globalThis[name]??null;}catch{return null;}};
// A request is given up after 15 seconds and the server commits within seconds of it. Once this much time has passed with
// no receipt under the operation's own ID, it never arrived: nothing was paid, and play may go on.
const SETTLED_AFTER=120000;
export function createKpClient({storage,temporaryStorage,request=globalThis.fetch,host=globalThis.location?.hostname??'',randomId=()=>crypto.randomUUID(),clock=Date.now}={}){
 const persistent=storage??browserStorage('localStorage');
 const temporary=temporaryStorage??storage??browserStorage('sessionStorage');
 // Login survives closing the Activity. An in-flight payment belongs to its own tab.
 const pendingStorage=temporary??persistent;
 let remembered=false;
 const root=host.endsWith('.discordsays.com')?'/.proxy/kp-api':'https://valorant-results.tealeaforest.workers.dev';
 const steamKey='keso-steam-link-v1';
 const tokenKey='keso-kp-session-v1',pendingKey='keso-kp-pending-v1';
 const read=(store,key)=>{try{return store?.getItem(key)??null;}catch{return null;}};
 const write=(key,value)=>{try{if(!pendingStorage)throw Error('unavailable');value===null?pendingStorage.removeItem(key):pendingStorage.setItem(key,value);}catch{throw Error('操作の確認情報を保存できません。ブラウザーの保存設定を確認してください。');}};
 function saveToken(value){
  if(value===null){for(const store of new Set([persistent,temporary])){try{store?.removeItem(tokenKey);}catch{}}remembered=false;return;}
  for(const store of new Set([persistent,temporary])){
   if(!store)continue;try{store.setItem(tokenKey,value);remembered=store===persistent;if(remembered&&temporary!==persistent){try{temporary?.removeItem(tokenKey);}catch{}}return;}catch{}
  }
  throw Error('口座の接続情報を保存できません。ブラウザーの保存設定を確認してください。');
 }
 let ownerUserId;
 let token=read(persistent,tokenKey),pending;remembered=!!token;
 if(!token){token=read(temporary,tokenKey);if(token){try{saveToken(token);}catch{}}}
 try{pending=JSON.parse(read(pendingStorage,pendingKey)||'null');}catch{pending=null;}
 // Kept by an older version, or by a clock that has since been set back: start waiting from now.
 if(pending&&!(pending.at<=clock())){pending={...pending,at:clock()};try{write(pendingKey,JSON.stringify(pending));}catch{ /* Still waits in memory. */ }}
 async function api(path,body,session=token){
  let response;try{response=await request(root+'/api/kp/'+path,{method:body?'POST':'GET',headers:{...(session?{Authorization:'Bearer '+session}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',signal:AbortSignal.timeout(15000)});}catch{throw Object.assign(Error('通信を確認できません。送信済みの操作は「通信結果を確認」で確認できます。'),{network:true});}
  let data=null;try{data=await response.json();}catch{}
  // Our server answers every request with JSON, and every refusal with `error`. Anything else came from something
  // in between (Discord's proxy, Cloudflare): it says nothing about this session or whether the operation arrived.
  if(!data||typeof data!=='object'||(!response.ok&&typeof data.error!=='string'))throw Object.assign(Error('通信が途中で断られました。少し待ってください。送信済みの操作は「通信結果を確認」で確認できます。'),{status:response.status,relayed:true});
  if(!response.ok){const error=Error(data.error||'処理に失敗しました。');error.status=response.status;error.definitive=data.retryable===false;throw error;}
  return data;
 }
 let steamLink;try{steamLink=JSON.parse(read(pendingStorage,steamKey)||'null');}catch{steamLink=null;}
 const clearSteamLink=()=>{steamLink=null;try{write(steamKey,null);}catch{ /* A storage failure must not undo a confirmed unlink/logout. */ }};
 async function readState(){const state=await api('state');ownerUserId=state.selfUserId;return state;}
 async function acceptSession(candidate,expectedUser){
  if(typeof candidate!=='string'||!candidate)throw Error('接続情報を確認できません。');
  const state=await api('state',undefined,candidate);
  if(expectedUser&&state.selfUserId!==expectedUser)throw Error('接続する口座が一致しません。');
  if(pending){
   // A revoked old token must not prevent reauthentication. Legacy ownerless
   // records may be inspected by receipt only; they must never be replayed.
   const previousOwner=pending.owner;
   if(previousOwner&&previousOwner!==state.selfUserId)throw Error('別の口座に未確認の操作があります。元のアカウントで通信結果を確認してください。');
  }
  saveToken(candidate);token=candidate;ownerUserId=state.selfUserId;return state;
 }
 let checking=false;
 // Owner market tools leave no receipt, so a missing one says nothing about them.
 const receipted=()=>!['stock-shock','stock-guerrilla-toggle'].includes(pending.action);
 const retryablePending=()=>Boolean(pending?.owner&&pending.owner===ownerUserId&&!pending.retryAttempted&&receipted());
 function clearPending(){write(pendingKey,null);pending=null;}
 async function submitPending(retry=false,onCasinoView){
  let result;try{result=await api('operation',{...(onCasinoView?{casinoView:true}:{}),id:pending.id,action:pending.action,args:pending.args,owner:pending.owner});}catch(error){if((!retry||receipted())&&error.definitive&&[400,403,429].includes(error.status))clearPending();throw error;}
  if(!result||!Object.hasOwn(result,'result'))throw Error('応答を確認できません。通信結果を確認してください。');
  clearPending();
  if(onCasinoView&&result.casinoView)onCasinoView(result.casinoView);
  return result.result;
 }
 async function resume(){
  if(!pending)return null;
  if(checking)throw Error('通信結果を確認中です。');
  checking=true;
  try{
   if(!ownerUserId||pending.owner&&pending.owner!==ownerUserId){
    const state=await readState();
    if(pending.owner&&pending.owner!==state.selfUserId)throw Error('別の口座に未確認の操作があります。');
   }
   const receipt=await api('operation/receipt',{id:pending.id,action:pending.action,args:pending.args,owner:pending.owner});
   if(receipt?.status==='committed'){clearPending();return {status:'committed'};}
   if(receipt?.status==='unknown'){
    const wait=pending.owner&&receipted()?SETTLED_AFTER-(clock()-pending.at):NaN;
    if(wait<=0){clearPending();return {status:'not-arrived'};}
    throw Error('取引の確定記録がまだ確認できません。未成立とは限りません。操作は保存されています。'+(wait>0?`あと${Math.ceil(wait/1000)}秒待って「通信結果を確認」を押すと、続きから遊べます。`:''));
   }
   throw Error('通信結果を確定できません。操作は保存されています。');
  }finally{checking=false;}
 }
 async function retryPending(){
  if(checking||!pending)throw Error('通信結果を確認中、または確認する操作がありません。');
  checking=true;
  try{
   const state=await readState();
   if(!retryablePending()||state.selfUserId!==pending.owner)throw Error('この操作は再送できません。未確認の操作は保存されています。');
   const receipt=await api('operation/receipt',{id:pending.id,action:pending.action,args:pending.args,owner:pending.owner});
   if(receipt?.status==='committed'){clearPending();return {status:'committed'};}
   if(receipt?.status!=='unknown')throw Error('通信結果を確定できません。');
   const next={...pending,retryAttempted:true,at:clock()};
   write(pendingKey,JSON.stringify(next));pending=next;
   return await submitPending(true);
  }finally{checking=false;}
 }
 return {
  get canRetryPending(){return retryablePending();},
  retryPending,
  get connected(){return !!token;},get remembered(){return remembered;},get pending(){return !!pending;},
  async connect(code){const result=await api('auth',{code:code.trim()});return acceptSession(result.token);},
  activityConfig:()=>api('activity/config'),activityChallenge:codeChallenge=>api('activity/challenge',{codeChallenge}),exchangeActivity:input=>api('activity/auth',input),acceptActivitySession:acceptSession,
  state:readState,duelBrain:()=>api('state?view=brain'),casinoState:()=>api('state?view=casino'),resume,
  async restoreStoredSession(){
   if(!token)throw Error('保存済みの接続がありません。Discordから再接続してください。');
   const state=await api('state');
   // An Activity reload may preserve an unfinished operation from a different login.
   // Never apply that operation to the remembered account.
   if(pending?.owner&&pending.owner!==state.selfUserId)
    throw Error('別の口座に未確認の操作があります。元のアカウントで通信結果を確認してください。');
   ownerUserId=state.selfUserId;
   return state;
  },
  // Whether anything changed since the last full state (a short string; compare for equality).
  pulse:async()=>(await api('pulse')).pulse,
  health:()=>api('health'),
  items:()=>api('items'),
  mahjongEastState:()=>api('mahjong-east'),mahjongEastWatch:(id,seq,have)=>api('mahjong-east?watch='+encodeURIComponent(id)+'&seq='+seq+'&have='+have),mahjongEastOperation:body=>api('mahjong-east',body),
  pachinkoSpec:()=>api('pachinko/spec'),pachinkoState:()=>api('pachinko'),
  pachinkoHistory:()=>api('pachinko/history?limit=5'),pachinkoOperation:body=>api('pachinko',body),
  feed:revision=>api('feed'+(Number.isSafeInteger(revision)&&revision>=0?'?revision='+revision:'')),
  funds:()=>api('funds'),startFund:({title,goal,days})=>api('funds',{id:randomId(),title,goal,days}),
  trend:days=>api('trend?days='+days),
  relics:()=>api('relics'),
  privateRace:()=>api('private/race'),privateCasinoReview:days=>api('private/casino?days='+days),privateMahjong:member=>api('private/mahjong'+(member?'?member='+encodeURIComponent(member):'')),
  duels:cursor=>api('duels'+(cursor?'?cursor='+encodeURIComponent(cursor):'')),duelAction:body=>api('duels',body),
  duelParticipantPreview:(id,version=null)=>api('duels/spectator-preview?id='+encodeURIComponent(id)+(version===null?'':'&version='+encodeURIComponent(version))),
  duelPvePreview:()=>api('duels/pve',{action:'daily-preview'}),
  duelPveStart:requestId=>api('duels/pve',{action:'daily',requestId}),
  duelPveCustomStart:({requestId,game,level})=>api('duels/pve',{action:'start',requestId,game,level}),
  duelRewardProfile:()=>api('duels/rewards'),
  duelHistory:({mode='all',game='all'}={})=>api('duels/history?mode='+encodeURIComponent(mode)+'&game='+encodeURIComponent(game)),
  duelPveRead:session=>api('duels/pve?session='+encodeURIComponent(session)),
  duelPveAbandon:session=>api('duels/pve',{action:'abandon',session}),
  duelPveMove:body=>api('duels/pve',body),
  duelOperationsAccess:()=>api('duels/operations/access'),
  duelOperationsRead:()=>api('duels/operations'),
  duelSeasonRead:()=>api('duels/season'),
  duelSeasonArchive:()=>api('duels/season/archive'),
  duelSeasonEvent:()=>api('duels/season/event'),
  duelOperationsExport:()=>api('duels/operations/export'),
  duelSpectatorLobby:()=>api('duels/spectator-lobby'),
  duelSpectate:(id,version=null)=>api('duels/spectate?id='+encodeURIComponent(id)+(version===null?'':'&version='+encodeURIComponent(version))),
  // SSE subscription is read-only. The bearer token is sent in an HTTP header,
  // never placed in a URL, Discord log, or WebSocket subprotocol.
  async duelEvents({signal,onOpen,onHint}={}){
   if(!token)throw Error('KP口座の接続が必要です。');
   const response=await request(root+'/api/kp/duels/events',{
    headers:{Authorization:'Bearer '+token,Accept:'text/event-stream'},
    cache:'no-store',signal
   });
   if(!response.ok||!response.body||!response.headers.get('content-type')?.includes('text/event-stream'))
    throw Error('リアルタイム通信は利用できません。定期更新を継続します。');
   onOpen?.();
   const reader=response.body.getReader(),decoder=new TextDecoder();
   let buffer='';
   try{
    while(true){
     const {value,done}=await reader.read();if(done)break;
     buffer+=decoder.decode(value,{stream:true});
     if(buffer.length>8192)throw Error('リアルタイム通知が長すぎます。');
     let i;
     while((i=buffer.indexOf('\n\n'))>=0){
      const frame=buffer.slice(0,i);buffer=buffer.slice(i+2);
      const data=frame.split('\n').filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trim()).join('');
      if(!data||data.length>256)continue;
      try{
       const hint=JSON.parse(data);
       if(typeof hint.id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(hint.id)&&
         Number.isSafeInteger(hint.version)&&hint.version>=0)onHint?.(hint);
      }catch{/* A malformed hint is ignored; the regular poll is authoritative. */}
     }
    }
   }finally{try{await reader.cancel();}catch{}}
  },
  get steamLinkRequest(){return steamLink;},
  steamStatus:()=>api('steam/status'),steamLibrary:()=>api('steam/library'),
  async startSteam(){const link=await api('steam/link',{});write(steamKey,JSON.stringify(link));steamLink=link;return link;},
  steamPending:()=>steamLink?api('steam/pending',{state:steamLink.state}):Promise.resolve(null),
  async confirmSteam(){if(!steamLink)throw Error('Steam接続をやり直してください。');const result=await api('steam/confirm',{state:steamLink.state});clearSteamLink();return result;},
  async disconnectSteam(){const result=await api('steam/disconnect',{});clearSteamLink();return result;},
  steamGame:(app,active)=>api('steam/game',{app,active}),
  arenaTicket:()=>api('arena/ticket',{}),
  uniteLink:trainer=>api('unite',{trainer}),
  hoyoStatus:()=>api('hoyo/status'),
  hoyoLink:(game,uid)=>api('hoyo/link',{game,uid}),
  hoyoRefresh:game=>api('hoyo/refresh',{game}),
  hoyoUnlink:game=>api('hoyo/unlink',{game}),
  async operate(action,args,onCasinoView){if(pending||checking)throw Error('前の通信結果を確認してから操作してください。');if(!ownerUserId)throw Error('口座の本人確認を行ってから操作してください。');const next={id:(action==='fund-pledge'?'fund-pledge-':'')+randomId(),action,args,owner:ownerUserId,at:clock()};write(pendingKey,JSON.stringify(next));pending=next;checking=true;try{return await submitPending(false,onCasinoView);}finally{checking=false;}},
  discardRejected(){if(pending)throw Error('未確認の操作は破棄できません。');},
  async disconnect(){if(pending)throw Error('先に通信結果を確認してください。');if(token){try{await api('logout',{});}catch(error){if(error.status!==401)throw error;}}saveToken(null);token=null;clearSteamLink();},
 };
}
