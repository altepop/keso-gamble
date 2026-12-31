// KESO ARENA の数値。企画書 v1.0 に値があるものはそのまま、無いものは「仮」と記す。
export const RULE_VERSION='arena-0.2';
export const TICK=30,DT=1/TICK;
export const ticks=s=>Math.round(s*TICK);
export const RADIUS=.35,SPEED=2.8,AMMO=3;
export const COMBAT={interval:.32,regenDelay:3,regenRate:.12,respawn:4,invuln:1.5,bushReveal:2,revealFor:1};
export const SLIP={max:3,pick:.65,dropDelay:.4};
export const WINDOW={radius:1.3,hold:.8,cycle:25,warn:5};
export const BELL={radius:1,hold:1,open:6}; // radius は仮
export const OVERTIME=30;
// 1対1と2対2は「鬼神横丁」のルール値を集落駅前で代用する（仮）。
export const RULES={
 1:{target:8,time:120,spawn:6,cap:6},2:{target:8,time:120,spawn:6,cap:6},3:{target:12,time:150,spawn:5,cap:8},
};
// speed（弾速）、burst の間隔、spread、三角形の大きさは仮。
// 3対3のサッカー。確認できた規則：2点先取、所持中は攻撃不可、シュートは弾1発、必殺シュートは遠くへ飛びゲージを消費、
// 撃破・ノックバックで落とす、同点なら障害物が消える1分の延長、なお同点なら引き分け。飛距離・速さ・拾える距離は仮。
export const BALL={target:2,time:150,overtime:60,radius:.3,pick:.7,regrab:.35,carry:.5,start:2,pause:3,kick:{distance:8,speed:13},power:{distance:14,speed:18},bounce:.6};
export const MODES={
 ball:{name:'ケソストライカー',lead:'ボールを奪って、相手ゴールへ2点先取。',map:'field'},
 vault:{name:'集落金庫破り',lead:'中央の伝票を拾って、光っている窓口へ。',map:'station'},
};
export const ruleOf=m=>m.mode==='ball'?BALL:RULES[m.size];
export const CHARS={
 vdk:{name:'VDK',title:'元ダイヤ',hp:4600,reload:1.4,charge:5,range:6.5,
  attack:{type:'burst',damage:480,count:3,gap:.09,speed:11,radius:.12},
  super:{type:'dash',name:'一瞬だけダイヤ',distance:2.8,time:.2,window:3,gap:.5,range:2.8},
  hint:'3連射。突進は2回まで。1回目で誘い、2回目で窓口へ。'},
 ishihara:{name:'石原',title:'不労所得',hp:6800,reload:1.6,charge:5,range:4.5,
  attack:{type:'spread',damage:420,count:5,arc:.52,speed:10,radius:.12},
  super:{type:'horse',name:'競走馬「不労所得」',damage:1200,width:1.5,distance:8,push:2,delay:.7,speed:12,range:8},
  hint:'近距離の散弾。予告のあと馬が走り、木柵を壊して敵を押し出す。'},
 chiba:{name:'千葉ゆうや',title:'河の支配者',hp:4200,reload:1.7,charge:4,range:7,
  attack:{type:'lob',damage:1200,radius:1.1,delay:.8},
  super:{type:'triangle',name:'聴牌',damage:2000,size:2.4,edge:.25,delay:1,range:7},
  hint:'壁を越える投擲。聴牌は三角形の「辺」だけが痛い。'},
};
export const CHAR_IDS=Object.keys(CHARS);
export const TEAMS=[{name:'朱組',mark:'▲'},{name:'藍組',mark:'●'}];

// 左下原点。壁は整数マスに揃え、CPU の経路探索と衝突判定で同じ矩形を使う。
const symmetry=(W,H)=>{const mirror=r=>[r,{...r,y:H-r.y-r.h}];return [mirror,r=>[r,{...r,x:W-r.x-r.w}].flatMap(mirror)];};
const [,both]=symmetry(24,18),[fold,quad]=symmetry(21,33);
export const MAPS={station:{
 id:'station',name:'集落駅前',w:24,h:18,
 spawn:[{x:12,y:2},{x:12,y:16}],
 exits:[[{x:8,y:2},{x:16,y:2}],[{x:8,y:16},{x:16,y:16}]],
 slip:{x:12,y:9},
 windows:[{x:4,y:9,name:'西口'},{x:20,y:9,name:'東口'}],
 bells:[{x:12,y:5},{x:12,y:13}],
 stone:[...both({x:8,y:6,w:2,h:1}),{x:7,y:8,w:1,h:2},{x:16,y:8,w:1,h:2},...both({x:5,y:3,w:1,h:2})],
 wood:[...both({x:10,y:3,w:1,h:1}),...both({x:4,y:6,w:2,h:1})],
 woodHp:2400,
 bush:[...both({x:0,y:4,w:2,h:3}),...both({x:7,y:4,w:2,h:1})],
},field:{
 id:'field',name:'商店街グラウンド',w:21,h:33,
 spawn:[{x:10.5,y:3},{x:10.5,y:30}],
 exits:[[{x:4,y:2},{x:17,y:2}],[{x:4,y:31},{x:17,y:31}]],
 ball:{x:10.5,y:16.5},windows:[],bells:[],
 // goals[t] は t 組が守るゴール。line を越えたら得点。
 goals:[{x:7,w:7,line:1.2,y:0},{x:7,w:7,line:31.8,y:33}],
 posts:quad({x:6,y:0,w:1,h:2}),
 stone:[...quad({x:3,y:8,w:3,h:1}),...quad({x:5,y:12,w:1,h:2}),...fold({x:9,y:10,w:3,h:1}),...quad({x:0,y:12,w:1,h:1})],
 wood:[...quad({x:7,y:5,w:2,h:1}),...quad({x:1,y:4,w:2,h:1})],
 woodHp:2400,
 bush:[...quad({x:0,y:8,w:3,h:3}),...quad({x:2,y:14,w:3,h:2}),...quad({x:7,y:11,w:2,h:2})],
}};
