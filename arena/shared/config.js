// KESO ARENA の数値。企画書 v1.0 に値があるものはそのまま、無いものは「仮」と記す。
export const RULE_VERSION='arena-0.3';
export const TICK=30,DT=1/TICK;
export const ticks=s=>Math.round(s*TICK);
export const RADIUS=.35,SPEED=2.8, // SPEED は企画書の標準値（個別値がない場合に使う）
 AMMO=3;
export const COMBAT={interval:.32,regenDelay:3,regenRate:.12,respawn:4,invuln:1.5,bushReveal:2,revealFor:1};
export const SLIP={max:3,pick:.65,dropDelay:.4};
export const WINDOW={radius:1.3,hold:.8,cycle:25,warn:5};
export const BELL={radius:1,hold:1,open:6}; // radius は仮
export const OVERTIME=30;
// 1対1と2対2は「鬼神横丁」のルール値を集落駅前で代用する（仮）。
export const RULES={
 1:{target:8,time:120,spawn:6,cap:6},2:{target:8,time:120,spawn:6,cap:6},3:{target:12,time:150,spawn:5,cap:8},
};
// 3対3のサッカー。確認できた規則：2点先取、所持中は攻撃不可、シュートは弾1発、必殺シュートは遠くへ飛びゲージを消費、
// 撃破・ノックバックで落とす、同点なら障害物が消える1分の延長、なお同点なら引き分け。飛距離・速さ・拾える距離は仮。
export const BALL={target:2,time:150,overtime:60,radius:.3,pick:.7,regrab:.35,carry:.5,start:2,pause:3,kick:{distance:8,speed:13},power:{distance:14,speed:18},bounce:.6};
export const MODES={
 ball:{name:'ケソストライカー',lead:'ボールを奪って、相手ゴールへ2点先取。',map:'field'},
 vault:{name:'集落金庫破り',lead:'中央の伝票を拾って、光っている窓口へ。',map:'station'},
};
export const ruleOf=m=>m.mode==='ball'?BALL:RULES[m.size];
// HP・通常攻撃・射程・再装填・必要命中数・必殺は企画書の値。移動速度、弾速、広がり、gadget（ガジェット）、trait（特性）は仮。
export const CHARS={
 vdk:{name:'VDK',title:'元ダイヤ',role:'速攻',hp:4600,speed:2.95,reload:1.4,charge:5,range:6.5,
  attack:{type:'burst',name:'三連ダイヤ',damage:480,count:3,gap:.09,speed:11,radius:.12,text:'まっすぐ飛ぶ3連射。全部当てると強い。'},
  super:{type:'dash',name:'一瞬だけダイヤ',distance:2.8,time:.2,window:3,gap:.5,range:2.8,text:'3秒以内に2回突進。1回目で弾を誘い、2回目で抜ける。'},
  gadget:{type:'cash',name:'損切り',cool:14,cost:.12,ammo:2,text:'HPを12%払って弾を2発ぶん取り戻す。'},
  trait:{type:'streak',name:'高騰',haste:1.18,time:1.5,text:'3連射をすべて当てると1.5秒間、足が18%速くなる。'}},
 ishihara:{name:'石原',title:'不労所得',role:'重量級',hp:6800,speed:2.65,reload:1.6,charge:5,range:4.5,
  attack:{type:'spread',name:'馬券ばらまき',damage:420,count:5,arc:.52,speed:10,radius:.12,text:'5枚の散弾。近いほど何枚も当たる。'},
  super:{type:'horse',name:'競走馬「不労所得」',damage:1200,width:1.5,distance:8,push:2,delay:.7,speed:12,range:8,text:'予告のあと馬が直進。敵を2マス押し出し、木柵を壊す。'},
  gadget:{type:'shove',name:'まくり',cool:16,radius:2.2,push:1.6,damage:300,text:'まわりの敵を突き飛ばす。ボールや入金も止められる。'},
  trait:{type:'tough',name:'保険',below:.4,cut:.2,text:'HPが40%以下の間、受けるダメージが20%減る。'}},
 chiba:{name:'千葉ゆうや',title:'河の支配者',role:'投擲',hp:4200,speed:2.9,reload:1.7,charge:4,range:7,
  attack:{type:'lob',name:'打牌',damage:1500,radius:1.2,delay:.8,text:'壁を越える放物線。着弾まで0.8秒。'},
  super:{type:'triangle',name:'聴牌',damage:2000,size:2.4,edge:.25,delay:1,range:7,text:'三角形の「辺」だけが痛い。中心は安全。'},
  gadget:{type:'big',name:'立直',cool:10,scale:1.6,text:'次の打牌の着弾範囲が60%広がる。'},
  trait:{type:'river',name:'河',time:2.5,slow:.6,text:'着弾した場所に2.5秒間、敵の足が40%遅くなる河を残す。'}},
 matsumoto:{name:'松本等しい',title:'均等配分',role:'支援',hp:5200,speed:2.75,reload:1.3,charge:5,range:6,
  attack:{type:'wave',name:'等しい音波',damage:1100,speed:8.5,radius:.42,text:'敵を貫通する太い音波。並んだ敵にまとめて当たる。'},
  super:{type:'share',name:'均等配分',radius:3.5,range:3.5,text:'半径3.5マスの味方とHPを割合で分け合う。瀕死の味方を救う。'},
  gadget:{type:'heal',name:'割り勘',cool:20,radius:3.5,amount:700,text:'まわりの味方と自分を700回復する。'},
  trait:{type:'refund',name:'端数切り上げ',ammo:.5,text:'1回の音波を2人以上に当てると弾が半分戻る。'}},
 seira:{name:'セイラ',title:'もっと回せっ！',role:'近接',hp:6500,speed:2.6,reload:1.1,charge:4,range:2.3,
  attack:{type:'slash',name:'回転斬り',damage:1650,arc:1.9,text:'前方の扇形をまとめて斬る。射程は短いが重い。'},
  super:{type:'rage',name:'もっと回せっ！',time:4,haste:.25,heal:350,range:2.3,text:'4秒間、減ったHPに応じて最大25%加速。斬るたび350回復。'},
  gadget:{type:'lunge',name:'連ガチャ',cool:15,distance:2,time:.16,text:'進む方向へ2マス踏み込む。'},
  trait:{type:'feast',name:'確定演出',heal:.15,text:'敵を倒すと最大HPの15%を回復する。'}},
 fujimura:{name:'藤村',title:'通行止め',role:'長射程',hp:4900,speed:2.7,reload:1.5,charge:5,range:7.5,
  attack:{type:'single',name:'誘導灯',damage:1300,speed:13,radius:.14,text:'速くて重い1発。外すと痛い。'},
  super:{type:'wall',name:'通行止め',length:3,thick:.5,time:4,hp:2400,range:5,text:'長さ3マスの仮設壁を4秒置く。弾もボールも止める。'},
  gadget:{type:'bounce',name:'迂回路',cool:13,extra:4,text:'次の1発が壁で1回跳ね返り、4マス先まで伸びる。'},
  trait:{type:'sniper',name:'遠距離通勤',from:5,bonus:.15,text:'5マス以上離れた命中でダメージ15%増。'}},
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
