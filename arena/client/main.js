import {tapButtons} from './tap.js';
import {armOf,CHARS,CHAR_IDS,MODES,MAPS,ROTATE,mapAt,BALL,COMBAT,ruleOf,TEAMS,TICK,ticks} from '../shared/config.js';
import {dist} from '../shared/geometry.js';
import {localLink,socketLink,soloLink} from './link.js';
import {createPurse} from './purse.js';
import {ACTIONS,ICONS,STAMPS,UI,icon} from './icons.js';
import {lineFor} from './lines.js';
import {PAY,FIRST} from '../shared/pay.js';
import {Game} from './game.js';
import {ORDERS,cleanOrder} from '../shared/cpu.js';
import {readRates,applyRate,skillOf,SERIOUS} from '../shared/rating.js';
import {DEMOS,demoName,handAt} from '../shared/demo.js';
import {cleanTrio} from '../shared/duel.js';
import {Input} from './input.js';
import {Renderer} from './render.js';
import {portraits} from './models.js';
import {ROAD,costOf,STEPS,isFirst,canRecruit,SPIN,PRIZES,spin,STARTERS,readRoster,applyScout,aimAt,recruit,cleanOpen} from '../shared/roster.js';
import {ALT,RARE,SKINS,PRICE,RATE,GEM_MIN,gemsOf,owns,wearing,skinName} from '../shared/skins.js';
import {levelOf} from '../shared/level.js';
import * as sfx from './sfx.js';
import * as music from './music.js';
import {COMMANDS,STOCK,cleanKeys,bind,usable,keyName,actionOf} from './keys.js';
import {REWARDS,TIERS,TITLES,TITLE_AT,bestIn,readBook,applyMatch,total,career,tierOf} from '../shared/trophies.js';

const $=id=>document.getElementById(id),KEY='keso-arena-v1';
const prefs={char:'vdk',name:'',volume:50,music:40,padsize:100,padlift:0,lefty:false,shake:true,buzz:true,low:false,meter:false,chat:true,talk:true,learned:false,homed:false,keys:null,marks:{},cross:true,mode:'ball',trio:[...STARTERS],orders:{}};
try{Object.assign(prefs,JSON.parse(localStorage.getItem(KEY)??'{}'));}catch{}
prefs.keys=cleanKeys(prefs.keys);prefs.marks={...prefs.marks};if(!CHARS[prefs.char])prefs.char='vdk';prefs.trio=cleanTrio(prefs.trio);
// wish は本人が最後に組んだ3人。仲間の記録が届くまで使えない人がいても、ここは書き換えない。
let wish=[...prefs.trio],seated=false;
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify({...prefs,trio:wish}));}catch{}};
let waiting=null;
const show=id=>{$('plans').hidden=true;if(id!=='menu'&&waiting)listen(null);if(id==='title')callHome();if(id==='result')music.scene('rest',2600);else if(id!=='game')music.scene(id==='match'&&$('match').classList.contains('drafting')?'pick':'theme');for(const s of ['title','roster','record','modesel','gacha','friends','live','wider','menu','match','lobby','game','result'])$(s).hidden=s!==id;if(id==='roster')hang();};
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const haptic=n=>{if(prefs.buzz&&!game?.meta.demo)try{navigator.vibrate?.(n);}catch{}};

// トロフィーとレートはこの端末だけの記録。読めなかった時は、元の記録を上書きしない。
function vault(key,read){const v={value:read(null),ok:true,load(){try{const t=localStorage.getItem(key);v.value=read(t===null?null:JSON.parse(t));v.ok=true;}catch{v.ok=false;}},save(x){v.value=x;if(v.ok)try{localStorage.setItem(key,JSON.stringify(x));}catch{v.ok=false;}}};v.load();return v;}
const book=vault('keso-arena-trophies-v1',readBook),rates=vault('keso-arena-rates-v1',readRates),roster=vault('keso-arena-roster-v1',raw=>readRoster(raw,book.value));
prefs.trio=cleanOpen(prefs.trio,roster.value.open);
// KPつきで遊ぶ間、仲間はサーバーの記録を使う。端末の記録には触れない。
const purse=createPurse(()=>{if(purse.on&&purse.roster){Object.assign(roster,{value:purse.roster,ok:true,load(){},save(){}});Object.assign(book,{value:readBook(purse.roster.book),ok:true,load(){},save(){}});
 // 開いて最初の1回は、別の端末で使った分も含めて、直前の試合の3人に戻す。
 if(!seated){seated=true;const t=purse.roster.team;if(Array.isArray(t)&&t.length===3){wish=cleanTrio(t);prefs.char=wish[0];save();}}
 prefs.trio=cleanOpen(wish,roster.value.open);}pick();}),paying=()=>purse.on&&!!server;
/** 1試合に1回だけ数える。別の画面で増えた分を消さないよう、直前に読み直す。 */
function score(outcome,quit=false){
 if(!game||game.scored||game.me===null)return null;game.scored=true;for(const v of [book,rates,roster])if(v.ok)v.load();
 // KPつきで遊ぶ間、トロフィーはサーバーが数える。
 const t=purse.on?{book:book.value,change:{}}:applyMatch(book.value,game.info[game.me].char,game.meta.mode,outcome,versusOf(game.team));book.save(t.book);const x=purse.on?{change:null}:applyScout(roster.value,quit?'quit':outcome);if(!purse.on)roster.save(x.roster);let rate=null;
 if(bout){const x=applyRate(rates.value,bout.mode,bout.kind,outcome,bout.foe);rates.save(x.rates);rate=x.change;}
 pick();return {...t.change,rate,scout:x.change};
}
const versusOf=team=>{if(game.meta.players.some(p=>p.team!==team&&!p.cpu))return 'human';if(!bout)return room?.config.level??'easy';if(bout.kind==='cpu'&&game.info[game.me]&&book.value[game.info[game.me].char][game.meta.mode].n>=SERIOUS)return 'hard';const k=skillOf(bout.foe);return k<.34?'easy':k<.8?'normal':'hard';};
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
 const W=innerWidth,was=turned;let H=innerHeight;
 // ホーム画面から開いたiPhoneは、時計の帯の分だけ高さを短く伝えてくる。そのままだと端に空きが出るので、画面の高さに合わせる。
 if(navigator.standalone&&H>W&&screen.height>H&&screen.height-H<80)H=screen.height;document.documentElement.style.height=document.body.style.height=H===innerHeight?'':H+'px';
 // 広げた所には背景だけを置く。ボタンは、元から見えていた範囲に残す。
 if(H===innerHeight)app.style.removeProperty('--sr');else app.style.setProperty('--sr',H-innerHeight+'px');turned=matchMedia('(pointer:coarse)').matches&&H>W;if(was!==turned)input.reset();document.body.classList.toggle('turned',turned);
 app.style.width=(turned?H:W)+'px';app.style.height=(turned?W:H)+'px';const w=turned?H:W,h=turned?W:H,B=document.body.classList;B.toggle('short',h<520);B.toggle('tiny',h<345);B.toggle('narrow',w<760);offerWide();if(renderer?.game)renderer.resize();
}
// ブラウザの帯で画面が狭い時だけ、広げ方を案内する。
// PCでは、同じボタンがその場で全画面と元の大きさを切り替える。試合中も左上に出す。
const desk=()=>!matchMedia('(pointer:coarse)').matches&&!!document.fullscreenEnabled&&!matchMedia('(display-mode:standalone)').matches;
function offerWide(){
 const pc=desk(),on=!!document.fullscreenElement;$('gamefull').hidden=!pc;
 if(pc){const key=actionOf(prefs.keys,'KeyF')?'':'（F）',say=(on?'元の大きさに戻す':'全画面にする')+key;for(const id of ['full','gamefull']){const b=$(id);b.hidden=false;b.innerHTML=icon(on?UI.shrink:UI.full);b.title=say;b.setAttribute('aria-label',say);}$('homecall').hidden=true;return;}
 $('full').hidden=!matchMedia('(pointer:coarse)').matches||matchMedia('(display-mode:standalone)').matches||matchMedia('(display-mode:fullscreen)').matches||!!navigator.standalone||!!document.fullscreenElement||self!==top;callHome();
}
// 1試合終えた人に1回だけ、ホーム画面への追加をすすめる。閉じたら、もう出さない。案内は右上のボタンからいつでも開ける。
function callHome(){$('homecall').hidden=desk()||$('full').hidden||prefs.homed||!CHAR_IDS.some(id=>Object.values(book.value[id]??{}).some(m=>m?.n>0));}
const local=e=>turned?{x:e.clientY,y:innerWidth-e.clientX}:{x:e.clientX,y:e.clientY};
const input=new Input($('game'),{haptic,local,lefty:()=>prefs.lefty,binds:()=>prefs.keys,superReady:()=>$('super').classList.contains('full')});
addEventListener('resize',orient);document.addEventListener('fullscreenchange',orient);orient();
async function swapFull(){try{document.fullscreenElement?await document.exitFullscreen():await document.documentElement.requestFullscreen({navigationUI:'hide'});}catch{}}
addEventListener('keydown',e=>{if(e.code!=='KeyF'||e.repeat||e.ctrlKey||e.metaKey||e.altKey||waiting||!desk()||actionOf(prefs.keys,'KeyF')||e.target.matches?.('input:not([type=checkbox]):not([type=range]),select,textarea'))return;e.preventDefault();swapFull();});
async function wide(){if(!matchMedia('(pointer:coarse)').matches)return;try{await document.documentElement.requestFullscreen?.({navigationUI:'hide'});await screen.orientation?.lock?.('landscape');}catch{}}

// 設定
function apply(){sfx.setVolume(prefs.volume/100);music.setVolume(prefs.music/100);const r=document.documentElement.style;r.setProperty('--pad',prefs.padsize/100);r.setProperty('--lift',prefs.padlift+'px');$('pads').classList.toggle('lefty',prefs.lefty);}
for(const k of ['volume','music','padsize','padlift','name','lefty','shake','buzz','low','meter','chat','talk','cross']){const e=$(k),box=e.type==='checkbox';box?e.checked=prefs[k]:e.value=prefs[k];e.addEventListener('input',()=>{prefs[k]=box?e.checked:e.type==='range'?Number(e.value):e.value;apply();save();});}
apply();

// キャラ選択。攻撃の形を小さな図で見せる。左が自分、右が相手。
const SHAPES={
 burst:'<circle cx="30" cy="14" r="3.5"/><circle cx="45" cy="14" r="3.5"/><circle cx="60" cy="14" r="3.5"/>',fan:'<path d="M14 14 66 2V26Z" opacity=".35"/><circle cx="60" cy="5" r="3"/><circle cx="62" cy="14" r="3"/><circle cx="60" cy="23" r="3"/>',
 slash:'<path d="M14 14 32 2A22 22 0 0 1 32 26Z"/>',dual:'<path d="M14 14 28 4A17 17 0 0 1 28 24Z"/><path d="M40 12h26v4H40Z"/>',wave:'<path d="M24 5q8 9 0 18M38 4q9 10 0 20M52 3q10 11 0 22" fill="none" stroke-width="4"/><path d="M68 9v10M63 14h10" stroke-width="3"/>',
 single:'<path d="M14 13h38v2H14Z"/><circle cx="62" cy="14" r="9" opacity=".4"/><circle cx="62" cy="14" r="4"/>',blast:'<circle cx="54" cy="14" r="12" opacity=".4"/><circle cx="54" cy="14" r="5"/>',
 lob:'<path d="M14 18Q36 -8 58 18" fill="none" stroke-width="2.5" stroke-dasharray="4 3"/><ellipse cx="60" cy="20" rx="13" ry="6" opacity=".6"/><path d="M34 14h5v12h-5Z"/>',snipe:'<path d="M14 20h60v3H14Z"/><path d="M14 20Q42 -8 72 19" fill="none" stroke-width="2.5"/>'};
