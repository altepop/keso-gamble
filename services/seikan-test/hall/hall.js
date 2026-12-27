const byId = id => document.getElementById(id);
const catalog = [{name:'星環機関',path:'/pachinko/seikan/'}];
const fmt = n => n.toLocaleString('ja-JP');
const frame = document.querySelector('iframe');
const hall=byId('hall'), play=byId('play'), menu=byId('playMenu'), full=byId('fullscreen');
function setMessage(message){
  const target=play.hidden?byId('message'):byId('playMessage');
  target.textContent=message;
  if(message&&!play.hidden)menu.open=true;
}
function showPlay(active){
  hall.hidden=active;play.hidden=!active;document.body.classList.toggle('playing',active);
  menu.open=false;byId('playMessage').textContent='';byId('message').textContent='';
}
// The machine picks its phone or computer layout from its own width alone. In a small or zoomed window
// on a computer, give it a computer-sized area and shrink the result to fit. Tall windows stay as they are.
const computer=matchMedia('(hover:hover) and (pointer:fine)').matches||/Windows NT|CrOS/.test(navigator.userAgent)||
  (/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints<2);
function fitFrame(){
  const w=play.clientWidth, h=play.clientHeight;
  if(!w||!h)return;
  const scale=computer&&w>=h*.8?Math.min(1,w/1000,h/640):1;
  if(scale===1){frame.style.cssText='';return;}
  const tall=Math.min(h,Math.ceil(w*.68)), top=Math.floor((h-tall)/2);   // The computer layout is wide, so centre it.
  frame.style.cssText=`width:${Math.ceil(w/scale)}px;height:${Math.ceil(tall/scale)}px;transform-origin:0 0;transform:translateY(${top}px) scale(${scale})`;
}
new ResizeObserver(fitFrame).observe(play);
function syncFullscreen(){
  full.hidden=!document.fullscreenEnabled||typeof play.requestFullscreen!=='function';
  full.textContent=document.fullscreenElement===play?'全画面を解除':'全画面表示';
}
full.onclick=async()=>{
  try{
    if(document.fullscreenElement===play)await document.exitFullscreen();
    else await play.requestFullscreen();
    menu.open=false;
  }catch{setMessage('このブラウザでは追加の全画面表示を利用できません。台は画面いっぱいに表示しています。');}
};
document.addEventListener('fullscreenchange',syncFullscreen);syncFullscreen();
// The title picture is shown by the hall itself until the machine has drawn its own.
const cover=byId('cover'), coverText=byId('coverText'), reopen=byId('reopen');
let coverTimer=0;
const base='/pachinko/seikan/assets/';
function titlePicture(){
  const hour=new Date().getHours(), dawn=hour>=6&&hour<18, shown=play.hidden?null:frame.getBoundingClientRect(),
    tall=shown&&shown.width?shown.height>=shown.width:matchMedia('(orientation: portrait)').matches&&!(computer&&innerWidth>=innerHeight*.8);
  const wide=!tall&&(computer||innerWidth>=900);
  return {file:'title-bg-'+(tall?'sp':'pc')+'-'+(dawn?'dawn':'night')+'.webp',
    size:wide?'cover':tall?'auto 132%':'auto 135%',at:wide?'50% 58%':tall?(dawn?'center 66%':'center 80%'):(dawn?'center 62%':'center 86%')};
}
function warmPictures(){
  const names=[titlePicture().file,'title-unit-939.webp','btn-pill.webp','char-main.webp','stat-plate.webp','modebar-plate.webp','btn-dial.webp',
    matchMedia('(min-width:900px)').matches||(computer&&innerWidth>=innerHeight*.8)?'cabinet-pc.webp':'cabinet-d.webp','video-poster-cruise-cat-space.webp',
    ...[1,2,3,4,5,6,7,8,9].map(n=>'medal-'+n+'.webp')];
  let next=0;
  const take=()=>{if(next>=names.length)return;const picture=new Image();picture.onload=picture.onerror=take;picture.src=base+names[next++];};
  for(let i=0;i<4;i++)take();
}
// Fonts and the remaining pictures come after that, one at a time, and give way as soon as a table opens.
let warming=new AbortController();
async function warmRest(){
  const names=['fonts/zenkaku-700.woff2','fonts/zenkaku-400.woff2','fonts/shippori-mincho-700.woff2','fonts/cinzel-700.woff2',
    'seikan-bg.webp','tex-frame.jpg','tex-blue.jpg','reach-keys.webp','ring-core.webp','ring-l.webp','ring-r.webp','char-serious.webp'];
  for(const name of names){
    if(warming.signal.aborted)return;
    try{await (await fetch(base+name,{signal:warming.signal})).arrayBuffer();}catch{}
  }
}
addEventListener('load',()=>{void warmRest();});
function showCover(){
  const title=titlePicture(), since=Date.now();
  const area=frame.getBoundingClientRect();cover.style.top=area.top+'px';cover.style.bottom=Math.max(0,play.clientHeight-area.bottom)+'px';
  cover.style.backgroundImage='url('+base+title.file+')';cover.style.backgroundSize=title.size;cover.style.backgroundPosition=title.at;
  cover.hidden=false;reopen.hidden=true;coverText.textContent='台を開いています…';
  clearInterval(coverTimer);
  // The page can arrive empty or never finish on a phone network, so open it again instead of waiting forever.
  let opened=since, loaded=false, tries=0;
  const again=()=>{opened=Date.now();loaded=false;const address=frame.getAttribute('src');frame.removeAttribute('src');
    requestAnimationFrame(()=>{if(!play.hidden)frame.src=address;});};
  frame.onload=()=>{loaded=Boolean(frame.getAttribute('src'));};
  reopen.onclick=()=>{reopen.hidden=true;tries=0;coverText.textContent='台を開き直しています…';again();};
  coverTimer=setInterval(()=>{
    if(play.hidden){clearInterval(coverTimer);cover.hidden=true;return;}
    let state=null;try{state=frame.contentWindow.__load939??null;}catch{}
    const waited=Date.now()-opened;
    if(state&&(state.title||waited>20000)){clearInterval(coverTimer);cover.hidden=true;return;}
    if(state){coverText.textContent='絵を読み込んでいます… '+state.done+' / '+state.total;return;}
    if(!reopen.hidden)return;
    if((loaded&&waited>1500)||waited>12000){
      if(tries<3){tries++;coverText.textContent='台を開き直しています…（'+tries+'回目）';again();}
      else{coverText.textContent='台を開けませんでした。電波の良い所で、もう一度お試しください。';reopen.hidden=false;}
    }
  },100);
}
warmPictures();
let busy=false;
let recoveryQuote=null;
const retained=new Map();

