import {ENTRY_OPTIONS,payoutFor,TERMS_VERSION} from './mahjong-east/terms.js?v=web-e25dfa7662a6cd13';
// Practice and authenticated formal play remain separate. Never compute a live payout here.
export function createMahjongPanel({render,wallet,context=()=>({live:false}),refreshWallet=async()=>{}}){
 let game=null,it=null,step=null,busy=false,error=false,actions=[],tileLabel=null,kindLabel=null,agent=null,steps=0,entry=ENTRY_OPTIONS[0];
 const names=['あなた','白虎','玄武','朱雀'];
 let formal=null;
 const current=()=>{const c=context(),owner=c.live&&c.owner?c.owner:null;if(!formal||formal.owner!==owner)formal={owner,loaded:false,canStart:false,session:null,busy:false,pending:null,selected:null,message:''};return formal;};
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
 async function advance(){
  while(!step.done&&step.value.seat!==0){
   if(++steps>20000)throw Error('action limit');
   step=it.next(agent(structuredClone(step.value)));
   if(steps%8===0)await new Promise(resolve=>setTimeout(resolve,0));
  }
  actions=step.done?[]:choices(step.value);
 }
 function button(action,title,choice=''){return '<button type="button" class="action-btn" data-action="mahjong-'+action+'" data-mahjong-choice="'+choice+'" '+(busy?'disabled':'')+'>'+title+'</button>';}
 const format=n=>n.toLocaleString('ja-JP');
 const lobby=()=>'<div class="mahjong-lobby">'+ENTRY_OPTIONS.map(n=>button('start',format(n)+' KP 練習卓',n)).join('')+'</div><p class="helper">正式卓の純収支：1位＋参加費、2位＋25%、3位−25%、4位−参加費。練習中はKP移動なし。</p>';
 function practiceDisplay(){
  const top='<div class="asset-card"><h2 class="panel-title">🀄 麻雀・鬼神卓</h2><p class="helper">四人東風戦・CPU3人。練習対局ではKP増減なし。正式卓は別の入口から利用できます。</p>';
  if(error)return top+'<p role="alert">対局を中断しました。KPの変更はありません。</p>' +lobby()+'</div>';
  if(!game||!step)return top+lobby()+'</div>';
  if(step.done){const p=payoutFor(entry,game.scores);return top+'<h3>終局・'+p.rank+'位</h3><p>練習精算例 '+(p.net>=0?'+':'')+format(p.net)+' KP（実際の増減なし）</p>'+game.scores.map((s,i)=>'<div class="asset-line"><span>'+names[i]+'</span><strong>'+format(s)+'</strong></div>').join('')+lobby()+'</div>';}
  const q=step.value,v=q.view;
  if(busy||q.seat!==0)return top+'<p role="status">CPU思考中…</p></div>';
  const seats=v.scores.map((s,i)=>'<section class="mahjong-seat seat-'+i+'"><strong>'+names[i]+(i===v.dealer?'（親）':'')+(v.riichi[i]?' リーチ':'')+' '+format(s)+'</strong><div class="mahjong-river">'+v.discards[i].map(d=>'<span class="mahjong-tile">'+label(d.id)+'</span>').join('')+'</div><small>副露：'+v.melds[i].map(m=>m.tiles.map(label).join(' ')).join(' / ')+'</small></section>').join('');
  return top+'<div class="mahjong-table">'+seats+'<div class="mahjong-center"><strong>'+v.roundName+' '+v.honba+'本場</strong><small>残り '+v.wallLeft+'枚 / 供託 '+v.kyotaku+'</small><small>ドラ '+v.doraIndicators.map(label).join('・')+'</small></div></div><h3>手牌</h3><div class="mahjong-hand">'+v.hand.map(id=>'<span class="mahjong-tile">'+label(id)+'</span>').join('')+'</div>'+(q.type==='call'?'<p>他家の打牌：'+label(q.tile)+'</p>':'')+'<div class="action-row" style="flex-wrap:wrap">'+actions.map(([title],i)=>button('choose',title,i)).join('')+'</div>'+button('start','練習をやり直す',entry)+'</div>';
 }

 async function loadTiles(){
  const {kindJa,kindOf,isRed}=await import('./mahjong-east/vendor/src/modeb/tiles.js?v=web-e25dfa7662a6cd13');
  tileLabel=id=>kindJa(kindOf(id),isRed(id));kindLabel=kind=>kindJa(kind);
 }
 function formalTitle(a){
  if(a.type==='discard')return (a.riichi?'リーチ ':'')+label(a.id);
  if(a.type==='chi')return 'チー '+a.use.map(label).join('・');
  if(a.type==='ankan'||a.type==='kakan')return (a.type==='ankan'?'暗槓 ':'加槓 ')+kindLabel(a.kind);
  return ({tsumo:'ツモ',ron:'ロン',pon:'ポン',minkan:'明槓',pass:'パス',tenpai:'テンパイ',noten:'ノーテン'})[a.type]||'操作';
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
    h+='<p>参加費 '+format(n)+' KP ／ 最大損失 '+format(n)+' KP</p><p class="helper">純収支：1位 ＋'+format(n)+'、2位 ＋'+format(n/4)+'、3位 −'+format(n/4)+'、4位 −'+format(n)+' KP</p>'+btn('formal-start','条件を確認して開始',n)+btn('formal-cancel','キャンセル');
   }
  }
  if(s?.status==='playing'&&tileLabel){
   const q=s.request,v=q.view;
   const hand=v.hand.map(id=>{
    const i=s.choices.findIndex(a=>a.type==='discard'&&!a.riichi&&a.id===id);
    if(i<0)return '<span class="mahjong-tile">'+escape(label(id))+'</span>';
    const selected=ui.tile===i;
    return '<button type="button" class="mahjong-tile" data-action="mahjong-formal-tile" data-mahjong-choice="'+i+'" aria-pressed="'+selected+'" style="cursor:pointer;'+(selected?'transform:translateY(-6px);outline:2px solid currentColor;':'')+(id===q.drawn?'margin-left:6px;':'')+'" '+(ui.busy||ui.pending?'disabled':'')+'>'+escape(label(id))+'</button>';
   }).join('');
   if(q.type==='turn')h+='<p>同じ牌を2回タップで打牌。リーチは下の宣言ボタンから。</p>';
   h+='<p>対局中 ／ 参加費 '+format(s.entry)+' KP</p>';
   const seats=v.scores.map((score,i)=>'<section class="mahjong-seat seat-'+i+'"><strong>'+names[i]+(i===v.dealer?'（親）':'')+(v.riichi[i]?' リーチ':'')+' '+format(score)+'</strong><div class="mahjong-river">'+v.discards[i].map(d=>'<span class="mahjong-tile">'+escape(label(d.id))+'</span>').join('')+'</div><small>副露：'+escape(v.melds[i].map(m=>m.tiles.map(label).join(' ')).join(' / '))+'</small></section>').join('');
   h+='<div class="mahjong-table">'+seats+'<div class="mahjong-center"><strong>'+escape(v.roundName)+' '+escape(v.honba)+'本場</strong><small>残り '+escape(v.wallLeft)+'枚 / 供託 '+escape(v.kyotaku)+'</small><small>ドラ '+escape(v.doraIndicators.map(label).join('・'))+'</small></div></div><h3>手牌</h3><div class="mahjong-hand">'+hand+'</div>'+(q.type==='call'?'<p>他家の打牌：'+escape(label(q.tile))+'</p>':'')+'<div class="action-row" style="flex-wrap:wrap">'+s.choices.map((a,i)=>a.type==='discard'&&!a.riichi?'':btn('formal-move',formalTitle(a),i,Boolean(ui.pending))).join('')+'</div>';
  }else if(s?.status==='finished'){
   h+='<h3>終局・'+escape(s.settlement.rank)+'位</h3><p>確定純収支 '+(s.settlement.net>=0?'+':'')+format(s.settlement.net)+' KP</p>'+s.scores.map((score,i)=>'<div class="asset-line"><span>'+names[i]+'</span><strong>'+format(score)+'</strong></div>').join('');
  }else if(s?.status==='rejected')h+='<p>開始できませんでした。参加費の確保条件を確認してください。</p>';
  else if(s?.status==='refunded')h+='<p>返金済み：'+format(s.payout)+' KP</p>';
  if(ui.pending)h+=btn('formal-retry','同じ操作の結果を再確認');
  return h+'<p class="helper" role="status">'+escape(ui.busy?'確認中です。':ui.message)+'</p></section>';
 }
 async function formalAction(type,index){
  const ui=current();
  if(!ui.owner||!wallet||ui.busy)return;
  if(ui.pending&&type!=='formal-retry')return;
  if(type==='formal-tile'){
   const n=Number(index),a=ui.session?.choices?.[n];
   if(ui.session?.status!=='playing'||a?.type!=='discard'||a.riichi)return;
   if(ui.tile!==n){ui.tile=n;render();return;}
   type='formal-move';
  }
  ui.tile=null;
  if(type==='formal-select'){const n=Number(index);if(ui.loaded&&ui.canStart&&ui.session?.status!=='playing'&&ENTRY_OPTIONS.includes(n))ui.selected=n;render();return;}
  if(type==='formal-cancel'){ui.selected=null;render();return;}
  if(type==='formal-start'){
   const n=Number(index);if(!ui.loaded||!ui.canStart||ui.selected!==n||!ENTRY_OPTIONS.includes(n)||ui.session?.status==='playing')return;
   ui.pending={action:'start',entry:n,terms:TERMS_VERSION,operationId:crypto.randomUUID()};
  }else if(type==='formal-move'){
   const n=Number(index),s=ui.session;if(s?.status!=='playing'||!Number.isInteger(n)||!s.choices[n])return;
   ui.pending={action:'move',operationId:crypto.randomUUID(),matchId:s.matchId,sequence:s.seq,choice:n};
  }else if(type==='formal-retry'){if(!ui.pending)return;}
  else if(type!=='formal-refresh')return;
  ui.busy=true;ui.message='';render();
  try{
   await loadTiles();if(current()!==ui)return;
   if(type==='formal-refresh'){
    const response=await wallet.mahjongEastState();if(current()!==ui)return;
    ui.loaded=true;ui.canStart=response.canStart!==false;ui.session=response.session;ui.selected=null;
    ui.message=response.isolated?'隔離検証用の正式卓です。':'';
   }else{
    const pending=ui.pending,response=await wallet.mahjongEastOperation(pending);if(current()!==ui)return;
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
 function display(){return practiceDisplay()+formalDisplay();}
 async function action(type,index){
  if(type.startsWith('formal-'))return formalAction(type,index);
  if(busy)return;
  if(type!=='start'&&type!=='choose')return;
  if(type==='choose'&&(!/^\d+$/.test(String(index))||!actions[Number(index)]||!step||step.done||step.value.seat!==0))return;
  busy=true;error=false;render();
  try{
   if(type==='start'){
    if(!ENTRY_OPTIONS.includes(Number(index)))throw Error('invalid entry');entry=Number(index);
    const [{newEast,playEast,createBossAgent},{kindJa,kindOf,isRed}]=await Promise.all([import('./mahjong-east/east.js?v=web-e25dfa7662a6cd13'),import('./mahjong-east/vendor/src/modeb/tiles.js?v=web-e25dfa7662a6cd13')]);
    tileLabel=id=>kindJa(kindOf(id),isRed(id));kindLabel=kind=>kindJa(kind);
    game=newEast(crypto.getRandomValues(new Uint32Array(1))[0]);it=playEast(game);step=it.next();steps=0;agent=createBossAgent();
   }else{if(++steps>20000)throw Error('action limit');step=it.next(actions[Number(index)][1]);}
   await advance();
  }catch{error=true;game=null;it=null;step=null;actions=[];}
  finally{busy=false;render();}
 }
 return {display,action};
}
