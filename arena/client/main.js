import {armOf,CHARS,KINDS,CHAR_IDS,MODES,BALL,ruleOf,TEAMS,WINDOW,OVERTIME,BELL,TICK,ticks} from '../shared/config.js';
import {openWindows} from '../shared/sim.js';
import {dist} from '../shared/geometry.js';
import {localLink,socketLink,showLink} from './link.js';
import {createLeague} from './league.js';
import {createPurse} from './purse.js';
import {PAY,FIRST} from '../shared/pay.js';
import {Game} from './game.js';
import {readRates,applyRate,skillOf,KINDS_OF} from '../shared/rating.js';
import {cleanTrio} from '../shared/duel.js';
import {Input} from './input.js';
import {Renderer} from './render.js';
import {portraits} from './models.js';
import {ROAD,costOf,isFirst,EARN,STARTERS,readRoster,applyScout,aimAt,recruit,cleanOpen} from '../shared/roster.js';
import * as sfx from './sfx.js';
import {TIERS,TITLES,TITLE_AT,readBook,applyMatch,total,tierOf} from '../shared/trophies.js';

const $=id=>document.getElementById(id),KEY='keso-arena-v1';
const prefs={char:'vdk',name:'',volume:50,padsize:100,padlift:0,lefty:false,shake:true,buzz:true,low:false,mode:'ball',trio:[...STARTERS]};
try{Object.assign(prefs,JSON.parse(localStorage.getItem(KEY)??'{}'));}catch{}
if(!CHARS[prefs.char])prefs.char='vdk';prefs.trio=cleanTrio(prefs.trio);
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(prefs));}catch{}};
const show=id=>{for(const s of ['title','league','match','lobby','game','result'])$(s).hidden=s!==id;};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const haptic=n=>{if(prefs.buzz)try{navigator.vibrate?.(n);}catch{}};

