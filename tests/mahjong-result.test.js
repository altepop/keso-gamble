import test from 'node:test';
import assert from 'node:assert/strict';
import {createEastSession,baselineEastCpu} from '../services/valorant-results/src/mahjong-east-session.js';
import {boardHtml,newControls,resultBoard} from '../js/mahjong-east/board.js';
import {tickerView} from '../js/home-view.js';
const names=['あなた','甲','乙','丙'],plain=s=>String(s);
const ends=[];let turn;
for(const seed of [1,2,3,4,5,6]){
 const s=await createEastSession({seed,entry:100,chooseCpu:baselineEastCpu()}),me=baselineEastCpu();
 for(let x=s.snapshot();;x=s.snapshot()){
  ends.push(...x.frames.filter(f=>f.end).map(f=>f.end));if(x.status!=='playing')break;
  const d=me(structuredClone(x.request));if(d.type==='discard'&&x.request.view.wallLeft<40)turn??=x;
  await s.move({sequence:x.seq,choice:x.choices.findIndex(a=>a.type===d.type&&a.id===d.id&&!!a.riichi===!!d.riichi&&a.kind===d.kind&&JSON.stringify(a.use)===JSON.stringify(d.use))});
 }
}
test('a win lists every yaku with its worth, both kinds of dora and the points',()=>{
 const wins=ends.filter(e=>!e.tenpai);assert.ok(wins.length>10);
 for(const w of wins){
  if(!w.yakuman)assert.equal(w.worth.reduce((a,b)=>a+b,0),w.han);
  if(!w.yaku.some(y=>/立直/.test(y)))assert.deepEqual(w.ura,[],'the hidden dora stays hidden without riichi');
  const h=resultBoard(w,names,false,plain,newControls());
  assert.equal(h.match(/<li /g).length,w.yaku.length);assert.ok(h.includes(w.total.toLocaleString()+'<small>点'));assert.equal(h.includes('裏ドラ表示'),w.ura.length>0);
 }
 const {worth,total,dora,ura,...old}=wins[0];assert.doesNotMatch(resultBoard(old,names,false,plain,newControls()),/undefined|NaN/,'a result stored before this version still opens');
 const base={...wins[0],yakuman:0};
 for(const [han,fu,label] of [[3,60,'満貫'],[4,30,'満貫'],[5,30,'満貫'],[6,30,'跳満'],[8,30,'倍満'],[11,30,'三倍満']])assert.ok(resultBoard({...base,han,fu},names,false,plain,newControls()).includes('mb-limit">'+label));
 assert.doesNotMatch(resultBoard({...base,han:3,fu:50},names,false,plain,newControls()),/mb-limit/);
});
test('a draw opens ready hands with their waits and never a hand that is not ready',()=>{
 const draws=ends.filter(e=>e.tenpai);assert.ok(draws.length);
 for(const d of draws){
  d.tenpai.forEach((t,i)=>{if(t)assert.equal(d.hands[i].length+3*d.handMelds[i].length,13);else{assert.equal(d.hands[i],null);assert.deepEqual(d.handMelds[i],[]);}});
  const h=resultBoard(d,names,false,plain,newControls());
  assert.equal((h.match(/mb-drawn-waits/g)??[]).length,d.tenpai.filter(Boolean).length);
  const {hands,handMelds,...old}=d;assert.doesNotMatch(resultBoard(old,names,false,plain,newControls()),/undefined/);
 }
});
test('dora in the hand carry a mark, and choosing a tile shows the same kind on the table',()=>{
 const st=newControls(),q=structuredClone(turn.request);st.number=1;
 const id=q.view.hand[0],k=id>>2;q.view.doraIndicators=[k<27?(k-k%9+(k%9+8)%9)*4:k<31?(27+(k-27+3)%4)*4:(31+(k-31+2)%3)*4];
 const show=()=>boardHtml(q,turn.choices,st,names,'',true,false);
 const marked=[...show().matchAll(/class="tile([^"]*)" data-k="(\d+)" role/g)].filter(m=>/ dora/.test(m[1]));
 assert.ok(marked.length&&marked.some(m=>+m[2]===k));
 assert.doesNotMatch(show(),/<style>/);st.selected=id;assert.ok(show().includes(`.mb-river .tile[data-k="${k}"]`));
});
test('the home ticker carries table news, escaped, beside the KP results',()=>{
 const h=tickerView([{id:'a',name:'甲',label:'アンレ',net:5000,time:1}],{news:[{id:'n',name:'<乙>',text:'鬼神卓で役満 国士無双を和了',time:2}]});
 assert.ok(h.includes('<b>&lt;乙&gt;</b>、鬼神卓で役満 国士無双を和了'));assert.ok(h.indexOf('国士無双')<h.indexOf('アンレ'));
});
