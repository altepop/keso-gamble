// 画面。届いた部屋の様子（room）をそのまま描き、押されたことを部屋へ伝えるだけ。勝ち負けや手の可否は決めない。
import {CARDS,BASICS,KINGDOM,SETS,TYPE_NAMES,byCost,is,PACKS,validKingdom} from '../shared/cards.js';
import {LEVELS} from '../shared/cpu.js';
import {RESIDENTS,resident,pickResident} from '../shared/residents.js';
import {ASK,CHOOSE,line} from './words.js';
import {soloLink,roomLink,hasSolo,kpSolo,AWAY,dropKpSolo,liveGames} from './link.js';
import {purse,enter} from './purse.js';
import {WIN,PLAY,FIRST,DEBUT,strongest,fee} from '../shared/pay.js';
import {spin} from './wheel.js';
import {before,after,watchDrag} from './motion.js';
import {bark,hush,last as lastWord} from './talk.js';
import {play,sound} from './sound.js';

const app=document.getElementById('app'),sheet=document.getElementById('sheet'),toastBox=document.getElementById('toast');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={get:(k,d)=>{try{return JSON.parse(localStorage.getItem('keso-deck:'+k))??d;}catch{return d;}},set:(k,v)=>{try{localStorage.setItem('keso-deck:'+k,JSON.stringify(v));}catch{}}};
const prefs={name:'',sound:true,fast:false,...store.get('prefs',{})};sound.on=prefs.sound;const savePrefs=()=>store.set('prefs',prefs);
let link=null,room=null,view=null,down=false,focus=null,picked=[],seen=-1,known=new Set(),lastMove=-1,picking=null,moves=[],paid=null;
/** 前に選んだ10種の決め方と長さ。新しい部屋を作る時に、部屋へ伝える。 */
const setup=()=>[prefs.ten??{t:'random',packs:['first','keso']},{t:'short',on:!!prefs.short}];
const setTen=m=>{prefs.ten=m;savePrefs();link.say(m);};
/** マイプリセット。この端末にだけ残る。 */
const mine=()=>store.get('mine',[]).filter(s=>typeof s?.name==='string'&&validKingdom(s.cards)),keepMine=l=>store.set('mine',l.slice(0,20));
const S=()=>room?.view?.seat;
const who=s=>s===S()?'あなた':esc(room.members[s]?.name??'');

// ---- 札 ----
const ALL=Object.keys(CARDS),BACK='<span class="back" aria-hidden="true"></span>';
const tone=c=>is(c,'curse')?'curse':is(c,'attack')?'attack':is(c,'reaction')?'reaction':is(c,'treasure')?'treasure':is(c,'victory')?'victory':'action';
/** 名前を折ってよい所。ほかでは折らず、入りきらない札では、いちばん長い行（--len、全角1字＝1）に合わせて字を小さくする。 */
const FOLD=/の(?=.)|訳は/;
const nameLen=t=>Math.max(...t.replace(FOLD,'$&\n').split('\n').map(x=>[...x.replace(/\uFE0F/g,'')].reduce((n,ch)=>n+(ch<'\u0080'?.66:/[‼⁉]/.test(ch)?1.35:1),0))).toFixed(2);
function tag(n,{attr='',cls='',count=null,cost=true,label=''}={}){
 const c=CARDS[n],at=ALL.indexOf(n);return `<button type="button" class="tag ${tone(n)} ${c.set==='keso'?'new':''} ${cls}" ${attr} aria-label="${esc(c.name)}${cost?`、${c.cost}コイン`:''}${count!==null?`、残り${count}枚`:''}${label}"><span class="art" style="--x:${at%8};--y:${Math.floor(at/8)}"></span><span class="name"><span style="--len:${nameLen(c.name)}">${esc(c.name).replace(FOLD,'$&<wbr>')}</span></span><span class="kind">${c.types.map(t=>TYPE_NAMES[t]).join('・')}</span>${cost?`<span class="cost">${c.cost}</span>`:''}${count!==null?`<span class="count">${count}</span>`:''}</button>`;
}
const rules=n=>{const c=CARDS[n];return `<p class="types">${c.types.map(t=>TYPE_NAMES[t]).join('・')}・${c.cost}コイン${c.set==='keso'?'・第2弾':''}</p><p class="text">${esc(c.text).replace(/\n――\n/g,'<hr>').replace(/\n/g,'<br>')}</p>`;};
function toast(t){toastBox.textContent=t;toastBox.classList.add('on');clearTimeout(toast.t);toast.t=setTimeout(()=>toastBox.classList.remove('on'),2200);}
/** foot: 「閉じる」の代わりに下へ固定するボタン。 */
function openSheet(html,cls='',foot=''){sheet.className=cls;sheet.innerHTML=`<div class="sheet-in">${html}</div>${foot?`<div class="endbar">${foot}</div>`:'<button type="button" class="close" data-a="close">閉じる</button>'}`;if(!sheet.open)sheet.showModal();sheet.scrollTop=0;}

