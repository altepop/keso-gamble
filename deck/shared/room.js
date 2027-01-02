// 部屋。ひとり（端末の中）とみんな（サーバー）で同じものを使う。時計と通信は外から渡す。
// 判定はすべてここで行い、画面へは、その人から見える物だけを送る。
import {Game,MAX_PLAYERS,newSeed} from './engine.js';
import {randomKingdom,validKingdom,validPacks} from './cards.js';
import {LEVELS,decide} from './cpu.js';
import {strongest} from './pay.js';
import {pickResident,resident} from './residents.js';
export const LIMITS=Object.freeze({away:45000,call:180000,name:10,rounds:99,watch:16});
const cleanName=s=>String(s??'').replace(/[\p{C}<>&"'`]/gu,'').trim().slice(0,LIMITS.name)||'名なし';
const token=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(n=>n.toString(16).padStart(2,'0')).join('');
const TOKEN=/^[a-f0-9]{32}$/,SESSION=/^[a-f0-9]{48}$/;

export class Room{
 /** pace: CPUの間の長さ（1＝標準）。keep: 保存する時に呼ばれる。pay: KPの対象になる試合が終わった時に1回だけ呼ばれる。tell: 観戦の一覧に出す中身が変わった時に呼ばれる。 */
 constructor(code,{now=Date.now,later=(ms,f)=>setTimeout(f,ms),cancel=clearTimeout,keep=()=>{},pace=1,pay=null,call=null,tell=null}={}){
  Object.assign(this,{code,now,later,cancel,keep,pace,pay,call,calledAt:-Infinity,tell,told:'null',watchers:[],shut:false,hurry:false,match:null,members:[],host:null,serial:0,packs:['first','keso'],kingdom:randomKingdom(),short:false,game:null,timer:null,note:null});
 }
 static load(d,o){
  const r=new Room(d.code,o);Object.assign(r,{serial:d.serial,host:d.host,kingdom:d.kingdom,packs:d.packs??null,short:!!d.short,shut:!!d.shut,told:null,hurry:!!d.hurry,match:d.match??null,owed:d.owed??null});
  r.members=d.members.map(m=>({...m,send:null,goneAt:m.cpu?null:r.now()}));
  if(d.game)try{r.game=Game.load(d.game);}catch{r.match=null;r.note='ゲームが更新されたので、前の試合は続けられませんでした。';}
  return r;
 }
 dump(){return {code:this.code,serial:this.serial,host:this.host,kingdom:this.kingdom,packs:this.packs,short:this.short,shut:this.shut,hurry:this.hurry,match:this.match,owed:this.owed??null,members:this.members.map(({id,token,name,cpu,who,left,session,did,auto,paid})=>({id,token,name,cpu,...(who&&{who}),...(left&&{left}),...(session&&{session,did,auto,paid})})),game:this.game?.dump()??null};}
 get playing(){return !!this.game&&!this.game.over;}
 get online(){return this.members.filter(m=>m.send);}
 seat(m){return this.members.indexOf(m);}
 // ---- 出入り ----
 join(send,{name,token:t,session,watch}={}){
  if(watch===true)return this.watch(send);
  let m=TOKEN.test(t??'')?this.members.find(x=>x.token===t&&!x.cpu):null;
  if(m){const old=m.send;m.send=send;m.goneAt=null;if(old&&old!==send)old({t:'bye',why:'別の画面で開いたので、こちらは止めました。'});if(name&&!this.playing)m.name=cleanName(name);}
  else{
   // 始まった後に来た人は、観戦に回す。
   if(this.playing)return this.watch(send);if(this.shut)return {error:'ひとりで遊んでいる部屋なので、入れません。'};
   if(this.members.length>=MAX_PLAYERS)return {error:'この部屋は満員です。'};
   m={id:++this.serial,token:token(),name:cleanName(name),cpu:null,send,goneAt:null};this.members.push(m);this.game=null;
  }
  if(this.pay&&SESSION.test(session??''))m.session=session;
  if(!this.members.some(x=>x.id===this.host&&x.send))this.host=m.id;
  send({t:'hello',code:this.code,id:m.id,token:m.token});if(m.paid&&this.game?.over)send({t:'paid',...m.paid});this.changed();return {member:m};
 }
 /** 観戦。席には数えず、だれの手札も送らない。CPUの時計にも触らない。 */
 watch(send){
  if(this.watchers.length>=LIMITS.watch)return {error:'観戦の人数がいっぱいです。'};
  const m={id:'w'+token(),watch:true,send};this.watchers.push(m);send({t:'hello',code:this.code,watch:true});this.showAll();return {member:m};
 }
 /** 通信が切れた。席は残す。 */
 drop(m,send){if(m.send!==send)return;if(m.watch){this.watchers=this.watchers.filter(x=>x!==m);return this.showAll();}m.send=null;m.goneAt=this.now();this.passHost();if(!this.game)this.members=this.members.filter(x=>x!==m);this.changed();}
 /** 自分から出る。試合中なら、残りはCPUが引き継ぐ。 */
 leave(m){m.send=null;if(this.playing){m.cpu='normal';m.left=true;m.token=null;}else{this.members=this.members.filter(x=>x!==m);this.game=null;}this.passHost();this.changed();}
 passHost(){const h=this.members.find(x=>x.id===this.host);if(!h?.send)this.host=this.online[0]?.id??h?.id??null;}
 // ---- 受け取る ----
 receive(m,x){
  if(!x||typeof x!=='object')return;const boss=m.id===this.host,idle=!this.playing;
  const no=text=>m.send?.({t:'no',text});
  switch(x.t){
   case 'act':
    if(!this.playing||x.n!==this.game.moves.length)return this.show(m); // 古い画面からの手や二度押しは捨てて、今の様子を送り直す
    try{this.game.act(this.seat(m),x.a);}catch(e){if(!e.illegal)throw e;no(e.message);return this.show(m);}
    m.did=(m.did??0)+1;return this.changed();
   case 'leave':return this.leave(m);
   case 'shut':this.shut=true;return;
   case 'pace':this.hurry=x.fast===true;return;
   case 'name':if(idle){m.name=cleanName(x.name);this.changed();}return;
  }
  if(!boss)return no('部屋を作った人だけができます。');if(!idle)return no('試合中は変えられません。');
  switch(x.t){
   case 'call':return this.invite(m,no);
   case 'kingdom':if(!validKingdom(x.cards))return no('カードは10種類えらんでください。');this.kingdom=[...x.cards];this.packs=null;break;
   // ランダム。packs は出す弾。「もう一度」でも引き直すので、毎回ちがう10種になる。
   case 'random':if(!validPacks(x.packs))return;this.packs=[...x.packs];this.kingdom=randomKingdom(this.packs);break;
   case 'short':this.short=x.on===true;break;
   case 'cpu':
    // who は住民の名前。なければ、level の中からでたらめに選ぶ。同じ人は2つの席に座れない。
    const c=x.id?this.members.find(c=>c.id===x.id&&c.cpu):null;if(x.id&&!c)return;
    if(c&&x.level===null)this.members=this.members.filter(y=>y!==c);
    else{
     if(!c&&this.members.length>=MAX_PLAYERS)return;const taken=this.members.filter(y=>y!==c&&y.who).map(y=>y.who);
     const who=resident(x.who)?x.who:Object.hasOwn(LEVELS,x.level)?pickResident(taken,x.level):null;if(!who)return;if(taken.includes(who))return no('その人は、もう席にいます。');
     const {name,level}=resident(who);if(c)Object.assign(c,{who,name,cpu:level});else this.members.push({id:++this.serial,token:null,name,cpu:level,who,send:null,goneAt:null});
    }
    this.game=null;break;
   case 'kick':{const k=this.members.find(y=>y.id===x.id&&y!==m&&!y.cpu);if(!k)return;k.send?.({t:'bye',why:'部屋から外れました。'});k.send=null;this.members=this.members.filter(y=>y!==k);this.game=null;break;}
   case 'start':
    // 抜けた人の席は、次の試合には残さない。
    this.members=this.members.filter(y=>!y.left&&(y.cpu||y.send));
    if(this.members.length<2)return no('あと1人必要です。CPUを入れても始められます。');
    // 直前に見せた10種で始める。同じ10種を2試合続けないよう、終わった後の「もう一度」だけ引き直す（same なら引き直さない）。
    if(this.game&&this.packs&&x.same!==true)this.kingdom=randomKingdom(this.packs);
    this.note=null;this.game=new Game({seed:newSeed(),kingdom:this.kingdom,short:this.short,seats:this.members.length});this.match=this.pay?crypto.randomUUID():null;for(const y of this.members){y.did=y.auto=0;y.paid=null;}break;
   case 'lobby':this.members=this.members.filter(y=>!y.left&&(y.cpu||y.send));if(this.game&&this.packs)this.kingdom=randomKingdom(this.packs);this.game=null;break;
   default:return;
  }
  this.changed();
 }
 /** Discordで対戦相手を募集する。call は {posted} を返す。続けては出せない。 */
 invite(m,no){
  const seats=MAX_PLAYERS-this.members.length,wait=Math.ceil((this.calledAt+LIMITS.call-this.now())/60000);if(!this.call||!m.session)return no('募集は、KESO PLAYから入った時だけ使えます。');
  if(!seats)return no('席がいっぱいです。CPUを外すと募集できます。');if(wait>0)return no(`募集したばかりです。あと${wait}分で、また出せます。`);
  this.calledAt=this.now();const fail=()=>{this.calledAt=-Infinity;no('募集を出せませんでした。少し待って、もう一度お試しください。');};
  return Promise.resolve(this.call({code:this.code,session:m.session,seats,...(this.short&&{short:true})})).then(r=>r?.posted?m.send?.({t:'called'}):fail(),fail);
 }
 // ---- 送る ----
 show(m){if(!m.send)return;const s=m.watch?null:this.seat(m);
  m.send({t:'room',code:m.watch&&this.shut?null:this.code,you:m.watch?0:m.id,...(m.watch&&{watch:true,shut:this.shut}),watching:this.watchers.length,seat:s,host:this.host,kingdom:this.kingdom,packs:this.packs,short:this.short,note:this.note,members:this.members.map(x=>({id:x.id,name:x.name,cpu:x.cpu,...(x.who&&{who:x.who}),online:!!x.cpu||!!x.send,...(x.left&&{left:true})})),view:this.game?.view(s)??null});}
 /** 終わった試合を1回だけ伝える。半分以上をCPUに任せた人と、途中で出た人は載せない。 */
 settle(){
  if(!this.match||!this.game?.over)return;const id=this.match,won=this.game.over.winners,points=seat=>this.game.over.scores.find(x=>x.seat===seat)?.total??null;this.match=null;
  const real=this.members.map((m,seat)=>({m,seat})).filter(({m})=>!m.cpu&&!m.left&&m.session&&(m.did??0)>(m.auto??0));this.owed={id,to:real.map(x=>x.m.id)};
  if(real.length)this.pay({id,...(this.game.short&&{short:true}),cpu:strongest(this.members.filter(m=>m.cpu&&!m.left).map(m=>m.cpu)),players:real.map(({m,seat})=>({session:m.session,win:won.includes(seat),score:points(seat)})),cpus:this.members.flatMap((m,seat)=>m.who?[{who:m.who,win:won.includes(seat),score:points(seat)}]:[])});
 }
 /** 支払いの結果を本人へ。r が null なら、受け取れなかった。 */
 deliver(id,r){if(this.owed?.id!==id)return;this.owed.to.forEach((who,i)=>{const m=this.members.find(m=>m.id===who);if(!m)return;m.paid=r?.players?.[i]??{error:true};m.send?.({t:'paid',...m.paid});});this.owed=null;this.keep(this.dump());}
 changed(){this.settle();this.advance();this.showAll();}
 showAll(){for(const m of [...this.members,...this.watchers])this.show(m);if(!this.tell)return;const s=this.summary(),k=JSON.stringify(s);if(k!==this.told){this.told=k;this.tell(s);}}
 /** 観戦の一覧に出す中身。遊んでいる人がいない時は null。 */
 summary(){return this.playing&&this.online.length?{round:Math.max(1,...this.game.players.map(p=>p.turns)),town:this.game.supply.town,short:this.game.short===true,watching:this.watchers.length,players:this.members.map(m=>({name:m.name,...(m.who&&{who:m.who}),...(m.cpu&&{cpu:true})}))}:null;}
 // ---- CPUと、席を外した人の代わり ----
 advance(){
  if(this.timer!==null){this.cancel(this.timer);this.timer=null;}
  // 誰も見ていない間は進めない。
  const q=this.playing&&this.online.length?this.game.ask:null,m=q&&this.members[q.seat];
  if(!q||!m.cpu){this.keep(this.dump());if(!q||m.send)return;}
  const wait=m.cpu?this.delay(q):Math.max(400,LIMITS.away-(this.now()-m.goneAt));
  this.timer=this.later(wait,()=>{this.timer=null;if(this.game?.ask!==q)return;this.game.act(q.seat,decide(this.game.view(q.seat),m.cpu??'normal',m.who));if(!m.cpu)m.auto=(m.auto??0)+1;this.changed();});
 }
 /** CPUの間。使う札は読めるよう長め、財宝は短め。買った札は画面に残るので、そこでは待たせない。 */
 delay(q){const spun=this.game.log.slice(-3).some(e=>e.k==='spin');return this.pace*(this.hurry&&this.members.filter(m=>!m.cpu).length===1?.35:1)*((spun?1500:0)+(q.kind==='turn'?(q.phase==='action'?900:q.plays.length?250:700):450));}
 close(){if(this.timer!==null)this.cancel(this.timer);this.timer=null;}
}