const shape=c=>{const s=document.createElement('div');s.className='shape';s.setAttribute('aria-hidden','true');s.innerHTML=`<svg viewBox="0 0 80 28"><circle cx="8" cy="14" r="5"/>${SHAPES[c.alt?'dual':c.attack.fan?'fan':c.attack.type]}</svg>`;return s;};
const isOpen=id=>roster.value.open.includes(id);
const cards=ROAD.map(id=>{const c=CHARS[id],b=el('button',undefined,'char');b.type='button';const cv=el('canvas'),tr=el('div',undefined,'tr');b.dataset.char=id;b.style.setProperty('--look',c.color);b.append(cv,el('b',c.name),shape(c),el('span',c.weapon),tr);b.onclick=()=>{const T=prefs.trio,i=T.indexOf(id);swap=false;prefs.char=id;$('detail').scrollTop=0;save();pick();};$('chars').append(b);$('mychar').append(new Option(c.name,id));return [id,b,cv,tr];});
for(const [id,m] of Object.entries(MODES)){const b=el('button');b.type='button';b.setAttribute('role','radio');b.dataset.mode=id;const cv=el('canvas'),info=el('div');b.style.setProperty('--mode',m.color);info.append(el('b',m.name),el('span',m.lead),el('em','','place'),el('small',undefined,'rate'));b.append(cv,info,el('small','','next'),el('small','','until'));b.onclick=()=>{prefs.mode=id;save();pick();sfx.play('pick');show('title');};$('modes').append(b);$('rmode').append(new Option(m.name,id));}
if(!MODES[prefs.mode])prefs.mode='ball';
// 性能画面。強さの数字は出さず、遊び方と技だけを見せる。
const seat=()=>isOpen(prefs.char)?prefs.char:prefs.trio[0]??STARTERS[0];
/** チームの入れ替え。だれが抜けるかは、必ず遊ぶ人が選ぶ。 */
let swap=false;
function trioButton(id){
 if(!isOpen(id))return [];const T=prefs.trio;if(T.includes(id)){swap=false;return [el('p','チームに入っている','inteam')];}
 const join=i=>{T.splice(i,i<T.length?1:0,id);wish=[...T];swap=false;save();sfx.play('pick');pick();};
 if(!swap){const b=el('button','チームに入れる','go');b.type='button';b.id='take';b.onclick=()=>{if(T.length<3)join(T.length);else{swap=true;pick();$('swap').querySelector('button').focus({preventScroll:true});}};return [b];}
 const box=el('div',undefined,'');box.id='swap';const row=el('div'),no=el('button','やめる','plain');no.type='button';no.onclick=()=>{swap=false;pick();};
 row.append(...T.map((x,i)=>{const b=el('button'),cv=mug(x);b.type='button';b.style.setProperty('--look',CHARS[x].color);b.setAttribute('aria-label',`${CHARS[x].name}と交代する`);b.append(cv,el('span',CHARS[x].name));b.onclick=()=>join(i);return b;}));
 box.append(el('b','だれと交代する？'),row,no);return [box];
}
// キャラの絵。スキンごとに一度だけ描いて使い回す。who は、自分の仲間ならID、試合の中の人ならその人の情報。
const arts=new Map(),wear=id=>purse.on?wearing(roster.value)[id]??null:null,skinOf=w=>typeof w==='string'?wear(w):w.skin??null,charOf=w=>typeof w==='string'?w:w.char;
/** list: [キャラ, スキン, 全身か]。まだない絵だけをまとめて描く。 */
function warm(list){for(const hero of [true,false]){const miss=list.filter(x=>!!x[2]===hero&&!arts.has(x.join()));const jobs=[...new Map(miss.map(x=>[x.join(),x])).entries()].map(([k,[id,skin]])=>{const cv=el('canvas');arts.set(k,cv);return [id,cv,skin];});if(jobs.length)portraits(jobs,hero);}}
function art(who,hero=true){const x=[charOf(who),skinOf(who),hero];warm([x]);return arts.get(x.join());}
const copy=(cv,src)=>{cv.width=src.width;cv.height=src.height;if(src.width)cv.getContext('2d').drawImage(src,0,0);};
const paint=(cv,id)=>{const src=art(id);cv.width=400;cv.height=460;if(src.width===400)cv.getContext('2d').drawImage(src,0,0);};
// 味方への立ち回りの指定。キャラごとに覚えておく。
const PLANS={auto:['おまかせ','状況を見て自分で動く','M12 32a16 16 0 0 1 28-9M40 10v13H27M44 32a16 16 0 0 1-28 9M16 54V41h13'],push:['突っ込む','前に出て敵に向かう','M28 52V14M14 27l14-14 14 14'],side:['サイド','横から回ってパスを待つ','M26 52C4 46 4 24 16 15M4 20l13-7 4 14M40 34h10M40 44h10'],guard:['守る','味方と上がり、取られたら戻る','M28 8l18 7v14c0 12-8 19-18 24C18 48 10 41 10 29V15z'],near:['いっしょに','あなたのそばで戦う','M18 24a7 7 0 1 0 0-14 7 7 0 0 0 0 14M6 48c0-22 24-22 24 0M39 29a6 6 0 1 0 0-12 6 6 0 0 0 0 12M34 48c0-4 0-8-2-11 8-8 18-2 18 11']};
const orderOf=id=>cleanOrder(prefs.orders?.[id]),planIcon=k=>{const i=el('i',undefined,'plan');i.innerHTML=`<svg viewBox="0 0 56 60" aria-hidden="true"><path d="${PLANS[k][2]}"/></svg>`;return i;};
function planButton(id,done){const k=orderOf(id),b=el('button',undefined,'order');b.type='button';b.append(planIcon(k),el('span',PLANS[k][0]));b.setAttribute('aria-label',`${CHARS[id].name}の立ち回り：${PLANS[k][0]}。変える`);b.onclick=e=>{e.stopPropagation();sfx.play('pick');askPlan(id,done);};return b;}
/** 立ち回りを選ぶ窓。選んだらすぐ閉じる。 */
function askPlan(id,done){
 const box=$('plans'),row=el('div'),h=el('h2'),no=el('button','×','shut');no.type='button';no.setAttribute('aria-label','閉じる');no.onclick=()=>{sfx.play('back');box.hidden=true;};h.append(mug(id),`${CHARS[id].name}の立ち回り`);row.setAttribute('role','radiogroup');
 row.append(...ORDERS.map(k=>{const b=el('button');b.type='button';b.setAttribute('role','radio');b.setAttribute('aria-checked',k===orderOf(id));b.append(planIcon(k),el('b',PLANS[k][0]),el('span',PLANS[k][1]));b.onclick=()=>{prefs.orders={...prefs.orders,[id]:k};save();sfx.play('pick');box.hidden=true;done(k);};return b;}));
 box.replaceChildren(h,no,row);box.hidden=false;row.querySelector('[aria-checked=true]').focus({preventScroll:true});
}
/** ロビーの真ん中に立つ3人。押すと先頭に来て、先頭の人を押すとその人の画面へ。 */
function stand(){
 const T=prefs.trio,lead=T.includes(prefs.char)?prefs.char:T[0],rest=T.filter(id=>id!==lead);
 $('stand').replaceChildren(...[rest[0],lead,rest[1]].filter(Boolean).map(id=>{const b=el('div',undefined,id===lead?'hero lead':'hero'),cv=el('canvas'),n=book.value[id][prefs.mode].n,p=el('span',undefined,'plate'),t=el('em');b.setAttribute('role','button');b.tabIndex=0;b.onkeydown=e=>{if(e.target===b&&(e.key==='Enter'||e.key===' ')){e.preventDefault();b.click();}};b.style.setProperty('--look',CHARS[id].color);t.append(cup(tierOf(n)),String(n));p.append(el('b',CHARS[id].name),t);paint(cv,id);b.append(cv,p);if(id!==lead){const o=planButton(id,()=>stand());b.append(o);}b.onclick=()=>{sfx.play('pick');if(id===lead){pick();show('roster');}else{prefs.char=id;save();pick();}};return b;}));
}
/** 左のボタンの絵。仲間の顔をそのまま切り抜いて使う。 */
function faces(){
 for(const id of ['seek','play']){const b=$(id);b.querySelector('.first')?.remove();if(purse.on&&purse.debutLeft)b.append(el('small',`最初の1勝 +${purse.debutLeft.toLocaleString()}`,'first'));else if(purse.on&&prefs.trio.some(x=>!purse.firsts.includes(x)))b.append(el('small',`初勝利 +${FIRST.toLocaleString()}`,'first'));}
 const T=prefs.trio,draw=(b,ids)=>{const cv=b.querySelector('canvas')??b.insertBefore(el('canvas'),b.firstChild);cv.width=ids.length*96+44;cv.height=150;const c=cv.getContext('2d');ids.forEach((id,i)=>{const src=art(id);if(src.width===400)c.drawImage(src,60,40,280,280,i*96-10,i%2?0:10,150,150);});};
 draw($('tochars'),[T[1]??T[0],T[0]]);draw($('tofriends'),[T[2]??T[0],T[1]??T[0]]);
}
function detail(){
 const c=CHARS[prefs.char],kit=el('dl');
 for(const [kind,k,note] of [[c.alt?'近接':'攻撃',c.attack,''],...(c.alt?[[c.alt.weapon,c.alt.attack,'']]:[]),['ウルト',c.super,`命中${c.charge}回`],['ガジェット',c.gadget,`${c.gadget.cool}秒`],['特性',c.trait,'']]){const d=el('div'),key=k===c.attack?'attack':k===c.alt?.attack?'alt':kind==='ウルト'?'super':kind==='ガジェット'?'gadget':'trait';d.innerHTML=icon(kind==='ウルト'||kind==='ガジェット'?ICONS[prefs.char][+(kind==='ガジェット')]:kind==='特性'?UI.chars:ACTIONS.aim);d.className=kind==='ウルト'?'u':kind==='ガジェット'?'g':kind==='特性'?'p':'a';d.append(el('dt',`${kind}　${k.name}${note?`（${note}）`:''}`),el('dd',k.text));{const b=el('button','▶ お手本','show');b.type='button';b.setAttribute('aria-label',`${k.name}のお手本を見る`);d.append(b);d.onclick=()=>demo(prefs.char,key);}kit.append(d);}
 const h=el('h2',`${c.name}　${c.title}`),kind=el('p',`武器：${c.weapon}　難しさ ${'★'.repeat(c.hard)}${'☆'.repeat(3-c.hard)}`,'about'),rec=book.value[prefs.char],b=rec[prefs.mode],t=tierOf(b.n),tr=el('div',undefined,'mine'),names=el('ul');
 tr.append(el('span',MODES[prefs.mode].name),cup(t),el('b',b.n.toLocaleString()),el('strong',TIERS[t].name),...ladder(b.n),el('small',`最高${b.best}　${b.win}勝${b.lose}敗${b.streak>1?`　${b.streak}連勝中`:''}`));
 if(purse.on){const next=Object.entries(REWARDS).find(([at])=>bestIn(rec)<at);if(next)tr.append(el('strong',`次のごほうび：${next[0]}で ＋${next[1].toLocaleString()} KP`,'next'));}
 TITLES[prefs.char].forEach((name,i)=>{const at=TITLE_AT[i],got=bestIn(rec)>=at;names.append(el('li',got?name:`${at}で称号`,got?'got':''));});tr.append(names);
 $('detail').style.setProperty('--look',c.color);for(const m of Object.keys(MODES))if(m!==prefs.mode){const o=el('p',undefined,'other');o.append(`${MODES[m].name}　`,cup(tierOf(rec[m].n)),` ${rec[m].n}`);tr.append(o);}
 const go=el('button','訓練場でためす','go alt');go.type='button';go.id='try';go.onclick=()=>drill(prefs.char);const look=el('button','お手本を見る','go alt'),tries=el('div',undefined,'tries');look.type='button';look.id='look';look.onclick=()=>demo(prefs.char,'attack');tries.append(look,go);
 $('detail').replaceChildren(h,el('p',c.play,'play'),tries,...trioButton(prefs.char),...scoutBox(prefs.char),...closet(prefs.char),kind,kit,...(c.skill?[el('p','むずかしい所：'+c.skill,'about')]:[]),tr);hang();
}
// 着替え。見た目だけが変わる。絵は、キャラ画面を開いている時だけ描く。
let sold=null;
function closet(id){
 if(!purse.on||!isOpen(id))return [];const r=roster.value,now=wear(id),box=el('div',undefined,'closet'),row=el('div');
 for(const s of [null,...SKINS]){
  const has=!s||owns(r,id,s),on=s===now,b=el('button',undefined,on?'on':has?'':'lock');b.type='button';b.dataset.skin=s??'';b.disabled=on||!has&&s!=='alt';const note=on?'着ている':has?'着る':'';
  const t=el('span',note);if(!has&&s==='alt')t.append(el('i',undefined,'gem'),String(PRICE));else if(!has)t.textContent='限定';b.append(el('canvas'),el('b',skinName(id,s)),t);b.setAttribute('aria-label',`${skinName(id,s)}　${!has?s==='alt'?`ケソ玉${PRICE}個`:RARE[s].text:note}`);
  b.onclick=async()=>{if(!has){askBuy(id);return;}b.disabled=true;const e=await purse.ask('wear',{char:id,skin:s});sold=e||null;if(!e)sfx.play('pick');pick();};row.append(b);
 }
 box.append(el('b','着替え'),row,el('small',sold??`シルバー＝${RARE.silver.text}　ゴールド＝${RARE.gold.text}`,sold?'bad':''));sold=null;return [box];
}
function hang(){const id=prefs.char,all=[...document.querySelectorAll('.closet button')];if(!all.length||$('roster').hidden)return;warm(all.map(b=>[id,b.dataset.skin||null,true]));for(const b of all){const cv=b.querySelector('canvas'),src=art({char:id,skin:b.dataset.skin||null});cv.width=300;cv.height=370;if(src.width===400)cv.getContext('2d').drawImage(src,50,75,300,370,0,0,300,370);}}
/** 確かめてから払う小さな窓。やり直しても二重に払わないよう、交換には1回ごとの印を付ける。 */
function sure(title,lines,yes,act){
 const box=$('sure'),go=el('button',yes,'go'),no=el('button','やめる','plain'),row=el('div'),note=el('p','','bad');go.type=no.type='button';no.onclick=()=>{box.hidden=true;};
 go.onclick=async()=>{go.disabled=no.disabled=true;note.textContent='';const e=await act();go.disabled=no.disabled=false;if(e){note.textContent=e;return;}box.hidden=true;sfx.play('promote');};
 row.append(no,go);box.replaceChildren(el('b',title),...lines,note,row);box.hidden=false;go.focus({preventScroll:true});
}
function askBuy(id){const has=gemsOf(roster.value);if(has<PRICE){askGem(Math.max(GEM_MIN,PRICE-has));return;}sure(`${CHARS[id].name}の${ALT[id].name}`,[el('p',`ケソ玉${PRICE}個を使う。強さは変わらない。`)],'買って着る',()=>purse.ask('skin',{char:id}));}
function askGem(need=0){
 if(!purse.on)return;const most=Math.floor(purse.balance/RATE),list=[...new Set([need,100,300,1000].filter(Boolean))].sort((a,b)=>a-b),pickRow=el('div',undefined,'amounts'),say=el('p');let n=need||300,op=crypto.randomUUID();
 const draw=()=>{for(const b of pickRow.children)b.setAttribute('aria-pressed',Number(b.dataset.n)===n);say.textContent=`${(n*RATE).toLocaleString()} KP を使って、ケソ玉${n.toLocaleString()}個にする。ケソ玉はKPに戻せない。`;};
 for(const x of list){const b=el('button');b.type='button';b.dataset.n=x;b.disabled=x>most;b.append(el('i',undefined,'gem'),x.toLocaleString(),el('small',`${(x*RATE).toLocaleString()} KP`));b.onclick=()=>{n=x;op=crypto.randomUUID();draw();};pickRow.append(b);}
 draw();sure(need?`ケソ玉があと${need}個たりない`:'ケソ玉にかえる',[pickRow,say],'かえる',()=>purse.ask('gem',{n,op}));
}
// 解放の道。ねらう人を1人決め、試合でたまった点で仲間にする。
const gauge=(pt,cost)=>{const i=el('i',undefined,'ladder');i.style.setProperty('--v',Math.min(100,pt/cost*100)+'%');return i;};
const change=f=>{if(roster.ok)roster.load();const had=roster.value.open.length;roster.save(f(roster.value));if(roster.value.open.length>had)sfx.play('promote');pick();};
function scoutBox(id){
 if(isOpen(id))return [];const r=roster.value,cost=costOf(r),box=el('div',undefined,'scout'),full=canRecruit(r),b=el('button',full?'仲間にする':r.goal===id?'ねらっています':'この人をねらう','go');b.type='button';b.id='aim';b.disabled=!full&&(r.goal===id||isFirst(r));if(b.disabled&&isFirst(r))b.textContent='1試合やると選べる';
 b.onclick=async()=>{if(purse.on){b.disabled=true;const n=roster.value.open.length;await purse.aim(id);if(roster.value.open.length>n)sfx.play('promote');return;}change(q=>{const a=aimAt(q,id);return full?recruit(a):a;});};
 // 仲間が増えるほど、次に必要な点が上がる。先まで見せておく。
 const at=roster.value.open.filter(x=>ROAD.includes(x)).length-STARTERS.length,steps=el('ol',undefined,'steps');steps.setAttribute('aria-label','仲間に必要な点');STEPS.forEach((n,i)=>{const li=el('li',undefined,i<at?'done':i===at?'now':'');li.append(el('small',`${i+1}人目`),el('b',i<at?'済':n?String(n):'無料'));steps.append(li);});
 box.append(el('b','まだ仲間ではない'),steps,gauge(r.pt,cost),el('span',`スカウト ${Math.min(r.pt,cost)}/${cost}`),b);return [box];
}
function road(){
 const r=roster.value,box=$('road');box.hidden=!r.goal;if(!r.goal)return;const go=canRecruit(r);
 const cost=costOf(r);box.replaceChildren(el('b',isFirst(r)?go?'仲間を選べる！':'1試合で仲間を選べる':go?`${CHARS[r.goal].name}を仲間にできる！`:`次：${CHARS[r.goal].name}`),...(isFirst(r)?[]:[gauge(Math.min(r.pt,cost),cost||1)]));
}
function drawPurse(){
 {const r=roster.value,a=el('span'),b=el('span');a.append(el('i',undefined,'coin'),String(r.coin));b.append(el('i',undefined,'wildpt'),String(r.pt));$('money').replaceChildren(a,b);if(purse.on){const g=el('button');g.type='button';g.id='togem';g.append(el('i',undefined,'gem'),gemsOf(r).toLocaleString(),el('em','＋'));g.setAttribute('aria-label',`ケソ玉${gemsOf(r)}個。KPからかえる`);g.onclick=()=>{sfx.play('pick');askGem();};$('money').append(g);}}
 const box=$('purse');box.hidden=!purse.on&&!purse.note;if(box.hidden)return;if(!purse.on){box.replaceChildren(el('span',purse.note));return;}
 const left=roster.value.open.filter(id=>!purse.firsts.includes(id)).length;box.replaceChildren(el('b',`${purse.balance.toLocaleString()} KP`),el('span',!paying()?'準備中で、今は増えません':left?`初勝利 あと${left}人`:'今日の初勝利コンプリート！'));
}
const WHEEL='<svg class="disc" viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="32" r="26" fill="#fff6dc"/><path fill="#3fa9f5" d="M30 32V6a26 26 0 0 1 24 16z"/><path fill="#e2452c" d="M30 32l24-10a26 26 0 0 1-8 30z"/><path fill="#ffcf1f" d="M30 32l16 20a26 26 0 0 1-32 0z"/><path fill="#38b871" d="M30 32L14 52A26 26 0 0 1 6 22z"/><path fill="#a66cf0" d="M30 32L6 22A26 26 0 0 1 30 6z"/><circle cx="30" cy="32" r="26" fill="none" stroke="#22160f" stroke-width="5"/><circle cx="30" cy="32" r="6" fill="#fff" stroke="#22160f" stroke-width="4"/><path d="M21 2h18l-9 15z" fill="#fff" stroke="#22160f" stroke-width="4" stroke-linejoin="round"/></svg>';
let turn=0,spinning=false,lastWon=0;
/** マップの見取り図。形のデータからそのまま描くので、マップを足しても絵を用意しなくてよい。横向きに寝かせる。 */
function sketch(cv,m){
 const u=8,flat=m.h>m.w,W=flat?m.h:m.w,H=flat?m.w:m.h;cv.width=W*u;cv.height=H*u;const c=cv.getContext('2d'),box=(r,color)=>{c.fillStyle=color;if(flat)c.fillRect(r.y*u,r.x*u,r.h*u,r.w*u);else c.fillRect(r.x*u,(m.h-r.y-r.h)*u,r.w*u,r.h*u);},dot=(p,r,color)=>{c.fillStyle=color;c.beginPath();c.arc((flat?p.y:p.x)*u,(flat?p.x:m.h-p.y)*u,r*u,0,7);c.fill();};
 c.fillStyle=m.grass?.[0]??'#7fbf4d';c.fillRect(0,0,cv.width,cv.height);
 for(const [t,g] of (m.goals??[]).entries())box({x:g.x,w:g.w,y:t?m.h-1.4:0,h:1.4},t?'#2368d8':'#e2382c');for(const [t,r] of (m.safes??[]).entries())box(r,t?'#2368d8':'#e2382c');if(m.ball)dot(m.ball,.8,'#fff');
 for(const r of m.bush)box(r,'#2f7a34');for(const r of m.posts??[])box(r,'#a9774b');for(const r of m.stone)box(r,'#8d7a68');for(const r of m.wood)box(r,r.look==='stone'?'#8d7a68':'#e39a3b');
}
/** 今のマップ・残り時間・次のマップ。1分ごとと、入れ替わった時に描き直す。 */
let slot=null;function drawMaps(){
 const now=Date.now(),left=Math.ceil((ROTATE-now%ROTATE)/60e3),s=Math.floor(now/ROTATE);
 for(const b of $('modes').children){const mode=b.dataset.mode,m=MAPS[mapAt(mode,now)];if(s!==slot)sketch(b.querySelector('canvas'),m);b.querySelector('.place').textContent=m.name;b.querySelector('.until').textContent=`あと${left}分`;b.querySelector('.next').textContent=`次は ${MAPS[mapAt(mode,now+ROTATE)].name}`;}
 if(slot!==null&&s!==slot){slot=s;pick();}slot=s;
}
setInterval(drawMaps,5000);
const pick=()=>{for(const [id,,cv] of cards){const s=wear(id)??'';if(cv.dataset.skin!==s){cv.dataset.skin=s;copy(cv,art(id,false));}}faces();road();drawGacha();drawPurse();stand();drawRecord();$('myname').textContent=prefs.name.trim()||'あなた';{const x=el('span');x.append(cup(1),` ${total(book.value,prefs.mode)}`);const cv=el('canvas'),d=el('div');sketch(cv,MAPS[mapAt(prefs.mode,Date.now())]);d.append(el('b',MODES[prefs.mode].name),el('small',MAPS[mapAt(prefs.mode,Date.now())].name),x);const u=el('i',`あと${Math.ceil((ROTATE-Date.now()%ROTATE)/60e3)}分`,'until');d.append(u);$('mode').style.setProperty('--mode',MODES[prefs.mode].color);$('mode').replaceChildren(cv,d);}for(const [id,b,,tr] of cards){const on=isOpen(id);b.classList.toggle('locked',!on);b.classList.toggle('bonus',purse.on&&on&&!purse.firsts.includes(id));b.classList.toggle('aimed',!isFirst(roster.value)&&roster.value.goal===id);if(on)tr.replaceChildren(cup(tierOf(book.value[id][prefs.mode].n)),el('em',String(book.value[id][prefs.mode].n)));else tr.replaceChildren(el('em',isFirst(roster.value)?'選べる':roster.value.goal===id?'ねらい中':'未加入'));}for(const o of $('mychar').options)o.disabled=!isOpen(o.value);const all=el('em',String(total(book.value)));$('total').replaceChildren(...(purse.on?[el('strong','Lv'+levelOf(roster.value.xp).n)]:[]),cup(Math.min(TIERS.length-1,tierOf(total(book.value)/CHAR_IDS.length/2))),all,...(book.ok&&rates.ok&&roster.ok?[]:[el('small','この端末では記録を保存できません')]));for(const b of $('modes').children)b.setAttribute('aria-checked',b.dataset.mode===prefs.mode);for(const b of $('modes').children){b.querySelector('.rate').replaceChildren(cup(1),el('em',String(total(book.value,b.dataset.mode))));}
 const n=prefs.trio.length;$('triocount').textContent=n<3?`あと${3-n}人`:`${roster.value.open.length}/${CHAR_IDS.length}`;$('pickhint').textContent=`チーム：${prefs.trio.map(id=>CHARS[id].name).join('・')}`;$('seek').disabled=$('play').disabled=n<3;for(const [id,b] of cards){b.setAttribute('aria-pressed',prefs.trio.includes(id));b.classList.toggle('looked',id===prefs.char);}detail();$('mychar').value=seat();};