// ---- はじめの画面 ----
function home(err=''){
 const typed=document.getElementById('name')?.value;if(typed!==undefined&&typed!==prefs.name){prefs.name=typed.trim().slice(0,10);savePrefs();}
 const code=(new URLSearchParams(location.search).get('room')??'').toUpperCase().replace(/[^A-Z]/g,'').slice(0,5);
 app.className='home';app.innerHTML=`<header class="logo"><div class="stack" aria-hidden="true">${['riso','sasaki','kobe','vdk','yuya'].map(n=>tag(n,{cost:false,attr:'tabindex="-1"'})).join('')}</div><h1>KESO<wbr>MINION</h1><p class="ruby">ケソミニオン</p><p>10枚の手持ちから、集落を丸ごと買い占める。</p></header>
 ${err?`<p class="err" role="alert">${esc(err)}</p>`:''}
 <label class="field">名前<input id="name" maxlength="10" autocomplete="nickname" placeholder="名なし" value="${esc(prefs.name)}"></label>
 ${purseBar()}<section class="way"><h2>ひとりで</h2>${purse.on?`${kpSolo()?'<button type="button" class="go" data-a="kp-solo">続きから</button><button type="button" class="sub" data-a="kp-solo-new">新しく始める</button>':'<button type="button" class="go" data-a="kp-solo-new">CPUと遊ぶ</button>'}${hasSolo()?'<button type="button" class="sub" data-a="solo">端末の続き（KPなし）</button>':''}`:hasSolo()?'<button type="button" class="go" data-a="solo">続きから</button><button type="button" class="sub" data-a="solo-new">新しく始める</button>':'<button type="button" class="go" data-a="solo-new">CPUと遊ぶ</button>'}</section>
 <section class="way"><h2>みんなで</h2>${AWAY?`<p>対戦は、Discordで本人を確かめるサーバーで遊びます。</p><a class="go" href="${AWAY}" target="_blank" rel="noopener">対戦サーバーを開く</a>`:`<button type="button" class="go" data-a="make">部屋を作る</button><form class="join" data-form="join"><input id="code" aria-label="部屋コード" placeholder="部屋コード" maxlength="5" autocapitalize="characters" autocomplete="off" value="${esc(code)}"><button class="sub">入る</button></form>`}</section>
 <section class="way" id="live" hidden></section>
 <nav class="foot"><button type="button" data-a="howto">遊び方</button><button type="button" data-a="book">カード図鑑</button>${prefsButtons()}</nav>`;live();
}
/** いま遊んでいる試合。はじめの画面を見ている間だけ、時々取り直す。 */
let liveAt=null;
async function live(){
 clearTimeout(liveAt);const games=await liveGames(),box=document.getElementById('live');if(!box||link)return;
 box.hidden=!games.length;box.innerHTML=`<h2>いま遊んでいる試合</h2><ul class="live">${games.slice(0,12).map(g=>`<li><div><b>${g.players.map(p=>`<span>${p.who?face(p.who):''}${esc(p.name)}</span>`).join('<i>対</i>')}</b><span>${Number(g.round)}周目・ケソタウン残り${Number(g.town)}${g.short?'・短い試合':''}${g.watching?`・観戦${Number(g.watching)}人`:''}</span></div><button type="button" class="sub" data-a="watch" data-id="${esc(g.code)}">観戦する</button></li>`).join('')}</ul>`;
 clearTimeout(liveAt);liveAt=setTimeout(()=>{if(document.visibilityState==='visible')live();},15000);
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!link)live();});
const kp=n=>n.toLocaleString('ja-JP')+' KP';
function purseBar(){
 if(purse.on)return `<section class="kp"><b>${kp(purse.balance)}${purse.test?'<small>練習用</small>':''}</b><span>${purse.debut?`はじめての1勝で +${kp(purse.debut)}`:purse.first?`今日の初勝利で +${kp(purse.first)}`:'今日の初勝利は受取済み'}</span></section>`;
 return purse.note?`<section class="kp"><span>${esc(purse.note)}</span>${purse.server?'<button type="button" class="sub" data-a="kp-again">つなぎ直す</button>':''}</section>`:'';
}
/** この席の顔ぶれで、もらえる額。 */
function odds(){if(!link.kp)return '';const people=room.members.filter(m=>!m.cpu).length,top=strongest(room.members.filter(m=>m.cpu).map(m=>m.cpu));if(people<2&&!top)return '';return `<p class="odds">勝つと <b>+${kp(fee(WIN[people>1?'human':top],room.short))}</b>　負けても <b>+${kp(fee(PLAY,room.short))}</b>${purse.first?`　今日の初勝利 <b>+${kp(purse.first)}</b>`:''}</p>`;}
const payout=()=>!link?.kp?'':!paid?'<p class="odds">KPを確認しています…</p>':paid.error?'<p class="odds">KPを受け取れませんでした。はじめの画面で残高を確かめてください。</p>':`<dl class="paid"><dt>この試合</dt><dd>+${kp(paid.amount)}</dd>${paid.firstPaid?`<dt>今日の初勝利</dt><dd>+${kp(paid.firstPaid)}</dd>`:''}${paid.debutPaid?`<dt>はじめての1勝</dt><dd>+${kp(paid.debutPaid)}</dd>`:''}<dt>残高</dt><dd>${kp(paid.balance)}</dd></dl>`;
const prefsButtons=()=>`<button type="button" data-a="sound" aria-pressed="${prefs.sound}">音 ${prefs.sound?'入':'切'}</button>`;
function begin(l){hush();link?.close();paid=null;room=view=null;focus=null;picked=[];seen=-1;known=new Set();lastMove=-1;down=false;link=l;}
function leave(){hush();link?.close();link=null;room=view=null;if(sheet.open)sheet.close();history.replaceState(null,'',location.pathname);home();}
function start(kind,code){const name=prefs.name;if(kind==='watch'){begin(roomLink({name,code,watch:true},hear));app.className='home';app.innerHTML='<p class="wait">つないでいます…</p>';}else if(kind==='solo'||kind==='solo-new')begin(soloLink({name,fresh:kind==='solo-new',pace:prefs.fast?.35:1,setup:setup()},hear));else if(kind.startsWith('kp-solo')){begin(roomLink({name,code:kind==='kp-solo'?kpSolo():null,session:purse.session,solo:true,fast:prefs.fast,setup:setup()},hear));app.className='home';app.innerHTML='<p class="wait">つないでいます…</p>';}else{begin(roomLink({name,code,session:purse.session,setup:setup()},hear));app.className='home';app.innerHTML='<p class="wait">つないでいます…</p>';}}