// トロフィーとレートはこの端末だけの記録。読めなかった時は、元の記録を上書きしない。
function vault(key,read){const v={value:read(null),ok:true,load(){try{const t=localStorage.getItem(key);v.value=read(t===null?null:JSON.parse(t));v.ok=true;}catch{v.ok=false;}},save(x){v.value=x;if(v.ok)try{localStorage.setItem(key,JSON.stringify(x));}catch{v.ok=false;}}};v.load();return v;}
const book=vault('keso-arena-trophies-v1',readBook),rates=vault('keso-arena-rates-v1',readRates),roster=vault('keso-arena-roster-v1',raw=>readRoster(raw,book.value));
prefs.trio=cleanOpen(prefs.trio,roster.value.open);let cup6=null;
// KPつきで遊ぶ間、仲間はサーバーの記録を使う。端末の記録には触れない。
const purse=createPurse(()=>{if(purse.on&&purse.roster){Object.assign(roster,{value:purse.roster,ok:true,load(){},save(){}});prefs.trio=cleanOpen(prefs.trio,roster.value.open);}pick();}),paying=()=>purse.on&&!!server;
/** 1試合に1回だけ数える。別の画面で増えた分を消さないよう、直前に読み直す。 */
function score(outcome,quit=false){
 if(!game||game.scored||game.me===null)return null;game.scored=true;for(const v of [book,rates,roster])if(v.ok)v.load();
 const t=applyMatch(book.value,game.info[game.me].char,outcome,versusOf(game.team));book.save(t.book);const x=purse.on?{change:null}:applyScout(roster.value,quit?'quit':outcome);if(!purse.on)roster.save(x.roster);let rate=null;
 if(bout){const x=applyRate(rates.value,bout.mode,bout.kind,outcome,bout.foe);rates.save(x.rates);rate=x.change;}
 pick();return {...t.change,rate,scout:x.change};
}
const versusOf=team=>{if(game.meta.players.some(p=>p.team!==team&&!p.cpu))return 'human';if(!bout)return room?.config.level??'easy';const k=skillOf(bout.foe);return k<.34?'easy':k<.8?'normal':'hard';};
function cup(tier){
 const N='http://www.w3.org/2000/svg',s=document.createElementNS(N,'svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('class','cup');s.setAttribute('aria-hidden','true');
 for(const d of ['M6 5H2.5c0 4 1.8 6 4.8 6M18 5h3.500c0 4-1.8 6-4.800 6','M6 3h12v6a6 6 0 0 1-12 0zM10.500 15h3v3h-3zM7 18h10v3H7z']){const p=document.createElementNS(N,'path');p.setAttribute('d',d);s.append(p);}
 s.lastChild.style.fill=TIERS[tier].color;return s;
}
const signed=n=>n>0?`＋${n}`:n<0?`−${-n}`:'±0';
/** 今のランクから次のランクまでの棒。 */
function ladder(n){
 const t=tierOf(n),next=TIERS[t+1],bar=el('i',undefined,'ladder');bar.style.setProperty('--v',(next?(n-TIERS[t].at)/(next.at-TIERS[t].at)*100:100)+'%');
 return [bar,el('span',next?`${next.name}まであと${next.at-n}`:'最高ランク')];
}

let link=null,game=null,bout=null,room=null,me=null,renderer=null,rtt=null,bannerUntil=0,lastFrame=0,voted=null;const frames=[];
// スマホを縦に持っていても、画面全体を90度回して常に横画面で遊ぶ。
const app=$('app');let turned=false;
function orient(){
 const W=innerWidth,H=innerHeight;turned=matchMedia('(pointer:coarse)').matches&&H>W;document.body.classList.toggle('turned',turned);
 app.style.width=(turned?H:W)+'px';app.style.height=(turned?W:H)+'px';document.body.classList.toggle('short',(turned?W:H)<520);if(renderer?.game)renderer.resize();
}
const local=e=>turned?{x:e.clientY,y:innerWidth-e.clientX}:{x:e.clientX,y:e.clientY};
const input=new Input($('game'),{haptic,local,lefty:()=>prefs.lefty,superReady:()=>$('super').classList.contains('full')});
addEventListener('resize',orient);orient();
async function wide(){if(!matchMedia('(pointer:coarse)').matches)return;try{await document.documentElement.requestFullscreen?.({navigationUI:'hide'});await screen.orientation?.lock?.('landscape');}catch{}}

// 設定
function apply(){sfx.setVolume(prefs.volume/100);const r=document.documentElement.style;r.setProperty('--pad',prefs.padsize/100);r.setProperty('--lift',prefs.padlift+'px');$('pads').classList.toggle('lefty',prefs.lefty);}
for(const k of ['volume','padsize','padlift','name','lefty','shake','buzz','low']){const e=$(k),box=e.type==='checkbox';box?e.checked=prefs[k]:e.value=prefs[k];e.addEventListener('input',()=>{prefs[k]=box?e.checked:e.type==='range'?Number(e.value):e.value;apply();save();});}
apply();

// キャラ選択。攻撃の形を小さな図で見せる。左が自分、右が相手。
const SHAPES={
 burst:'<circle cx="30" cy="14" r="3.5"/><circle cx="45" cy="14" r="3.5"/><circle cx="60" cy="14" r="3.5"/>',fan:'<path d="M14 14 66 2V26Z" opacity=".35"/><circle cx="60" cy="5" r="3"/><circle cx="62" cy="14" r="3"/><circle cx="60" cy="23" r="3"/>',
 slash:'<path d="M14 14 32 2A22 22 0 0 1 32 26Z"/>',dual:'<path d="M14 14 28 4A17 17 0 0 1 28 24Z"/><path d="M40 12h26v4H40Z"/>',wave:'<path d="M24 5q8 9 0 18M38 4q9 10 0 20M52 3q10 11 0 22" fill="none" stroke-width="4"/><path d="M68 9v10M63 14h10" stroke-width="3"/>',
 single:'<path d="M14 13h38v2H14Z"/><circle cx="62" cy="14" r="9" opacity=".4"/><circle cx="62" cy="14" r="4"/>',blast:'<circle cx="54" cy="14" r="12" opacity=".4"/><circle cx="54" cy="14" r="5"/>',
 lob:'<path d="M14 18Q36 -8 58 18" fill="none" stroke-width="2.5" stroke-dasharray="4 3"/><ellipse cx="60" cy="20" rx="13" ry="6" opacity=".6"/><path d="M34 14h5v12h-5Z"/>',snipe:'<path d="M14 20h60v3H14Z"/><path d="M14 20Q42 -8 72 19" fill="none" stroke-width="2.5"/>'};
const shape=c=>{const s=document.createElement('div');s.className='shape';s.setAttribute('aria-hidden','true');s.innerHTML=`<svg viewBox="0 0 80 28"><circle cx="8" cy="14" r="5"/>${SHAPES[c.alt?'dual':c.attack.fan?'fan':c.attack.type]}</svg>`;return s;};
const isOpen=id=>roster.value.open.includes(id);
const cards=ROAD.map(id=>{const c=CHARS[id],b=el('button',undefined,'char');b.type='button';const cv=el('canvas'),tr=el('div',undefined,'tr');b.dataset.char=id;b.style.setProperty('--look',c.color);b.append(cv,el('b',c.name),el('small',c.kind,'kind'),shape(c),el('span',c.weapon),tr);b.onclick=()=>{const T=prefs.trio,i=T.indexOf(id);prefs.char=id;if(!isOpen(id)){save();pick();$('detail').scrollIntoView({block:'nearest',behavior:'smooth'});return;}if(i>=0)T.splice(i,1);else if(T.length<3)T.push(id);save();pick();};$('chars').append(b);$('mychar').append(new Option(c.name,id));return [id,b,cv,tr];});
for(const [id,m] of Object.entries(MODES)){const b=el('button');b.type='button';b.setAttribute('role','radio');b.dataset.mode=id;b.append(el('b',m.name),el('span',m.lead),el('small',undefined,'rate'));b.onclick=()=>{prefs.mode=id;save();pick();};$('modes').append(b);$('rmode').append(new Option(m.name,id));}
if(!MODES[prefs.mode])prefs.mode='ball';
// 性能画面。数値は規則の定義からそのまま作るので、調整しても表示がずれない。
const top=f=>Math.max(...CHAR_IDS.map(id=>f(CHARS[id]))),perShot=c=>Math.round(c.attack.damage*(c.attack.count??1)*(c.attack.fan??1));
const BARS=[['HP',c=>c.hp,v=>v.toLocaleString()],['1発の最大威力',perShot,v=>v.toLocaleString()],['射程',c=>c.range,v=>v+'マス'],['足の速さ',c=>c.speed,v=>v.toFixed(2)],['弾の回復',c=>1/c.reload,(v,c)=>c.reload+'秒']];
const seat=()=>isOpen(prefs.char)?prefs.char:prefs.trio[0]??STARTERS[0];
function detail(){
 const c=CHARS[prefs.char],bars=el('div',undefined,'bars'),kit=el('dl');
 for(const [name,f,say] of BARS){const row=el('div'),bar=el('i'),lo=Math.min(...CHAR_IDS.map(id=>f(CHARS[id])))*.6;bar.style.setProperty('--v',(f(c)-lo)/(top(f)-lo)*100+'%');row.append(el('span',name),bar,el('b',say(f(c),c)));bars.append(row);}
 for(const [kind,k,note] of [[c.alt?'近接':'攻撃',c.attack,''],...(c.alt?[[c.alt.weapon,c.alt.attack,`射程${c.alt.range}マス`]]:[]),['必殺',c.super,`命中${c.charge}回`],['ガジェット',c.gadget,`${c.gadget.cool}秒`],['特性',c.trait,'']]){const d=el('div');d.append(el('dt',`${kind}　${k.name}${note?`（${note}）`:''}`),el('dd',k.text));kit.append(d);}
 const h=el('h2',`${c.name}　${c.title}`),kind=el('p',`${c.kind}：${KINDS[c.kind]}　武器：${c.weapon}　難しさ${c.hard}/3`,'about'),b=book.value[prefs.char],t=tierOf(b.n),tr=el('div',undefined,'mine'),names=el('ul');
 tr.append(cup(t),el('b',b.n.toLocaleString()),el('strong',TIERS[t].name),...ladder(b.n),el('small',`最高${b.best}　${b.win}勝${b.lose}敗${b.streak>1?`　${b.streak}連勝中`:''}`));
 TITLES[prefs.char].forEach((name,i)=>{const at=TITLE_AT[i],got=b.best>=at;names.append(el('li',got?name:`${at}で称号`,got?'got':''));});tr.append(names);
 $('detail').style.setProperty('--look',c.color);$('detail').replaceChildren(h,el('p',c.play,'play'),...scoutBox(prefs.char),kind,...(c.skill?[el('p','むずかしい所：'+c.skill,'about')]:[]),tr,bars,kit);
}
// 解放の道。ねらう人を1人決め、試合でたまった点で仲間にする。
const gauge=(pt,cost)=>{const i=el('i',undefined,'ladder');i.style.setProperty('--v',Math.min(100,pt/cost*100)+'%');return i;};
const change=f=>{if(roster.ok)roster.load();const had=roster.value.open.length;roster.save(f(roster.value));if(roster.value.open.length>had)sfx.play('promote');pick();};
function scoutBox(id){
 if(isOpen(id))return [];const r=roster.value,cost=costOf(r),box=el('div',undefined,'scout'),full=r.pt>=cost,b=el('button',full?'仲間にする':r.goal===id?'ねらっています':'この人をねらう','go');b.type='button';b.id='aim';b.disabled=!full&&(r.goal===id||isFirst(r));if(b.disabled&&isFirst(r))b.textContent='1試合やると選べる';
 b.onclick=async()=>{if(purse.on){b.disabled=true;const n=roster.value.open.length;await purse.aim(id);if(roster.value.open.length>n)sfx.play('promote');return;}change(q=>{const a=aimAt(q,id);return full?recruit(a):a;});};
 box.append(el('b','まだ仲間ではない'),gauge(r.pt,cost),el('span',`スカウト ${Math.min(r.pt,cost)}/${cost}`),b);return [box];
}
function road(){
 const r=roster.value,box=$('road');box.hidden=!r.goal;if(!r.goal)return;const left=Math.max(0,costOf(r)-r.pt);
 box.replaceChildren(el('b',isFirst(r)?'最初の仲間：好きな1人':`次の仲間：${CHARS[r.goal].name}`),gauge(r.pt,costOf(r)),el('strong',left?isFirst(r)?'1試合やると選べる':`あと${left}`:isFirst(r)?'キャラを押して選ぼう！':'仲間にできる！'),el('span',`勝ち＋${EARN.win}　引き分け＋${EARN.draw}　負け＋${EARN.lose}`));
}
function drawPurse(){
 const box=$('purse');box.hidden=!purse.on&&!purse.note;if(box.hidden)return;if(!purse.on){box.replaceChildren(el('span',purse.note));return;}
 const left=roster.value.open.filter(id=>!purse.firsts.includes(id)).length;box.replaceChildren(el('b',`${purse.balance.toLocaleString()} KP`),el('span',`1試合 ${PAY.play}・勝てば ${PAY.win}`),el('strong',left?`今日の初勝利 ＋${FIRST.toLocaleString()}：あと${left}人`:'今日の初勝利はコンプリート！'),el('span',paying()?'まれに10倍・100倍マッチ':'対戦サーバーの準備中で、今はKPが増えません'));
}
const pick=()=>{road();drawPurse();for(const [id,b,,tr] of cards){const on=isOpen(id);b.classList.toggle('locked',!on);b.classList.toggle('bonus',purse.on&&on&&!purse.firsts.includes(id));b.classList.toggle('aimed',!isFirst(roster.value)&&roster.value.goal===id);if(on)tr.replaceChildren(cup(tierOf(book.value[id].n)),el('em',String(book.value[id].n)));else tr.replaceChildren(el('em',isFirst(roster.value)?'選べる':roster.value.goal===id?'ねらい中':'未加入'));}for(const o of $('mychar').options)o.disabled=!isOpen(o.value);const all=el('em',String(total(book.value)));$('total').replaceChildren('合計',cup(Math.min(TIERS.length-1,tierOf(total(book.value)/CHAR_IDS.length))),all,...(book.ok&&rates.ok&&roster.ok?[]:[el('small','この端末では記録を保存できません')]));for(const b of $('modes').children)b.setAttribute('aria-checked',b.dataset.mode===prefs.mode);for(const b of $('modes').children){const q=rates.value[b.dataset.mode];b.lastChild.replaceChildren(...Object.entries(KINDS_OF).map(([k,name])=>{const x=el('span',name+'レート ');x.append(el('em',String(q[k].n)));return x;}));}
 const n=prefs.trio.length;$('triocount').textContent=n<3?`あと${3-n}人`:'そろいました';$('seek').disabled=$('play').disabled=n<3;for(const [id,b] of cards){b.setAttribute('aria-pressed',prefs.trio.includes(id));b.classList.toggle('looked',id===prefs.char);}detail();$('mychar').value=seat();};pick();portraits(cards.map(([id,,cv])=>[id,cv]));

const near=/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)/.test(location.hostname);
const server=window.ARENA_SERVER||(near&&location.port&&location.port!=='8000'?`${location.protocol==='https:'?'wss':'ws'}://${location.host}/arena-ws`:'');
$('online').hidden=!server;purse.enter();

