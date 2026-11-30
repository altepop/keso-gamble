import {ENTRY_OPTIONS,payoutFor} from './mahjong-east/terms.js?v=web-952d6077da774e06';
// Practice only: no wallet, network settlement or account-specific outcomes.
export function createMahjongPanel({render}){
 let game=null,it=null,step=null,busy=false,error=false,actions=[],tileLabel=null,kindLabel=null,agent=null,steps=0,entry=1000000;
 const names=['あなた','白虎','玄武','朱雀'];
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
 function display(){
  const top='<div class="asset-card"><h2 class="panel-title">🀄 麻雀・鬼神卓</h2><p class="helper">四人東風戦・CPU3人。正式卓の最大参加費100万KP（予定）。現在は練習対局のみでKP増減なし。</p>';
  if(error)return top+'<p role="alert">対局を中断しました。KPの変更はありません。</p>' +lobby()+'</div>';
  if(!game||!step)return top+lobby()+'</div>';
  if(step.done){const p=payoutFor(entry,game.scores);return top+'<h3>終局・'+p.rank+'位</h3><p>練習精算例 '+(p.net>=0?'+':'')+format(p.net)+' KP（実際の増減なし）</p>'+game.scores.map((s,i)=>'<div class="asset-line"><span>'+names[i]+'</span><strong>'+format(s)+'</strong></div>').join('')+lobby()+'</div>';}
  const q=step.value,v=q.view;
  if(busy||q.seat!==0)return top+'<p role="status">CPU思考中…</p></div>';
  const seats=v.scores.map((s,i)=>'<section class="mahjong-seat seat-'+i+'"><strong>'+names[i]+(i===v.dealer?'（親）':'')+(v.riichi[i]?' リーチ':'')+' '+format(s)+'</strong><div class="mahjong-river">'+v.discards[i].map(d=>'<span class="mahjong-tile">'+label(d.id)+'</span>').join('')+'</div><small>副露：'+v.melds[i].map(m=>m.tiles.map(label).join(' ')).join(' / ')+'</small></section>').join('');
  return top+'<div class="mahjong-table">'+seats+'<div class="mahjong-center"><strong>'+v.roundName+' '+v.honba+'本場</strong><small>残り '+v.wallLeft+'枚 / 供託 '+v.kyotaku+'</small><small>ドラ '+v.doraIndicators.map(label).join('・')+'</small></div></div><h3>手牌</h3><div class="mahjong-hand">'+v.hand.map(id=>'<span class="mahjong-tile">'+label(id)+'</span>').join('')+'</div>'+(q.type==='call'?'<p>他家の打牌：'+label(q.tile)+'</p>':'')+'<div class="action-row" style="flex-wrap:wrap">'+actions.map(([title],i)=>button('choose',title,i)).join('')+'</div>'+button('start','練習をやり直す',entry)+'</div>';
 }
 async function action(type,index){
  if(busy)return;
  if(type!=='start'&&type!=='choose')return;
  if(type==='choose'&&(!/^\d+$/.test(String(index))||!actions[Number(index)]||!step||step.done||step.value.seat!==0))return;
  busy=true;error=false;render();
  try{
   if(type==='start'){
    if(!ENTRY_OPTIONS.includes(Number(index)))throw Error('invalid entry');entry=Number(index);
    const [{newEast,playEast,createBossAgent},{kindJa,kindOf,isRed}]=await Promise.all([import('./mahjong-east/east.js?v=web-952d6077da774e06'),import('./mahjong-east/vendor/src/modeb/tiles.js?v=web-952d6077da774e06')]);
    tileLabel=id=>kindJa(kindOf(id),isRed(id));kindLabel=kind=>kindJa(kind);
    game=newEast(crypto.getRandomValues(new Uint32Array(1))[0]);it=playEast(game);step=it.next();steps=0;agent=createBossAgent();
   }else{if(++steps>20000)throw Error('action limit');step=it.next(actions[Number(index)][1]);}
   await advance();
  }catch{error=true;game=null;it=null;step=null;actions=[];}
  finally{busy=false;render();}
 }
 return {display,action};
}