const near=/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)/.test(location.hostname);
const server=window.ARENA_SERVER||(near&&location.port&&location.port!=='8000'?`${location.protocol==='https:'?'wss':'ws'}://${location.host}/arena-ws`:'');
$('tofriends').hidden=$('seek').hidden=$('towatch').hidden=!server;$('play').hidden=!!server;
warm(CHAR_IDS.flatMap(id=>[[id,null,true],[id,null,false]]));pick();$('welcome').hidden=!fresh();drawMaps();purse.enter();
$('togacha').querySelector('.logo').innerHTML=WHEEL;
for(const [b,s] of [['gear',UI.gear],['full',UI.full],['leave',UI.exit]])$(b).innerHTML=icon(s);
// ホーム画面への追加。対応するブラウザではボタン1つ、それ以外は手順を出す。
let installer=null;const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
function drawWider(){
 const can=!!document.documentElement.requestFullscreen;$('nowfull').hidden=!can;$('nowlock').hidden=can;$('install').hidden=!installer;$('homesteps').hidden=!!installer;
 $('homesteps').replaceChildren(...(apple?['共有ボタンを押す（見えない時は「…」の中）','「ホーム画面に追加」を選ぶ','できたアイコンから開く']:['ブラウザ右上の「⋮」を押す','「ホーム画面に追加」を選ぶ','できたアイコンから開く']).map(t=>el('li',t)));
 $('homenote').textContent=`いつでも画面いっぱいで遊べます。${installer?'できたアイコンから開いてください。':`「ホーム画面に追加」が出ない時は、${apple?'Safari':'Chrome'}で開き直してください。`}最初だけ、もう一度ログインが必要なことがあります。`;
}
function openWider(){sfx.play('pick');prefs.homed=true;save();callHome();drawWider();show('wider');}
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installer=e;drawWider();});addEventListener('appinstalled',()=>{installer=null;prefs.homed=true;save();callHome();drawWider();});
$('install').onclick=async()=>{const e=installer;installer=null;try{await e?.prompt();}catch{}drawWider();};$('fullnow').onclick=async()=>{await wide();if(document.fullscreenElement)show('title');};
$('homego').onclick=openWider;$('full').onclick=()=>{if(!desk())return openWider();sfx.play('pick');swapFull();};$('gamefull').onclick=e=>{e.currentTarget.blur();swapFull();};$('homeno').onclick=()=>{sfx.play('back');prefs.homed=true;save();callHome();};
// キー配置。操作を押してから、使いたいキーかマウスのボタンを押すと登録する。
const NOTE=$('keynote').textContent,nameOf=a=>keyName(prefs.keys[a],prefs.marks),binds=new Map();
for(const [a,label] of COMMANDS){const b=el('button');b.type='button';b.append(el('span',label),el('kbd'));b.onclick=e=>{if(listen.skip){listen.skip=false;return;}listen(waiting===a?null:a);};binds.set(a,b);$('binds').append(b);}
function drawBinds(){for(const [a,b] of binds){b.lastChild.textContent=waiting===a?'キーを押す':nameOf(a);b.setAttribute('aria-pressed',waiting===a);}$('super').dataset.key=nameOf('sup');$('gadget').dataset.key=nameOf('gad');}
function listen(a,note=NOTE){waiting=a;$('keynote').textContent=a?`「${COMMANDS.find(x=>x[0]===a)[1]}」に使うキーを押す。左クリックにするなら、ここをもう一度押す。Escでやめる。`:note;drawBinds();}
function enroll(code,mark){
 const a=waiting,label=x=>COMMANDS.find(y=>y[0]===x)[1];if(!usable(code)){$('keynote').textContent='そのキーは使えない。別のキーを押す。';return;}
 if(mark)prefs.marks[code]=mark;const r=bind(prefs.keys,a,code);prefs.keys=r.keys;save();offerWide();sfx.play('deposit');listen(null,r.swapped?`「${label(a)}」を ${nameOf(a)} にした。「${label(r.swapped)}」は ${nameOf(r.swapped)} に入れ替えた。`:`「${label(a)}」を ${nameOf(a)} にした。`);
}
// 登録待ちの間は、押したキーやクリックをほかの動きに渡さない。
addEventListener('keydown',e=>{if(!waiting)return;e.preventDefault();e.stopImmediatePropagation();if(e.repeat)return;if(e.code==='Escape')return listen(null);enroll(e.code,/^(Key|Digit|Numpad)/.test(e.code)||!/^[!-~¥]$/.test(e.key)?null:e.key);},true);
addEventListener('mousedown',e=>{listen.skip=false;if(!waiting||$('menu').hidden||e.target.closest('.back,#keyreset'))return;if(e.button===0&&!binds.get(waiting).contains(e.target)){if(!e.target.closest('#binds'))listen(null);return;}e.preventDefault();e.stopImmediatePropagation();listen.skip=e.button===0;enroll('Mouse'+e.button);},true);
addEventListener('mouseup',e=>{if(e.button>2&&!$('menu').hidden)e.preventDefault();});addEventListener('contextmenu',e=>{if(!$('menu').hidden&&e.target.closest?.('#keycard'))e.preventDefault();});
$('keyreset').onclick=()=>{prefs.keys={...STOCK};prefs.marks={};save();offerWide();listen(null,'最初の配置に戻した。');};drawBinds();callHome();
for(const [b,to] of [['tomenu','menu'],['gear','menu'],['tochars','roster'],['tofriends','friends'],['mode','modesel']])$(b).onclick=()=>{sfx.unlock();sfx.play('pick');show(to);};
for(const b of document.querySelectorAll('[data-home]'))b.onclick=()=>{sfx.play('back');pick();show('title');};

