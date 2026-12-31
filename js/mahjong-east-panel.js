import {pageBoard} from './page-board.js?v=web-7a3ba09a7b654b94';
import {topTaunt} from './mahjong-east/taunts.js?v=web-7a3ba09a7b654b94';
import {tileClack,present,finishClock,stopVoices,sayLine} from './mahjong-east/table-controls.js?v=web-7a3ba09a7b654b94';
import {newControls,boardHtml,resultBoard} from './mahjong-east/board.js?v=web-7a3ba09a7b654b94';
import {statsView} from './mahjong-east/stats-view.js?v=web-7a3ba09a7b654b94';
import {habitView} from './mahjong-east/habit-view.js?v=web-7a3ba09a7b654b94';
import {savePref} from './mahjong-east/prefs.js?v=web-7a3ba09a7b654b94';
import {EAST_ENTRIES,HANCHAN_ENTRIES,isHanchan,ENTRY_OPTIONS,payoutFor,TERMS_VERSION} from './mahjong-east/terms.js?v=web-7a3ba09a7b654b94';
const RETRY_WAITS=[500,1500,3000];
// Only the authenticated table: every deal, move and payout is the server's. Never compute a live payout here.
export function createMahjongPanel({render,wallet,context=()=>({live:false}),refreshWallet=async()=>{}}){
 let tileLabel=null;
 const names=['あなた','松本等しい','元ダイヤVDK','ゆうやギー'];
 let formal=null;
 const current=()=>{const c=context(),owner=c.live&&c.owner?c.owner:null;if(!formal||formal.owner!==owner)formal={board:newControls(),owner,loaded:false,canStart:false,session:null,busy:false,pending:null,selected:null,message:''};return formal;};
 const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function playback(st,result,title,live){
  const q=st.frames[0];
  if(!q||st.closed||(result&&st.seen!==result.number&&q.number>result.number))return '';
  // A redraw of the same moment (new balance, a switch) must not start its time over.
  if(st.onstage!==q){st.onstage=q;st.stagedAt=performance.now();}
  return boardHtml(q,[],st,names,title,live,false);
 }
 // The player's own discard, drawn before the server answers. Display only: the next server view replaces it.
 function thrown(ui){
  const s=ui.session,q=s?.request,move=ui.pending?.action==='move'&&ui.pending.matchId===s?.matchId&&ui.pending.sequence===s.seq?s.choices?.[ui.pending.choice]:null;
  if(move?.type!=='discard')return null;
  const discards=q.view.discards.map(r=>r.slice());
  discards[0].push({id:move.id,tsumogiri:move.id===q.drawn,riichi:!!move.riichi,called:false});
  return {type:'watch',from:0,tile:move.id,options:{},view:{...q.view,furiten:q.view.furiten==='riichi'?'riichi':null,discards,hand:q.view.hand.filter(id=>id!==move.id)}};
 }
 // The others think for real, one after the other: show each tile and call as it happens instead of the whole round at once.
 function arrive(st,frames,since,number){
  const list=frames.slice();
  // The wait itself already served as the first opponent's thinking pause.
  if(!st.frames.length&&list[0]&&list[0].tile==null&&!list[0].act&&list[0].number===number&&performance.now()-since>=st.delay*.65)list.shift();
  st.frames.push(...list);
 }
 async function follow(ui,pending){
  const st=ui.board,number=st.number,live=st.live={got:[],since:performance.now()};
  const on=()=>current()===ui&&ui.pending===pending&&st.live===live&&!st.closed&&!globalThis.document?.hidden;
  for(let n=0;n<60&&on();n++){
   let news;
   try{news=await wallet.mahjongEastWatch(pending.matchId,pending.sequence,live.got.length);}catch{return;}
   if(!on()||!Array.isArray(news?.frames))return;
   if(news.frames.length){
    const idle=!st.frames.length;
    live.got.push(...news.frames);arrive(st,news.frames,live.since,number);
    if(idle&&st.frames.length)render();
   }
   if(news.done)return;
  }
 }
 const format=n=>n.toLocaleString('ja-JP');
 async function loadTiles(){
  const {kindJa,kindOf,isRed}=await import('./mahjong-east/vendor/src/modeb/tiles.js?v=web-7a3ba09a7b654b94');
  tileLabel=id=>kindJa(kindOf(id),isRed(id));
 }
 // The text stays selectable: inside Discord a page may not be allowed to write to the clipboard.
 function recordCopy(id){
  const ui=current(),got=ui.record?.id===id?ui.record:null;
  return '<button type="button" class="action-btn" data-action="mahjong-record-copy"'+(ui.copying?' disabled':'')+'>牌譜をコピー</button>'+(got?'<p class="helper" role="status">'+escape(got.note)+'</p>'+(got.text?'<textarea class="mahjong-record" readonly rows="3" aria-label="この対局の牌譜">'+escape(got.text)+'</textarea>':''):'');
 }
 async function copyRecord(){
  const ui=current(),id=ui.session?.matchId;if(!ui.owner||!wallet||ui.busy||ui.copying||ui.pending||ui.session?.status!=='finished')return;
  ui.copying=true;render();
  try{
   const text=ui.record?.id===id&&ui.record.text||(await wallet.mahjongEastOperation({action:'record',operationId:crypto.randomUUID()})).record;
   let copied=false;try{await navigator.clipboard.writeText(text);copied=true;}catch{}
   ui.record={id,text,note:copied?'コピーしました。':'下の文字を長押しして、全部コピーしてください。'};
  }catch(e){ui.record={id,text:'',note:e?.status===409&&e.message?e.message:'牌譜を読めませんでした。少し待って押してください。'};}
  ui.copying=false;if(current()===ui)render();
 }
 // The result of the match that just ended, above the tables for the next one.
 function finalCard(s){
  const said=topTaunt(current().board,s.scores);
  return '<section class="asset-card mahjong-final" aria-label="対局の結果">'+'<h3>終局・'+escape(s.settlement.rank)+'位</h3><p>確定純収支 '+(s.settlement.net===0?'±':s.settlement.net>0?'+':'')+format(s.settlement.net)+' KP</p>'+(s.relic?'<p><strong>🔮 遺物 '+(s.relic>0?'+':'−')+format(Math.abs(s.relic))+' KP</strong></p>':'')+s.scores.map((score,i)=>'<div class="asset-line"><span>'+names[i]+'</span><strong>'+format(score)+'</strong></div>').join('')+(said?'<p>'+names[said.seat]+'「'+said.line+'」</p>':'')+recordCopy(s.matchId)+'</section>';
 }
 function formalDisplay(){
  const ui=current(),s=ui.session;
  if(!ui.owner)return '<section class="asset-card"><p class="helper">KP口座につなぐと打てます。デモでは対局できません。</p></section>';
  const btn=(name,title,n='',off=false)=>'<button type="button" class="action-btn" data-action="mahjong-'+name+'" data-mahjong-choice="'+escape(n)+'"'+(ui.busy||off?' disabled':'')+'>'+escape(title)+'</button>';
  let h='<section class="asset-card" aria-label="鬼神卓"><p class="helper">東風は最大5,000 KP、上位の半荘は最大1,000,000 KP。1位＋200%、2位＋50%、3位−25%、4位−100%。条件を確認してから始まります。</p>';
  h+=btn('formal-refresh',ui.loaded?'最新の状態に更新':'鬼神卓を開く','',Boolean(ui.pending));
  if(ui.loaded&&!ui.canStart)h+='<p class="helper">新規参加停止中。進行中の対局は再開できます。</p>';
  if(ui.loaded&&ui.canStart&&!ui.pending&&s?.status!=='playing'){
   const lobby=entries=>'<div class="mahjong-lobby">'+entries.map(n=>btn('formal-select',format(n)+' KP 卓',n)).join('')+'</div>';
   h+='<h3>鬼神卓 ・ 東風</h3>'+lobby(EAST_ENTRIES);
   if(ui.hanchan)h+='<h3>上位鬼神卓 ・ 半荘</h3><p class="helper">東1局から南4局まで（連荘あり）。順位で精算。遺物で損失が増えると借KPが発生する場合があります。</p>'+lobby(HANCHAN_ENTRIES);
   if(ui.selected!==null){
    const n=ui.selected;
    h+='<h3>'+(isHanchan(n)?'上位鬼神卓 ・ 半荘':'鬼神卓 ・ 東風')+'</h3><p>参加費 '+format(n)+' KP ／ 遺物なしの最大損失 '+format(n)+' KP</p><p class="helper">純収支：1位 ＋'+format(n*2)+'、2位 ＋'+format(n/2)+'、3位 −'+format(n/4)+'、4位 −'+format(n)+' KP</p><p class="helper">🔮 遺物も効く：勝ちの純利益に最大＋'+format(n*6)+' KP。3位は最大−'+format(n*3/4)+' KP、4位は最大−'+format(n*3)+' KPの追加損失。</p><p><strong>遺物込みの最大損失は3位で−'+format(n)+' KP、4位で−'+format(n*4)+' KP</strong>。残高の不足分は借KPになります。</p>'+btn('formal-start',isHanchan(n)?format(n)+' KPで半荘を開始':'条件を確認して開始',n)+btn('formal-cancel','キャンセル');
   }
  }
  if(s?.entry)ui.board.finalRound=isHanchan(s.entry)?7:3;
  const show=playback(ui.board,s?.lastRound,s?.entry?(isHanchan(s.entry)?'半荘 ・ ':'東風 ・ ')+'参加費 '+format(s.entry)+' KP':'',true);
  if(show&&(ui.board.live||(!ui.pending&&!ui.busy)))return show;
  if(s?.lastRound&&ui.board.seen!==s.lastRound.number&&!ui.pending&&!ui.busy)return resultBoard(s.lastRound,names,s.status==='finished',escape,ui.board);
  if(s?.status==='playing'&&tileLabel){
   if(ui.busy||(!ui.pending&&!ui.message.includes('再試行'))){
    h+=ui.board.closed?'<p class="helper">対局は途中のまま。参加費 '+format(s.entry)+' KPは預けてあり、再開すると続きから打てる。</p>'+btn('board-open','対局を再開').replace(' disabled',''):boardHtml((ui.busy&&(ui.board.shown??thrown(ui)))||s.request,s.choices,ui.board,names,(isHanchan(s.entry)?'半荘 ・ ':'東風 ・ ')+'参加費 '+format(s.entry)+' KP',true,ui.busy);
   }
  }
  else if(s?.status==='rejected')h+='<p>開始できませんでした。参加費の確保条件を確認してください。</p>';
  else if(s?.status==='refunded')h+='<p>返金済み：'+format(s.payout)+' KP</p>';
  if(ui.pending)h+=btn('formal-retry','同じ操作の結果を再確認');
  return h+'<p class="helper" role="status">'+escape(ui.busy?'確認中です。':ui.message)+'</p></section>';
 }
 // A slow or briefly failing AI must not end the hand on screen. The server recognizes the same operationId,
 // so sending the identical move again returns its stored result or continues it, never a second move.
 async function sendOperation(ui,pending){
  for(let attempt=1;;attempt++){
   try{return await wallet.mahjongEastOperation(pending);}
   catch(e){
    if(pending.action!=='move'||attempt>=RETRY_WAITS.length+1||(Number.isInteger(e.status)&&e.status<500)||current()!==ui)throw e;
    ui.board.retrying=true;render();
    await new Promise(resolve=>setTimeout(resolve,RETRY_WAITS[attempt-1]));
    if(current()!==ui)throw e;
   }
  }
 }
 async function formalAction(type,index){
  const ui=current();
  if(!ui.owner||!wallet||ui.busy)return;
  if(ui.pending&&type!=='formal-retry')return;
  if(type==='formal-select'){const n=Number(index);if(ui.loaded&&ui.canStart&&ui.session?.status!=='playing'&&ENTRY_OPTIONS.includes(n))ui.selected=n;render();return;}
  if(type==='formal-cancel'){ui.selected=null;render();return;}
  if(type==='formal-start'){
   const n=Number(index);if(!ui.loaded||!ui.canStart||ui.selected!==n||!ENTRY_OPTIONS.includes(n)||ui.session?.status==='playing')return;
   ui.pending={action:'start',entry:n,terms:TERMS_VERSION,operationId:crypto.randomUUID()};
  }else if(type==='formal-move'){
   const n=Number(index),s=ui.session;if(s?.status!=='playing'||!Number.isInteger(n)||!s.choices[n])return;
   finishClock(ui.board);ui.board.selected=null;ui.board.riichiMode=false;ui.board.shown=null;
   ui.pending={action:'move',operationId:crypto.randomUUID(),matchId:s.matchId,sequence:s.seq,choice:n};
   if(s.choices[n].type==='discard')tileClack(0,s.choices[n].id);
  }else if(type==='formal-retry'){if(!ui.pending)return;}
  else if(type!=='formal-refresh')return;
  ui.busy=true;ui.message='';render();
  try{
   await loadTiles();if(current()!==ui)return;
   if(type==='formal-refresh'){
    const response=await wallet.mahjongEastState();if(current()!==ui)return;
    if(ui.session?.matchId!==response.session?.matchId)ui.board=newControls();
    await present(ui.board,response.session?.proof,[]);
    ui.hanchan=HANCHAN_ENTRIES.every(n=>response.entries?.includes(n));ui.loaded=true;ui.canStart=response.canStart!==false;ui.stats=response.stats??ui.stats;ui.session=response.session;ui.selected=null;
    ui.message=response.isolated?'隔離検証用の卓です。':'';
   }else{
    const pending=ui.pending,waited=performance.now(),base=ui.session?.request?.view,board=ui.board;
    if(pending.action==='move'&&wallet.mahjongEastWatch)void follow(ui,pending);
    let response;
    try{response=await sendOperation(ui,pending);}catch(e){board.live=null;board.frames=[];throw e;}
    const live=board.live;board.live=null;
    if(current()!==ui)return;
    if(pending.action==='start')ui.board=newControls();
    const frames=response.session?.frames??[],first=frames[0],got=live?.got??[];
    // Continue after what was already shown. If the server had to play this move again, its answer replaces everything.
    const queue=got.length&&JSON.stringify(frames.slice(0,got.length))===JSON.stringify(got)?ui.board.frames:[];
    const stage={frames:[...queue],delay:ui.board.delay},same=base&&first&&first.view.round===base.round&&first.view.honba===base.honba;
    arrive(stage,got.length&&(queue===ui.board.frames)?frames.slice(got.length):frames,live?.since??waited,same?first.number:null);
    await present(ui.board,response.session?.proof,stage.frames);
    ui.pending=null;ui.selected=null;ui.session=response.session;ui.stats=response.stats??ui.stats;
    if(pending.action==='start'||response.session.status==='finished'||response.session.status==='refunded')await refreshWallet();
   }
  }catch(e){
   if(current()!==ui)return;
   if(e.status===404&&type==='formal-refresh'){ui.loaded=false;ui.canStart=false;ui.session=null;ui.selected=null;ui.message='鬼神卓は準備中です。';}
   else{
    if(Number.isInteger(e.status)&&e.status<500)ui.pending=null;
    if(e.status===423){ui.canStart=false;ui.selected=null;}
    ui.message=ui.pending?'通信結果が未確認です。同じ操作で確認してください。':'状態を確認して再試行してください。';
   }
  }finally{ui.busy=false;ui.board.retrying=false;if(current()===ui)render();}
 }
 function display(){
  const ui=current();
  if(ui.session?.status==='playing'||(ui.session?.lastRound&&ui.board.seen!==ui.session.lastRound.number))return formalDisplay();
  return (ui.session?.status==='finished'?finalCard(ui.session):'')+pageBoard({icon:'mahjong',label:'鬼神卓',aside:'四人麻雀 ・ 東風／半荘',title:'1位なら参加費の2倍が増える'})+formalDisplay()+(ui.owner&&ui.loaded?habitView(ui.stats,escape,{busy:ui.busy||ui.sharing,note:ui.shareNote})+statsView(ui.stats,escape):'');
 }
 // Posting the style never touches the match, so it keeps its own state and message.
 async function shareHabit(){
  const ui=current();if(!ui.owner||!wallet||ui.busy||ui.sharing||ui.pending)return;
  ui.sharing=true;ui.shareNote='投稿しています。';render();
  try{await wallet.mahjongEastOperation({action:'share',operationId:crypto.randomUUID()});ui.shareNote='稼ぎchに貼りました。';}
  catch(e){ui.shareNote=e?.status===409&&e.message?e.message:'投稿できませんでした。少し待って押してください。';}
  ui.sharing=false;if(current()===ui)render();
 }
 async function action(type,index){
  if(type==='habit-share'){await shareHabit();return;}
  if(type==='record-copy'){await copyRecord();return;}
  // Settings of the player's own table: they work at any moment, also while the others play or a reply is on its way.
  if(type==='board-speed'||type==='board-auto'){
   const ui=current(),st=ui.board;
   if(ui.session?.status!=='playing'||st.closed)return;
   if(type==='board-speed'){st.delay=st.delay===1200?1800:st.delay===1800?700:1200;savePref('delay',st.delay);}
   else if(Object.hasOwn(st.auto,index))st.auto[index]=!st.auto[index];
   else return;
   render();return;
  }
  if(['board-tick','board-resume'].includes(type)){
   const ui=current(),st=ui.board;
   if((ui.busy||ui.pending)&&!st.live)return;
   if(type==='board-tick'){st.shown=st.frames.shift()??st.shown;if(st.live&&!st.frames.length)st.live.since=performance.now();}
   else if(st.clock)st.clock.start+=Math.max(0,Number(index)||0);
   render();return;
  }
  if(type==='board-next'){
   stopVoices();
   const ui=current(),r=ui.session?.lastRound;
   if(r&&ui.board.seen!==r.number)ui.board.seen=r.number;
   render();
   if(ui.session?.status==='finished'){sayLine(topTaunt(ui.board,ui.session.scores));globalThis.document?.querySelector('.mahjong-final')?.scrollIntoView({block:'center'});}
   return;
  }
  if(type.startsWith('board-')||type==='formal-tile'){
   const ui=current(),st=ui.board;
   if(ui.session?.status!=='playing')return;
   // Leaving the table (or the score view) only changes the display, so a pending reply must not block it.
   if(ui.busy&&['board-close','board-open','board-diff'].includes(type)){
    if(type==='board-diff')st.diff=!st.diff;
    else{st.closed=type==='board-close';if(st.closed)stopVoices();}
    render();return;
   }
   if(ui.busy||ui.pending)return;
   if(st.frames.length&&type!=='board-close'&&type!=='board-open')return;
   if(type==='board-open'){st.closed=false;render();return;}
   if(st.closed)return;
   const list=ui.session.choices;
   if(type==='board-close'){stopVoices();Object.assign(st,{auto:newControls().auto,selected:null,riichiMode:false,closed:true});render();return;}
   if(type==='board-diff'){st.diff=!st.diff;render();return;}
   if(type==='board-reach'&&list.some(a=>a.riichi)){st.riichiMode=!st.riichiMode;st.selected=null;render();return;}
   if(type!=='formal-tile')return;
   const a=list[Number(index)];
   if(a?.type!=='discard'||!!a.riichi!==st.riichiMode)return;
   if(st.selected!==a.id){st.selected=a.id;render();return;}
   type='formal-move';
  }
  if(type==='formal-move'){
   // Letting a win go is asked once: a slip of the finger there cannot be taken back.
   const ui=current(),st=ui.board,s=ui.session,list=s?.status==='playing'&&!ui.busy&&!ui.pending?s.choices:[],a=list[Number(index)];
   const ask=a&&!['ron','tsumo'].includes(a.type)&&list.some(x=>x.type==='ron'||x.type==='tsumo')&&st.letGo!==s.seq+1;
   if(ask){st.letGo=s.seq+1;render();return;}
   st.letGo=null;
  }
  if(type.startsWith('formal-'))return formalAction(type,index);
 }
 return {display,action};
}
