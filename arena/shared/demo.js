// 技のお手本。訓練場と同じ試合を、決まった台本どおりに動かしてくり返す。動画ファイルは使わない。
import {hypot} from './math.js';
import {ticks,TICK,CHARS,CHAR_IDS} from './config.js';
import {Drill} from './drill.js';
import {createMatch,NO_INPUT} from './sim.js';
// 台本の書き方。時間は秒、座標はマス。
//  me:[x,y] 自分の位置 / set: 始まりの状態 / foe・ally:[[キャラ,x,y,動き]] / time: 1回の長さ / say:[[秒,説明]]
//  act:[[秒,'fire'|'sup',x,y]] 引いて離す（x,yを省くと軽く押す） / [秒,'gad'] / [秒,'go',x,y,長さ] 歩く
//  動き：{come:秒} はその秒まで近づいてくる、数字の配列はその秒に一番近い相手を撃つ
const ME=[10.5,6.5],X=10.5,foe=(y,c='ishihara',how,x=X)=>[c,x,y,how];
export const DEMOS={
 vdk:{
  attack:{foe:[foe(11)],act:[[1,'fire',0,5],[2.2,'fire',0,5]],time:3.6,say:[[0,'敵の方へ引いて、離すと3連射'],[1.6,'3発とも当てると強い']]},
  super:{foe:[foe(12.5)],act:[[1,'sup',0,2.4],[2,'fire',0,4],[3.1,'fire',0,4]],time:4.6,say:[[0,'前へ引いて離すと、踏み込んでダイヤに戻る'],[1.5,'4秒だけ、3連射が6連射になる']]},
  gadget:{set:{hp:.4},foe:[foe(13)],act:[[1.2,'gad']],time:3,say:[[0,'HPが減ったら押す'],[1.3,'弾を全部手放して、HPを30%回復']]},
  trait:{foe:[foe(11)],ally:[['fujimura',13,6.5,[1.5]]],act:[[1,'fire',0,4.5],[2.3,'fire',0,4.5]],time:4,say:[[0,'当てると、敵に印が付く'],[1.5,'味方も当てると、印が早くたまる'],[2.4,'3つでたまって、はじける']]}},
 ishihara:{
  attack:{me:[X,7.5],foe:[foe(9.5)],act:[[.9,'fire',0,2],[1.9,'fire',0,2],[2.9,'fire',0,2]],time:4,say:[[0,'近づいて、敵の方へ引いて離す'],[1.5,'当てるたびに段階が上がる']]},
  alt:{set:{alt:1,level:3},foe:[foe(12.5)],act:[[1,'fire',0,6],[2.1,'fire',0,6]],time:3.5,say:[[0,'銃は遠くまで届く'],[1.3,'段階を1つ使って、強い弾になる']]},
  super:{set:{level:5},foe:[foe(11)],act:[[1.1,'sup',0,6]],time:3.8,say:[[0,'敵の方へ引いて離すと、馬が走る'],[1.6,'段階が多いほど強い。敵を押し出す']]},
  gadget:{set:{level:2},foe:[foe(12)],act:[[1,'gad'],[2.2,'fire',0,5.5]],time:3.6,say:[[0,'押すと、近接と銃が入れ替わる'],[1.2,'銃になったので、遠くの敵に届く']]},
  trait:{me:[X,7.5],foe:[foe(9.5)],act:[[.8,'fire',0,2],[1.7,'fire',0,2],[2.5,'gad'],[3.6,'fire',0,2]],time:4.8,say:[[0,'殴って、段階をためる'],[2,'ためたら、銃に替える'],[2.9,'段階を使って、強い1発']]}},
 chiba:{
  attack:{me:[X,6],foe:[foe(11.2)],act:[[.9,'fire',0,5],[1.7,'go',0,1,1.4],[3.5,'fire',0,2]],time:5,say:[[0,'遠いと、牌が散らばる'],[1.7,'近づいてから撃つと'],[3.5,'まとめて当たる']]},
  super:{foe:[foe(11.2)],act:[[1.1,'sup',0,5.9]],time:3.3,say:[[0,'三角の「辺」を敵に合わせる'],[1.3,'辺だけが痛い。真ん中は安全']]},
  gadget:{me:[X,7],foe:[foe(11,'vdk',[1.35])],act:[[1.3,'gad']],time:3.6,say:[[0,'撃たれそうになったら押す'],[1.4,'消えている間は、弾が当たらない']]},
  trait:{set:{hp:.5},foe:[foe(9.5)],act:[[1,'fire',0,3],[2.2,'fire',0,3],[3.4,'fire',0,3]],time:5,say:[[0,'1回目は白。30%痛い'],[1.5,'2回目は發。自分が回復する'],[2.7,'3回目は中。敵が遅くなる']]}},
 matsumoto:{
  attack:{foe:[foe(10.5)],ally:[['vdk',13,8.5,null,.4]],act:[[1,'fire',0,4],[2.3,'fire',0,4]],time:3.9,say:[[0,'声を敵に当てる'],[1.3,'跳ね返って、味方を回復する']]},
  super:{foe:[foe(13)],ally:[['vdk',12.8,7.5,null,.15],['sasaki',8.2,7.5,null,.3]],act:[[1.2,'sup']],time:3.2,say:[[0,'味方が弱っている時に、軽く押す'],[1.3,'HPを分け合って、全員を回復']]},
  gadget:{foe:[foe(11,'sasaki',{come:1.7})],act:[[1.7,'gad']],time:3.2,say:[[0,'敵が近づいてきたら'],[1.6,'押すと、遠くへ突き放す']]},
  trait:{me:[X,6.5],foe:[foe(12,'vdk',[1,2.2])],act:[[2.6,'go',0,-1,.8]],time:4,say:[[0,'4マス以上離れていると'],[1.2,'受けるダメージが25%減る']]}},
 fujimura:{
  attack:{foe:[foe(11)],act:[[1,'fire',0,6],[2.1,'fire',0,6]],time:3.8,say:[[0,'敵を突き抜けて、遠くまで飛ぶ'],[1.7,'飛んだ先に、皿が残る']]},
  super:{foe:[foe(12.5,'vdk',{come:3})],act:[[1,'sup',0,3.4]],time:3.8,say:[[0,'敵のいる所へ引いて離す'],[1.2,'「囗」の形に囲んで、閉じ込める']]},
  gadget:{foe:[foe(11)],act:[[.9,'fire',0,6],[2.4,'gad']],time:3.9,say:[[0,'まず、敵の向こうに皿を残す'],[1.7,'押すと皿が帰ってきて、もう1回当たる']]},
  trait:{foe:[foe(10.5)],act:[[.8,'fire',0,6],[1.6,'fire',0,6],[2.4,'fire',0,6],[3.5,'gad']],time:5.4,say:[[0,'皿を3枚残す'],[2.8,'まとめて呼び戻す'],[3.7,'3枚当たると、敵は1秒動けない']]}},
 kobe:{
  attack:{me:[X,4],foe:[foe(11.5)],act:[[1.2,'fire',0,7.5]],time:2.8,say:[[0,'止まって構えて、遠くの敵をねらう'],[1.3,'一番重い1発が、まっすぐ飛ぶ']]},
  curve:{name:'カーブショット',me:[14.7,13],foe:[foe(19,'ishihara',null,13.5)],act:[[.7,'go',-1,0,.9],[1.2,'fire',0,6]],time:3,say:[[0,'前に壁がある時は'],[.6,'横に歩きながら撃つ'],[1.3,'弾が曲がって、壁の横を回る']]},
  super:{me:[X,4],foe:[foe(9.5),foe(13,'vdk')],act:[[1.1,'sup',0,10]],time:3.4,say:[[0,'敵が並んだ所へ引いて離す'],[1.3,'かまえてから、全部を貫く特大の1発']]},
  gadget:{set:{hp:.35},foe:[foe(13)],act:[[1,'gad']],time:3.8,say:[[0,'安全な所で押す'],[1.2,'2秒かけて食べて、HPを40%回復']]},
  trait:{me:[11.8,9],foe:[foe(6,'ishihara',null,20)],act:[[.5,'go',.95,-.3,1.5],[3.3,'fire',4.75,-1.9]],time:4.7,say:[[0,'草むらに敵が隠れている'],[1.4,'6マスまで近づくと、居場所がわかる'],[2.7,'そのまま撃ち抜く']]}},
 mechael:{
  attack:{foe:[foe(11,'ishihara',null,10),foe(11,'vdk',null,11.2)],act:[[1,'fire',0,4.4],[2.2,'fire',0,4.4]],time:3.7,say:[[0,'敵の方へ引いて離す'],[1.3,'破裂して、まわりの敵も巻き込む']]},
  super:{foe:[foe(11.5,'ishihara',null,9.5),foe(11.5,'vdk',null,11.5),foe(12.7,'chiba')],act:[[1.1,'sup',0,5.3]],time:3.8,say:[[0,'敵が集まった所へ引いて離す'],[1.3,'札束を5つ投げ込む。壁も越える']]},
  gadget:{me:[X,8.5],foe:[foe(10)],act:[[.7,'gad'],[1,'go',0,-1,1.1],[3,'fire',0,3]],time:4.4,say:[[0,'足元に札束の山を置く'],[1,'はなれて'],[2.3,'山に札束を当てると、大爆発']]},
  trait:{foe:[foe(13,'ishihara',{come:9})],time:3.6,act:[[2.5,'fire',0,2.5]],say:[[0,'敵が近づいてくると'],[1.2,'3マス以内では、勝手に足が遅くなる']]}},
 nagoya:{
  attack:{me:[7.5,3.5],foe:[foe(8.5,'ishihara',null,7.5)],act:[[1.1,'fire',0,5]],time:4.2,say:[[0,'敵の足元へ引いて離す'],[1.3,'壁を越えて飛び、お湯がたまる'],[2.3,'中にいる敵は、ずっと痛い']]},
  super:{foe:[foe(11.5),foe(11,'vdk',null,12)],act:[[1.1,'sup',0,5]],time:4.2,say:[[0,'敵の方へ引いて離すと、突っ込んで煽る'],[1.7,'まわりの敵が遅くなる'],[2.7,'1.5秒で、元の場所へ帰る']]},
  gadget:{set:{hp:.5},me:[X,5],foe:[foe(12)],act:[[1,'gad']],time:3.8,say:[[0,'敵から離れて押す'],[1.2,'2秒かくれて、HPが20%回復']]},
  trait:{foe:[foe(11)],act:[[1,'fire',0,4.5],[2.3,'fire',0,4.5]],time:4.6,say:[[0,'まず、お湯につける'],[1.8,'お湯の中にいる敵へ、もう1杯'],[3.1,'のぼせて、1秒なにもできない']]}},
 sasaki:{
  attack:{me:[X,7.8],foe:[foe(9.5)],act:[[1,'fire',0,2],[2.2,'fire',0,2]],time:3.6,say:[[0,'近づいて、敵の方へ引いて離す'],[1.2,'4回続けて殴る。向きは少しぶれる']]},
  super:{foe:[foe(9.8)],act:[[1.1,'sup',0,5]],time:3.2,say:[[0,'進みたい方へ引いて離す'],[1.3,'戦車で突っ込み、敵を突き飛ばす']]},
  gadget:{set:{grit:1500},foe:[foe(8.4),foe(6.5,'vdk',null,12.5)],act:[[1,'gad']],time:3.3,say:[[0,'敵に囲まれたら押す'],[1.1,'1.2秒こもって、ダメージを減らす'],[2.2,'出てくる時に、まわりの敵へ返す']]},
  trait:{me:[X,7.5],foe:[foe(9.6,'vdk',[.5,1.3])],act:[[2.3,'gad']],time:4.4,say:[[0,'撃たれると、腹にたまる'],[1.9,'たまったら、ガジェットを押す'],[3.3,'ためた分を、まとめて返す']]}},
};
export const demoName=(char,key)=>{const c=CHARS[char],d=DEMOS[char][key];return d.name??(key==='alt'?c.alt.attack:c[key]).name;};
/** 台本の t 秒目の指。go=移動スティックの向き、pad=触っているボタン、x,y=ねらい（マス）、pull=引いた割合。 */
export function handAt(demo,t){
 const h={go:null,pad:null,x:0,y:0,pull:0,tap:false};
 for(const [at,k,x=0,y=0,n] of demo.act){
  if(k==='go'){if(t>=at&&t<at+n)h.go=[x,y];continue;}
  const aimed=k!=='gad'&&!!(x||y),from=at-(aimed?.7:.3);
  if(t>=from&&t<at+.12)Object.assign(h,{pad:k,x,y,tap:!aimed,pull:aimed?Math.min(1,Math.max(0,(t-from-.12)/.35)):0});
 }
 return h;
}
const HOW=10;
/** お手本の速さ（試合の何倍か）と、説明を読むために止まる秒数。長い説明ほど長く止まる。 */
export const PACE=.5,readTime=text=>.8+text.length*.07,LAST=1.2;
/** 止まる所の一覧 [秒, 止まる長さ]。最初は画面が明るくなってから、最後は結果を見せてから。 */
export const stops=demo=>[...demo.say.map(([at,text])=>[Math.max(at,.25),readTime(text)]),[demo.time-.3,LAST]];
export class Demo extends Drill{
 constructor(id,o={}){super(id,o);this.seed=7;}
 join(send,o){this.first=o.key;return super.join(send,o);}
 pick(char,key=this.first){
  if(!Object.hasOwn(DEMOS,char??''))char=CHAR_IDS[0];if(!Object.hasOwn(DEMOS[char],key??''))key='attack';
  const m=this.me;m.char=char;this.key=key;this.demo=DEMOS[char][key];this.seq=0;this.serial=0;this.wait=0;this.part=0;this.held=-1;
  this.cast=[...(this.demo.ally??[]).map((a,i)=>({id:20+i,name:'味方',team:0,a})),...this.demo.foe.map((a,i)=>({id:HOW+i,name:'敵',team:1,a}))];
  this.begin([{id:m.id,name:m.name,team:0,char,cpu:false},...this.cast.map(({id,name,team,a})=>({id,name,team,char:a[0],cpu:true}))],3,0);
 }
 sendStart(m){this.stage(this.match);this.meta.demo={char:this.me.char,key:this.key};super.sendStart(m);}
 /** 台本の始まりの形に並べる。tick は巻き戻さず、前の回の続きから数える。 */
 stage(s){
  const at=s.tick,{me=ME,set={}}=this.demo,p=s.players.find(q=>q.id===this.me.id),c=CHARS[p.char];s.hold=at;s.stopped=at;
  for(const q of s.players){q.invulnUntil=0;const x=this.cast.find(k=>k.id===q.id)?.a;if(x){Object.assign(q,{x:x[1],y:x[2],face:q.team?-Math.PI/2:Math.PI/2});if(x[4])q.hp=Math.round(CHARS[q.char].hp*x[4]);}}
  Object.assign(p,{x:me[0],y:me[1],face:Math.PI/2,charge:this.demo.act.some(a=>a[1]==='sup')?c.charge:0});
  if(set.hp)p.hp=Math.round(c.hp*set.hp);if(set.alt)p.alt=1;if(set.level)Object.assign(p,{level:set.level,levelUntil:at+ticks(9)});if(set.grit)Object.assign(p,{grit:set.grit,gritUntil:at+ticks(9)});
 }
 get now(){return this.match.tick-this.match.stopped;}
 due(at){return this.now===ticks(at);}
 receive(m,msg){if(msg?.t==='pick')this.pick(msg.char,msg.key);}
 /** 毎秒30回呼ばれる。説明の変わり目では止まり、それ以外はゆっくり進める。 */
 tick(){
  if(this.wait>0){this.wait--;return;}
  const stop=stops(this.demo).find(([at])=>this.due(at));if(stop&&this.held!==this.match.tick){this.held=this.match.tick;this.wait=ticks(stop[1]);return;}
  this.part+=PACE;if(this.part>=1){this.part--;this.step();}
 }
 step(){
  const i={...NO_INPUT},t=this.now/TICK;
  for(const [at,k,x=0,y=0,n] of this.demo.act){
   if(k==='go'){if(t>=at&&t<at+n){i.mx=x;i.my=y;}}
   else if(this.due(at)){if(k==='gad')i.gad=1;else Object.assign(i,{[k]:x||y?1:2,ax:x,ay:y});}
  }
  this.me.queue=[{s:++this.seq,input:i}];super.tick();
 }
 cpuInput(p){
  const s=this.match,how=this.cast.find(c=>c.id===p.id).a[3],i={...NO_INPUT},q=this.self();
  if(how?.come>this.now/TICK){const dx=q.x-p.x,dy=q.y-p.y,d=hypot(dx,dy);if(d>1.3){i.mx=dx/d;i.my=dy/d;}}
  else if(Array.isArray(how)&&how.some(t=>this.due(t))){const e=s.players.filter(e=>e.team!==p.team&&e.alive).sort((a,b)=>hypot(a.x-p.x,a.y-p.y)-hypot(b.x-p.x,b.y-p.y))[0];if(e)Object.assign(i,{fire:1,ax:e.x-p.x,ay:e.y-p.y});}
  return i;
 }
 after(){
  const old=this.match;if(this.now<ticks(this.demo.time))return;
  // 画面を作り直さずにくり返すため、時刻と通し番号は前の回から続ける。
  const s=createMatch({seats:old.players.map(({id,name,team,char,cpu})=>({id,name,team,char,cpu})),size:3,mode:'vault',map:'drill',seed:old.seed,id:old.id});
  s.tick=old.tick;s.nextId=old.nextId;this.match=s;this.stage(s);
 }
}
