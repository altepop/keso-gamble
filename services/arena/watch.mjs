// 観戦。試合中の人の画面を、少し遅らせて別の人へ流す。
// 見る人は部屋の席に数えない。人数・勝敗・KP・無効の判定には、いっさい関わらない。
import {viewFor,eventsFor} from '../../arena/shared/sim.js';
import {BALL,TICK,ticks,ruleOf} from '../../arena/shared/config.js';
import {randomBytes} from 'node:crypto';

/** delay: 遅らせる長さ（コマ数）。端末で進むCPU戦は1秒ごとにまとめて届くので、ためてから一定の速さで流す。対人戦では、敵の居場所を教えにくくする役目もある。
 *  tight: 止まったあと、流し直すまでにためる長さ。most: 同時に見られる人数。idle: 次の試合を待つ長さ（ミリ秒）。 */
export const WATCH={delay:ticks(3),tight:TICK,most:20,idle:180000};
// 部屋のコード（meta.id と matchId に入っている）は、友だちの部屋へ入る鍵でもあるので渡さない。
/** 同じ人を次の試合でも見分けるための札。画面へは送らない。 */
const keyOf=m=>m.session??m.look??m.token;
export function createWatch({rooms,log=()=>{}}){
 const feeds=new Set(),tags=new WeakMap(),fans=new Set();
 const feedOf=(room,team)=>[...feeds].find(f=>f.match===room.match&&f.team===team&&!f.over);
 const live=room=>room.phase==='play'&&!!room.match&&!room.left;
 const seated=room=>room.members.filter(m=>m.inMatch);
 const safe=(what,f)=>{try{return f();}catch(e){log('watch failed',what,e.message);}};
 const eyes=room=>[...feeds].filter(f=>f.match===room.match).reduce((n,f)=>n+f.fans.size,0);
 /** 何人に見られているかを、遊んでいる人と見ている人に知らせる。 */
 const tell=f=>{const n=eyes(f.room),msg={t:'eyes',n};if(f.room.match===f.match)for(const m of seated(f.room))m.send?.(msg);for(const g of feeds)if(g.match===f.match)for(const w of g.fans)if(w.on)w.send(msg);};
 /** いま見られる試合。部屋のコードは出さず、試合ごとの使い捨ての札で選んでもらう。 */
 function list(){
  return [...rooms.values()].filter(live).map(room=>{
   const s=room.match,rule=ruleOf(room.meta),over=s.phase==='overtime',at=(over?s.overtimeAt+ticks(BALL.overtime):ticks(rule.time))-(s.tick-s.stopped);let id=tags.get(s);if(!id)tags.set(s,id=randomBytes(8).toString('hex'));
   return {id,mode:s.mode,map:s.mapId,score:[...s.score],left:Math.max(0,Math.ceil(at/TICK)),over,eyes:eyes(room),who:seated(room).map(m=>s.players.find(p=>p.id===m.id)).filter(Boolean).map(p=>{const q=room.meta.players.find(x=>x.id===p.id);return {id:p.id,name:q.name,char:p.char,team:p.team,...(q.skin&&{skin:q.skin})};})};
  }).filter(x=>x.who.length);
 }
 function attach(w,room,m){
  drop(w);const team=room.teamOf(m);let f=feedOf(room,team);
  if(!f){f={room,match:room.match,meta:{...room.meta,id:tags.get(room.match)??''},team,fans:new Set(),box:[],events:[],head:null,last:null,run:false,over:false,mult:room.boosted||0};feeds.add(f);}
  Object.assign(w,{feed:f,who:m.id,key:keyOf(m),on:false,since:null});f.fans.add(w);fans.add(w);w.send({t:'watch',name:m.name,wait:!f.last});if(f.last)begin(w,f);tell(f);return true;
 }
 const begin=(w,f)=>{w.on=true;w.send({t:'start',meta:f.meta,team:f.team,me:null,watch:w.who});w.send({t:'snap',ack:0,v:f.last,e:[]});if(f.mult)w.send({t:'boost',mult:f.mult});w.send({t:'eyes',n:eyes(f.room)});};
 /** 見るのをやめる。 */
 function drop(w){const f=w.feed;w.feed=null;w.key=null;fans.delete(w);if(!f)return;f.fans.delete(w);if(!f.fans.size)feeds.delete(f);tell(f);}
 function start(w,id,who){
  if(!fans.has(w)&&fans.size>=WATCH.most)return 'watch-full';
  const room=[...rooms.values()].find(r=>live(r)&&tags.get(r.match)===id),m=room&&seated(room).find(x=>x.id===who);return m?(attach(w,room,m),null):'watch-gone';
 }
 /** 見ていた人が次の試合を始めていれば、続けて見せる。 */
 const follow=w=>{for(const room of rooms.values())if(live(room)){const m=seated(room).find(x=>keyOf(x)===w.key);if(m)return attach(w,room,m);}return false;};
 return {
  list,start,drop,follow,
  get busy(){return feeds.size>0;},
  /** 試合を1コマ進めた直後に呼ぶ。見ている人がいない試合では何もしない。 */
  take(room){if(feeds.size)for(const f of feeds)if(f.match===room.match&&!f.over)safe('take',()=>{const s=room.match;f.events.push(...eventsFor(s,f.team));if(s.tick%2===0||s.phase==='end'){f.box.push({k:s.tick,v:{...viewFor(s,f.team),sc:[...s.score]},e:f.events});f.events=[];}});},
  /** 部屋の全員へのお知らせのうち、見ている人にも出すもの。試合と同じだけ遅らせる。 */
  note(room,msg){if(feeds.size&&['stamp','boost','dress'].includes(msg.t))for(const f of feeds)if(f.match===room.match&&!f.over)f.box.push({k:room.match.tick,msg});},
  begun(){for(const w of [...fans])if(!w.feed)safe('follow',()=>follow(w));},
  ended(room,result){tags.delete(room.match);for(const f of feeds)if(f.match===room.match&&!f.over){f.over=true;f.box.push({k:room.match.tick,end:{...result,matchId:f.meta.id}});}},
  /** 毎秒30回呼ぶ。たまった分を一定の速さで流す。 */
  tick(now=Date.now()){
   for(const w of fans)if(!w.feed&&now-w.since>WATCH.idle){fans.delete(w);w.close?.();}
   for(const f of [...feeds])safe('tick',()=>{
    if(!f.box.length){f.run=f.run&&f.over;return;}const depth=f.box.at(-1).k-(f.head??f.box[0].k);
    if(!f.run){if(!f.over&&depth<(f.last?WATCH.tight:WATCH.delay))return;f.run=true;f.head??=f.box[0].k;}
    f.head+=depth>WATCH.delay*1.7?2:1;
    while(f.box.length&&f.box[0].k<=f.head){
     const x=f.box.shift();
     if(x.v){f.last=x.v;for(const w of f.fans)if(w.on)w.send({t:'snap',ack:0,v:x.v,e:x.e});else begin(w,f);}
     else if(x.msg){if(x.msg.t==='boost')f.mult=x.msg.mult;for(const w of f.fans)if(w.on)w.send(x.msg);}
     else{feeds.delete(f);for(const w of f.fans){w.feed=null;w.since=now;w.send({t:'end',result:x.end});follow(w);}return;}
    }
   });
  },
  /** 部屋が壊れた時。 */
  lost(room){for(const f of [...feeds])if(f.match===room.match){feeds.delete(f);for(const w of f.fans){w.feed=null;w.since=Date.now();w.send({t:'end',result:{void:true,reason:'left'}});}}},
  clear(){feeds.clear();fans.clear();},
 };
}
