// CPUリーグの画面。配置・役目・間合いを決めて、試合を見るか結果だけ見る。
import {CHARS} from '../shared/config.js';
import {JOBS,GAPS} from '../shared/cpu.js';
import {Show,RIVALS,ROUNDS,fixtures,table,readLeague,newSeason,applyRound,cleanPlan,planOf,seedOf,skillsOf,nextDiv} from '../shared/league.js';
import {ROAD} from '../shared/roster.js';
import {showLink,socketLink} from './link.js';
import {PAY} from '../shared/pay.js';
const ROWS=[[1,'前'],[0,'中盤'],[-1,'守り']],COLS=[-1,0,1],SIDE={'-1':'左',0:'中央',1:'右'},DEEP={1:'前',0:'中盤','-1':'守り'},SPEEDS=[1,2,4];
const nameOf=id=>id===0?'自分のチーム':RIVALS[id-1].name;
export function createLeague({$,el,show,vault,face,open,receive,setLink,getGame,clearGame,play,paying,purse,server}){
 const store=vault('keso-arena-league-v1',raw=>readLeague(raw,open()));let who=0,on=false,busy=false,live=null,speed=1,last=null,beat=0;
 const button=(text,pressed,f)=>{const b=el('button',text,'opt');b.type='button';b.setAttribute('role','radio');b.setAttribute('aria-checked',pressed);b.onclick=f;return b;};
 const group=(label,list)=>{const d=el('div',undefined,'opts'),r=el('div');r.setAttribute('role','radiogroup');r.setAttribute('aria-label',label);r.append(...list);d.append(el('b',label),r);return d;};
 const put=v=>store.save({...store.value,...v});
 const season=()=>store.value.season??newSeason((Math.random()*2**30)|0),over=s=>s.rounds.length>=ROUNDS;
 const edit=f=>{const plan=store.value.plan.map(p=>({...p}));f(plan);put({plan});draw();};
 function pitch(plan,tap){
  return ROWS.flatMap(([y,label])=>COLS.map(x=>{
   const i=plan.findIndex(p=>p.x===x&&p.y===y),p=plan[i],c=el(tap?'button':'div',undefined,'cell');c.append(el('small',x===-1?label:''));if(p)c.append(face(p.char,'div'));
   if(tap){c.type='button';c.setAttribute('aria-label',`${label}の${SIDE[x]}${p?'　'+CHARS[p.char].name:'　空き'}`);c.setAttribute('aria-pressed',i===who);c.onclick=()=>tap(x,y,i);}return c;}));
 }
 function draw(){
  const L=store.value,s=season(),end=over(s),p=L.plan[who],foe=end?null:fixtures(s.rounds.length)[0][1],t=table(s),mine=t.find(x=>x.id===0);
  $('lgwhen').textContent=end?`${s.div}部　シーズン${s.n} 終了　${mine.rank}位${mine.rank===1?'　優勝！':''}`:`${s.div}部　シーズン${s.n}　第${s.rounds.length+1}節（全${ROUNDS}節）${L.wins?`　優勝${L.wins}回`:''}`;
  // 空いたマスを押すと移動、別の人を押すとその人の設定に替わる。
  $('lgpitch').replaceChildren(...pitch(L.plan,(x,y,i)=>{if(i>=0){who=i;draw();}else edit(q=>Object.assign(q[who],{x,y}));}));
  const pick=el('select');pick.id='lgchar';for(const id of ROAD.filter(c=>open().includes(c)))pick.append(new Option(CHARS[id].name,id));pick.value=p.char;pick.onchange=()=>{const id=pick.value;edit(q=>{const other=q.find(z=>z.char===id);if(other)other.char=q[who].char;q[who].char=id;});};
  const l=el('label','出す人');l.htmlFor='lgchar';l.append(pick);
  $('lgtune').replaceChildren(el('h2',`${CHARS[p.char].name}（${DEEP[p.y]}・${SIDE[p.x]}）`,'cap'),l,group('役目',Object.entries(JOBS).map(([k,j])=>button(j.name,p.job===k,()=>edit(q=>{q[who].job=k;})))),el('p',JOBS[p.job].text),group('間合い',Object.entries(GAPS).map(([k,g])=>button(g.name,p.gap===k,()=>edit(q=>{q[who].gap=k;})))));
  if(end){const to=nextDiv(s.div,mine.rank),n=el('button','次のシーズンへ','go');n.type='button';n.onclick=()=>{last=null;put({season:newSeason((Math.random()*2**30)|0,s.n+1,to)});draw();};$('lgfoe').replaceChildren(el('h2','シーズン終了','cap'),el('p',to<s.div?`${to}部に昇格！ 相手のCPUが賢くなる。`:to>s.div?`${to}部に降格。配置を見直そう。`:mine.rank===1?'1部で優勝！':'2位までで昇格。配置を見直してもう一度。'),n);}
  else{const r=RIVALS[foe-1],mini=el('div',undefined,'mini');mini.append(...pitch(r.plan));$('lgfoe').replaceChildren(el('h2',`今日の相手　${r.name}`,'cap'),mini,el('p',r.lead),el('p',s.div>1?'2位までに入ると昇格。':'ここが一番上の部。相手の腕も互角。'));}
  $('lgwatch').disabled=$('lgskip').disabled=end||busy;$('lgback').disabled=busy;$('lgwatch').parentElement.hidden=false;
  $('lgkp').hidden=!purse.on;$('lgkp').textContent=paying()?`「試合を見る」を最後まで見ると ${PAY.play}KP、勝てば ${PAY.win}KP。等倍だけで、ほかの画面へ移ると対象外。「結果だけ見る」は0KP。`:'対戦サーバーの準備中で、今はKPが増えません。';
  const box=$('lglast');box.hidden=!last&&!busy;box.replaceChildren(...busy?[el('b','ほかの試合を計算しています…')]:last?[el('b',`第${s.rounds.length}節の結果`),...last.map(([a,b,x])=>el('span',`${nameOf(a)} ${x[0]}対${x[1]} ${nameOf(b)}`))]:[]);
  $('lgrows').replaceChildren(...t.map(x=>{const tr=el('tr',undefined,x.id===0?'me':'');tr.append(el('td',`${x.rank}位　${nameOf(x.id)}`),...[x.play,x.win,x.draw,x.lose,(x.gf-x.ga>0?'＋':'')+(x.gf-x.ga),x.pt].map(v=>el('td',String(v))));return tr;}));
 }
 const match=(s,i)=>{const pair=fixtures(s.rounds.length)[i];return new Show(pair.map(id=>planOf(id,store.value.plan)),seedOf(s,s.rounds.length,i),skillsOf(s,pair));};
 /** 自分の試合が決まったら、残り2試合も計算して1節を閉じる。 */
 async function close(score){
  busy=true;draw();const s=store.value.season,scores=[score];
  try{for(const i of [1,2])scores.push([...(await match(s,i).open().run()).score]);}finally{busy=false;}
  const pairs=fixtures(s.rounds.length);last=pairs.map(([a,b],i)=>[a,b,scores[i]]);store.save(applyRound(store.value,scores));if(over(store.value.season)&&table(store.value.season).find(x=>x.id===0).rank===1)play('promote');draw();
 }
 function begin(){if(!store.value.season)put({season:season()});return store.value.season;}
 function speeds(){$('speed').replaceChildren(...SPEEDS.map(v=>button(v+'倍',v===speed,()=>{speed=v;live.speed=v;const g=getGame();if(g)g.rate=v;speeds();})),button('結果へ',false,()=>api.skip()));}
 const stop=()=>{clearInterval(beat);on=false;live=null;$('speed').hidden=true;$('leave').hidden=false;$('pads').hidden=false;};
 /** KPつきの観戦。試合はサーバーが動かし、画面が見えている間だけ合図を送る。 */
 function tv(s){
  const foe=fixtures(s.rounds.length)[0][1];let begun=false;
  const back=()=>{stop();setLink(null);clearGame();show('league');draw();$('lglast').hidden=false;$('lglast').replaceChildren(el('b','サーバーにつながりませんでした。もう一度「試合を見る」を押すか、「結果だけ見る」（0KP）で進めてください。'));};
  const sock=socketLink(server,{t:'show',name:'観戦',session:purse.session,plan:store.value.plan,foe,div:s.div},m=>{if(!on)return;if(m.t==='error'){back();return;}if(m.t==='start')begun=true;receive(m);},st=>{if(on&&(st==='failed'||st==='replaced'))back();});
  setLink(sock);live={skip:()=>{sock.close();return match(s,0).open().run();}};
  let seen=0;const eye=()=>{seen=performance.now();if(on)requestAnimationFrame(eye);};eye();
  beat=setInterval(()=>{if(begun&&!document.hidden&&performance.now()-seen<900)sock.send({t:'watch'});},1000);
  $('speed').replaceChildren(button('やめる（0KP）',false,()=>api.skip()));
 }
 const api={
  get on(){return on;},get foe(){return RIVALS[fixtures(store.value.season.rounds.length)[0][1]-1].name;},stop,
  enter(){if(store.ok)store.load();put({plan:cleanPlan(store.value.plan,open())});if(!store.value.season)last=null;show('league');draw();},
  watch(){const s=begin();on=true;clearGame();$('speed').hidden=false;$('leave').hidden=true;$('pads').hidden=true;if(paying()){tv(s);return;}live=showLink(m=>{receive(m);if(m.t==='start'){const g=getGame();if(g)g.rate=speed;}},match(s,0));live.speed=speed;setLink(live);speeds();},
  /** 見るのをやめても、同じ試合の続きを計算した結果になる。 */
  async skip(){if(!live)return;const l=live;live=null;const r=await l.skip();if(!on)return;stop();setLink(null);clearGame();show('league');close([...r.score]);},
  done(result){live=null;api.result=result;}
 };
 $('lgwatch').onclick=()=>{if(!busy)api.watch();};
 $('lgskip').onclick=async()=>{if(busy)return;const s=begin();busy=true;draw();let r;try{r=await match(s,0).open().run();}finally{busy=false;}close([...r.score]);};
 $('lgback').onclick=()=>show('title');
 $('lgtable').onclick=()=>{const r=api.result;stop();setLink(null);clearGame();show('league');close([...r.score]);};
 return api;
}