const ERRORS={'no-room':'その部屋は見つかりません。コードを確認してください。','room-full':'部屋が満員です。',full:'いまは新しい部屋を作れません。少し待ってください。',crashed:'試合を続けられなくなりました。もう一度部屋を作ってください。'};
function leave(text=''){cup6?.stop();clearInterval(ticker);link?.close();link=null;game=null;room=null;bout=null;rtt=null;input.reset();$('message').textContent=text;show('title');}
function receive(m){
 if(m.t==='welcome'){me=m.id;link?.send({t:'seat',char:seat(),device:input.device});}
 else if(m.t==='draft')drawDraft(m);
 else if(m.t==='lobby'){room=m;if(!link?.local)drawLobby();drawVotes();}
 else if(m.t==='start'){clearInterval(ticker);game=new Game(m,link);voted=null;$('boost').hidden=true;show('game');
  try{renderer??=new Renderer($('stage'),$('view'),$('over'));renderer.open=openWindows({phase:'play',bellUntil:0,first:game.meta.first},0);renderer.load(game,prefs.low);}catch(e){console.error(e);leave('この端末では3D表示を開始できませんでした。');return;}
  $('game').classList.toggle('mouse',input.device==='mouse');const c=game.info[game.me];banner(c?`${TEAMS[game.team].mark} ${TEAMS[game.team].name}　${game.meta.mode==='ball'?'相手ゴールへ2点先取':'伝票を窓口へ'}`:cup6?.on?`${TEAMS[0].mark} 自分のチーム　対　${cup6.foe}`:'観戦中（次の試合から参加）',2.5);frames.length=0;}
 else if(m.t==='snap')game?.snap(m);
 else if(m.t==='kp'){if(!game)return;if(m.error){game.kp='off';$('boost').hidden=true;banner({session:'KPの接続が切れました。この試合はKPなし',char:'仲間にしていないキャラなのでKPなし'}[m.error]??'KPを確認できません。この試合はKPなし',3);return;}game.kp='on';game.mult=m.mult;$('boost').hidden=m.mult===1;$('boost').textContent=`KP ${m.mult}倍`;if(m.mult>1){sfx.play('promote');haptic([80,50,80,50,200]);banner(`${m.mult}倍マッチ！　勝てば ${(PAY.win*m.mult).toLocaleString()}KP`,4);}}
 else if(m.t==='paid'){if(!m.error)purse.take(m);if(game){game.paid=m;if(!$('result').hidden)drawPaid();}}
 else if(m.t==='pong')rtt=performance.now()-m.c;
 else if(m.t==='end'){if(cup6?.on)cup6.done(m.result);sfx.play('end');const g=game,r=m.result,change=r.void?null:score(r.winner===null?'draw':r.winner===g?.team?'win':'lose');setTimeout(()=>{if(link&&game===g)drawResult(r,change);},link?.local||m.result.void?600:900);}
 else if(m.t==='error')leave(ERRORS[m.code]??'接続できませんでした。');
}
// レート戦。相手をさがし、見つからなければCPU戦へ切り替える。
const SEARCH=12;let ticker=0,want='cpu';
const entry=kind=>({mode:prefs.mode,name:prefs.name.trim()||'あなた',trio:[...prefs.trio],rate:rates.value[prefs.mode][kind].n,...(paying()&&{session:purse.session})});
function cpuBout(note='',local=false){clearInterval(ticker);link?.close();bout={mode:prefs.mode,kind:'cpu',foe:0,note};
 // KPの付くCPU戦はサーバーで動かす。つながらなければ、KPなしと知らせて端末内で遊ぶ。
 if(paying()&&!local){link=socketLink(server,{t:'solo',...entry('cpu')},receive,s=>{if(s==='retry')banner('再接続中…',60);if(s==='open')banner('',0);if(s==='replaced')leave('別の画面で同じ席に接続しました。');if(s==='failed'){if(game||bout?.sides)leave('サーバーとの接続が切れました。');else cpuBout('サーバーにつながらないので、KPなしのCPU戦です。',true);}});return;}
 link=localLink(receive,entry('cpu'));}