const ERRORS={'no-room':'その部屋は見つかりません。コードを確認してください。','room-full':'部屋が満員です。',full:'いまは新しい部屋を作れません。少し待ってください。',old:'新しい版が出ています。ページを開き直してください。',crashed:'試合を続けられなくなりました。もう一度部屋を作ってください。'};
function leave(text=''){clearInterval(ticker);clearInterval(polling);watching=false;link?.close();link=null;game=null;room=null;bout=null;rtt=null;input.reset();$('message').textContent=text;show('title');}
function receive(m){
 if(watching&&seen(m))return;
 if(m.t==='welcome'){me=m.id;link?.send({t:'seat',char:seat(),device:input.device});}
 else if(m.t==='draft')drawDraft(m);
 else if(m.t==='lobby'){room=m;if(!link?.local)drawLobby();drawVotes();}
 else if(m.t==='start'){clearInterval(ticker);const stay=game?.meta.drill;if(link.local&&!m.meta.demo)for(const p of m.meta.players)if(p.team===m.team)p.skin=wear(p.char);game=new Game(m,link);if(game.info[game.me]&&!prefs.name.trim())game.info[game.me].name='あなた';if(bout?.sides&&m.meta.mode===bout.mode&&!m.meta.drill&&!m.meta.demo&&!m.meta.lesson&&game.info[game.me])remember(game.info[game.me].char);voted=null;$('boost').hidden=true;$('ask').hidden=true;$('hud').classList.remove('x10','x100','dead');$('kills').replaceChildren();$('pop').hidden=$('call').hidden=true;$('pain').className='';show('game');
  try{renderer??=new Renderer($('stage'),$('view'),$('over'));renderer.load(game,prefs.low);}catch(e){console.error(e);leave('この端末では3D表示を開始できませんでした。');return;}
  $('game').classList.toggle('mouse',input.device==='mouse');const c=game.info[game.me];$('game').classList.toggle('watching',game.watch!==undefined);eyes(0);$('game').classList.toggle('demo',!!game.meta.demo);$('game').classList.toggle('lesson',!!game.meta.lesson);$('learned').hidden=true;openStamps(false);for(const b of bubbles.values())b.box.remove();bubbles.clear();for(const k of ['move','attack','super'])$(k).classList.remove('hint');$('game').classList.toggle('drill',!!game.meta.drill&&!game.meta.demo);if(game.meta.demo)drawDemo();else{$('stage').style.opacity='';for(const id of ['thumb','finger'])$(id).hidden=true;set('keys','');for(const id of ['move','attack','super']){$(id).classList.remove('held');$(id).querySelector('i').style.translate='';}}if(stay||game.meta.demo||game.meta.lesson)banner('',0);else banner(game.watch!==undefined?'':game.meta.drill?'訓練場　すきなだけためせる':c?`${TEAMS[game.team].mark} ${TEAMS[game.team].name}　${game.meta.mode==='ball'?'相手ゴールへ2点先取':'敵の金庫を先に壊せ！'}`:'観戦中（次の試合から参加）',2.5);frames.length=0;}
 else if(m.t==='snap')game?.snap(m);
 else if(m.t==='dress'){if(game)for(const [id,skin] of Object.entries(m.on)){const p=game.info[id];if(p&&p.skin!==skin){p.skin=skin;if(renderer?.game===game)renderer.dress(p);}}}
 else if(m.t==='stamp')showStamp(m);
 else if(m.t==='lesson'){if(game)drawLesson(m);}
 else if(m.t==='drill'){if(game)drawDrill(m);}
 else if(m.t==='kp'){if(!game)return;if(m.error){game.kp='off';$('boost').hidden=true;banner({session:'KPの接続が切れました。この試合はKPなし',char:'仲間にしていないキャラなのでKPなし'}[m.error]??'KPを確認できません。この試合はKPなし',3);return;}game.kp='on';}
 // 倍率は試合の途中で突然始まる。始まるまでサーバーは何も送らない。
 else if(m.t==='boost'){if(!game)return;game.mult=m.mult;$('boost').hidden=false;$('boost').textContent=`×${m.mult}`;$('hud').classList.add(m.mult>=100?'x100':'x10');const f=$('flash');f.className=m.mult>=100?'super':'';f.replaceChildren(el('small',m.mult>=100?'激レア':'速報'),el('b',`${m.mult}倍マッチ突入！`),el('span',`この試合に勝てば ${(PAY.win*m.mult).toLocaleString()} KP`));f.hidden=false;setTimeout(()=>{f.hidden=true;},2200);sfx.play(m.mult>=100?'boost100':'boost10');haptic([80,50,80,50,200]);if(prefs.shake&&renderer)renderer.shake=.5;}
 else if(m.t==='paid'){if(!m.error)purse.take(m);if(game){game.paid=m;if(!$('result').hidden){drawPaid();if(m.trophy)drawGain(m.trophy);}}}
 else if(m.t==='eyes'){if(game)eyes(m.n);}
 else if(m.t==='pong')rtt=performance.now()-m.c;
 else if(m.t==='end'){sfx.play('end');const g=game,r=m.result,change=r.void?null:score(r.winner===null?'draw':r.winner===g?.team?'win':'lose');setTimeout(()=>{if(link&&game===g)drawResult(r,change);},m.result.void?600:1900);if(!r.void&&g&&$('call').hidden)call('試合終了','',null,null,1900);}
 else if(m.t==='error')leave(ERRORS[m.code]??'接続できませんでした。');
}
// はじめての案内。1試合もしていない人にだけ、ロビーで声をかける。
const LESSON=[
 ['動く','左側を触って、光る輪まで歩く',()=>`${walkKeys()}キーで、光る輪まで歩く`,'move'],
 ['撃つ','赤いボタンを敵の方へ引いて離す。2回当てる',()=>`敵にマウスを合わせて、${nameOf('fire')}。2回当てる`,'attack'],
 ['ウルト','黄色いボタンを引いて離す。軽く押してもいい',()=>`敵にマウスを合わせて、${nameOf('sup')}`,'super'],
 ['ボール','ボールに触ると持てる。持つと撃てなくなる','ボールに触ると持てる。持つと撃てなくなる','move'],
 ['ゴール','青いゴールへ運んで、ボタンを引いて離す',()=>`青いゴールへ運んで、${nameOf('fire')}でシュート`,'attack'],
];
const walkKeys=()=>{const n=['up','left','down','right'].map(nameOf);return n.join(n.every(x=>x.length===1)?'':'・');};
let lesson=null;
function teach(){prefs.learned=true;save();$('welcome').hidden=true;sfx.unlock();wide();link?.close();bout=null;game=null;input.reset();lesson=null;link=localLink(receive,{mode:'lesson',name:prefs.name.trim()||'あなた',char:seat()});}
function fresh(){return !prefs.learned&&CHAR_IDS.every(id=>Object.keys(MODES).every(k=>{const r=book.value[id][k];return !(r.win+r.lose+r.n);}));}
$('lessonyes').onclick=$('relesson').onclick=teach;$('lessonno').onclick=()=>{prefs.learned=true;save();$('welcome').hidden=true;};
$('tolobby').onclick=()=>leave();$('tofight').onclick=()=>{leave();$($('seek').hidden?'play':'seek').click();};
function drawLesson(m){
 const up=lesson&&m.step>lesson.step,near=CHARS[game.info[game.me].char].range<4;lesson=m;lesson.ring=0;
 for(const k of ['move','attack','super'])$(k).classList.toggle('hint',LESSON[m.step]?.[3]===k);
 if(up){sfx.play(m.step>=LESSON.length?'promote':'deposit');haptic(30);}
 if(m.step>=LESSON.length){$('lesson').hidden=true;setTimeout(()=>{if(lesson===m&&game?.meta.lesson)$('learned').hidden=false;},1400);return;}
 const [name,touch,mouse]=LESSON[m.step];$('lesson').hidden=false;set('lessonstep',`${m.step+1}/${LESSON.length}`);set('lessonsay',name);set('lessonhint',(m.step===1&&near?'近づいて、':'')+(input.device!=='mouse'?touch:mouse instanceof Function?mouse():mouse)+(m.step===1?`（${m.hits}/2）`:''));
}
/** 次に行く所を、くり返し光らせる。 */
function guide(dt){if(!lesson?.at)return;lesson.ring-=dt;if(lesson.ring>0)return;lesson.ring=.7;const b=lesson.step===3?game.view.ball:lesson.at;renderer.ring(b.x,b.y,'#ffd84a',1.3,.7);}
// 試合中のスタンプ。頭の上に出す。姿が見えない人の分は、右上に出して居場所を教えない。
const bubbles=new Map();
STAMPS.forEach(([name,color,art],i)=>{const b=el('button');b.type='button';b.innerHTML=icon(art);b.style.setProperty('--c',color);b.setAttribute('aria-label',name);b.onclick=()=>sendStamp(i);$('stamps').append(b);});
$('emote').innerHTML=icon(STAMPS[0][2]);$('emote').onclick=()=>openStamps($('stamps').hidden);
const openStamps=on=>{$('stamps').hidden=!on;$('emote').setAttribute('aria-expanded',on);};
function sendStamp(i){openStamps(false);if(!game||game.me===null||game.meta.drill||game.meta.lesson||performance.now()<(sendStamp.at??0))return;sendStamp.at=performance.now()+2000;$('emote').disabled=true;setTimeout(()=>{$('emote').disabled=false;},2000);link?.send({t:'stamp',i});}
addEventListener('keydown',e=>{if(!$('game').hidden&&!e.repeat&&/^Digit[1-6]$/.test(e.code)&&!actionOf(prefs.keys,e.code)&&!e.target.matches?.('input,select'))sendStamp(Number(e.code[5])-1);});
function showStamp(m){
 const who=game?.info[m.id],s=STAMPS[m.i];if(!who||!s||!prefs.chat||$('game').hidden)return;bubbles.get(m.id)?.box.remove();
 const box=el('div',undefined,'bubble t'+who.team),pic=el('span');pic.innerHTML=icon(s[2]);pic.style.setProperty('--c',s[1]);box.append(mug(who),pic);bubbles.set(m.id,{box,until:performance.now()+2300});$('bubbles').append(box);sfx.play('pick',120);
}
/** せりふ。視界をふさがないよう、地面の上には出さず、もともと出る札と帯の中に入れる。 */
const quote=e=>prefs.talk&&!game.meta.drill&&!game.meta.lesson&&!game.meta.demo?lineFor(e,game.info,game.me):'';
function placeStamps(){
 let row=0;for(const [id,b] of bubbles){if(performance.now()>b.until){b.box.remove();bubbles.delete(id);continue;}
  const p=renderer.shown?.find(x=>x.id===id&&x.alive&&x.x!==undefined);b.box.classList.toggle('far',!p);if(p){const q=renderer.screen(p.x,p.y,3),o=$('stage'),w=b.w??=b.box.offsetWidth,x=Math.max(w/2+6,Math.min($('game').clientWidth-w/2-6,q.x+o.offsetLeft));b.box.style.translate=`calc(${x}px - 50%) calc(${Math.max(74,q.y+o.offsetTop-14)}px - 100%)`;}else b.box.style.translate=`0 ${120+row++*62}px`;}
}
// 訓練場。仲間にする前のキャラも使える。
function drill(char,done){sfx.unlock();wide();link?.close();bout=null;game=null;input.reset();link=localLink(receive,{mode:'drill',name:prefs.name.trim()||'あなた',char,done});}
// 技のお手本。back は閉じた時に戻る訓練場。なければキャラ画面へ戻る。
let demoBack=null;
function demo(char,key,back=null){sfx.unlock();wide();link?.close();bout=null;game=null;input.reset();demoBack=back;link=localLink(receive,{mode:'demo',name:prefs.name.trim()||'あなた',char,key});}
function closeDemo(){if(demoBack)drill(demoBack.char,demoBack.done);else{leave();show('roster');}}
$('demotry').onclick=()=>{const c=game?.meta.demo?.char;if(c)drill(c,demoBack?.char===c?demoBack.done:undefined);};
const KINDS={attack:'攻撃',alt:'銃',curve:'カーブ',super:'ウルト',gadget:'ガジェット',trait:'特性'};
function drawDemo(){
 const {char,key}=game.meta.demo;$('demoname').textContent=`${CHARS[char].name}　${demoName(char,key)}`;
 $('demotabs').replaceChildren(...Object.keys(KINDS).filter(k=>DEMOS[char][k]).map(k=>{const b=el('button',k==='attack'&&CHARS[char].alt?'近接':KINDS[k]);b.type='button';b.setAttribute('aria-pressed',k===key);b.onclick=()=>{sfx.play('pick');link?.send({t:'pick',char,key:k});};return b;}));
}
/** 台本の今の秒に合わせて、説明・指・ボタンを動かす。 */
function playDemo(){
 const {char,key}=game.meta.demo,d=DEMOS[char][key],t=Math.max(0,(game.clock-game.view.st)/TICK),h=handAt(d,t),mouse=input.device==='mouse',G=$('game'),words=[];{const i=Math.max(0,d.say.findLastIndex(([at])=>t>=at));set('demosay',d.say[i][1]);set('demostep',`${i+1}/${d.say.length}`);}
 $('stage').style.opacity=Math.max(.15,Math.min(1,(d.time-t)/.25,t/.2));
 const put=(e,x,y,down)=>{e.hidden=false;e.style.translate=`${x}px ${y}px`;e.classList.toggle('down',down);},mid=p=>({x:p.offsetLeft+p.offsetWidth/2,y:p.offsetTop+p.offsetHeight/2,r:p.offsetWidth/2});
 const stick=(id,x,y,on)=>{const p=$(id);p.classList.toggle('held',on);p.querySelector('i').style.translate=on?`${x*70}% ${-y*70}%`:'';};
 for(const id of ['thumb','finger'])$(id).hidden=true;
 const g=h.go??[0,0];stick('move',g[0],g[1],!!h.go);
 if(h.go){if(mouse)words.push((g[1]>.5?'W':g[1]<-.5?'S':'')+(g[0]>.5?'D':g[0]<-.5?'A':''));else{const c=mid($('move'));put($('thumb'),c.x+g[0]*c.r,c.y-g[1]*c.r,true);}}
 const c=armOf(char,game.self()?.fx&8192),far=h.pad==='sup'?c.super.range:c.range,k=h.pull*Math.min(1,Math.hypot(h.x,h.y)/far)/(Math.hypot(h.x,h.y)||1),id={fire:'attack',sup:'super',gad:'gadget'}[h.pad];
 for(const [n,key] of [['attack','fire'],['super','sup']])stick(n,h.x*k,h.y*k,h.pad===key);$('gadget').classList.toggle('press',h.pad==='gad');
 if(h.pad){
  const q=renderer.shown?.find(x=>x.id===game.me&&x.x!==undefined);
  if(mouse){words.push(nameOf(h.pad));if(!h.tap&&q){const s=renderer.screen(q.x+h.x,q.y+h.y,.3),o=$('stage');put($('finger'),s.x+o.offsetLeft,s.y+o.offsetTop,h.pull>=1);}}
  else{const c=mid($(id));put($('finger'),c.x+h.x*k*c.r,c.y-h.y*k*c.r,true);}
 }
 set('keys',words.join('＋'));
}
/** お手本のねらいの線。指を引いている間だけ出す。 */
function demoAim(){const {char,key}=game.meta.demo,h=handAt(DEMOS[char][key],(game.clock-game.view.st)/TICK);return (h.pad==='fire'||h.pad==='sup')&&(h.pull>.2||h.tap)?{x:h.x,y:h.y,key:h.pad,mx:h.go?.[0]??0,my:h.go?.[1]??0}:null;}
const nextChar=n=>{const i=CHAR_IDS.indexOf(game?.drill?.char);link?.send({t:'pick',char:CHAR_IDS[(i+n+CHAR_IDS.length)%CHAR_IDS.length]});};
const openTasks=on=>{$('tasks').hidden=!on;$('tasktoggle').setAttribute('aria-expanded',on);};
$('tasktoggle').onclick=()=>openTasks($('tasks').hidden);
$('drillprev').onclick=()=>nextChar(-1);$('drillnext').onclick=()=>nextChar(1);$('todrill').onclick=()=>drill(prefs.char);
function drawDrill(m){
 const old=game.drill,all=m.tasks.every(t=>t.done);game.drill=m;$('drillname').textContent=CHARS[m.char].name;if(!old||old.char!==m.char)openTasks(false);
 {const left=m.tasks.find(t=>!t.done);set('tasknow',left?left.text:'ぜんぶできた！');set('taskcount',`${m.tasks.filter(t=>t.done).length}/${m.tasks.length}`);}
 $('tasks').replaceChildren(...m.tasks.map((t,i)=>{const li=el('li',undefined,t.done?'done':''),b=el('button',t.text);b.type='button';b.append(el('em','▶'));b.setAttribute('aria-label',t.text+'。お手本を見る');b.onclick=()=>demo(m.char,t.show,{char:m.char,done:m.tasks.map(x=>x.done)});li.append(b);if(t.done&&old&&old.char===m.char&&!old.tasks[i].done)li.classList.add('fresh');return li;}));
 if(old&&old.char===m.char){sfx.play(all?'promote':'deposit');haptic(30);if(all)call('ぜんぶできた！',`${CHARS[m.char].name}の技はこれで全部`,null,m.char,2200);}
}
// 相手をさがし、見つからなければCPU戦へ切り替える。
const SEARCH=12;let ticker=0,want='cpu';
/** 直前に動かした人を先頭にした3人。選択画面は先頭の人から始まる。 */
const lineup=()=>{const T=prefs.trio,c=T.includes(prefs.char)?prefs.char:T[0];return [c,...T.filter(id=>id!==c)];};
/** 試合が始まった時の3人と動かす人を覚える。 */
function remember(char){if(!prefs.trio.includes(char))return;prefs.char=char;wish=lineup();prefs.trio=[...wish];save();if(paying()&&String(roster.value.team)!==String(wish)){roster.value.team=[...wish];purse.team(wish);}}
const entry=kind=>({mode:prefs.mode,name:prefs.name.trim()||(kind==='cpu'?'あなた':'ゲスト'),trio:lineup(),cups:Object.fromEntries(prefs.trio.map(id=>[id,book.value[id][prefs.mode].n])),orders:Object.fromEntries(prefs.trio.map(id=>[id,orderOf(id)])),rate:rates.value[prefs.mode][kind].n,...(paying()&&{session:purse.session})});
function cpuBout(note='',local=false){clearInterval(ticker);link?.close();bout={mode:prefs.mode,kind:'cpu',foe:0,note};
 // KPの付くCPU戦はサーバーで動かす。つながらなければ、KPなしと知らせて端末内で遊ぶ。
 if(paying()&&!local){link=soloLink(server,entry('cpu'),receive,s=>{if(s==='away'||s==='back'){if(game)game.away=s==='away';return;}if(s==='replaced')leave('別の画面で同じ席に接続しました。');if(s==='failed'){if(game||bout?.sides)leave('サーバーとの接続が切れました。');else cpuBout('サーバーにつながらないので、KPなしのCPU戦です。',true);}});return;}
 link=localLink(receive,entry('cpu'));}
