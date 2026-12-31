// KESO ARENA の数値。企画書 v1.0 に値があるものはそのまま、無いものは「仮」と記す。
export const RULE_VERSION='arena-0.6';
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
// 技は仲間内で通じる本人のネタから作る。採用前に本人へ見せ、嫌なら差し替える。
export const CHARS={
 vdk:{name:'VDK',title:'元ダイヤ',role:'波がある火力',hp:4600,speed:2.9,reload:1.4,charge:5,range:6.5,
  attack:{type:'burst',name:'プラチナチナチナ',damage:480,count:3,gap:.09,speed:11,radius:.12,text:'まっすぐ飛ぶ3連射。全部当てると強い。'},
  super:{type:'diamond',name:'ダイヤに戻るだけ',distance:2.4,time:.2,range:2.4,last:4,count:5,haste:1.15,after:2,slow:.85,text:'踏み込んで4秒だけダイヤに戻る。3連射が5連射の爆盛りになり、足も速い。切れると降格して2秒遅くなる。'},
  gadget:{type:'relist',name:'倒産・新規上場',cool:18,heal:.3,text:'残りの弾をすべて手放して上場し直す。HPを30%回復し、降格も帳消し。'},
  trait:{type:'lastdeath',name:'ラストデス',bonus:.12,text:'0デスの間だけダメージ12%増。最初の1デスで終わる。'}},
 ishihara:{name:'石原',title:'効率厨',role:'詰めて一掃',hp:6800,speed:2.65,reload:1.6,charge:5,range:4.5,
  attack:{type:'spread',name:'塩漬け株券',damage:400,count:5,arc:.52,speed:10,radius:.12,text:'売りそびれた株券を5枚ばらまく。近いほど何枚も当たる。'},
  super:{type:'horse',name:'不労所得',damage:1200,width:1.5,distance:8,push:2,delay:.7,speed:12,range:8,text:'自分は働かず、馬が走る。敵を2マス押し出し、木柵を壊す。'},
  gadget:{type:'batch',name:'一括処理',cool:14,extra:3,arc:.3,text:'次の攻撃で残りの弾を全部まとめて撃つ。弾が多いほど枚数が増えて広がる。'},
trait:{type:'runner',name:'究極のランナー',full:3,haste:1.3,limit:6,ban:1.2,slow:.55,text:'走り続けるほど加速し、3秒で最大30%増。6秒走り続けるとチート検出でBANされ、少しの間遅くなる。荷物を持つと効かない。'}},
 chiba:{name:'千葉ゆうや',title:'河の支配者',role:'投擲',hp:4500,speed:2.9,reload:1.7,charge:4,range:7,
  attack:{type:'lob',name:'打牌',damage:1500,radius:1.2,delay:.8,text:'壁を越える放物線。着弾まで0.8秒。'},
  super:{type:'triangle',name:'聴牌',damage:2000,size:2.4,edge:.25,delay:1,range:7,text:'三角形の「辺」だけが痛い。中心は安全。'},
  gadget:{type:'retire',name:'引退します',cool:16,time:1.2,ammo:1,text:'1.2秒だけ引退する。姿が消えて攻撃も受けないが、何もできない。すぐ復帰して弾が1発戻る。'},
  trait:{type:'river',name:'河',time:2.5,slow:.6,text:'着弾した場所に2.5秒間、敵の足が40%遅くなる河を残す。'}},
 matsumoto:{name:'松本等しい',title:'この距離で',role:'距離の番人',hp:5200,speed:2.75,reload:1.4,charge:5,range:6,
  attack:{type:'wave',name:'うおw',damage:1000,speed:8.5,radius:.42,text:'敵を貫通する太い音波。並んだ敵にまとめて当たる。'},
  super:{type:'share',name:'均等配分',radius:3.5,range:3.5,text:'半径3.5マスの味方とHPを割合で等しく分け合う。瀕死の味方を救う。'},
  gadget:{type:'shove',name:'その距離はあかーん',cool:15,radius:2.4,keep:3.6,damage:200,text:'近すぎる敵を、ちょうどいい距離まで突き放す。ボールや入金も止まる。'},
  trait:{type:'distance',name:'良かったこの距離で',min:3,max:4.5,bonus:.3,text:'3〜4.5マス離れて当てるとダメージ30%増。近すぎても遠すぎてもだめ。'}},
 fujimura:{name:'藤村',title:'俺様が藤村',role:'出入りの激しい射手',hp:4900,speed:2.7,reload:1.5,charge:5,range:7.5,
  attack:{type:'single',name:'サーモン一貫',damage:1300,speed:13,radius:.14,text:'速くて重い1発。外すと痛い。'},
  super:{type:'frame',name:'くにがまえ',side:3.4,thick:.3,time:3.5,hp:1500,range:5.5,text:'狙った場所を「囗」の形に囲む。3.5秒閉じ込めて、弾もボールも止める。ゴール前や窓口には壁が立たない。'},
  gadget:{type:'return',name:'3秒後帰還',cool:14,delay:3,text:'押した場所へ、3秒後に帰ってくる。攻めてから一瞬で逃げられる。ボールや伝票を持っていると帰れない。'},
  trait:{type:'party',name:'4人揃ったら逃げ',radius:5,count:4,haste:1.2,text:'5マス以内に自分を入れて4人いると、足が20%速くなる（1対1では2人）。'}},
 kobe:{name:'神戸',title:'パワー系アセンダント',role:'重くて上手い',hp:6300,speed:2.4,reload:1.45,charge:5,range:7,
  attack:{type:'curve',name:'パワー＆テクニック',damage:1000,open:.55,cross:5,speed:10.5,radius:.16,text:'左右に開く重い2発が、5マス先でぴったり交差する。両方当てるのがテクニック。'},
  super:{type:'spin',name:'ルーレット',time:1.6,every:.1,turn:.42,damage:520,speed:9,radius:.14,range:5.5,text:'1.6秒間、自分が回って四方へ玉をまき散らす。動きながら使える。'},
  gadget:{type:'meal',name:'大盛り完食',cool:16,time:2,heal:.4,slow:.6,text:'2秒かけて食べ、HPを40%回復する。食べている間は足がさらに遅い。'},
  trait:{type:'geo',name:'ジオゲッサー',radius:5,kick:1.3,text:'5マス以内なら、草むらに隠れた敵の居場所を当てる。パワー系なのでシュートも30%遠くへ飛ぶ。足は遅い。'}},
 mechael:{name:'メカエル',title:'急に数十万',role:'爆発力',hp:4800,speed:2.75,reload:1.8,charge:5,range:5.5,
  attack:{type:'blast',name:'札束',damage:1150,blast:1.15,speed:9.5,radius:.16,text:'当たるか届き切ると破裂し、まわりの敵もまとめて巻き込む。'},
  super:{type:'cash',name:'数十万課金',count:5,gap:.18,delay:.55,spread:1.7,radius:1.1,damage:850,range:6,text:'急に札束を5つ投げ込む。壁を越えて次々に破裂する。'},
  gadget:{type:'pay',name:'急な課金',cool:15,cost:.2,charge:2,text:'HPを20%払って、必殺ゲージを2回ぶん増やす。'},
  trait:{type:'scary',name:'怖くないよ',radius:3,slow:.88,text:'本人は怖くない。でも姿が見えると、3マス以内の敵が勝手にびびって12%遅くなる。'}},
 nagoya:{name:'名古屋',title:'煽り散らかす人',role:'かく乱',hp:4800,speed:2.95,reload:1.2,charge:4,range:3.7,
  attack:{type:'spread',name:'煽り連打',damage:600,count:3,arc:.5,speed:12,radius:.13,text:'短い射程に3発。足で近づいて素早く撃つ。'},
  super:{type:'taunt',name:'煽り散らかす',distance:5,time:.35,range:5,radius:2.4,damage:800,slow:.6,last:2,stay:1.5,text:'5マス先まで突っ込んで煽り、まわりの敵を2秒遅くする。1.5秒後に元の場所へ帰る。'},
  gadget:{type:'cloak',name:'一人で温泉',cool:16,time:2,heal:.2,text:'2秒間、離れた敵から見えなくなり、マッサージでHPが20%回復する。撃つか近づくとばれる。'},
  trait:{type:'bully',name:'弱い者いじめ',under:.5,bonus:.15,text:'HPが半分以下の敵へのダメージが15%増える。元気な相手には普通。'}},
 sasaki:{name:'佐々木',title:'青森に幽閉された男',role:'頑丈だが下手',hp:6600,speed:2.6,reload:1.35,charge:5,range:5,
  attack:{type:'wild',name:'ガチャ押し',damage:590,count:4,arc:.95,speed:9.5,radius:.19,text:'りんごを4つ投げる。ゲームが下手なので、どこへ飛ぶかは毎回ばらばら。近いほど当たる。'},
  super:{type:'dive',name:'西府の戦車',distance:5,time:.55,range:5,width:.85,damage:1100,push:1.8,text:'地元の戦車で5マス突き進む。触れた敵を突き飛ばし、ボールも前へ飛ばす。'},
  gadget:{type:'guard',name:'青森に幽閉',cool:17,time:2,cut:.8,text:'2秒間その場から動けない代わりに、受けるダメージを80%減らす。攻撃はできる。'},
  trait:{type:'sushi',name:'まるでお寿司を食べる',every:5,heal:.06,text:'戦いの最中でも、5秒ごとに1貫食べてHPを6%回復する。'}},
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