function seek(){
 want='human';game=null;room=null;link?.close();
 if(!server){cpuBout('対戦サーバーがまだ動いていないので、CPU戦になります。');return;}
 let left=SEARCH;const say=()=>{$('searching').textContent=`${MODES[prefs.mode].name}の相手をさがしています。あと${left}秒でCPU戦に切り替えます。`;};
 $('match').classList.remove('drafting');show('match');say();clearInterval(ticker);ticker=setInterval(()=>{if(--left<=0)cpuBout('相手が見つからなかったので、CPU戦になります。');else say();},1000);
 bout={mode:prefs.mode,kind:'human',foe:0,note:''};
 link=socketLink(server,{t:'find',...entry('human')},receive,s=>{if(s==='retry')banner('再接続中…',60);if(s==='open')banner('',0);if(s==='replaced')leave('別の画面で同じ席に接続しました。');if(s==='failed'){if(game||bout?.sides)leave('サーバーとの接続が切れました。');else cpuBout('サーバーにつながらなかったので、CPU戦になります。');}});
}
const ready=f=>()=>{sfx.unlock();wide();f();};
const again=()=>{game=null;if(want==='human')seek();else cpuBout();};
$('seek').onclick=ready(seek);$('play').onclick=ready(()=>{want='cpu';game=null;cpuBout();});$('next').onclick=ready(again);$('home').onclick=()=>leave();
$('cancel').onclick=()=>leave();
function face(id,tag='button'){const c=CHARS[id],b=el(tag,undefined,'pickme'),cv=el('canvas'),src=cards.find(x=>x[0]===id)[2];cv.width=src.width;cv.height=src.height;if(src.width)cv.getContext('2d').drawImage(src,0,0);b.style.setProperty('--look',c.color);b.append(cv,shape(c),el('b',c.name),el('span',`${c.weapon}・${c.kind}`));return b;}
function drawDraft(m){
 clearInterval(ticker);const me=m.sides[m.team],foe=m.sides[1-m.team],fresh=!bout.sides;Object.assign(bout,{mode:m.mode,foe:foe.rate,sides:m.sides,until:performance.now()+m.left*1000});
 $('match').classList.add('drafting');show('match');$('draftmode').textContent=`${MODES[m.mode].name}　${bout.kind==='cpu'?'CPU戦':'対人戦'}${bout.note?'　'+bout.note:''}`;
 $('n0').textContent=`${me.name}　レート${me.rate}`;$('n1').textContent=`${foe.name}　レート${foe.rate}`;
 if(fresh){sfx.play('go');haptic(30);$('mine').replaceChildren(...me.trio.map((id,i)=>{const b=face(id);b.type='button';b.setAttribute('role','radio');b.onclick=()=>link?.send({t:'lead',i});return b;}));$('theirs').replaceChildren(...foe.trio.map(id=>face(id,'div')));}
 [...$('mine').children].forEach((b,i)=>{b.setAttribute('aria-checked',i===me.lead);b.disabled=me.lock;});$('lock').disabled=me.lock;$('lock').onclick=()=>link?.send({t:'lead',lock:true});
 $('draftnote').textContent=me.lock?'決定しました。相手を待っています。':`残りの2人はCPUが動かします。${!foe.cpu&&foe.lock?'相手はもう決めました。':''}`;
 const tick=()=>{const n=Math.max(0,Math.ceil((bout.until-performance.now())/1000)),t=String(n);if($('left').textContent!==t){$('left').textContent=t;if(n&&n<=3)sfx.play('empty');}$('left').classList.toggle('soon',n<=5);};tick();ticker=setInterval(tick,100);
}
// 友だちと集まる部屋。レートは動かない。
$('online').querySelector('form').onsubmit=e=>{e.preventDefault();sfx.unlock();wide();bout=null;$('message').textContent='接続しています…';
 link=socketLink(server,{t:'join',name:$('name').value,room:$('code').value.trim().toUpperCase()},receive,s=>{if(s==='retry')banner('再接続中…',60);if(s==='open'){$('message').textContent='';banner('',0);}if(s==='replaced')leave('別の画面で同じ席に接続しました。');if(s==='failed')leave('サーバーに接続できませんでした。');});};