// ---- 届いたもの ----
function hear(m){
 if(m.t==='bye'){link?.close();link=null;room=view=null;if(sheet.open)sheet.close();home(m.why);return;}
 if(m.t==='down'){down=true;if(room)draw();return;}if(m.t==='up'){down=false;return;}
 if(m.t==='no'){toast(m.text);play('bad');return;}if(m.t==='called'){toast('Discordで募集しました');play('buy');return;}
 if(m.t==='paid'){paid=m;if(!m.error)Object.assign(purse,{balance:m.balance,first:m.first,debut:m.debut});const at=document.getElementById('payout');if(at)at.innerHTML=payout();if(m.amount)play('coin');return;}
 if(m.t==='hello'){if(m.watch){history.replaceState(null,'',location.pathname);toast('観戦しています。手札は見えません');return;}if(m.code&&!link.solo)history.replaceState(null,'',`${location.pathname}?room=${m.code}`);return;}
 if(m.t!=='room')return;const was=view;room=m;view=m.view;
 if(view&&!view.over)paid=null;if(!view){seen=-1;known=new Set();lastMove=-1;draw();return;}
 if(view.move!==lastMove||!was){focus=null;picked=[];lastMove=view.move;}
 const fresh=seen<0?[]:view.log.filter(e=>e.i>seen);if(view.log.length&&view.log.at(-1).i<seen){known=new Set();}seen=view.log.at(-1)?.i??0;moves=fresh;
 for(const e of fresh){if(e.k==='spin')spin(e,who(e.s));else if(e.k==='block')toast(`${room.members[e.s].name}は正式に逃げ`);else if(e.k==='push'&&e.to===view.seat){toast(`${room.members[e.s].name}から「${CARDS[e.c[0]].name}」を押しつけられた`);play('bad');}}
 if(was)bark(view,fresh,room.members);else hush();
 const last=fresh.at(-1);if(fresh.some(e=>e.k==='buy'))play('buy');else if(fresh.some(e=>e.k==='pay'))play('coin');else if(fresh.some(e=>e.k==='play'))play('card');
 const mine=view.ask?.seat===view.seat;if(mine&&view.ask.kind==='turn'&&was?.ask?.seat!==view.seat&&was)play('mine');
 if(view.over&&last&&last.k==='end'){play(link.watch||view.over.winners.includes(view.seat)?'win':'bad');draw();const end=view;setTimeout(()=>{if(view===end&&!sheet.open)result();},was&&!was.over?1400:0);return;}
 draw();
}
const say=(a)=>{link.say({t:'act',n:view.move,a});};

// ---- 部屋 ----
/** 住民の顔の代わりに、その人の札の絵を丸く出す。 */
const face=id=>{const at=ALL.indexOf(id);return `<span class="face" aria-hidden="true"><span class="art" style="--x:${at%8};--y:${Math.floor(at/8)}"></span></span>`;};
const power=l=>`<span class="power ${l}">${LEVELS[l]}</span>`;
/** CPUを選ぶ。id があれば、その席の人と入れかえる。 */
function residents(id=null){
 const taken=room.members.filter(m=>m.who&&m.id!==id).map(m=>m.who),now=room.members.find(m=>m.id===id)?.who;
 openSheet(`<h2>だれと遊ぶ？</h2><p>人によって、強さも集めるカードも違います。</p><button type="button" class="go" data-a="sit" data-id="${id??''}" data-who="">おまかせ</button>${['hard','normal','easy'].map(l=>`<h3>${LEVELS[l]}${link.kp?`<small>勝つと +${WIN[l].toLocaleString()} KP</small>`:''}</h3><ul class="people">${Object.entries(RESIDENTS).filter(([,r])=>r.level===l).map(([k,r])=>`<li><button type="button" data-a="sit" data-id="${id??''}" data-who="${k}" aria-pressed="${k===now}" ${taken.includes(k)?'disabled':''}>${face(k)}<b>${esc(r.name)}</b><span>${taken.includes(k)?'もう席にいます':esc(r.style)}</span></button></li>`).join('')}</ul>`).join('')}`,'tall');
}
const sameTen=(a,b)=>[...a].sort().join()===[...b].sort().join(),setName=k=>mine().find(s=>sameTen(s.cards,k))??SETS.find(s=>sameTen(s.cards,k));
const chip=(s,i,cur)=>`<button type="button" data-a="${i===null?'set':'my'}" data-id="${i??s.id}" aria-pressed="${s===cur||sameTen(s.cards,room.kingdom)}"><b>${esc(s.name)}</b>${s.note?`<span>${esc(s.note)}</span>`:''}</button>`;
/** 10種の決め方。ランダムか、自分で決めるか。 */
function tenBox(boss){
 const own=!room.packs,cur=own?setName(room.kingdom):null,list=mine(),packs=Object.entries(PACKS),label=own?cur?.name??'自分で選んだ10種':`ランダム（${packs.filter(([k])=>room.packs.includes(k)).map(x=>x[1]).join('と')}）`;
 const ten=`<div class="ten">${[...room.kingdom].sort(byCost).map(n=>tag(n,{attr:`data-info="${n}"`})).join('')}</div>`;
 if(!boss)return `<section><h2>今回の10種<small>${esc(label)}</small></h2>${ten}</section>`;
 const at=list.findIndex(s=>sameTen(s.cards,room.kingdom));
 return `<section><h2>10種の決め方</h2><div class="seg two" role="group" aria-label="10種の決め方"><button type="button" data-a="mode" data-id="random" aria-pressed="${!own}"><b>ランダム</b><span>毎回ちがう10種</span></button><button type="button" data-a="mode" data-id="own" aria-pressed="${own}"><b>自分で決める</b><span>おすすめ・マイプリセット</span></button></div>
 ${own?`<h3>おすすめ</h3><div class="chips">${SETS.map(s=>chip(s,null,cur)).join('')}</div><h3>マイプリセット</h3>${list.length?`<div class="chips">${list.map((s,i)=>chip(s,i,cur)).join('')}</div>`:'<p class="fine">まだありません。10種を選んで、名前を付けて残せます。</p>'}<div class="more">${at>=0?`<button type="button" class="sub" data-a="edit" data-id="${at}">直す</button><button type="button" class="sub" data-a="forget" data-id="${at}">消す</button>`:''}<button type="button" class="sub" data-a="pick10">${at>=0?'新しく作る':'10種を選ぶ・残す'}</button></div>`
 :`<div class="packs"><span>使うカード</span>${packs.map(([k,t])=>`<button type="button" data-a="pack" data-id="${k}" aria-pressed="${room.packs.includes(k)}">${t}</button>`).join('')}<button type="button" data-a="redraw" class="again">引き直す</button></div>`}
 <h3>${esc(own?label:'今回の10種')}</h3>${ten}</section>`;
}
function lobby(){
 const boss=room.host===room.you,mem=room.members,y=app.className==='lobby'?scrollY:0,slide=[...app.querySelectorAll('.chips')].map(x=>x.scrollLeft);app.className='lobby';
 app.innerHTML=`<header class="bar"><button type="button" data-a="leave">← やめる</button><h1>${link.watch?'観戦':link.solo?'ひとりで':'みんなで'}</h1><button type="button" data-a="howto">遊び方</button></header>
 ${room.note?`<p class="err">${esc(room.note)}</p>`:''}${down?'<p class="err">つなぎ直しています…</p>':''}
 ${link.solo||!room.code?'':`<section class="code"><span>部屋コード</span><strong>${room.code}</strong><button type="button" class="sub" data-a="copy">招待リンクをコピー</button>${boss&&link.kp&&mem.length<4?'<button type="button" class="sub" data-a="call">Discordで相手を募集する</button>':''}</section>`}
 <section><h2>席（${mem.length}/4）</h2><ul class="seats">${mem.map(m=>`<li>${m.who?face(m.who):''}<span class="who ${m.online?'':'off'}">${esc(m.name)}${m.cpu?power(m.cpu):''}${m.who?`<small>${esc(resident(m.who)?.style??'')}</small>`:''}${m.id===room.you?'（あなた）':''}${m.id===room.host&&!link.solo?'<em>部屋主</em>':''}</span>${m.cpu?boss?`<button type="button" data-a="swap" data-id="${m.id}" aria-label="${esc(m.name)}をほかの人にかえる">かえる</button><button type="button" data-a="drop" data-id="${m.id}" aria-label="${esc(m.name)}を外す">外す</button>`:'':boss&&m.id!==room.you?`<button type="button" data-a="kick" data-id="${m.id}">外す</button>`:m.online?'':'<span>接続待ち</span>'}</li>`).join('')}</ul>${boss&&mem.length<4?'<button type="button" class="sub" data-a="add">＋ CPUを入れる</button>':''}</section>
 ${boss?`<section><h2>長さ</h2><div class="seg two" role="group" aria-label="試合の長さ"><button type="button" data-a="long" data-id="" aria-pressed="${!room.short}"><b>ふつう</b><span>約20周</span></button><button type="button" data-a="long" data-id="1" aria-pressed="${room.short}"><b>短い</b><span>約12周。最初からお札2枚${link.kp?'。KPは半分':''}</span></button></div></section>`:`<section><h2>長さ<small>${room.short?'短い（約12周）':'ふつう（約20周）'}</small></h2></section>`}
 ${tenBox(boss)}
 <footer class="act">${odds()}${boss?`<button type="button" class="go" data-a="start" ${mem.length<2?'disabled':''}>${mem.length<2?'あと1人必要です':'始める'}</button>`:link.watch?`<p class="wait">次の試合が始まると、続けて観戦できます</p>${room.shut||mem.length>3?'':'<button type="button" class="go" data-a="sit-in">席に座って遊ぶ</button>'}`:'<p class="wait">部屋主が始めるのを待っています</p>'}</footer>`; if(y)scrollTo(0,y);app.querySelectorAll('.chips').forEach((x,i)=>{x.scrollLeft=slide[i]??0;});
}
let naming='',editing=null;
function picker(){const full=picking.size===10;openSheet(`<h2>10種を選ぶ（${picking.size}/10）</h2><label class="field">名前<input id="setname" maxlength="12" autocomplete="off" placeholder="残す時だけ" value="${esc(naming)}"></label>${Object.entries(PACKS).map(([s,t])=>`<h3>${t}${s==='keso'?'「限界集落の13人」':''}</h3><div class="ten">${KINGDOM.filter(n=>CARDS[n].set===s).sort(byCost).map(n=>tag(n,{attr:`data-toggle="${n}" aria-pressed="${picking.has(n)}"`,cls:picking.has(n)?'on':''})).join('')}</div>`).join('')}`,'tall',`<button type="button" class="sub" data-a="close">やめる</button><button type="button" class="sub" data-a="picked" ${full?'':'disabled'}>使う</button><button type="button" class="go" data-a="save-ten" ${full?'':'disabled'}>残して使う</button>`);}