function seek(){
 want='human';game=null;room=null;link?.close();
 if(!server){cpuBout('対戦サーバーがまだ動いていないので、CPU戦になります。');return;}
 let left=SEARCH;const say=()=>{$('searching').textContent=`${MODES[prefs.mode].name}の相手をさがしています。あと${left}秒でCPU戦に切り替えます。`;};
 $('match').classList.remove('drafting');show('match');say();clearInterval(ticker);ticker=setInterval(()=>{if(--left<=0)cpuBout('相手が見つからなかったので、CPU戦になります。');else say();},1000);
 bout={mode:prefs.mode,kind:'human',foe:0,note:''};
 link=socketLink(server,{t:'find',cross:prefs.cross,device:input.device,...entry('human')},receive,s=>{if(s==='retry')banner('再接続中…',60);if(s==='open')banner('',0);if(s==='replaced')leave('別の画面で同じ席に接続しました。');if(s==='failed'){if(game||bout?.sides)leave('サーバーとの接続が切れました。');else cpuBout('サーバーにつながらなかったので、CPU戦になります。');}});
}
const ready=f=>()=>{sfx.unlock();wide();f();};
const again=()=>{game=null;if(want==='human')seek();else cpuBout();};
$('seek').onclick=ready(seek);$('play').onclick=ready(()=>{want='cpu';game=null;cpuBout();});$('next').onclick=ready(again);$('home').onclick=()=>leave();
$('cancel').onclick=()=>leave();
function face(id,tag='button'){const c=CHARS[id],b=el(tag,undefined,'pickme'),cv=el('canvas');copy(cv,art(tag==='div'?{char:id}:id,false));b.style.setProperty('--look',c.color);b.append(cv,shape(c),el('b',c.name),el('span',c.weapon));return b;}
function drawDraft(m){
 clearInterval(ticker);const me=m.sides[m.team],foe=m.sides[1-m.team],fresh=!bout.sides;Object.assign(bout,{mode:m.mode,foe:foe.rate,sides:m.sides,until:performance.now()+m.left*1000});
 $('match').classList.add('drafting');show('match');$('draftmode').textContent=`${MODES[m.mode].name}　${MAPS[m.mapId].name}　${bout.kind==='cpu'?'CPU戦':'対人戦'}${bout.note?'　'+bout.note:''}`;
 $('n0').textContent=prefs.name.trim()||'あなた';$('n1').textContent=foe.name;[$('n0'),$('n1')].forEach((x,i)=>{x.parentElement.className='side'+(i?1-m.team:m.team);});
 if(fresh){sfx.play('go');haptic(30);$('mine').replaceChildren(...me.trio.map((id,i)=>{const b=face(id);b.type='button';b.setAttribute('role','radio');b.onclick=()=>link?.send({t:'lead',i});return b;}));$('theirs').replaceChildren(...foe.trio.map(id=>face(id,'div')));}
 [...$('mine').children].forEach((b,i)=>{b.setAttribute('aria-checked',i===me.lead);b.disabled=me.lock;});
 $('orders').replaceChildren(...me.trio.map((id,i)=>{if(i===me.lead)return el('span','あなたが動かす','order self');const b=planButton(id,k=>link?.send({t:'order',i,v:k}));b.disabled=me.lock;return b;}));if(me.lock)$('plans').hidden=true;$('lock').disabled=me.lock;$('lock').onclick=()=>link?.send({t:'lead',lock:true});
 $('draftnote').textContent=me.lock?'決定しました。相手を待っています。':`残りの2人は、選んだ立ち回りで動きます。${!foe.cpu&&foe.lock?'相手はもう決めました。':''}`;
 const tick=()=>{const n=Math.max(0,Math.ceil((bout.until-performance.now())/1000)),t=String(n);if($('left').textContent!==t){$('left').textContent=t;if(n&&n<=3)sfx.play('count');}$('left').classList.toggle('soon',n<=5);$('fuse').style.width=Math.max(0,(bout.until-performance.now())/150)+'%';$('fuse').classList.toggle('soon',n<=5);};tick();ticker=setInterval(tick,100);
}
// 観戦。サーバーが3秒遅れで流す写しを見るだけで、操作も記録もKPも動かさない。
let watching=false,polling=0,chosen=false;
function openLive(){
 sfx.unlock();const back=watching&&link;clearInterval(ticker);clearInterval(polling);if(!back){link?.close();link=null;}bout=null;game=null;room=null;watching=true;chosen=false;input.reset();$('livenote').textContent='';if(!back)$('lives').replaceChildren();show('live');
 // 一覧を出している間だけ、数秒ごとに聞き直す。
 const ask=()=>{if(!chosen&&!$('live').hidden&&!document.hidden)link?.send({t:'live'});};polling=setInterval(ask,4000);
 if(back)return ask();
 link=socketLink(server,{t:'live'},receive,s=>{if(!watching||s!=='failed')return;link=null;if($('result').hidden)leave('観戦の接続が切れました。');});
}
/** 得点板の下の1行。見ている人には誰の試合かを、遊んでいる人には何人に見られているかを出す。 */
function eyes(n){const name=game.info[game.watch]?.name;$('eyes').hidden=!name&&!n;set('eyes',name?`${name}の試合を観戦中${n>1?`（${n}人）`:''}`:`${n}人が観戦中`);}
const clock=n=>`${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`,NOWATCH={'watch-full':'見ている人がいっぱいです。','watch-gone':'その試合は終わりました。'};
/** 観戦だけの知らせ。ほかは試合と同じ receive が受け取る。 */
function seen(m){
 if(m.t==='live'){count(m.list);if(!$('live').hidden)drawLive(m.list);return true;}
 if(m.t==='nowatch'){game=null;chosen=false;show('live');$('livenote').textContent=NOWATCH[m.code]??'';return true;}
 if(m.t==='watch'){if(!$('live').hidden)$('livenote').textContent=`${m.name}の試合につないでいます…`;return true;}
 // 一覧へ戻ったあとに届いた分は捨てる。
 return m.t==='start'?!chosen:m.t!=='error'&&!game;
}
function drawLive(list){
 const unit=x=>x.mode==='vault'?'%':'';
 $('lives').replaceChildren(...list.length?list.map(x=>{
  const d=el('div',undefined,'card livecard'),info=el('div'),who=el('div',undefined,'who');
  info.append(el('b',`${x.score[0]}${unit(x)} - ${x.score[1]}${unit(x)}`),el('span',`${MODES[x.mode].name}　${MAPS[x.map].name}`),el('span',`${x.over?'延長　':''}あと ${clock(x.left)}${x.eyes?`　${x.eyes}人が観戦中`:''}`));
  for(const p of x.who){const b=el('button',undefined,'watchme');b.type='button';b.style.setProperty('--look',CHARS[p.char].color);b.append(mug(p),el('b',p.name),el('small',CHARS[p.char].name),el('em','見る'));b.setAttribute('aria-label',`${p.name}（${CHARS[p.char].name}）の試合を見る`);b.onclick=()=>{sfx.play('pick');wide();chosen=true;link?.send({t:'watch',id:x.id,who:p.id});};who.append(b);}
  d.append(info,who);return d;}):[el('p','いま試合をしている人はいません。だれかが始めると、ここに出ます。','empty')]);
}
const count=list=>{const n=list.reduce((a,x)=>a+x.who.length,0);$('livecount').hidden=!n;$('livecount').textContent=n;};
// ロビーを開いている間は、試合中の人数を時々聞く。置きっぱなしの画面が聞き続けないよう、回数に限りを付ける。
let peeks=0,peeked=-1e9;
function peek(){
 if(!server||document.hidden||$('title').hidden||link||peeks<=0||performance.now()-peeked<15000)return;peeks--;peeked=performance.now();
 try{const s=new WebSocket(server),end=()=>{clearTimeout(stop);try{s.close();}catch{}},stop=setTimeout(end,6000);s.onopen=()=>s.send('{"t":"live"}');s.onmessage=e=>{const m=JSON.parse(e.data);if(m.t==='live'){count(m.list);end();}};s.onerror=end;}catch{}
}
const lookout=()=>{peeks=10;peek();};setInterval(peek,30000);setTimeout(lookout,1500);document.addEventListener('visibilitychange',()=>{if(!document.hidden)lookout();});
$('towatch').onclick=()=>{wide();openLive();};$('watchmore').onclick=()=>openLive();$('liveback').onclick=()=>{sfx.play('back');leave();};$('watchhome').onclick=()=>leave();
// 友だちと集まる部屋。レートは動かない。
$('friends').querySelector('form').onsubmit=e=>{e.preventDefault();sfx.unlock();wide();bout=null;$('message').textContent='接続しています…';show('title');
 link=socketLink(server,{t:'join',...(paying()&&{look:purse.session}),name:$('name').value,room:$('code').value.trim().toUpperCase()},receive,s=>{if(s==='retry')banner('再接続中…',60);if(s==='open'){$('message').textContent='';banner('',0);}if(s==='replaced')leave('別の画面で同じ席に接続しました。');if(s==='failed')leave('サーバーに接続できませんでした。');});};