$('quit').onclick=()=>leave();
// CPUリーグ。動かすのは全部CPUなので、トロフィー・レート・スカウトは増えない。
cup6=createLeague({$,el,show,vault,face:(id,tag)=>face(id,tag),open:()=>roster.value.open,receive,setLink:l=>{link?.close();link=l;bout=null;room=null;},getGame:()=>game,paying,purse,server,clearGame:()=>{game=null;input.reset();},play:n=>sfx.play(n)});
$('toleague').onclick=ready(()=>cup6.enter());
// 途中でやめて負けを避けられないよう、負けとして数える。
$('leave').onclick=()=>{if(cup6.on){cup6.skip();return;}const c=score('lose',true);leave(c?`途中でやめたので負けになりました（${CHARS[c.id].name}のトロフィー ${signed(c.to-c.from)}${c.rate?`、${KINDS_OF[c.rate.kind]}レート ${signed(c.rate.to-c.rate.from)}`:''}）`:'');};
addEventListener('pointerdown',()=>sfx.unlock(),{once:true});

function drawLobby(){
 if(room.phase==='lobby'&&$('game').hidden===false&&!game?.view)show('lobby');
 if(room.phase==='lobby'||$('title').hidden===false&&room.phase!=='play')show('lobby');
 const mine=room.members.find(m=>m.id===me),host=room.host===me;$('roomcode').textContent=room.room;$('lobbynote').textContent='このコードを通話相手に伝えてください。足りない席はCPUが入ります。';
 const cols=[[0,TEAMS[0].name],[null,'おまかせ'],[1,TEAMS[1].name]].map(([t,name])=>{const d=el('div'),h=el('h2',(t===null?'':TEAMS[t].mark+' ')+name,t===null?'':'t'+t);d.append(h);
  for(const m of room.members.filter(x=>x.team===t))d.append(el('p',`${m.ready||m.id===room.host?'準備OK':'準備中'}　${m.name}（${CHARS[m.char].name}${m.device==='touch'?'・スマホ':m.device==='mouse'?'・PC':''}）${m.id===room.host?' 進行役':''}`));
  if(mine&&mine.team!==t){const b=el('button','ここへ移る','plain');b.onclick=()=>link.send({t:'seat',team:t});d.append(b);}return d;});$('teams').replaceChildren(...cols);
 $('mychar').value=mine?.char??seat();$('ready').textContent=mine?.ready?'準備を取り消す':'準備OK';$('ready').hidden=host;$('hostbox').hidden=!host;$('rsize').value=room.config.size;$('rmode').value=room.config.mode;$('rbell').parentElement.hidden=room.config.mode==='ball';$('rbell').value=room.config.bell?1:0;
}
$('mychar').onchange=e=>{prefs.char=e.target.value;save();pick();link?.send({t:'seat',char:prefs.char});};
$('ready').onclick=()=>link?.send({t:'seat',ready:!room.members.find(m=>m.id===me)?.ready});
$('rmode').onchange=e=>link?.send({t:'config',mode:e.target.value});$('rsize').onchange=e=>link?.send({t:'config',size:Number(e.target.value)});$('rbell').onchange=e=>link?.send({t:'config',bell:e.target.value==='1'});
$('start').onclick=()=>link?.send({t:'start'});