// ---- 試合 ----
/** 今、その札で何ができるか。[ボタンの文字, 送る手] */
function deed(f){
 const q=view.ask;if(!f||!q||q.seat!==view.seat)return null;
 if(q.kind==='turn'){if(f.id&&q.plays.includes(f.id))return [q.phase==='action'?'使う':'出す',{play:f.id}];if(!f.id&&q.phase==='buy'&&q.buys.includes(f.n))return [`${CARDS[f.n].cost}コインで買う`,{buy:f.n}];}
 if(q.kind==='pile'&&!f.id&&q.piles.includes(f.n))return ['獲得する',{pick:f.n}];return null;
}
/** 自分の点と、終わりまでの近さ。ほかの人の点は、数えないと分からないので出さない。 */
function goal(v){const gone=Object.values(v.supply).filter(n=>!n).length,t=v.supply.town,near=!v.over&&(t<=2||gone===2);return `<p class="goal ${near?'near':''}">${link.watch?'<span>観戦中</span>':`<span>あなた<b>${v.score}</b>点</span>`}<span>ケソタウン残り<b>${t}</b></span><span>売り切れ<b>${gone}</b>/3山</span>${near?'<em>もうすぐ終わり</em>':''}${room.watching?`<span>観戦<b>${room.watching}</b>人</span>`:''}</p>`;}
function table(){
 const v=view,q=v.ask,me=v.players[v.seat],mine=q?.seat===v.seat,sel=mine&&q.kind==='cards',t=v.turn,myTurn=t.seat===v.seat;
 const can=new Set(!mine?[]:q.kind==='turn'?q.phase==='buy'?q.buys:[]:q.kind==='pile'?q.piles:[]),plays=new Set(!mine?[]:q.kind==='turn'?q.plays:sel&&q.from==='hand'?q.cards.map(c=>c.id):[]);
 const pile=n=>tag(n,{count:v.supply[n],attr:`data-pile="${n}"`,cls:[can.has(n)&&(CARDS[n].cost||q.kind==='pile')?'can':'',v.supply[n]?'':'out',focus&&!focus.id&&focus.n===n?'focus':''].join(' ')});
 const others=v.players.map((p,s)=>({p,s})).filter(x=>x.s!==v.seat);const order=v.seat===null?others:[...others.filter(x=>x.s>v.seat),...others.filter(x=>x.s<v.seat)];
 const act=v.players[t.seat],stage=act.play;
 const over=!!v.over;app.className='table'+(myTurn&&!over?' my':'')+(me?'':' watch');const was=before(app);
 app.innerHTML=`<header class="bar"><button type="button" data-a="menu">メニュー</button><ul class="foes">${order.map(({p,s})=>`<li data-seat="${s}" class="${t.seat===s?'now':''} ${room.members[s].online?'':'off'}"><b>${who(s)}</b><span class="mini" title="手札">${BACK}<em>手札</em>${p.hand}</span><span class="mini pile" title="山札">${BACK}<em>山札</em>${p.deck}</span>${p.savings?`<span>へそ${p.savings}</span>`:''}</li>`).join('')}</ul>${goal(v)}</header>
 <section class="supply" aria-label="場に売っているカード"><div class="basics">${BASICS.map(pile).join('')}</div><div class="ten">${[...v.kingdom].sort(byCost).map(pile).join('')}</div></section>
 <section class="stage" aria-label="出したカード"><div class="meters"><b>${over?'終わり':myTurn?'あなたの番':who(t.seat)+'の番'}</b><span class="${t.phase==='action'?'hot':''}">アクション<i>${t.actions}</i></span><span class="${t.phase==='buy'?'hot':''}">購入<i>${t.buys}</i></span><span class="coin">コイン<i>${t.coins}</i></span></div><div class="played">${stage.length?stage.map(c=>tag(c.n,{cost:false,attr:`data-info="${c.n}" data-c="${c.id}"`})).join(''):'<p>まだ何も出ていません</p>'}</div></section>
 <section class="info" aria-live="polite">${down?'<p class="err">つなぎ直しています…</p>':info(q,mine)}</section>
 ${me?`<section class="mine"><button type="button" class="heap deck ${me.deck?'':'empty'}" data-a="deck" aria-label="山札${me.deck}枚。自分のデッキを見る" style="--h:${Math.min(5,Math.ceil(me.deck/4))}">${BACK}<small>山札<i>${me.deck}</i></small></button>
 <div class="hand" aria-label="手札" style="--n:${Math.max(2,v.hand.length)}">${v.hand.map((c,i)=>tag(c.n,{attr:`data-hand="${c.id}" data-c="${c.id}" style="--i:${i-(v.hand.length-1)/2}"${sel?` aria-pressed="${picked.includes(c.id)}"`:''}`,cls:[plays.has(c.id)?'can':sel||mine&&q.kind==='pile'?'dim':'',picked.includes(c.id)?'on':'',focus?.id===c.id?'focus':''].join(' ')})).join('')||'<p>手札はありません</p>'}</div>
 <div class="heap discard ${me.discard?'':'empty'}" aria-label="捨て札${me.discard}枚">${me.top?tag(me.top,{cost:false,attr:`data-info="${me.top}"`}):BACK}<small>捨て札<i>${me.discard}</i></small></div>${me.savings?`<p class="purse">へそくり<i>${me.savings}</i></p>`:''}</section>`:`<section class="eye" aria-label="${who(t.seat)}の手札"><div class="backs">${BACK.repeat(Math.min(12,act.hand))}</div><p>${who(t.seat)}の手札 ${act.hand}枚（中身は見えません）</p></section>`}
 <footer class="act">${!me&&!over?'<button type="button" class="sub" data-a="leave">観戦をやめる</button>':over?'<button type="button" class="sub" data-a="finish">ホームへ</button><button type="button" class="go" data-a="result">結果を見る</button>':buttons(q,mine)}</footer>
 ${sel&&q.from!=='hand'?`<div class="look"><h2>${askOf(q)[0]}</h2><div class="ten">${q.cards.map(c=>tag(c.n,{attr:`data-hand="${c.id}" aria-pressed="${picked.includes(c.id)}"`,cls:'can '+(picked.includes(c.id)?'on':'')})).join('')}</div>${focus?`<div class="peek">${rules(focus.n)}</div>`:''}<div class="act">${buttons(q,mine)}</div></div>`:''}`;
 after(app,was,{fresh:moves,known,me:v.seat,ghost:n=>tag(n,{cost:false,attr:'tabindex="-1"'})});moves=[];for(const c of [...v.hand,...stage])known.add(c.id);
}
const askOf=q=>ASK[q.why](q,who);
/** ほかの人の、いちばん新しい番のまとめ。自分の番の間、ずっと出しておく。 */
function recap(skip=null){
 const last={};let cur=null;for(const e of view.log){if(e.k==='turn'){cur=e.s;last[cur]={play:[],buy:[],pay:0,hit:[]};continue;}const r=last[cur];if(!r)continue;
  if(e.k==='push'&&e.to===view.seat)r.hit.push(`${CARDS[e.c[0]].name}を押しつけた`);else if(e.s===cur){if(e.k==='play'&&!e.again)r.play.push(...e.c);if(e.k==='pay')r.pay+=e.c.length;if(e.k==='buy'||e.k==='gain')r.buy.push(...e.c);}
  else if(e.s===view.seat&&cur!==view.seat){const t={gain:`${CARDS[e.c?.[0]]?.name}が来た`,discard:`${e.c?.length}枚捨てさせた`,trash:`${CARDS[e.c?.[0]]?.name}を廃棄させた`}[e.k];if(t)r.hit.push(t);}}
 const mini=(n,cls='')=>`<button type="button" class="bit ${cls}" data-info="${n}" aria-label="${esc(CARDS[n].name)}"><span class="art" style="--x:${ALL.indexOf(n)%8};--y:${Math.floor(ALL.indexOf(n)/8)}"></span></button>`;
 const rows=view.players.map((_,i)=>((view.seat??-1)+1+i)%view.players.length).filter(s=>s!==view.seat).filter(s=>last[s]&&s!==skip).map(s=>{const r=last[s],m=room.members[s];
  return `<li>${m.who?face(m.who):`<span class="face word">${esc(m.name[0]??'')}</span>`}<div>${r.play.map(n=>mini(n)).join('')}${r.pay?`<span>財宝${r.pay}</span>`:''}<i aria-label="買った">→</i>${r.buy.length?r.buy.map(n=>mini(n,'got')).join('')+`<b>${r.buy.length===1?esc(CARDS[r.buy[0]].name):r.buy.length+'枚'}</b>`:'<span>買わず</span>'}${r.hit.length?`<em>${esc(r.hit.join('、'))}</em>`:''}</div></li>`;}).join('');
 return rows?`<ul class="recap" aria-label="ほかの人の前の番">${rows}</ul>`:null;
}
/** ほかの人が今したこと。大きな字で1つだけ出す。 */
function nowDoing(s){
 const e=view.log.findLast(e=>e.k==='turn'||e.s===s&&['play','pay','buy','gain','trash','reveal','spin','declare','push','save','cash','bust','mimic'].includes(e.k)),m=room.members[s];if(!e||e.k==='turn')return `<p class="now">${m.who?face(m.who):''}<b>${who(s)}の番</b></p>`;
 const c=['play','buy','mimic'].includes(e.k)?CARDS[e.c[0]]:null;return `<p class="now">${m.who?face(m.who):''}<b>${line(e,who)}</b></p>${c&&!is(c.id,'treasure')?`<p class="what">${esc(c.text.split('\n――')[0].replace(/\n/g,'。'))}</p>`:''}`;
}
function info(q,mine){
 const v=view,log=v.log.slice(-3).map(e=>`<li>${line(e,who)}</li>`).join('');
 if(focus&&!(mine&&q.kind==='cards')){const d=deed(focus);return `<div class="detail"><h2>${esc(CARDS[focus.n].name)}</h2>${rules(focus.n)}</div>${d?`<button type="button" class="go" data-a="do">${d[0]}</button>`:''}`;}
 if(v.over)return `<ol class="log">${log}</ol>`;
 if(!mine){const m=room.members[q.seat];if(m.online&&q.seat===v.turn.seat)return nowDoing(q.seat)+(recap(q.seat)??'');return `<p class="ask">${who(q.seat)}が${m.online?'考えています':'席を外しています。少し待つとCPUが代わります'}${q.src?`<small>「${CARDS[q.src].name}」</small>`:''}</p><ol class="log">${log}</ol>`;}
 let text;if(q.kind==='turn')text=q.phase==='action'?'アクションを使う（上へ引っぱるか、2回押す）':q.plays.length?'財宝を出してから、場のカードを買う':`${v.turn.coins}コインで買えるカードを選ぶ`;else if(q.kind==='option')text=CHOOSE[q.why](q);else text=askOf(q)[0];
 const src=q.src?`<small>「${CARDS[q.src].name}」</small>`:'';
 if(mine&&q.kind==='cards'&&focus)return `<p class="ask">${text}${src}</p><div class="detail small"><h2>${esc(CARDS[focus.n].name)}</h2>${rules(focus.n)}</div>`;
 if(q.kind==='option'&&q.card)return `<p class="ask">${text}${src}</p><div class="detail small">${rules(q.card)}</div>`;
 const before=q.kind==='turn'?recap():null;return `<p class="ask">${text}${src}</p>${before??`<ol class="log">${log}</ol>`}`;
}
function buttons(q,mine){
 if(!mine)return '<p class="wait">　</p>';
 if(q.kind==='turn'){
  if(q.phase==='action')return '<button type="button" class="sub" data-a="next">使わずに購入へ</button>';
  const sum=view.hand.filter(c=>q.plays.includes(c.id)).reduce((n,c)=>n+CARDS[c.n].coin,0);
  return `${q.plays.length?`<button type="button" class="go" data-a="pay">財宝をぜんぶ出す（+${sum}）</button>`:''}${q.savings?`<button type="button" class="sub" data-a="spend">へそくりを1使う（${q.savings}）</button>`:''}<button type="button" class="${q.plays.length?'sub':'go'}" data-a="next">${q.plays.length?'終える':'番を終える'}</button>`;
 }
 if(q.kind==='option')return q.options.map(([id,t])=>`<button type="button" class="${q.cards?'sub two':q.options[0][0]===id?'go':'sub'}" data-a="choose" data-id="${esc(id)}">${esc(t)}${q.cards?`<small>${esc(CARDS[id].text.split('\n――')[0].replace(/\n/g,'。'))}</small>`:''}</button>`).join('');
 if(q.kind==='pile')return q.optional?`<button type="button" class="sub" data-a="none">${askOf(q)[2]}</button>`:'<p class="wait">光っている札から選ぶ</p>';
 const [,yes,no]=askOf(q),n=picked.length;if(!n&&!q.min)return `<button type="button" class="sub" data-a="sure">${no??'選ばない'}</button>`;
 return `<button type="button" class="go" data-a="sure" ${n<q.min?'disabled':''}>${n<q.min?`あと${q.min-n}枚`:`${yes}${q.max>1?`（${n}枚）`:''}`}</button>`;
}
function draw(){if(!room)return;if(view)table();else lobby();}
function tapCard(id,n){
 const q=view.ask,mine=q?.seat===view.seat;
 if(mine&&q.kind==='cards'&&q.cards.some(c=>c.id===id)){if(picked.includes(id))picked=picked.filter(x=>x!==id);else if(q.max===1)picked=[id];else if(picked.length<q.max)picked=[...picked,id];else toast(`選べるのは${q.max}枚までです`);focus={id,n};draw();return;}
 tapFocus({id,n});
}
function tapFocus(f){const same=focus&&focus.id===f.id&&focus.n===f.n,d=deed(f);if(same&&d){say(d[1]);return;}focus=same?null:f;draw();}