$('quit').onclick=()=>leave();
// 途中でやめて負けを避けられないよう、負けとして数える。
tapButtons($('game'),b=>b.id==='gadget');
$('leave').onclick=()=>{if(game?.watch!==undefined)return openLive();if(game?.meta.demo)return closeDemo();if(game?.meta.drill||game?.meta.lesson)return leave();$('ask').hidden=!$('ask').hidden;};$('stay').onclick=()=>{$('ask').hidden=true;};
$('giveup').onclick=()=>{$('ask').hidden=true;const c=score('lose',true);leave(c?.id?`途中でやめたので負けになりました（${CHARS[c.id].name}のトロフィー ${signed(c.to-c.from)}）`:c?'途中でやめたので負けになります。':'');};
// 最初の操作で音の装置が動く。電話などで止められた時も、次の操作で戻す。
for(const k of ['pointerdown','pointerup','keydown'])addEventListener(k,()=>{sfx.unlock();music.start();});
addEventListener('click',e=>{if(!e.target.closest?.('#pads')&&e.target.closest?.('button,[role=radio],summary'))sfx.tap();});
addEventListener('load',()=>setTimeout(()=>sfx.warm().then(music.warm),1500),{once:true});music.scene('theme');

function drawLobby(){
 if(room.phase==='lobby'&&$('game').hidden===false&&!game?.view)show('lobby');
 if(room.phase==='lobby'||$('title').hidden===false&&room.phase!=='play')show('lobby');
 const mine=room.members.find(m=>m.id===me),host=room.host===me;$('roomcode').textContent=room.room;$('lobbynote').textContent='このコードを通話相手に伝えてください。足りない席はCPUが入ります。';
 const cols=[[0,TEAMS[0].name],[null,'おまかせ'],[1,TEAMS[1].name]].map(([t,name])=>{const d=el('div'),h=el('h2',(t===null?'':TEAMS[t].mark+' ')+name,t===null?'':'t'+t);d.append(h);
  for(const m of room.members.filter(x=>x.team===t))d.append(el('p',`${m.ready||m.id===room.host?'準備OK':'準備中'}　${m.name}（${CHARS[m.char].name}${m.device==='touch'?'・スマホ':m.device==='mouse'?'・PC':''}）${m.id===room.host?' 進行役':''}`));
  if(mine&&mine.team!==t){const b=el('button','ここへ移る','plain');b.onclick=()=>link.send({t:'seat',team:t});d.append(b);}return d;});$('teams').replaceChildren(...cols);
 $('mychar').value=mine?.char??seat();$('ready').textContent=mine?.ready?'準備を取り消す':'準備OK';$('ready').hidden=host;$('hostbox').hidden=!host;$('rsize').value=room.config.size;$('rmode').value=room.config.mode;
}
$('mychar').onchange=e=>{prefs.char=e.target.value;save();pick();link?.send({t:'seat',char:prefs.char});};
$('ready').onclick=()=>link?.send({t:'seat',ready:!room.members.find(m=>m.id===me)?.ready});
$('rmode').onchange=e=>link?.send({t:'config',mode:e.target.value});$('rsize').onchange=e=>link?.send({t:'config',size:Number(e.target.value)});
$('start').onclick=()=>link?.send({t:'start'});

/** 全部のキャラを合わせた記録。ホームには合計だけを出し、押すと中身が見える。 */
function drawRecord(){
 const c=career(book.value),b=$('torecord'),num=(t,v)=>{const d=el('div');d.append(el('dt',t),el('dd',v));return d;};b.replaceChildren(cup(3),el('b',c.now.toLocaleString()),el('span','合計'));b.hidden=!c.now&&!c.win&&!c.lose;
 if($('record').hidden)return;const big=el('p',undefined,'big'),list=el('dl');big.append(cup(3),el('b',c.now.toLocaleString()));
 list.append(num('勝ち',`${c.win.toLocaleString()}回`),num('称号',`${c.titles} / ${CHAR_IDS.length*TITLE_AT.length}`),...(purse.on?[num('トロフィーでもらったKP',c.kp.toLocaleString())]:[]));
 $('sum').replaceChildren(el('h2','合計トロフィー'),big,list);
 $('each').replaceChildren(...[...CHAR_IDS].sort((p,q)=>isOpen(q)-isOpen(p)||Object.keys(MODES).reduce((n,m)=>n+book.value[q][m].n-book.value[p][m].n,0)).map(id=>{
  const rec=book.value[id],best=bestIn(rec),n=Object.keys(MODES).reduce((a,m)=>a+rec[m].n,0),x=el('button',undefined,isOpen(id)?'line':'line shut'),next=Object.entries(REWARDS).find(([at])=>best<at),near=Math.max(...Object.keys(MODES).map(m=>rec[m].n)),bar=el('i',undefined,'ladder'),t=el('div');x.type='button';x.style.setProperty('--look',CHARS[id].color);
  bar.style.setProperty('--v',next?near/next[0]*100+'%':'100%');t.append(el('b',CHARS[id].name),bar,el('small',!isOpen(id)?'まだ仲間にいない':!next?'最高ランク':purse.on?`あと${next[0]-near}で ＋${next[1].toLocaleString()} KP`:`次の段まであと${next[0]-near}`));const num=el('strong');num.append(cup(tierOf(near)),String(n));x.append(mug(id),t,num);
  x.onclick=()=>{sfx.play('pick');prefs.char=id;save();pick();show('roster');};return x;}));
}
$('torecord').onclick=()=>{sfx.play('pick');show('record');drawRecord();};
function drawGain(c){
 const box=$('gain');box.hidden=!c;if(!c)return;const up=c.after>c.before,down=c.after<c.before,num=el('b',String(c.from)),t=el('strong',TIERS[c.after].name);
 box.className=up?'up':'';box.replaceChildren(cup(c.after),el('span',`${CHARS[c.id].name}・${MODES[c.mode].name}`),num,el('em',signed(c.to-c.from),c.to<c.from?'minus':''),el('span',`合計 ${career(book.value).now.toLocaleString()}`,'sum'),t,...ladder(c.to));
 if(c.bonus)box.append(el('small',`${c.streak}連勝ボーナス＋${c.bonus}`));if(up)box.append(el('p',`${TIERS[c.after].name}に昇格！`));if(down)box.append(el('small',`${TIERS[c.after].name}に降格`));
 for(const n of c.titles)box.append(el('p',`称号「${n}」を獲得！`));if(up||c.titles.length)setTimeout(()=>sfx.play('promote'),1100);
 const t0=performance.now(),run=()=>{const k=Math.min(1,(performance.now()-t0)/700);num.textContent=String(Math.round(c.from+(c.to-c.from)*k));if(k<1&&num.isConnected)requestAnimationFrame(run);};run();
}
function drawScout(c){
 const box=$('scouted');box.hidden=!c;if(!c)return;box.className=c.id?'opened':'';
 if(c.choose&&isFirst(roster.value)){
  const list=el('div',undefined,'choose');for(const id of ROAD.filter(id=>!isOpen(id))){const b=face(id);b.type='button';b.onclick=async()=>{if(purse.on)await purse.aim(id);else change(q=>recruit(aimAt(q,id)));if(isOpen(id))drawScout({...c,choose:false,id});};list.append(b);}
  box.className='opened';box.replaceChildren(el('b','好きな1人を仲間にできる！'),list);return;}
 if(!c.id){const ok=c.coin>=SPIN,b=el('button','ルーレットを回す','plain');b.type='button';b.onclick=()=>{leave();pick();show('gacha');};box.replaceChildren(el('i','','coin'),el('em','＋'+c.got),gauge(Math.min(SPIN,c.coin),SPIN),el('span',ok?`${c.coin}枚`:`${c.coin}/${SPIN}`),...(ok?[b]:[]));return;}
 const cv=el('canvas');copy(cv,art(c.id,false));box.style.setProperty('--look',CHARS[c.id].color);
 const b=el('button','3人を選び直す','plain');b.type='button';b.onclick=()=>{prefs.char=c.id;save();leave();pick();show('roster');};
 const d=el('div');d.append(el('b',`${CHARS[c.id].name}が仲間になった！`),el('span',CHARS[c.id].play),el('small','次からは、試合でもらえるコインでルーレットを回す。'));box.replaceChildren(cv,d,b);setTimeout(()=>sfx.play('unlock'),200);haptic([60,40,120]);
}
// ルーレット。扇の広さは確率どおり。止まる場所は、決まった当たりの扇の中から選ぶ。
const SLICES=[[1,25],[2,14],[3,7],[1,25],[5,6],[2,14],[3,7],[20,2]],HUES={1:'#3fa9f5',2:'#37c871',3:'#a66cf0',5:'#ff7a3d',20:'#ffcf1f'};
function drawWheel(){
 const c=$('wheel').getContext('2d'),R=280,TAU=Math.PI*2;let a=-TAU/4;c.clearRect(0,0,560,560);c.lineJoin='round';c.textAlign='center';c.textBaseline='middle';c.strokeStyle='#2a1a12';
 for(const [n,p] of SLICES){const w=TAU*p/100;c.beginPath();c.moveTo(R,R);c.arc(R,R,268,a,a+w);c.closePath();c.fillStyle=HUES[n];c.fill();c.lineWidth=7;c.stroke();c.save();c.translate(R,R);c.rotate(a+w/2+TAU/4);c.font=`900 ${n===20?26:p<8?38:62}px "Keso Kanban","Kaso Round",sans-serif`;c.lineWidth=n===20?7:11;c.strokeText(n,0,n===20?-236:-200);c.fillStyle='#fff';c.fillText(n,0,n===20?-236:-200);c.restore();a+=w;}
 c.beginPath();c.arc(R,R,268,0,TAU);c.lineWidth=16;c.stroke();c.beginPath();c.arc(R,R,46,0,TAU);c.fillStyle='#fffaf0';c.fill();c.lineWidth=10;c.stroke();
}
function drawGacha(){
 const r=roster.value;$('togacha').classList.toggle('ready',!!r.goal&&r.coin>=SPIN);if(spinning)return;
 const first=isFirst(r),w=$('wallet');w.replaceChildren(el('i','','coin'),`${r.coin}　`,el('i','','wildpt'),`ワイルド ${r.pt}`);
 $('spin').textContent=r.goal?`${SPIN}コインで回す`:'全員そろった！';$('spin').disabled=!r.goal||r.coin<SPIN;$('odds').textContent='出る確率　'+PRIZES.map(([n,p])=>`${n}点 ${p}%`).join('　');
 $('won').textContent=lastWon?`ワイルド ＋${lastWon}！`:r.coin<SPIN&&r.goal?`あと${SPIN-r.coin}コイン（勝ち30・引き分け20・負け10）`:'ワイルドは、どのキャラの解放にも使える';$('won').classList.toggle('hit',!!lastWon);
 $('wild').hidden=$('towild').hidden=!r.goal;if(!r.goal)return;$('wild').replaceChildren(...first?[el('b','最初の1人は無料'),el('span',canRecruit(r)?'キャラ画面で選べる':'1試合やると選べる')]:[el('b',CHARS[r.goal].name),gauge(Math.min(r.pt,costOf(r)),costOf(r)),el('span',`${r.pt}/${costOf(r)}`)]);
 $('towild').textContent=canRecruit(r)?first?'仲間を選ぶ':`${CHARS[r.goal].name}を仲間にする`:'ねらう人を変える';
}
$('togacha').onclick=()=>{lastWon=0;drawWheel();document.fonts?.load('38px "Keso Kanban"').then(drawWheel,()=>{});drawGacha();show('gacha');};
$('towild').onclick=()=>{prefs.char=roster.value.goal;save();pick();show('roster');};
$('spin').onclick=async()=>{
 if(spinning)return;spinning=true;lastWon=0;$('spin').disabled=true;$('won').textContent='';$('won').classList.remove('hit');let won=0;
 if(purse.on)won=await purse.spin();else change(q=>{const x=spin(q,crypto.getRandomValues(new Uint32Array(1))[0]/2**32);won=x.won;return x.roster;});
 if(won){
  const hits=SLICES.map((s,i)=>i).filter(i=>SLICES[i][0]===won),i=hits[Math.floor(Math.random()*hits.length)],at=SLICES.slice(0,i).reduce((n,s)=>n+s[1],0)+SLICES[i][1]*(.15+Math.random()*.7),calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
  turn=(Math.floor(turn/360)+(calm?1:6))*360+360-at*3.6;$('wheel').style.transition=calm?'none':'transform 3.2s cubic-bezier(.12,.75,.12,1)';$('wheel').style.transform=`rotate(${turn}deg)`;if(!calm)sfx.play('wheel');await new Promise(r=>setTimeout(r,calm?50:3300));sfx.play(won>=5?'unlock':'coin');haptic(won>=5?[60,40,120]:30);
 }
 lastWon=won;spinning=false;pick();
};
function drawPaid(){
 const box=$('paid'),m=game?.paid;box.hidden=game?.kp!=='on';if(box.hidden)return;box.className='';if(!m){box.replaceChildren(el('span','KPを確認しています…'));return;}
 if(m.error){box.replaceChildren(el('span','KPの反映が遅れています。少したってからKESO PLAYの履歴で確かめてください。'));return;}
 const extra=[],L=m.level,G=m.prizes??[];for(const g of G)extra.push(el('strong',`トロフィー${g.at}のごほうび ＋${g.kp.toLocaleString()}`));
 if(L){const bar=el('i',undefined,'ladder');bar.style.setProperty('--v',L.left/L.need*100+'%');const got=[['coin','コイン'],['pt','ワイルド'],['gem','ケソ玉']].filter(([k])=>L.prize[k]).map(([k,t])=>`${t}＋${L.prize[k]}`).join('　'),x=el('div',undefined,'level');x.append(el('strong',L.to>L.from?`レベル${L.to}に上がった！`:`レベル${L.to}`),bar,...(got?[el('span',got)]:[]));extra.push(x);}
 if(m.debut)extra.unshift(el('strong',`最初の1勝ボーナス ＋${m.debut.toLocaleString()}`));
 const sum=m.amount+m.first+(m.debut??0)+G.reduce((n,g)=>n+g.kp,0);if(!sum){box.replaceChildren(el('b','＋0 KP'),el('span',m.outcome==='idle'?'操作が少なかったので対象外です。':'途中で抜けたので対象外です。'));return;}
 if(m.mult>1)box.className='big';box.replaceChildren(el('b',`＋${sum.toLocaleString()} KP`),el('span',`${m.outcome==='win'?'勝ち':m.outcome==='draw'?'引き分け':'参加'} ${m.amount.toLocaleString()}${m.mult>1?`（${m.mult}倍マッチ）`:''}`),...(m.first?[el('strong',`${CHARS[m.char].name}の今日の初勝利 ＋${m.first.toLocaleString()}`)]:[]),...extra.filter(x=>x.className!=='level'),el('span',`残高 ${m.balance.toLocaleString()} KP`),...extra.filter(x=>x.className==='level'));
 sfx.play('deposit');if(m.scout)drawScout(m.scout);
}
function drawResult(r,change=null){
 if(!r.void)sfx.play(r.winner===null?'draw':game?.me===null||r.winner===game?.team?'win':'lose');
 show('result');input.reset();$('result').className='screen '+(r.void||r.winner===null?'even':r.winner===game?.team?'won':'lost');$('result').scrollTop=0;$('rhero').hidden=game?.me===null;for(const x of [...$('rteam').querySelectorAll('.mate')])x.remove();if(game&&game.me!==null){paint($('rhero'),game.info[game.me]);game.meta.players.filter(p=>p.team===game.team&&p.id!==game.me).slice(0,2).forEach((p,i)=>{const cv=el('canvas',undefined,'mate');paint(cv,p);i?$('rteam').append(cv):$('rteam').prepend(cv);});}drawGain(change?.id?change:game?.paid?.trophy??null);drawScout(change?.scout);drawPaid();$('again').hidden=!bout;$('revote').hidden=!!bout||watching;$('rewatch').hidden=!watching;$('rows').closest('details').open=watching&&!r.void;$('next').textContent='もう一度';
 if(r.void){$('rtitle').textContent=watching?'試合終了':'試合は無効になりました';$('rsub').textContent=watching?'途中で終わりました。':'全員の接続が切れたためです。';$('moments').replaceChildren();$('rows').replaceChildren();return;}
 const team=game?.team,win=r.winner===null?'引き分け':game?.me===null?`${TEAMS[r.winner].name}の勝ち`:r.winner===team?'勝利！':'敗北…';$('rtitle').textContent=win;
 {const u=r.mode==='vault'?'%':'';$('rsub').textContent=`${u?'金庫の残り　':''}${r.score[0]}${u} - ${r.score[1]}${u}`;}$('rsub').setAttribute('aria-label',`${TEAMS[0].name} ${r.score[0]}、${TEAMS[1].name} ${r.score[1]}`);
 $('moments').replaceChildren(...r.moments.slice(-2).map(t=>el('li',t)));
 const cols=r.mode==='ball'?[['得点','goal',r.topGoal],['アシスト','assist'],['奪取','steal',r.topSteal]]:[['金庫','safe',r.topSafe]];
 $('heads').replaceChildren(...['名前',...cols.map(c=>c[0]),...(r.mode==='ball'?['護衛']:[]),'撃破','デス','与ダメ','回復'].map(t=>el('th',t)));
 $('rows').replaceChildren(...[...r.players].sort((a,b)=>a.team-b.team).map(p=>{const tr=el('tr');tr.append(el('td',`${TEAMS[p.team].mark} ${p.name}${p.cpu&&bout?'':`（${CHARS[p.char].name}）`}`,'t'+p.team));for(const [k,top] of [...cols.map(c=>[c[1],c[2]]),...(r.mode==='ball'?[['guard']]:[]),['kills'],['deaths'],['damage'],['heal']])tr.append(el('td',(top?.includes(p.id)?'最多 ':'')+p[k].toLocaleString()));return tr;}));
}
for(const b of document.querySelectorAll('[data-vote]'))b.onclick=()=>{const v=b.dataset.vote;if(v==='leave'){leave();return;}voted=v;link?.send({t:'vote',v});};
function drawVotes(){if(room.phase!=='result'||!voted){$('votes').textContent='';return;}const n=Object.values(room.votes).filter(v=>v!=='leave').length;$('votes').textContent=`${n}人が選びました。全員がそろうと始まります。`;}