async function api(action,data={}) {
  const signature=JSON.stringify([action,data]);
  const idem=retained.get(signature)??crypto.randomUUID();
  retained.set(signature,idem);
  const response=await fetch('/pachinko/api/'+action,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...data,idem})});
  if(!response.ok) {
    if(response.status<500) retained.delete(signature);
    const result=await response.json().catch(()=>({}));
    const messages={daily_limit:'今日の交換上限に達しました。',insufficient_balance:'交換に必要な残高が足りません。',
      settle_first:'先に遊技を精算してください。',cannot_open:'持ち玉と現在の遊技状況を確認してください。',recovery_changed:'遊技状態が変わりました。最新状態を確認してください。',session_closed:'既に精算されています。最新状態を確認してください。'};
    throw Error(messages[result.error]??'操作を完了できませんでした。');
  }
  const result=await response.json();
  retained.delete(signature);
  return result;
}
async function status() {
  const state=await api('status');
  byId('balance').textContent='テスト残高 '+fmt(state.testKp)+' KP ／ 共通の持ち玉 '+fmt(state.balls)+'発';
  byId('exchange').hidden=state.playing;
  byId('machines').hidden=state.playing;
  const interrupted=state.playing&&!frame.hasAttribute('src');
  recoveryQuote=interrupted?state.recovery:null;
  byId('recovery').hidden=!interrupted;
  byId('recover').disabled=byId('resume').disabled=!recoveryQuote;
  if(interrupted){
    byId('recoveryQuote').textContent=recoveryQuote?
      '確定持ち玉 '+fmt(recoveryQuote.balls)+'発 ／ 未払い当たり '+fmt(recoveryQuote.pendingPayout)+'発 ／ 合計 '+fmt(recoveryQuote.balls+recoveryQuote.pendingPayout)+'発 ／ '+tableName(state.table):
      '精算情報を取得できません。最新状態を確認してください。';
  }
}
function tableName(table){
  const name={st:'連星の刻',jitan:'残響の刻'}[table?.mode];
  return name?name+' 残り'+table.modeLeft+'巡':'通常';
}
async function act(fn) {
  if(busy)return;
  busy=true;
  setMessage('');
  try { await fn(); }
  catch(error) { setMessage(error.message); }
  finally { busy=false; }
}
for(const [id,direction] of [['buy','buy'],['sell','sell']]) {
  byId(id).onclick=()=>act(async()=>{await api('exchange',{direction,pack:byId('pack').value});await status();});
}
function openTable(machine,query){
  warming.abort();
  showPlay(true);fitFrame();showCover();
  frame.src=machine.path+'?'+new URLSearchParams({server:'1',...query});
}
for(const machine of catalog) {
  const button=document.createElement('button');
  button.textContent=machine.name;
  button.onclick=()=>act(async()=>{
    const {balls}=await api('open');
    openTable(machine,{balls:String(balls)});
    await status();
  });
  byId('machines').append(button);
}
byId('settle').onclick=()=>act(async()=>{
  if(typeof frame.contentWindow.__seikanSettle!=='function')throw Error('台の読み込みを待ってください。');
  frame.contentWindow.stopFiring?.();
  await frame.contentWindow.__seikanSettle();
  if(document.fullscreenElement===play)await document.exitFullscreen().catch(()=>{});
  frame.removeAttribute('src');
  showPlay(false);
  await status();
});
byId('refreshRecovery').onclick=()=>act(status);
byId('resume').onclick=()=>act(async()=>{
  if(!recoveryQuote||frame.hasAttribute('src'))return;
  const {balls,mode,modeLeft,recoveredPayout}=await api('resume',{...recoveryQuote});
  openTable(catalog[0],{balls:String(balls),resume:mode,left:String(modeLeft),won:String(recoveredPayout)});
  await status();
});
byId('recover').onclick=()=>act(async()=>{
  if(!recoveryQuote||frame.hasAttribute('src'))return;
  const quote={...recoveryQuote};
  if(!window.confirm('中断した遊技を終了し、確定持ち玉と未払い当たりを精算しますか？ ST・時短・保留演出は終了します。'))return;
  const result=await api('recover',quote);
  await status();
  setMessage('中断した遊技を精算しました。持ち玉 '+fmt(result.balls)+'発。');
});
void act(status);