function drawGain(c){
 const box=$('gain');box.hidden=!c;if(!c)return;const up=c.after>c.before,down=c.after<c.before,num=el('b',String(c.from)),t=el('strong',TIERS[c.after].name);
 box.className=up?'up':'';box.replaceChildren(cup(c.after),el('span',CHARS[c.id].name),num,el('em',signed(c.to-c.from),c.to<c.from?'minus':''),t,...ladder(c.to));
 if(c.bonus)box.append(el('small',`${c.streak}連勝ボーナス＋${c.bonus}`));if(up)box.append(el('p',`${TIERS[c.after].name}に昇格！`));if(down)box.append(el('small',`${TIERS[c.after].name}に降格`));
 for(const n of c.titles)box.append(el('p',`称号「${n}」を獲得！`));if(up||c.titles.length)sfx.play('promote');
 const t0=performance.now(),run=()=>{const k=Math.min(1,(performance.now()-t0)/700);num.textContent=String(Math.round(c.from+(c.to-c.from)*k));if(k<1&&num.isConnected)requestAnimationFrame(run);};run();
}
function drawRate(c){
 const box=$('rated');box.hidden=!c;if(!c)return;box.replaceChildren(el('span',`${MODES[c.mode].name}　${KINDS_OF[c.kind]}レート`),el('b',String(c.to)),el('em',signed(c.to-c.from),c.to<c.from?'minus':''),...(c.best?[el('small','最高記録を更新！')]:[]));
}
function drawScout(c){
 const box=$('scouted');box.hidden=!c;if(!c)return;const src=cards.find(x=>x[0]===c.id)[2],cv=el('canvas');cv.width=src.width;cv.height=src.height;if(src.width)cv.getContext('2d').drawImage(src,0,0);
 box.className=c.opened?'opened':'';box.style.setProperty('--look',CHARS[c.id].color);
 if(c.choose&&isFirst(roster.value)){
  const list=el('div',undefined,'choose');for(const id of ROAD.filter(id=>!isOpen(id))){const b=face(id);b.type='button';b.onclick=async()=>{if(purse.on)await purse.aim(id);else change(q=>recruit(aimAt(q,id)));if(isOpen(id))drawScout({...c,choose:false,id,opened:true,next:roster.value.goal});};list.append(b);}
  box.className='opened';box.replaceChildren(el('b','好きな1人を仲間にできる！'),list);return;}
 if(!c.opened){box.replaceChildren(cv,el('span',`スカウト：${CHARS[c.id].name}`),el('em','＋'+c.got),gauge(c.pt,c.cost),el('span',`${c.pt}/${c.cost}`));return;}
 const b=el('button','3人を選び直す','plain');b.type='button';b.onclick=()=>{prefs.char=c.id;save();leave();pick();};
 const d=el('div');d.append(el('b',`${CHARS[c.id].name}が仲間になった！`),el('span',CHARS[c.id].play),el('small',c.next?`次は${CHARS[c.next].name}。ねらう人はキャラを押すと変えられる。`:'これで全員そろった！'));box.replaceChildren(cv,d,b);setTimeout(()=>sfx.play('goal'),500);haptic([60,40,120]);
}
function drawPaid(){
 const box=$('paid'),m=game?.paid;box.hidden=game?.kp!=='on';if(box.hidden)return;box.className='';if(!m){box.replaceChildren(el('span','KPを確認しています…'));return;}
 if(m.error){box.replaceChildren(el('span','KPの反映が遅れています。少したってからKESO PLAYの履歴で確かめてください。'));return;}
 const sum=m.amount+m.first;if(!sum){box.replaceChildren(el('b','＋0 KP'),el('span',m.outcome==='idle'?(cup6?.on?'観戦した時間が足りませんでした。':'操作が少なかったので対象外です。'):'途中で抜けたので対象外です。'));return;}
 if(m.mult>1)box.className='big';box.replaceChildren(el('b',`＋${sum.toLocaleString()} KP`),el('span',`${m.outcome==='win'?'勝ち':m.outcome==='draw'?'引き分け':'参加'} ${m.amount.toLocaleString()}${m.mult>1?`（${m.mult}倍マッチ）`:''}`),...(m.first?[el('strong',`${CHARS[m.char].name}の今日の初勝利 ＋${m.first.toLocaleString()}`)]:[]),el('span',`残高 ${m.balance.toLocaleString()} KP`));
 sfx.play('deposit');if(m.scout)drawScout(m.scout);
}
function drawResult(r,change=null){
 show('result');input.reset();drawGain(change);drawRate(change?.rate);drawScout(change?.scout);drawPaid();const lg=!!cup6?.on;$('again').hidden=!bout||lg;$('revote').hidden=!!bout||lg;$('lgnext').hidden=!lg;$('next').textContent=want==='human'?'次の相手をさがす':'もう一度CPUと戦う';
 if(r.void){$('rtitle').textContent='試合は無効になりました';$('rsub').textContent='全員の接続が切れたためです。';$('moments').replaceChildren();$('rows').replaceChildren();return;}
 const team=game?.team,win=r.winner===null?'引き分け':game?.me===null&&!lg?`${TEAMS[r.winner].name}の勝ち`:r.winner===team?'勝ち':'負け';$('rtitle').textContent=`${win}　${r.score[0]}対${r.score[1]}`;
 $('rsub').textContent=`${TEAMS[0].mark}${TEAMS[0].name} ${r.score[0]}　${TEAMS[1].mark}${TEAMS[1].name} ${r.score[1]}`;
 $('moments').replaceChildren(...r.moments.slice(-5).map(t=>el('li',t)));
 const cols=r.mode==='ball'?[['得点','goal',r.topGoal],['アシスト','assist'],['奪取','steal',r.topSteal]]:[['入金','deposit',r.topDeposit],['阻止','block',r.topBlock]];
 $('heads').replaceChildren(...['名前',...cols.map(c=>c[0]),'護衛','撃破','デス','与ダメ','回復'].map(t=>el('th',t)));
 $('rows').replaceChildren(...[...r.players].sort((a,b)=>a.team-b.team).map(p=>{const tr=el('tr');tr.append(el('td',`${TEAMS[p.team].mark} ${p.name}${p.cpu&&(bout||lg)?'':`（${CHARS[p.char].name}）`}`,'t'+p.team));for(const [k,top] of [...cols.map(c=>[c[1],c[2]]),['guard'],['kills'],['deaths'],['damage'],['heal']])tr.append(el('td',(top?.includes(p.id)?'最多 ':'')+p[k].toLocaleString()));return tr;}));
}
for(const b of document.querySelectorAll('[data-vote]'))b.onclick=()=>{const v=b.dataset.vote;if(v==='leave'){leave();return;}voted=v;link?.send({t:'vote',v});};
function drawVotes(){if(room.phase!=='result'||!voted){$('votes').textContent='';return;}const n=Object.values(room.votes).filter(v=>v!=='leave').length;$('votes').textContent=`${n}人が選びました。全員がそろうと始まります。`;}

