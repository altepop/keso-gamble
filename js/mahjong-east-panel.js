import {pageBoard} from './page-board.js?v=web-9c142d4d933be07a';
import {capture,receipt,newEastSecret,secureEastGame} from './mahjong-east/table-events.js?v=web-9c142d4d933be07a';
import {tileClack,present,finishClock,stopVoices} from './mahjong-east/table-controls.js?v=web-9c142d4d933be07a';
import {newControls,boardHtml,resultBoard} from './mahjong-east/board.js?v=web-9c142d4d933be07a';
import {ENTRY_OPTIONS,payoutFor,TERMS_VERSION} from './mahjong-east/terms.js?v=web-9c142d4d933be07a';
const RETRY_WAITS=[500,1500,3000];
// Practice and authenticated formal play remain separate. Never compute a live payout here.
export function createMahjongPanel({render,wallet,context=()=>({live:false}),refreshWallet=async()=>{}}){
 let lastRound;
 let game=null,it=null,step=null,busy=false,error=false,actions=[],tileLabel=null,kindLabel=null,agent=null,steps=0,entry=ENTRY_OPTIONS[0];
 const names=['あなた','松本等しい','元ダイヤVDK','ゆうやギー'];
 let formal=null,practice=newControls();
 const current=()=>{const c=context(),owner=c.live&&c.owner?c.owner:null;if(!formal||formal.owner!==owner)formal={board:newControls(),owner,loaded:false,canStart:false,session:null,busy:false,pending:null,selected:null,message:''};return formal;};
 const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const label=id=>tileLabel(id);
 function choices(q){
  const o=q.options,a=[];
  if(q.type==='turn'){
   for(const id of o.discard)a.push([label(id),{type:'discard',id}]);
   for(const id of o.riichi)a.push(['リーチ '+label(id),{type:'discard',id,riichi:true}]);
   if(o.tsumo)a.push(['ツモ',{type:'tsumo'}]);
   for(const type of ['ankan','kakan'])for(const kind of o[type])a.push([(type==='ankan'?'暗槓 ':'加槓 ')+kindLabel(kind),{type,kind}]);
  }else if(q.type==='call'){
   a.push(['パス',{type:'pass'}]);
   for(const [type,title] of [['ron','ロン'],['pon','ポン'],['minkan','明槓']])if(o[type])a.push([title,{type}]);
   for(const use of o.chi||[])a.push(['チー '+use.map(label).join('・'),{type:'chi',use}]);
  }else if(q.type==='draw'){a.push(['テンパイ',{type:'tenpai'}],['ノーテン',{type:'noten'}]);}
  return a;
 }
 function playback(st,result,title,live){
  const q=st.frames[0];
  if(!q||st.closed||(result&&st.seen!==result.number&&q.number>result.number))return '';
  return boardHtml(q,[],st,names,title,live,false);
 }
 // The player's own discard, drawn before the server answers. Display only: the next server view replaces it.
 function thrown(ui){
  const s=ui.session,q=s?.request,move=ui.pending?.action==='move'&&ui.pending.matchId===s?.matchId&&ui.pending.sequence===s.seq?s.choices?.[ui.pending.choice]:null;
  if(move?.type!=='discard')return null;
  const discards=q.view.discards.map(r=>r.slice());
  discards[0].push({id:move.id,tsumogiri:move.id===q.drawn,riichi:!!move.riichi,called:false});
  return {type:'watch',from:0,tile:move.id,options:{},view:{...q.view,discards,hand:q.view.hand.filter(id=>id!==move.id)}};
 }
 async function advance(){
  const frames=[];
  while(!step.done&&step.value.seat!==0){
   if(++steps>20000)throw Error('action limit');
   const act=agent(structuredClone(step.value));
   capture(frames,game,step.value,act);
   step=it.next(act);
   if(steps%8===0)await new Promise(resolve=>setTimeout(resolve,0));
  }
  await present(practice,await receipt(game,step.done),frames);
  actions=step.done?[]:choices(step.value);
 }
 function button(action,title,choice=''){return '<button type="button" class="action-btn" data-action="mahjong-'+action+'" data-mahjong-choice="'+choice+'" '+(busy?'disabled':'')+'>'+title+'</button>';}
 const format=n=>n.toLocaleString('ja-JP');
 const lobby=()=>'<div class="mahjong-lobby">'+ENTRY_OPTIONS.map(n=>button('start',format(n)+' KP 練習卓',n)).join('')+'</div><p class="helper">正式卓の純収支：1位＋200%、2位＋50%、3位−25%、4位−100%。練習中はKP移動なし。</p>';
 function practiceDisplay(){
  const top='<div class="asset-card"><h2 class="panel-title">麻雀・鬼神卓</h2><p class="helper">四人東風戦・CPU3人。練習対局ではKP増減なし。正式卓は別の入口から利用できます。</p>';
  if(error)return top+'<p role="alert">対局を中断しました。KPの変更はありません。</p>' +lobby()+'</div>';
  if(!game||!step)return pageBoard({icon:'mahjong',label:'鬼神卓',aside:'四人東風戦',title:'1位なら参加費の2倍が増える',note:'相手はCPU3人。練習卓ならKPは動かない。'})+top+lobby()+'</div>';
  const result=lastRound(game);
  const show=playback(practice,result,'練習卓',false);
  if(show)return show;
  if(result&&practice.seen!==result.number)return resultBoard(result,names,step.done,escape,practice);
  if(step.done){const p=payoutFor(entry,game.scores);return top+'<h3>終局・'+p.rank+'位</h3><p>練習精算例 '+(p.net===0?'±':p.net>0?'+':'')+format(p.net)+' KP（実際の増減なし）</p>'+game.scores.map((s,i)=>'<div class="asset-line"><span>'+names[i]+'</span><strong>'+format(s)+'</strong></div>').join('')+lobby()+'</div>';}
  const q=step.value,v=q.view;
  if(q.seat!==0)return top+'<p role="status">CPU思考中…</p></div>';
  if(practice.closed)return top+button('board-open','練習を再開')+button('start','練習をやり直す',entry)+'</div>';
  return top+boardHtml(q,actions.map(x=>x[1]),practice,names,'練習卓',false,busy)+'</div>';
 }

 async function loadTiles(){
  const {kindJa,kindOf,isRed}=await import('./mahjong-east/vendor/src/modeb/tiles.js?v=web-9c142d4d933be07a');
  tileLabel=id=>kindJa(kindOf(id),isRed(id));kindLabel=kind=>kindJa(kind);
 }
 function formalDisplay(){
  const ui=current(),s=ui.session;
  if(!ui.owner)return '<section class="asset-card"><h2 class="panel-title">正式卓・鬼神卓</h2><p class="helper">口座接続後に利用状況を確認できます。</p></section>';
  const btn=(name,title,n='',off=false)=>'<button type="button" class="action-btn" data-action="mahjong-'+name+'" data-mahjong-choice="'+escape(n)+'"'+(ui.busy||off?' disabled':'')+'>'+escape(title)+'</button>';
  let h='<section class="asset-card" aria-label="正式卓・鬼神卓"><h2 class="panel-title">正式卓・鬼神卓</h2><p class="helper">最大参加費5,000KP・Miai 3席。ルール確認後に開始します。AIの応答が遅いときは、その手番だけ内蔵CPUが代わりに打ちます。</p>';
  h+=btn('formal-refresh','利用状況・対局を確認','',Boolean(ui.pending));
  if(ui.loaded&&!ui.canStart)h+='<p class="helper">新規参加停止中。進行中の対局は再開できます。</p>';
  if(ui.loaded&&ui.canStart&&!ui.pending&&s?.status!=='playing'){
   h+='<div class="mahjong-lobby">'+ENTRY_OPTIONS.map(n=>btn('formal-select',format(n)+' KP 卓',n)).join('')+'</div>';
   if(ui.selected!==null){
    const n=ui.selected;
    h+='<p>参加費 '+format(n)+' KP ／ 遺物なしの最大損失 '+format(n)+' KP</p><p class="helper">純収支：1位 ＋'+format(n*2)+'、2位 ＋'+format(n/2)+'、3位 −'+format(n/4)+'、4位 −'+format(n)+' KP</p><p class="helper">🔮 遺物も効く：勝ちの純利益に最大＋'+format(n*6)+' KP。負けは減る額も増える（4位で最大−'+format(n*3)+' KP。足りない分は借KP）。</p>'+btn('formal-start','条件を確認して開始',n)+btn('formal-cancel','キャンセル');
   }
  }
  const show=playback(ui.board,s?.lastRound,s?.entry?'参加費 '+format(s.entry)+' KP':'',true);
  if(show&&!ui.pending&&!ui.busy)return show;
  if(s?.lastRound&&ui.board.seen!==s.lastRound.number&&!ui.pending&&!ui.busy)return resultBoard(s.lastRound,names,s.status==='finished',escape,ui.board);
  if(s?.status==='playing'&&tileLabel){
   if(ui.busy||(!ui.pending&&!ui.message.includes('再試行'))){
    h+=ui.board.closed?btn('board-open','正式卓を再開').replace(' disabled',''):boardHtml((ui.busy&&thrown(ui))||s.request,s.choices,ui.board,names,'参加費 '+format(s.entry)+' KP',true,ui.busy);
   }
  }else if(s?.status==='finished'){
   h+='<h3>終局・'+escape(s.settlement.rank)+'位</h3><p>確定純収支 '+(s.settlement.net===0?'±':s.settlement.net>0?'+':'')+format(s.settlement.net)+' KP</p>'+(s.relic?'<p><strong>🔮 遺物 '+(s.relic>0?'+':'−')+format(Math.abs(s.relic))+' KP</strong></p>':'')+s.scores.map((score,i)=>'<div class="asset-line"><span>'+names[i]+'</span><strong>'+format(score)+'</strong></div>').join('');
  }else if(s?.status==='rejected')h+='<p>開始できませんでした。参加費の確保条件を確認してください。</p>';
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
   finishClock(ui.board);ui.board.selected=null;ui.board.riichiMode=false;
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
    ui.loaded=true;ui.canStart=response.canStart!==false;ui.session=response.session;ui.selected=null;
    ui.message=response.isolated?'隔離検証用の正式卓です。':'';
   }else{
    const pending=ui.pending,waited=performance.now(),own=thrown(ui),response=await sendOperation(ui,pending);if(current()!==ui)return;
    if(pending.action==='start')ui.board=newControls();
    const frames=response.session?.frames,first=frames?.[0];
    // The wait for the reply already served as the first opponent's thinking pause.
    if(own&&first&&first.tile==null&&first.view.round===own.view.round&&first.view.honba===own.view.honba&&performance.now()-waited>=ui.board.delay*.65)frames.shift();
    await present(ui.board,response.session?.proof,frames);
    ui.pending=null;ui.selected=null;ui.session=response.session;
    if(pending.action==='start'||response.session.status==='finished'||response.session.status==='refunded')await refreshWallet();
   }
  }catch(e){
   if(current()!==ui)return;
   if(e.status===404&&type==='formal-refresh'){ui.loaded=false;ui.canStart=false;ui.session=null;ui.selected=null;ui.message='正式卓は準備中です。';}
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
  return practiceDisplay()+(game&&step&&!step.done&&!practice.closed?'':formalDisplay());
 }
 async function action(type,index){
  if(['board-tick','board-speed','board-resume'].includes(type)){
   const ui=current(),st=ui.session?.status==='playing'||(ui.session?.lastRound&&ui.board.seen!==ui.session.lastRound.number)?ui.board:practice;
   if(busy||ui.busy||ui.pending)return;
   if(type==='board-tick')st.frames.shift();
   else if(type==='board-resume'){if(st.clock)st.clock.start+=Math.max(0,Number(index)||0);}
   else st.delay=st.delay===1200?1800:st.delay===1800?700:1200;
   render();return;
  }
  if(type==='board-next'){
   stopVoices();
   const ui=current(),r=ui.session?.lastRound;
   if(r&&ui.board.seen!==r.number)ui.board.seen=r.number;
   else if(game)practice.seen=game.log.length;
   render();return;
  }
  if(type.startsWith('board-')||type==='formal-tile'){
   const ui=current(),live=ui.session?.status==='playing',st=live?ui.board:practice;
   // Leaving the table (or the score view) only changes the display, so a pending reply must not block it.
   if(live&&ui.busy&&['board-close','board-open','board-diff'].includes(type)){
    if(type==='board-diff')st.diff=!st.diff;
    else{st.closed=type==='board-close';if(st.closed)stopVoices();}
    render();return;
   }
   if(busy||ui.busy||ui.pending||(!live&&(!step||step.done)))return;
   if(st.frames.length&&type!=='board-close'&&type!=='board-open')return;
   if(type==='board-open'){st.closed=false;render();return;}
   if(st.closed)return;
   const list=live?ui.session.choices:actions.map(x=>x[1]);
   if(type==='board-close'){stopVoices();Object.assign(st,{auto:newControls().auto,selected:null,riichiMode:false,closed:true});render();return;}
   if(type==='board-auto'&&Object.hasOwn(st.auto,index)){st.auto[index]=!st.auto[index];render();return;}
   if(type==='board-diff'){st.diff=!st.diff;render();return;}
   if(type==='board-reach'&&list.some(a=>a.riichi)){st.riichiMode=!st.riichiMode;st.selected=null;render();return;}
   if(type!==(live?'formal-tile':'board-tile'))return;
   const a=list[Number(index)];
   if(a?.type!=='discard'||!!a.riichi!==st.riichiMode)return;
   if(st.selected!==a.id){st.selected=a.id;render();return;}
   type=live?'formal-move':'choose';
  }
  if(type.startsWith('formal-'))return formalAction(type,index);
  if(busy)return;
  if(type!=='start'&&type!=='choose')return;
  if(type==='choose'&&(!/^\d+$/.test(String(index))||!actions[Number(index)]||!step||step.done||step.value.seat!==0))return;
  busy=true;error=false;render();
  try{
   if(type==='start'){
    practice=newControls();
    if(!ENTRY_OPTIONS.includes(Number(index)))throw Error('invalid entry');entry=Number(index);
    const [{playEast,createBossAgent,lastRound:readRound},{kindJa,kindOf,isRed}]=await Promise.all([import('./mahjong-east/east.js?v=web-9c142d4d933be07a'),import('./mahjong-east/vendor/src/modeb/tiles.js?v=web-9c142d4d933be07a')]);
    tileLabel=id=>kindJa(kindOf(id),isRed(id));kindLabel=kind=>kindJa(kind);
    lastRound=readRound;game=await secureEastGame(newEastSecret(),true);it=playEast(game);step=it.next();steps=0;agent=createBossAgent();
   }else{finishClock(practice);practice.selected=null;practice.riichiMode=false;if(++steps>20000)throw Error('action limit');const move=actions[Number(index)][1];step=it.next(move);if(move.type==='discard')tileClack(0,move.id);}
   await advance();
  }catch{error=true;game=null;it=null;step=null;actions=[];}
  finally{busy=false;render();}
 }
 return {display,action};
}