function banner(text,sec){$('banner').textContent=text;bannerUntil=performance.now()+sec*1000;}
/** ボタンの絵。変わった時だけ描き直し、読み上げ用の名前も付ける。 */
const logos={},logo=(id,s,name)=>{if(logos[id]===s)return;logos[id]=s;const b=$(id);b.querySelector('.logo').innerHTML=icon(s);b.setAttribute('aria-label',name);};
const set=(id,t)=>{const e=$(id);if(e.textContent!==t)e.textContent=t;};
function hud(){
 const v=game.view,m=game.meta,rule=ruleOf(m),soccer=m.mode==='ball',over=v.ph==='overtime',unit=soccer?'':'%';
 set('s0',v.sc[0]+unit);set('s1',v.sc[1]+unit);const left=Math.max(0,Math.ceil((over?v.ot+ticks(BALL.overtime)-(v.k-v.st):ticks(rule.time)-(v.k-v.st))/TICK));set('clock',`${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}`);set('goal',over?'延長':soccer?`${rule.target}点先取`:'金庫の残り');
 if(!$('game').hidden)music.scene(v.ph==='end'?null:m.drill||m.demo||m.lesson?'rest':over||left<=30?'rush':soccer?'ball':'vault');
 if(left<=10&&left>0&&!over&&v.ph==='play'&&v.k>=v.h&&hud.last!==left)sfx.play('count');hud.last=left;$('clock').classList.toggle('last',left<=10&&v.ph!=='end');
 {const wait=v.h-v.k;if(wait>0&&wait<=ticks(1.2)&&v.ph!=='end')banner('まもなく開始',.2);}
 const p=game.self(),c=p&&CHARS[game.info[p.id].char];if(p?.alive){if($('hud').classList.contains('dead')){$('hud').classList.remove('dead');if($('pop').className==='dead')$('pop').hidden=true;}const has=v.ball?.o===p.id;logo('attack',has?ACTIONS.kick:ACTIONS.aim,has?'シュート':'攻撃');$('attack').classList.toggle('ball',has);const s=$('super'),full=p.sup>=c.charge;s.style.setProperty('--c',full?100:p.sup/c.charge*100);s.classList.toggle('full',full);const G=$('gadget'),wait=Math.max(0,p.g-v.k),gc=ticks(c.gadget.cool);G.style.setProperty('--c',(1-wait/gc)*100);G.disabled=wait>0||has;set('gadgetlabel',wait>0?String(Math.ceil(wait/TICK)):'');logo('gadget',ICONS[game.info[p.id].char][1],c.gadget.name);G.classList.toggle('lucky',!!c.gadget.every&&!wait&&v.k>=p.ro);logo('super',has?ACTIONS.power:ICONS[game.info[p.id].char][0],has?'強シュート':c.super.name);}
 else if(p&&performance.now()>bannerUntil-50&&v.ph!=='end'){const n=Math.max(0,Math.ceil((p.back-v.k)/TICK)),t=$('pop').querySelector('span');if($('pop').className==='dead'&&!$('pop').hidden)t.textContent=`復活まで ${n}`;else banner(`復活まで ${n}`,.2);}
 if(performance.now()>bannerUntil)set('banner','');
 $('net').classList.toggle('lost',game.stalled||!!game.away);if(game.stalled){hud.at=0;set('net','電波を待っています');}
 else if(game.away){hud.at=0;set('net','電波なし　試合は続きます');}
 else if(!hud.at||performance.now()-hud.at>500){hud.at=performance.now();const sorted=frames.slice(-300).sort((a,b)=>a-b);set('net',prefs.meter?(sorted.length?`${Math.round(1000/(sorted[sorted.length>>1]||16))}fps`:'')+(rtt===null?'':`　通信${Math.round(rtt)}ms`):rtt>300?'通信が遅れています':'');}
 // 得点板の下に誰かが入ったら、板を透かして見えるようにする。
 const r=$('score'),w=r.offsetLeft+r.offsetWidth-$('stage').offsetLeft+16,y=r.offsetTop+r.offsetHeight-$('stage').offsetTop+20;r.classList.toggle('see',(renderer.shown??[]).some(x=>{if(x.x===undefined)return false;const q=renderer.screen(x.x,x.y,.8);return q.x<w&&q.y<y;}));
}
/** 丸い札に入れる顔。 */
function mug(id,cls=''){const cv=el('canvas',undefined,cls),src=art(id);cv.width=cv.height=96;if(src.width===400)cv.getContext('2d').drawImage(src,60,30,280,280,0,0,96,96);return cv;}
const replay=(e,hide)=>{e.hidden=false;e.style.animation='none';void e.offsetWidth;e.style.animation='';clearTimeout(e.timer);e.timer=setTimeout(()=>{e.hidden=true;},hide);};
/** 右上に、だれがだれを倒したかを積む。自分が関わった行は黄色い枠。 */
function feed(a,b,mine){
 const row=el('li',undefined,mine?'mine':''),side=p=>{const s=el('span',undefined,'t'+p.team);s.append(mug(p),el('b',p.name));return s;},x=el('i');x.innerHTML='<svg viewBox="0 0 24 24" aria-label="撃破"><path d="M12 1l2.6 5.4L20 4l-1.500 5.700L23.500 12l-5 2.300L20 20l-5.400-2.400L12 23l-2.600-5.400L4 20l1.500-5.700L.5 12l5-2.300L4 4l5.400 2.400z"/></svg>';
 row.append(side(a),x,side(b));$('kills').append(row);while($('kills').children.length>4)$('kills').firstChild.remove();setTimeout(()=>row.classList.add('out'),4200);setTimeout(()=>row.remove(),4500);
}
/** 自分が倒した・手伝った・やられた時の札。上の敵を隠さないよう、自分より下に出す。 */
function pop(title,sub,char,cls,ms=1500){const e=$('pop');e.className=cls;const t=el('div');t.append(el('b',title),el('span',sub));e.replaceChildren(mug(char),t);replay(e,ms);}
/** 開始・得点・終了の大きな帯。試合が止まっている間だけ、真ん中に出す。 */
function call(title,sub='',team=null,char=null,ms=1700){const e=$('call');e.className=team===null?'':'t'+team;const t=el('div');t.append(el('b',title));if(sub)t.append(el('span',sub));e.replaceChildren(...(char?[mug(char)]:[]),t);replay(e,ms);}
function down(e){
 const a=game.info[e.by],b=game.info[e.id],mine=e.by===game.me,me=e.id===game.me,help=e.help?.includes(game.me),from=renderer.shown?.find(p=>p.id===e.by);
 feed(a,b,mine||me||help);renderer.ko(e,from,['#d93a24','#1d4fa8'][a.team],mine||me);
 if(me){game.run=0;sfx.play('dead');haptic([60,40,90]);if(prefs.shake)renderer.shake=.5;pop(`${a.name}にやられた`,`復活まで ${game.meta.mode==='ball'?BALL.respawn:COMBAT.respawn}`,a,'dead',9000);const q=quote(e);if(q)$('pop').lastChild.append(el('em',`「${q}」`));$('hud').classList.add('dead');return;}
 if(mine){
  game.run=(game.run??0)+1;const foes=game.view.players.filter(p=>game.info[p.id].team!==game.team&&p.alive&&p.id!==e.id).length;
  sfx.play('ko',0,game.run);haptic([30,20,50]);if(prefs.shake){renderer.shake=Math.max(renderer.shake,.32);renderer.punch=1;}
  pop(!foes&&game.meta.size>1?'全員撃破！':game.run>1?`${game.run}連続撃破！`:'撃破！',quote(e)?`「${quote(e)}」`:b.name,b,'win'+(game.run>2||!foes?' hot':''),1700);return;}
 if(help){sfx.play('assist');pop('アシスト！',b.name,b,'help',1100);}sfx.play('down');
}
function events(){
 for(const e of game.events.splice(0)){
  const mine=e.id===game.me,team=e.team===game.team,name=game.info[e.id]?.name;
  // 自分以外の音は、離れるほど小さく、画面の左右に合わせて聞こえる。
  const at=game.self(),flag=['goal','open','alarm','go','overtime','end','down'].includes(e.type);sfx.place(mine||flag||e.by===game.me||e.x===undefined||at?.x===undefined?null:{x:(e.x-at.x)*(game.team===1?-1:1),d:Math.hypot(e.x-at.x,e.y-at.y)});
  if(e.type==='fire'&&mine&&game.shots.length){game.lag+=(Math.min(.3,game.time-game.shots.shift().t)-game.lag)*.3;}
  else if(e.type==='fire'){const type=CHARS[game.info[e.id]?.char]?.attack.type;const who=game.info[e.id]?.char,gun=type!=='slash'||game.view.players.find(p=>p.id===e.id)?.fx&8192;if(type==='snipe'||e.z)sfx.play('snipe',60);else if(gun)sfx.play('shot_'+who,60);}
  else if(e.type==='swing'){sfx.play('swing',60);const reach=CHARS[game.info[e.id].char].range*.9;for(let i=-2;i<3;i++)renderer.burst(e.x+Math.cos(e.a+i*.25)*reach,e.y+Math.sin(e.a+i*.25)*reach,'#fffdf4',2,1);}
  else if(e.type==='hit'){const by=e.by===game.me;sfx.play(mine?'hurt':by?'hit':'far');renderer.flash(e.id);if(mine||by){renderer.damage(e.id,e.x,e.y,e.damage,mine?'#ff6a4d':'#fff',e.far&&mine?'　この距離で':e.pop?'　はじけた！':'');renderer.ring(e.x,e.y,mine?'#ff6a4d':'#ffffff',.9,.22);}renderer.burst(e.x,e.y,mine?'#ff8a70':'#fff2b8',mine||by?9:4,4);if(mine){const q=$('pain');q.style.animation='none';void q.offsetWidth;q.style.animation='';q.className='on';haptic(20);if(prefs.shake)renderer.shake=Math.min(.35,renderer.shake+.1);}}
  else if(e.type==='gadget'){sfx.play('gad_'+({pile:'cash'}[CHARS[game.info[e.id]?.char]?.gadget.type]??CHARS[game.info[e.id]?.char]?.gadget.type));renderer.number(e.x,e.y,e.name,'#b8f59a');if(e.r)renderer.burst(e.x,e.y,'#b8f59a',20,5);}
  else if(e.type==='rise'){if(mine){sfx.play('charged',150);renderer.number(e.x,e.y,e.n===5?'エスカレーション最大！':`エスカレーション${e.n}`,'#ffd84a');}}
  else if(e.type==='stun'){sfx.play('block');renderer.number(e.x,e.y,'のぼせた！','#ff9d7a');renderer.ring(e.x,e.y,'#4fc3e6',1.6);}
  else if(e.type==='vent'){sfx.play('smash');renderer.ring(e.x,e.y,'#ffd84a',e.r,.4);renderer.burst(e.x,e.y,'#ffffff',26,7);renderer.number(e.x,e.y,`${e.n}返し！`,'#ffd84a');if(mine&&prefs.shake)renderer.shake=.4;}
  else if(e.type==='root'){sfx.play('block');renderer.number(e.x,e.y,'動けない！','#ff9d7a');renderer.ring(e.x,e.y,'#ff9d7a',1.6);}
  else if(e.type==='taunt'){sfx.play('block');renderer.number(e.x,e.y,'弱くない？','#ffd84a');renderer.burst(e.x,e.y,'#f07f2e',22,5);}
  else if(e.type==='heal'){sfx.play('heal',150);if(e.n>=50)renderer.number(e.x,e.y,'＋'+e.n,'#b8f59a');}
  else if(e.type==='share'){renderer.burst(e.x,e.y,'#ffd23f',10,3);}else if(e.type==='back'){sfx.play('charged',200);renderer.number(e.x,e.y,'復帰します','#b8f59a');}
  else if(e.type==='home'){sfx.play('dash');renderer.burst(e.x,e.y,'#ffd84a',10,3);renderer.burst(e.tx,e.ty,'#ffd84a',14,4);renderer.number(e.tx,e.ty,'帰還','#ffd84a');}else if(e.type==='stay'&&mine)banner('持ち物があるので帰れない',.9);
  else if(e.type==='deny'&&mine){sfx.play('deny');banner('ここには置けない',.9);}
  else if(e.type==='empty'&&mine)sfx.play('empty',250);
  else if(e.type==='safe'){const u=renderer.safes[e.team].userData;u.hit=.16;renderer.burst(e.x,e.y,'#ffd84a',mine?7:3,4);if(mine){sfx.play('clang',50);renderer.damage('safe'+e.team,e.x,e.y,e.damage,'#ffd84a');}
   // 自分の金庫が撃たれたら、しばらくぶりの時だけ知らせる。
   if(e.team===game.team){const t=performance.now();if(t-(game.raid??-1e9)>6000){sfx.play('raid');banner('金庫が攻撃されている！',1.6);}game.raid=t;}}
  else if(e.type==='alarm'){sfx.play(team?'alarm':'deposit');call(team?`金庫が残り${e.left}%！`:`敵の金庫 残り${e.left}%！`,team?'戻って守れ':'あと少し',e.team,null,1300);}
  else if(e.type==='open'){sfx.play(team&&game.me!==null?'conceded':'vault');renderer.burst(e.x,e.y,'#ffcf33',70,9);renderer.burst(e.x,e.y,'#ffffff',30,7);renderer.ring(e.x,e.y,'#ffffff',6,.6);renderer.ring(e.x,e.y,'#ffd84a',4.4,.8);if(prefs.shake){renderer.shake=.7;renderer.punch=1;}haptic([60,40,160]);call('金庫が開いた！',`${TEAMS[1-e.team].mark} ${name}`,1-e.team,game.info[e.id],1900);}
  else if(e.type==='boom'||e.type==='tri'){sfx.play('boom');renderer.burst(e.x,e.y,e.type==='tri'?'#ffd84a':'#fffdf4',14,4);renderer.ring(e.x,e.y,e.type==='tri'?'#ffd84a':'#ffb14a',(e.r??1.2)*1.1,.35);}
  else if(e.type==='break'){sfx.play('smash',60);renderer.burst(e.x,e.y,'#e39a3b',10,4);}
  else if(e.type==='rail'){sfx.play('rail');renderer.beam(e);if(prefs.shake)renderer.shake=.45;if(e.n)renderer.number(e.x,e.y,'払い戻し！','#ffd84a');}
  else if(e.type==='dash')sfx.play('dash');else if(e.type==='super'){sfx.play('sup_'+CHARS[game.info[e.id].char].super.type);renderer.number(e.x,e.y,e.name,'#ffd84a');renderer.burst(e.x,e.y,CHARS[game.info[e.id].char].color,26,6);renderer.ring(e.x,e.y,CHARS[game.info[e.id].char].color,2.2,.4);if(mine)renderer.punch=.6;if(mine&&prefs.shake)renderer.shake=Math.max(renderer.shake,.22);}
  else if(e.type==='charged'&&mine)sfx.play('charged');else if(e.type==='down')down(e);
  else if(e.type==='spawn'&&mine){sfx.play('spawn');$('hud').classList.remove('dead');$('pop').hidden=true;const p=game.self();if(p?.x!==undefined)renderer.ring(p.x,p.y,'#ffffff',2,.5);}
  else if(e.type==='overtime'){sfx.play('overtime');call('延長戦','壁と草が消えた！ 次の1点で決まる',null,null,2600);}
  else if(e.type==='kick'){sfx.play(e.power?'power':'kick');renderer.burst(e.x,e.y,e.power?'#ffd84a':'#e9f7d5',e.power?16:6,e.power?5:3);if(e.power&&prefs.shake)renderer.shake=.2;}
  else if(e.type==='bounce')sfx.play('bounce',80);else if(e.type==='grab'){sfx.play('grab');if(mine){haptic(15);banner('相手ゴールへ！',1);}}
  else if(e.type==='go'){sfx.play('go');call('はじめ！','',null,null,900);}else if(e.type==='goal'){music.duck(1.8);sfx.play(team||game.me===null?'goal':'conceded');renderer.burst(e.x,e.y,'#ffd84a',40,8);renderer.burst(e.x,e.y,e.team?'#1d4fa8':'#d93a24',40,8);renderer.ring(e.x,e.y,'#ffffff',5,.6);renderer.ring(e.x,e.y,'#ffd84a',3.6,.8);if(prefs.shake){renderer.shake=.6;renderer.punch=1;}haptic([60,40,120]);const h=game.info[e.help];call('ゴール！',`${TEAMS[e.team].mark} ${name}${h?`　パス ${h.name}`:''}`,e.team,game.info[e.id],2300);const q=quote(e);if(q)$('call').append(el('em',q));}
 }
 sfx.place(null);
}
/** 撃った手ごたえは、サーバーの返事を待たずに出す。当たったかどうかは、いつもサーバーが決める。 */
function shootNow(self,i,c){
 if(game.link.local||!self)return;const t=game.time,a=i.fire===1&&Math.hypot(i.ax,i.ay)>.1?Math.atan2(i.ay,i.ax):null,k=c.attack.type;game.shots.push({t});
 if(k!=='slash')sfx.play(k==='snipe'?'snipe':'shot_'+game.info[game.me].char,60);else sfx.play('swing',60);
 renderer.shoot(self,a,CHARS[game.info[game.me].char].color,['slash','lob'].includes(k)?0:c.attack.speed);
}
function read(){
 const self=game.players().find(p=>p.id===game.me&&p.x!==undefined),c=armOf(game.info[game.me].char,self?.fx&8192),i=input.read({pointer:input.device==='mouse'&&renderer.focus?renderer.pointer(input.mouse.x,input.mouse.y):null,self,flip:game.team===1,ranges:{fire:c.range,sup:c.super.range}}),holding=game.view.ball?.o===game.me;
 // 発射音だけは確定を待たずに鳴らす。命中はサーバーの結果で鳴らす。
 const p=game.self();if(i.fire&&p?.alive){if(holding||game.frozen){}else if(p.ammo-game.shots.length>=1&&p.cool<=2)shootNow(self,i,c);else if(p.ammo<1)sfx.play('empty',300);}return i;
}
function aim(){
 const q=renderer.shown?.find(x=>x.id===game.me&&x.x!==undefined),s=game.team===1?-1:1,walk=input.walk(),go={mx:walk.x*s,my:walk.y*s};
 if(input.aim){const c=armOf(game.info[game.me]?.char??'vdk',q?.fx&8192),r=input.aim.key==='sup'?c.super.range:c.range;return {x:input.aim.x*s*r,y:input.aim.y*s*r,key:input.aim.key,...go};}
 if(input.device==='mouse'&&game.me!==null){const p=renderer.pointer(input.mouse.x,input.mouse.y);if(p&&q)return {x:p.x-q.x,y:p.y-q.y,key:'fire',...go};}return null;
}
function frame(now){
 requestAnimationFrame(frame);const dt=Math.min(.1,Math.max(.001,(now-lastFrame)/1000));frames.push(now-lastFrame);if(frames.length>1800)frames.shift();lastFrame=now;
 if(!game||$('game').hidden||!game.view)return;
 game.shots=game.shots.filter(x=>game.time-x.t<.7);game.update(dt,read);hud();if(game.meta.demo)playDemo();if(game.meta.lesson)guide(dt);renderer.draw(dt,game.meta.demo?demoAim():aim());placeStamps();events();
}
requestAnimationFrame(frame);
// 記録票に書く計測値を開発者ツールから読むための入口。
window.kesoArena={get game(){return game;},stats(){const p95=a=>a.length?[...a].sort((x,y)=>x-y)[Math.floor(a.length*.95)]:null;return {frameP95:p95(frames),correctionP95:p95(game?.corrections??[]),rtt};}};
