// KESO ARENA の数値。企画書 v1.0 に値があるものはそのまま、無いものは「仮」と記す。
export const RULE_VERSION='arena-0.1';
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
const mirror=r=>[r,{...r,y:18-r.y-r.h}];
const both=r=>[r,{...r,x:24-r.x-r.w}].flatMap(mirror);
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
}};