// ---- 開く物 ----
function result(){
 const boss=room.host===room.you,o=view.over,rank=[...o.scores].sort((a,b)=>b.total-a.total||a.turns-b.turns),won=o.winners.includes(view.seat);
 openSheet(`<h2 class="big">${o.winners.length>1&&won?'引き分け':won?'集落はあなたのもの':`${o.winners.map(who).join('と')}の勝ち`}</h2><ol class="scores">${rank.map(x=>`<li class="${o.winners.includes(x.seat)?'top':''}"><b>${room.members[x.seat].who?face(room.members[x.seat].who):''}${who(x.seat)}</b><strong>${x.total}点</strong>${room.members[x.seat].who?`<q>${esc(lastWord(room.members[x.seat].who,o.winners.includes(x.seat)))}</q>`:''}<span>${Object.entries(x.rows).sort((a,b)=>b[1].vp-a[1].vp).map(([n,r])=>`<i><span class="bit" role="img" aria-label="${esc(CARDS[n].name)}"><span class="art" style="--x:${ALL.indexOf(n)%8};--y:${Math.floor(ALL.indexOf(n)/8)}"></span></span>×${r.count}<small>${r.vp>0?'+':''}${r.vp}</small></i>`).join('')}</span></li>`).join('')}</ol>${rank[0]&&rank[1]&&rank[0].total===rank[1].total&&o.winners.length===1?'<p>同点なので、番の少なかった人の勝ちです。</p>':''}<div id="payout">${payout()}</div><div class="more"><button type="button" class="sub" data-a="close">場を見る</button>${boss?`${room.packs?'<button type="button" class="sub" data-a="same">同じ10種で</button>':''}<button type="button" class="sub" data-a="lobby">設定を変える</button>`:''}</div>${boss?'':'<p>部屋主が次を決めるのを待っています。</p>'}`,'',`<button type="button" class="sub" data-a="finish">ホームへ</button>${boss?`<button type="button" class="go" data-a="start">もう一度${room.packs?'<small>別の10種で</small>':''}</button>`:''}`);
}
const HOWTO=`<h2>遊び方</h2><p class="lead">小銭7枚と空き家3枚から始めて、場のカードを買い足し、自分のデッキを育てるゲームです。<b>終わった時に、デッキの点が一番高い人の勝ち</b>。</p>
<ol class="steps"><li><b>アクション</b>手札のアクションを1枚使えます。「アクション +1」と書いてあれば、続けてもう1枚。</li><li><b>購入</b>財宝を出してコインにし、場のカードを1枚買います。買ったカードは捨て札へ。</li><li><b>片づけ</b>使った物も残った手札も全部捨てて、5枚引きます。山札が切れたら、捨て札を切り直します。買ったカードは、ここで回ってきます。</li></ol>
<h3>KP</h3><p>KESO PLAYから入って最後まで遊ぶと、KPがもらえます。勝つと、人か「つよい」CPUが相手で +${WIN.hard.toLocaleString()}、「ふつう」で +${WIN.normal}、「やさしい」で +${WIN.easy}。負けても +${PLAY}。「短い」試合は、どれも半分です。その日の初勝利は +${FIRST.toLocaleString()}（朝9時に更新）、はじめての1勝は +${DEBUT.toLocaleString()}。途中で出た時と、番の半分以上をCPUに任せた時はもらえません。</p><h3>観戦</h3><p>サーバーで遊んでいる試合（KPつきの「ひとりで」と「みんなで」）は、はじめの画面から観戦できます。手札はだれにも見えません。</p><h3>終わり方</h3><p>「ケソタウン」が売り切れるか、どれか3つの山が売り切れたら、その番で終わりです。</p>
<h3>こつ</h3><p>勝利点のカードは、点になるだけで途中は何もしません。早く買うと手札が重くなるので、まず「お札」「札束」とアクションで稼ぎ、8コインが出るようになったら「ケソタウン」へ。</p>
<h3>言葉</h3><dl><dt>廃棄</dt><dd>デッキから完全になくす。弱い札を減らすと、強い札がよく回る。</dd><dt>獲得</dt><dd>場の山から、ただでもらう。</dd><dt>アタック</dt><dd>ほかの人のじゃまをする。「正式に逃げ」で防げる。</dd></dl>
<h3>第2弾「限界集落の13人」の決まり</h3><dl><dt>ルーレット</dt><dd>8マスで、どのマスも同じ確率。目は 0・1・1・2・2・2・3・5（大当たり）。</dd><dt>へそくり</dt><dd>番が終わってもなくならないお金。自分の購入の時に、1つでコイン +1。</dd><dt>押しつけ</dt><dd>手札を左どなりの人の捨て札へ移す。</dd></dl><p class="fine">人物の札は、仲間内のネタをもとにした創作です。</p>`;
const book=()=>openSheet(`<h2>カード図鑑</h2>${[['base','土台'],['first','第1弾'],['keso','第2弾「限界集落の13人」']].map(([s,t])=>`<h3>${t}</h3><ul class="book">${Object.keys(CARDS).filter(n=>CARDS[n].set===s).map(n=>`<li>${tag(n,{attr:'tabindex="-1"'})}<div><h4>${esc(CARDS[n].name)}</h4>${rules(n)}</div></li>`).join('')}</ul>`).join('')}`,'tall');
const ownDeck=()=>{const all=Object.entries(view.mine).sort((a,b)=>byBook(a[0],b[0]));openSheet(`<h2>あなたのデッキ</h2><p>山札・手札・捨て札・出した札の合計です。</p><div class="ten">${all.map(([n,c])=>tag(n,{count:c,attr:`data-info="${n}"`})).join('')}</div>${view.trash.length?`<h3>廃棄されたカード（全員）</h3><p>${Object.entries(view.trash.reduce((o,n)=>({...o,[n]:(o[n]??0)+1}),{})).map(([n,c])=>`${CARDS[n].name}×${c}`).join('、')}</p>`:''}`);};
const byBook=(a,b)=>ALL.indexOf(a)-ALL.indexOf(b);
const menu=()=>openSheet(`<h2>メニュー</h2><div class="menu"><button type="button" data-a="howto">遊び方</button><button type="button" data-a="book">カード図鑑</button><button type="button" data-a="log">これまでの記録</button>${prefsButtons()}${link.solo?`<button type="button" data-a="fast" aria-pressed="${prefs.fast}">CPUの速さ：${prefs.fast?'はやい':'ふつう'}</button><button type="button" data-a="leave">中断してはじめの画面へ</button>`:link.watch?'<button type="button" data-a="leave">観戦をやめる</button>':`<button type="button" data-a="ask-leave">この部屋から出る</button>`}</div>`);