function banner(text,sec){$('banner').textContent=text;bannerUntil=performance.now()+sec*1000;}
const set=(id,t)=>{const e=$(id);if(e.textContent!==t)e.textContent=t;};
function hud(){
 const v=game.view,m=game.meta,rule=ruleOf(m),soccer=m.mode==='ball',over=v.ph==='overtime',clock={phase:v.ph,bellUntil:v.bu,first:m.first};
 set('s0',String(v.sc[0]));set('s1',String(v.sc[1]));const left=Math.max(0,Math.ceil((over?v.ot+ticks(soccer?BALL.overtime:OVERTIME)-(v.k-v.st):ticks(rule.time)-(v.k-v.st))/TICK));set('clock',`${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}`);set('goal',over?'延長':`${rule.target}点先取`);
 const open=openWindows(clock,v.k),turn=ticks(WINDOW.cycle)-v.k%ticks(WINDOW.cycle),soon=!over&&turn<=ticks(WINDOW.warn);renderer.open=open;
 // 5秒前から次の窓口を予告する。
 const base=(Math.floor(v.k/ticks(WINDOW.cycle))+m.first)%2;renderer.soon=soon?1-base:-1;
 const labels=game.map.windows.map((w,i)=>[w.name+(open[i]?' 営業中':renderer.soon===i?` あと${Math.ceil(turn/TICK)}秒`:' 閉店'),open[i]?'on':renderer.soon===i?'soon':'']);if(renderer.flip)labels.reverse();const key=labels.join();if(hud.key!==key){hud.key=key;$('gates').replaceChildren(...labels.map(([t,c])=>el('span',t,c)));}
 if(soccer){const wait=v.h-v.k;if(wait>0&&wait<=ticks(1.2)&&v.ph!=='end')banner('まもなく開始',.2);}
 const p=game.self(),c=p&&CHARS[game.info[p.id].char];if(p?.alive){const has=v.ball?.o===p.id;set('attacklabel',has?'シュート':'攻撃');$('attack').classList.toggle('ball',has);const s=$('super'),full=p.sup>=c.charge;s.style.setProperty('--c',full?100:p.sup/c.charge*100);s.classList.toggle('full',full);const G=$('gadget'),wait=Math.max(0,p.g-v.k),gc=ticks(c.gadget.cool);G.style.setProperty('--c',(1-wait/gc)*100);G.disabled=wait>0||has;set('gadgetlabel',wait>0?String(Math.ceil(wait/TICK)):c.alt?(p.fx&8192?'近接へ':c.alt.weapon+'へ'):c.gadget.name);G.classList.toggle('lucky',!!c.gadget.every&&!wait&&v.k>=p.ro);set('superlabel',has?'強シュート':'必殺');
  const near=m.bellOn&&!v.be[game.team]&&v.ph==='play'&&v.k>=v.bu&&dist(p,game.map.bells[game.team])<=BELL.radius;$('bell').hidden=!near||input.device==='mouse';if(near&&input.device==='mouse'&&performance.now()>bannerUntil)banner('Eを長押しでベル（両方の窓口が開く）',.3);}
 else if(p&&performance.now()>bannerUntil-50&&v.ph!=='end')banner(`復活まで ${Math.max(0,Math.ceil((p.back-v.k)/TICK))}`,.2);
 if(performance.now()>bannerUntil)set('banner','');
 const sorted=frames.slice(-300).sort((a,b)=>a-b);if(!hud.at||performance.now()-hud.at>500){hud.at=performance.now();set('net',(sorted.length?`${Math.round(1000/(sorted[sorted.length>>1]||16))}fps`:'')+(rtt===null?'':`　通信${Math.round(rtt)}ms`));}
}
function events(){
 for(const e of game.events.splice(0)){
  const mine=e.id===game.me,team=e.team===game.team,name=game.info[e.id]?.name;
  if(e.type==='fire'){const type=CHARS[game.info[e.id]?.char]?.attack.type;const who=game.info[e.id]?.char,gun=type!=='slash'||game.view.players.find(p=>p.id===e.id)?.fx&8192;if(type==='snipe')sfx.play('snipe',60);else if(gun)sfx.play('shot_'+who,60);}
  else if(e.type==='swing'){sfx.play('swing',60);const reach=CHARS[game.info[e.id].char].range*.9;for(let i=-2;i<3;i++)renderer.burst(e.x+Math.cos(e.a+i*.25)*reach,e.y+Math.sin(e.a+i*.25)*reach,'#fffdf4',2,1);}
  else if(e.type==='hit'){const by=e.by===game.me;sfx.play(mine?'hurt':by?'hit':'far');if(mine||by)renderer.number(e.x,e.y,String(e.damage)+(e.far&&mine?'　この距離で':e.blame?'　お前のせい':''),mine?'#ff8a70':'#fff');renderer.burst(e.x,e.y,mine?'#ff8a70':'#fff2b8',5);if(mine){haptic(20);if(prefs.shake)renderer.shake=Math.min(.35,renderer.shake+.1);}}
  else if(e.type==='gadget'){sfx.play('gadget');renderer.number(e.x,e.y,e.name,'#b8f59a');if(e.r)renderer.burst(e.x,e.y,'#b8f59a',20,5);}
  else if(e.type==='rise'){if(mine){sfx.play('charged',150);renderer.number(e.x,e.y,e.n===5?'エスカレーション最大！':`エスカレーション${e.n}`,'#ffd84a');}}
  else if(e.type==='taunt'){sfx.play('block');renderer.number(e.x,e.y,'弱くない？','#ffd84a');renderer.burst(e.x,e.y,'#f07f2e',22,5);}
  else if(e.type==='heal'){sfx.play('heal',150);if(e.n>=50)renderer.number(e.x,e.y,'＋'+e.n,'#b8f59a');}
  else if(e.type==='share'){renderer.burst(e.x,e.y,'#ffd23f',10,3);}else if(e.type==='back'){sfx.play('charged',200);renderer.number(e.x,e.y,'復帰します','#b8f59a');}
  else if(e.type==='home'){sfx.play('dash');renderer.burst(e.x,e.y,'#ffd84a',10,3);renderer.burst(e.tx,e.ty,'#ffd84a',14,4);renderer.number(e.tx,e.ty,'帰還','#ffd84a');}else if(e.type==='stay'&&mine)banner('持ち物があるので帰れない',.9);
  else if(e.type==='deny'&&mine){sfx.play('deny');banner('ここには置けない',.9);}
  else if(e.type==='empty'&&mine)sfx.play('empty',250);else if(e.type==='pick'&&mine)sfx.play('pick');
  else if(e.type==='deposit'){sfx.play(team?'deposit':'lost');renderer.number(e.x,e.y,`＋${e.n}`,'#ffd84a');renderer.burst(e.x,e.y,'#ffd84a',18,4);banner(`${TEAMS[e.team].mark} ${name}が${e.n}枚入金`,1.4);}
  else if(e.type==='block'){sfx.play('block');renderer.number(e.x,e.y,'阻止','#fff');}
  else if(e.type==='bell'){sfx.play('bell');banner(`${TEAMS[e.team].mark} ${name}がベル！ 両窓口が開いた`,1.8);}
  else if(e.type==='window')sfx.play('window');else if(e.type==='boom'||e.type==='tri'){sfx.play('boom');renderer.burst(e.x,e.y,e.type==='tri'?'#ffd84a':'#fffdf4',14,4);}
  else if(e.type==='break'){sfx.play('smash',60);renderer.burst(e.x,e.y,'#e39a3b',10,4);}
  else if(e.type==='rail'){sfx.play('rail');renderer.beam(e);if(prefs.shake)renderer.shake=.45;if(e.n)renderer.number(e.x,e.y,'払い戻し！','#ffd84a');}
  else if(e.type==='dash')sfx.play('dash');else if(e.type==='super'){sfx.play('super');renderer.number(e.x,e.y,e.name,'#ffd84a');renderer.burst(e.x,e.y,CHARS[game.info[e.id].char].color,26,6);if(mine&&prefs.shake)renderer.shake=Math.max(renderer.shake,.22);}
  else if(e.type==='charged'&&mine)sfx.play('charged');else if(e.type==='down'){sfx.play('down');renderer.burst(e.x,e.y,'#fff',22,5);}
  else if(e.type==='overtime')banner(game.meta.mode==='ball'?'延長　壁が消えた！ 次の1点で決まる':'延長　金の伝票を先に届けろ',2.8);
  else if(e.type==='kick'){sfx.play('kick');renderer.burst(e.x,e.y,e.power?'#ffd84a':'#e9f7d5',e.power?16:6,e.power?5:3);if(e.power&&prefs.shake)renderer.shake=.2;}
  else if(e.type==='bounce')sfx.play('bounce',80);else if(e.type==='grab'){sfx.play('pick');if(mine){haptic(15);banner('相手ゴールへ！',1);}}
  else if(e.type==='go')sfx.play('go');else if(e.type==='goal'){sfx.play('goal');renderer.burst(e.x,e.y,'#ffd84a',40,8);renderer.burst(e.x,e.y,e.team?'#1d4fa8':'#d93a24',40,8);if(prefs.shake)renderer.shake=.5;banner(`${TEAMS[e.team].mark} ゴール！　${name}`,2.2);}
 }
}
function read(){
 const self=game.players().find(p=>p.id===game.me&&p.x!==undefined),c=armOf(game.info[game.me].char,self?.fx&8192),i=input.read({pointer:input.device==='mouse'&&renderer.focus?renderer.pointer(input.mouse.x,input.mouse.y):null,self,flip:game.team===1,ranges:{fire:c.range,sup:c.super.range}}),holding=game.view.ball?.o===game.me;
 // 発射音だけは確定を待たずに鳴らす。命中はサーバーの結果で鳴らす。
 const p=game.self();if(i.fire&&p?.alive){if(holding||game.frozen){}else if(p.ammo>=1&&p.cool<=2){}else if(p.ammo<1)sfx.play('empty',300);}return i;
}
function aim(){
 const q=renderer.shown?.find(x=>x.id===game.me&&x.x!==undefined),s=game.team===1?-1:1,walk=input.walk(),go={mx:walk.x*s,my:walk.y*s};
 if(input.aim){const c=armOf(game.info[game.me]?.char??'vdk',q?.fx&8192),r=input.aim.key==='sup'?c.super.range:c.range;return {x:input.aim.x*s*r,y:input.aim.y*s*r,key:input.aim.key,...go};}
 if(input.device==='mouse'&&game.me!==null){const p=renderer.pointer(input.mouse.x,input.mouse.y);if(p&&q)return {x:p.x-q.x,y:p.y-q.y,key:'fire',...go};}return null;
}
function frame(now){
 requestAnimationFrame(frame);const dt=Math.min(.1,Math.max(.001,(now-lastFrame)/1000));frames.push(now-lastFrame);if(frames.length>1800)frames.shift();lastFrame=now;
 if(!game||$('game').hidden||!game.view)return;
 game.update(dt,read);hud();renderer.draw(dt,aim());events();
}
requestAnimationFrame(frame);
// 記録票に書く計測値を開発者ツールから読むための窓口。
window.kesoArena={get game(){return game;},stats(){const p95=a=>a.length?[...a].sort((x,y)=>x-y)[Math.floor(a.length*.95)]:null;return {frameP95:p95(frames),correctionP95:p95(game?.corrections??[]),rtt};}};
