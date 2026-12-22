import {tileClack,present,finishClock,stopVoices} from './mahjong-east/table-controls.js?v=web-64aad5db24d3d1df';
import {newControls,boardHtml,resultBoard} from './mahjong-east/board.js?v=web-64aad5db24d3d1df';
import {ENTRY_OPTIONS,TERMS_VERSION} from './mahjong-east/terms.js?v=web-64aad5db24d3d1df';
export function createMahjongPanel({render,wallet,context=()=>({live:false}),refreshWallet=async()=>{}}){
 const names=['あなた','松本等しい','元ダイヤVDK','ゆうやギー'];
 let formal=null;
 const current=()=>{const c=context(),owner=c.live&&c.owner?c.owner:null;if(!formal||formal.owner!==owner)formal={board:newControls(),owner,loaded:false,canStart:false,session:null,busy:false,pending:null,selected:null,message:''};return formal;};
 const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function playback(st,result,title,live){
  const q=st.frames[0];
  if(!q||st.closed||(result&&st.seen!==result.number&&q.number>result.number))return '';
  return boardHtml(q,[],st,names,title,live,false);
 }
 const format=n=>n.toLocaleString('ja-JP');
 function pendingDiscard(session,move){
  const q=session.request,v=q.view;
  const discard={id:move.id,riichi:!!move.riichi,tsumogiri:move.id===q.drawn,called:false};
  return {type:'watch',from:0,tile:move.id,options:{},view:{...v,
   hand:v.hand.filter(id=>id!==move.id),
   discards:v.discards.map((row,i)=>i?row:[...row,discard])}};
 }
 function formalDisplay(){
  const ui=current(),s=ui.session;
  if(!ui.owner)return '<section class="asset-card"><h2 class="panel-title">正式卓・鬼神卓</h2><p class="helper">口座接続後に利用状況を確認できます。</p></section>';
  const btn=(name,title,n='',off=false)=>'<button type="button" class="action-btn" data-action="mahjong-'+name+'" data-mahjong-choice="'+escape(n)+'"'+(ui.busy||off?' disabled':'')+'>'+escape(title)+'</button>';
  let h='<section class="asset-card" aria-label="正式卓・鬼神卓"><h2 class="panel-title">正式卓・鬼神卓</h2><p class="helper">最大参加費5,000KP・Miai 3席。ルール確認後に開始します。</p>';
  h+=btn('formal-refresh','利用状況・対局を確認','',Boolean(ui.pending));
  if(ui.loaded&&!ui.canStart)h+='<p class="helper">新規参加停止中。進行中の対局は再開できます。</p>';
  if(ui.loaded&&ui.canStart&&!ui.pending&&s?.status!=='playing'){
   h+='<div class="mahjong-lobby">'+ENTRY_OPTIONS.map(n=>btn('formal-select',format(n)+' KP 卓',n)).join('')+'</div>';
   if(ui.selected!==null){
    const n=ui.selected;
    h+='<p>参加費 '+format(n)+' KP ／ 最大損失 '+format(n)+' KP</p><p class="helper">純収支：1位 ＋'+format(n*2)+'、2位 ＋'+format(n/2)+'、3位 −'+format(n/4)+'、4位 −'+format(n)+' KP</p>'+btn('formal-start','条件を確認して開始',n)+btn('formal-cancel','キャンセル');
   }
  }
  const show=playback(ui.board,s?.lastRound,'Miai',true);
  if(show&&!ui.pending&&!ui.busy)return show;
  if(s?.lastRound&&ui.board.seen!==s.lastRound.number&&!ui.pending&&!ui.busy)return resultBoard(s.lastRound,names,s.status==='finished',escape,ui.board);
  if(s?.status==='playing'){
   const move=ui.pending?.action==='move'?s.choices[ui.pending.choice]:null;
   if(ui.busy&&move?.type==='discard'&&!ui.board.closed){
    return boardHtml(pendingDiscard(s,move),[],ui.board,names,'Miai',true,true);
   }
   if(ui.busy||(!ui.pending&&!ui.message.includes('再試行'))){
    h+=ui.board.closed?btn('board-open','正式卓を再開'):boardHtml(s.request,s.choices,ui.board,names,'Miai ／ '+format(s.entry)+' KP',true,ui.busy);
   }
  }else if(s?.status==='finished'){
   h+='<h3>終局・'+escape(s.settlement.rank)+'位</h3><p>確定純収支 '+(s.settlement.net===0?'±':s.settlement.net>0?'+':'')+format(s.settlement.net)+' KP</p>'+s.scores.map((score,i)=>'<div class="asset-line"><span>'+names[i]+'</span><strong>'+format(score)+'</strong></div>').join('');
  }else if(s?.status==='rejected')h+='<p>開始できませんでした。参加費の確保条件を確認してください。</p>';
  else if(s?.status==='refunded')h+='<p>返金済み：'+format(s.payout)+' KP</p>';
  if(ui.pending)h+=btn('formal-retry','同じ操作の結果を再確認');
  return h+'<p class="helper" role="status">'+escape(ui.busy?'確認中です。':ui.message)+'</p></section>';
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
   const play=s.choices[n];
   if(play.type==='discard')tileClack(0,play.id);
   ui.pending={action:'move',operationId:crypto.randomUUID(),matchId:s.matchId,sequence:s.seq,choice:n};
  }else if(type==='formal-retry'){if(!ui.pending)return;}
  else if(type!=='formal-refresh')return;
  ui.busy=true;ui.message='';render();
  try{

   if(type==='formal-refresh'){
    const response=await wallet.mahjongEastState();if(current()!==ui)return;
    if(ui.session?.matchId!==response.session?.matchId)ui.board=newControls();
    await present(ui.board,response.session?.proof,[]);
    ui.loaded=true;ui.canStart=response.canStart!==false;ui.session=response.session;ui.selected=null;
    ui.message=response.isolated?'隔離検証用の正式卓です。':'';
   }else{
    const sent=performance.now(),pending=ui.pending,response=await wallet.mahjongEastOperation(pending);if(current()!==ui)return;
    if(pending.action==='start')ui.board=newControls();
    const frames=response.session?.frames;
    const waited=performance.now()-sent;
    const skipIntro=pending.action==='move'&&frames?.length>1&&frames[0].type==='watch'&&frames[0].tile==null&&waited>=ui.board.delay*.65;
    await present(ui.board,response.session?.proof,skipIntro?frames.slice(1):frames);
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
  }finally{ui.busy=false;if(current()===ui)render();}
 }
 const display=formalDisplay;
 async function action(type,index){
  if(['board-tick','board-speed','board-resume'].includes(type)){
   const ui=current(),st=ui.board;
   if(ui.busy||ui.pending)return;
   if(type==='board-tick')st.frames.shift();
   else if(type==='board-resume'){if(st.clock)st.clock.start+=Math.max(0,Number(index)||0);}
   else st.delay=st.delay===1200?1800:st.delay===1800?700:1200;
   render();return;
  }
  if(type==='board-next'){
   stopVoices();
   const ui=current(),r=ui.session?.lastRound;
   if(r&&ui.board.seen!==r.number)ui.board.seen=r.number;

   render();return;
  }
  if(type.startsWith('board-')||type==='formal-tile'){
   const ui=current(),live=ui.session?.status==='playing',st=ui.board;
   if(ui.busy||ui.pending||!live)return;
   if(st.frames.length&&type!=='board-close'&&type!=='board-open')return;
   if(type==='board-open'){st.closed=false;render();return;}
   if(st.closed)return;
   const list=ui.session.choices;
   if(type==='board-close'){stopVoices();Object.assign(st,{auto:newControls().auto,selected:null,riichiMode:false,closed:true});render();return;}
   if(type==='board-auto'&&Object.hasOwn(st.auto,index)){st.auto[index]=!st.auto[index];render();return;}
   if(type==='board-diff'){st.diff=!st.diff;render();return;}
   if(type==='board-reach'&&list.some(a=>a.riichi)){st.riichiMode=!st.riichiMode;st.selected=null;render();return;}
   if(type!=='formal-tile')return;
   const a=list[Number(index)];
   if(a?.type!=='discard'||!!a.riichi!==st.riichiMode)return;
   if(st.selected!==a.id){st.selected=a.id;render();return;}
   type='formal-move';
  }
  if(type.startsWith('formal-'))return formalAction(type,index);
 }
 return {display,action};
}