const useTen=cards=>{prefs.own=[...cards];setTen({t:'kingdom',cards:[...cards]});};
const ACTS={
 'kp-solo':()=>start('kp-solo'),'kp-solo-new':()=>start('kp-solo-new'),'kp-again':()=>enter(true),solo:()=>start('solo'),'solo-new':()=>start('solo-new'),make:()=>start('room',null),howto:()=>openSheet(HOWTO),book,menu,deck:ownDeck,result,close:()=>sheet.close(),
 log:()=>openSheet(`<h2>これまでの記録</h2><ol class="log full">${[...view.log].reverse().map(e=>`<li>${line(e,who)}</li>`).join('')}</ol>`),
 sound:b=>{prefs.sound=sound.on=!prefs.sound;savePrefs();b.textContent='音 '+(prefs.sound?'入':'切');b.setAttribute('aria-pressed',prefs.sound);play('card');},
 fast:()=>{prefs.fast=!prefs.fast;savePrefs();link.pace(prefs.fast?.35:1);menu();},
 leave:()=>{if(!link.solo)link.say({t:'leave'});leave();},
 // 終わった試合から出る。「続きから」に、終わった試合を残さない。
 finish:()=>{if(link.solo){if(link.kp)dropKpSolo();else link.say({t:'lobby'});}else link.say({t:'leave'});setTimeout(leave,0);},'ask-leave':()=>openSheet(`<h2>部屋から出ますか？</h2><p>${view&&!view.over?'試合の途中なので、あなたの席はCPUが引き継ぎます。戻ることはできません。':'もう一度入る時は、部屋コードが必要です。'}</p><button type="button" class="go" data-a="leave">出る</button>`),
 copy:async()=>{const u=`${location.origin}${location.pathname}?room=${room.code}`;try{await navigator.clipboard.writeText(u);toast('コピーしました');}catch{openSheet(`<h2>招待リンク</h2><p class="url">${esc(u)}</p>`);}},
 watch:b=>start('watch',b.dataset.id),'sit-in':()=>start('room',room.code),
 call:()=>link.say({t:'call'}),add:()=>residents(),swap:b=>residents(Number(b.dataset.id)),
 sit:b=>{const id=Number(b.dataset.id)||undefined,who=b.dataset.who||pickResident(room.members.filter(m=>m.who).map(m=>m.who));sheet.close();link.say({t:'cpu',...(id&&{id}),who});},drop:b=>link.say({t:'cpu',id:Number(b.dataset.id),level:null}),kick:b=>link.say({t:'kick',id:Number(b.dataset.id)}),
 mode:b=>{if(b.dataset.id==='random'){if(!room.packs)setTen({t:'random',packs:prefs.packs??['first','keso']});}else if(room.packs)setTen({t:'kingdom',cards:prefs.own??SETS[0].cards});},
 pack:b=>{const k=b.dataset.id,now=room.packs.includes(k)?room.packs.filter(x=>x!==k):[...room.packs,k];if(!now.length)return toast('どちらかは使います');prefs.packs=now;setTen({t:'random',packs:now});},redraw:()=>link.say({t:'random',packs:room.packs}),
 set:b=>useTen(SETS.find(s=>s.id===b.dataset.id).cards),my:b=>useTen(mine()[b.dataset.id].cards),
 pick10:()=>{editing=null;naming='';picking=new Set(room.kingdom);picker();},edit:b=>{editing=Number(b.dataset.id);naming=mine()[editing].name;picking=new Set(room.kingdom);picker();},
 picked:()=>{sheet.close();useTen([...picking]);},
 'save-ten':()=>{const l=mine(),name=naming.trim().slice(0,12);if(!name){toast('残すには、名前を付けてください');document.getElementById('setname').focus();return;}const s={name,cards:[...picking]};
  if(editing!==null)l[editing]=s;else{const i=l.findIndex(x=>x.name===name);if(i>=0)return toast('同じ名前のプリセットがあります');if(l.length>=20)return toast('残せるのは20個までです');l.push(s);}keepMine(l);sheet.close();useTen(s.cards);lobby();toast('マイプリセットに残しました');},
 forget:b=>openSheet(`<h2>「${esc(mine()[b.dataset.id].name)}」を消しますか？</h2>`,'',`<button type="button" class="sub" data-a="close">やめる</button><button type="button" class="go" data-a="forget-yes" data-id="${b.dataset.id}">消す</button>`),'forget-yes':b=>{keepMine(mine().filter((_,i)=>i!==Number(b.dataset.id)));sheet.close();lobby();},
 long:b=>{prefs.short=!!b.dataset.id;savePrefs();link.say({t:'short',on:prefs.short});},same:()=>{sheet.close();link.say({t:'start',same:true});},
 start:()=>{if(sheet.open)sheet.close();link.say({t:'start'});},lobby:()=>{sheet.close();link.say({t:'lobby'});},
 do:()=>{const d=deed(focus);if(d)say(d[1]);},next:()=>say({next:true}),pay:()=>say({treasures:true}),spend:()=>say({spend:1}),choose:b=>say({pick:b.dataset.id}),none:()=>say({pick:null}),sure:()=>say({pick:picked}),
};
function click(e){
 const b=e.target.closest('button');if(!b||b.disabled)return;const d=b.dataset;
 if(d.a)return ACTS[d.a]?.(b);
 if(d.toggle){if(picking.has(d.toggle))picking.delete(d.toggle);else if(picking.size<10)picking.add(d.toggle);else return toast('10種までです。先にどれかを外してください');const y=sheet.scrollTop;picker();sheet.scrollTop=y;return;}
 if(d.pile)return tapFocus({n:d.pile});if(d.hand){const id=Number(d.hand),c=view.hand.find(c=>c.id===id)??(Array.isArray(view.ask?.cards)?view.ask.cards.find(c=>c.id===id):null);if(c)tapCard(id,c.n);return;}
 if(d.info){if(view&&!sheet.open){focus=focus?.n===d.info&&!focus.id?null:{n:d.info,id:0};draw();}else openSheet(`<div class="one">${tag(d.info,{attr:'tabindex="-1"'})}<div><h2>${esc(CARDS[d.info].name)}</h2>${rules(d.info)}</div></div>`);}
}
document.addEventListener('click',click);
sheet.addEventListener('click',e=>{if(e.target===sheet)sheet.close();});
document.addEventListener('input',e=>{if(e.target.id==='setname')naming=e.target.value;});
document.addEventListener('change',e=>{if(e.target.id==='name'){prefs.name=e.target.value.trim().slice(0,10);savePrefs();}});
document.addEventListener('submit',e=>{e.preventDefault();const c=document.getElementById('code').value.toUpperCase().replace(/[^A-Z]/g,'');if(c.length!==5)return toast('部屋コードは英字5文字です');start('room',c);});
const ofButton=b=>b.dataset.pile?{n:b.dataset.pile}:{id:Number(b.dataset.hand),n:view?.hand.find(c=>c.id===Number(b.dataset.hand))?.n};
watchDrag(app,b=>{const d=view&&deed(ofButton(b));return d?()=>say(d[1]):null;});
home();enter().then(()=>{if(!link)home();});
