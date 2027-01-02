// KESO ARENA の数値。企画書 v1.0 に値があるものはそのまま、無いものは「仮」と記す。
export const RULE_VERSION='arena-0.42';
export const TICK=30,DT=1/TICK;
export const ticks=s=>Math.round(s*TICK);
export const RADIUS=.35,SPEED=2.8, // SPEED は企画書の標準値（個別値がない場合に使う）
 AMMO=3;
export const COMBAT={interval:.32,regenDelay:3,regenRate:.12,respawn:4,invuln:1.5,bushReveal:2,revealFor:1};
// 金庫破り：敵の陣地にある金庫を先に壊した方の勝ち。時間切れなら、残りの%が多い方の勝ち、同じなら引き分け。
// 自分の攻撃で自分の金庫は傷つかない。耐久は、模擬試合の長さを見て決めた仮の値。
export const RULES={
 1:{hp:22000,time:120},2:{hp:42000,time:150},3:{hp:62000,time:150},
};
// 3対3のサッカー。確認できた規則：2点先取、所持中は攻撃不可、シュートは弾1発、必殺シュートは遠くへ飛びゲージを消費、
// 撃破・ノックバックで落とす、同点なら障害物が消える1分の延長、なお同点なら引き分け。飛距離・速さ・拾える距離は仮。
export const BALL={target:2,time:150,overtime:60,radius:.3,pick:.7,regrab:.35,carry:.5,start:2,pause:3,kick:{distance:6,speed:10.5},power:{distance:10,speed:15},bounce:.6,respawn:7}; // 復活が早いと、倒しても攻めきる前にゴールをふさがれて引き分けが増える（模擬試合80回で、4秒は22回・7秒は6回）
// モードはここへ1行足せば、選ぶ画面のカード・トロフィー・レートの枠が増える。maps の順に30分ごとで入れ替わる。
export const MODES={
 ball:{name:'ケソストライカー',lead:'ボールを奪って、相手ゴールへ2点先取。',color:'#24905a',maps:['field','danchi','kasen','yabu']},
 vault:{name:'集落金庫破り',lead:'敵の金庫を先に壊せば勝ち。',color:'#e07a1c',maps:['station','depot','harbor','take']},
};
/** 30分ごとの入れ替え。毎時0分と30分に、全員同時に変わる。遊んでいる試合の途中では変わらない。 */
export const ROTATE=30*60e3;
export const mapAt=(mode,now)=>{const maps=MODES[mode].maps;return maps[Math.floor(now/ROTATE)%maps.length];};
export const ruleOf=m=>m.mode==='ball'?BALL:RULES[m.size];
// HP・通常攻撃・射程・再装填・必要命中数・必殺は企画書の値。移動速度、弾速、広がり、gadget（ガジェット）、trait（特性）は仮。
// 技は仲間内で通じる本人のネタから作る。採用前に本人へ見せ、嫌なら差し替える。
// 役割の方針（オーナー指定）。無難＝素直で誰でも使える。尖り＝難しいが、決まれば一番強い。回復＝味方を治す役。渋い＝普段は地味で、刺さる場面では強い。
export const KINDS={無難:'素直で使いやすい',尖り:'くせが強く、練習がいる',回復:'味方のHPを回復して支える',渋い:'地味だけど、はまる場面がある'};
export const CHARS={
 vdk:{color:'#35b6d8',play:'味方と同じ敵を撃って、印をはじけさせる',name:'VDK',kind:'無難',hard:1,weapon:'連射銃',title:'実力でプラチナ',role:'2番手の火力',hp:4900,speed:2.9,reload:1.4,charge:5,range:6.5,
  attack:{type:'burst',name:'プラチナチナチナ',damage:450,count:3,gap:.09,speed:11,radius:.12,text:'まっすぐ飛ぶ3連射。全部当てると強い。'},
  super:{type:'diamond',name:'ダイヤに戻るだけ',distance:2.4,time:.2,range:2.4,last:4,count:6,haste:1.45,after:2,slow:.85,text:'弾を満タンにして踏み込み、4秒だけダイヤに戻る。3連射が6連射の爆盛りになり、足も1.45倍速い。切れると降格して2秒遅くなる。'},
  gadget:{type:'relist',name:'倒産・新規上場',cool:18,heal:.3,text:'残りの弾をすべて手放して上場し直す。HPを30%回復し、降格も帳消し。'},
  trait:{type:'mark',name:'2番手',need:3,last:4,damage:800,text:'VDKが当てた敵に印が付く。続けて味方かVDKが当てるたびに増え、3つたまるとはじけて800ダメージ。味方と同じ敵を撃つほど早い。'}},
 ishihara:{color:'#7ed03c',play:'殴ってためて、銃に替えて撃ち抜く',name:'石原',kind:'尖り',hard:3,weapon:'近接＋銃',skill:'スタック管理。近接でためた段階を、銃に替えて使う',title:'リセマラ中のアセンダント',role:'殴ってためて撃つ',hp:5500,speed:2.85,reload:1.15,charge:5,range:2.4,
  attack:{type:'slash',name:'職場ぎらいパンチ',damage:700,arc:.8,text:'狭い範囲を殴るので、しっかり狙う必要がある。最初はとても弱いが、当てるたびにエスカレーションが1段階上がって強くなる。'},
  alt:{weapon:'銃',range:7.5,reload:1.2,attack:{type:'single',name:'アセンダント撃ち',damage:850,spend:.8,speed:17,radius:.13,text:'リセマラで銃に替えた時の攻撃。遠くまで届く1発。段階が高いほど重く、撃つたびに1段階使う。最大の5段階で撃った1発は、敵も壁も貫く。段階がないと弱い。'}},
  super:{type:'horse',name:'不労所得',damage:1500,rise:.12,width:1.5,distance:8,push:2,delay:.7,speed:12,range:8,text:'職場が嫌いなので自分は働かず、馬が走る。敵を2マス押し出し、壁も壊す。エスカレーションの段階を全部使い、1段階ごとに威力が12%増える。'},
  gadget:{type:'reroll',name:'リセマラ',cool:1.5,every:10,heal:.3,charge:2,text:'引き直して近接と銃を入れ替える。10秒に1回は抽選も付き、「弾が満タン」「HP30%回復」「ウルトゲージ2回ぶん」「はずれ」のどれかが出る。'},
  trait:{type:'escalate',name:'エスカレーション',max:5,kill:2,last:4,damage:.25,cut:.07,speed:.05,text:'近接を当てると1段階、敵を倒すと2段階上がる。最大5段階で、ダメージ125%増・足25%増・受けるダメージ35%減。4秒ためないと1段階ずつ下がる。最大で銃に替えると、最初の1発が敵も壁も貫く。'}},
 chiba:{color:'#1f7a5a',play:'近づくほど、扇がまとめて当たる',name:'千葉ゆうや',kind:'無難',hard:2,weapon:'扇撃ち',title:'文句の多いコメ天',role:'扇形にばらまく',hp:5000,speed:2.8,reload:1.6,charge:6,range:6,
  attack:{type:'burst',name:'文句打牌',damage:335,count:3,fan:3,arc:.62,gap:.16,speed:10,radius:.13,text:'文句と一緒に、牌を扇形に3枚ずつ3回続けて投げる。遠くでは広がり、近いほどまとめて当たる。'},
  super:{type:'triangle',name:'聴牌',damage:2400,size:2.4,edge:.25,delay:.9,range:7,text:'三角形の「辺」だけが痛い。中心は安全。中の壁と草は消える。'},
  gadget:{type:'retire',name:'引退します',cool:16,time:1.2,ammo:1,text:'1.2秒だけ引退する。姿が消えて攻撃も受けないが、何もできない。すぐ復帰して弾が1発戻る。'},
  trait:{type:'tiles',name:'白發中',bonus:.3,heal:.3,slow:.65,last:1.2,text:'投げる牌が、白・發・中の順に変わる。白は30%痛い。發は与えたダメージの30%を回復。中は敵を1.2秒遅くする。次の牌は頭の上に出る。'}},
 matsumoto:{color:'#9a5fd0',play:'声を敵と味方の間で跳ね返らせる',name:'松本等しい',kind:'回復',hard:2,weapon:'跳ね返る声',title:'しばかれない男',role:'回復役',hp:4800,speed:2.75,reload:1.4,charge:5,range:6,
  attack:{type:'wave',name:'うおw',damage:750,mend:560,speed:9.5,radius:.32,bounce:2,leap:4.5,text:'声が、敵と味方の間を2回まで跳ね返る。敵にはダメージ、味方（自分も）にはHP560の回復。味方に先に当ててもいい。'},
  super:{type:'share',name:'均等配分',radius:4.5,range:4.5,heal:1100,text:'半径4.5マスの味方とHPを割合で等しく分け合い、そのうえで全員のHPを1100回復する。瀕死の味方を救う。'},
  gadget:{type:'shove',name:'兄さん…あかーん！',cool:15,radius:2.4,keep:3.6,damage:200,text:'近すぎる敵を止めに入って、離れた所まで突き放す。ボールも落とす。'},
  trait:{type:'distance',name:'良かったこの距離で',far:4,cut:.25,radius:3,text:'4マス以上離れた敵からの攻撃は、離れているおかげで25%減る。3マス以内の味方にも同じように効く。'}},
 fujimura:{color:'#ff8fa0',play:'皿をならべて、一気に手元へ呼び戻す',name:'藤村',kind:'尖り',hard:3,weapon:'寿司皿',skill:'皿の置き場所。敵が、残した皿と自分の間に来た時に呼び戻す',title:'何事も偏る男',role:'遠くから一点狙い',hp:4600,speed:2.7,reload:1.6,charge:5,range:8.7,
  attack:{type:'single',name:'サーモン一択',damage:1200,speed:12.5,radius:.28,plate:6,text:'偏食なのでサーモンしか投げない。敵を突き抜けて遠くまで飛び、届いた場所に皿が6秒残る。'},
  super:{type:'frame',name:'くにがまえ',side:3.4,thick:.3,time:3.5,hp:1500,damage:1000,range:5.5,text:'狙った場所を「囗」の形に囲み、中の敵に1000ダメージ。3.5秒閉じ込めて、弾もボールも止める。ゴール前には壁が立たない。囲んだ所の壁と草は消える。'},
  gadget:{type:'recall',name:'帰還',cool:5,damage:550,speed:20,radius:.36,text:'残っている皿を、全部まとめて手元へ呼び戻す。壁も越えて帰ってきて、途中の敵1人に1皿550ダメージ。'},
  trait:{type:'bias',name:'偏りまくり',need:3,root:1,text:'1回の帰還で皿が3枚当たった敵は、1秒間その場から動けない。'}},
 kobe:{color:'#a3193f',play:'止まって直線、横に動いてカーブ。1発が最重量',name:'神戸',kind:'尖り',hard:3,weapon:'狙撃銃',skill:'カーブショットと位置取り。足が一番遅いので、狙われたら逃げきれない',title:'オペを持つ男',role:'一番の長射程',hp:4300,speed:2.4,reload:2.2,charge:6,range:11,
  attack:{type:'snipe',name:'オペ',damage:2150,still:.3,moving:.55,open:.6,cross:4,speed:22,radius:.12,text:'一番遠くまで届く、一番重い1発。止まって撃つとまっすぐ。横に動きながら撃つとカーブショットになり、壁の横を回って、狙った所でちょうど戻ってくる。前後に動きながらだと威力が55%に落ちる。'},
  super:{type:'rail',name:'ルーレット',damage:3200,delay:.75,width:1,range:14,refund:1,text:'0.75秒かまえて、赤黒の特大の一発に全部賭ける。14マス先まで全部の壁と敵を貫き、壊せる壁は壊す。1人でも当たると、払い戻しでオペの弾が1発戻る。撃つ線は相手にも見える。'},
  gadget:{type:'meal',name:'大盛り完食',cool:16,time:2,heal:.4,slow:.6,text:'2秒かけて食べ、HPを40%回復する。食べている間は足がさらに遅い。'},
  trait:{type:'geo',name:'ジオゲッサー',radius:6,kick:1.3,text:'6マス以内なら、草むらに隠れた敵の居場所を当てる。パワー系なのでシュートも30%遠くへ飛ぶ。足は遅い。'}},
 mechael:{color:'#2f62c9',play:'札束の山を並べて、まとめて爆発させる',name:'メカエル',kind:'無難',hard:2,weapon:'爆弾',title:'急に数十万',role:'爆発力',hp:5000,speed:2.75,reload:1.6,charge:5,range:6.2,
  attack:{type:'blast',name:'札束',damage:1250,blast:1.15,speed:11.5,radius:.16,text:'当たるか届き切ると破裂し、まわりの敵もまとめて巻き込む。'},
  super:{type:'cash',name:'数十万課金',count:5,gap:.18,delay:.55,spread:1.7,radius:1.2,damage:950,range:6.5,text:'急に札束を5つ投げ込む。壁を越えて次々に破裂し、まわりの壁も壊す。'},
  gadget:{type:'pile',name:'急な課金',cool:4,cost:.06,max:3,time:12,radius:1.8,damage:1900,link:3.4,text:'HPを6%払って、足元に札束の山を置く（3つまで、12秒）。自分の札束を当てると大爆発し、近くの山にもつながって爆発する。'},
  trait:{type:'scary',name:'怖くないよ',radius:3,slow:.88,text:'本人は怖くない。でも姿が見えると、3マス以内の敵が勝手にびびって12%遅くなる。'}},
 nagoya:{color:'#f0902e',play:'お湯につけて、もう1杯でのぼせさせる',name:'名古屋',kind:'尖り',hard:3,weapon:'投擲',skill:'場所取り。動く先を読んで、通れない場所を作る',title:'煽り散らかす人',role:'場所を奪う',hp:4600,speed:2.9,reload:1.55,charge:4,range:7.2,
  attack:{type:'lob',name:'熱湯どうぞ',damage:950,radius:1.6,delay:.75,linger:2,every:.6,burn:380,text:'壁の向こうへ温泉の湯桶を投げる。着弾した所に2秒間お湯がたまり、入っている敵は0.6秒ごとにダメージ。'},
  super:{type:'taunt',name:'煽り散らかす',distance:5,time:.35,range:5,radius:2.6,damage:1300,slow:.55,last:2.5,stay:1.5,text:'5マス先まで突っ込んで煽り、まわりの敵に大ダメージ。2.5秒遅くして、足元に熱湯も残す。まわりの壁と草も消え、1.5秒後に元の場所へ帰る。'},
  gadget:{type:'cloak',name:'一人で温泉',cool:16,time:2,heal:.2,text:'2秒間、離れた敵から見えなくなり、マッサージでHPが20%回復する。撃つか近づくとばれる。'},
  trait:{type:'boil',name:'弱い者いじめ',stun:.5,guard:4,text:'自分のお湯につかっている敵に、もう1杯当てるとのぼせて、0.5秒何もできなくなる。同じ敵には4秒に1回まで。'}},
 sasaki:{color:'#ffd023',play:'殴られた分を腹にためて、まとめて返す',name:'佐々木',kind:'渋い',hard:2,weapon:'近接',title:'青森に幽閉された男',role:'突っ込む壁役',hp:6500,speed:2.75,reload:1.35,charge:5,range:2.3,
  attack:{type:'slash',name:'ガチャ押し',damage:305,count:4,gap:.12,wobble:.3,arc:1.2,text:'目の前へ素早く4連打。ゲームが下手なのでボタンを適当に押していて、向きが毎回少しぶれる。'},
  super:{type:'dive',name:'西府の戦車',distance:6.5,time:.7,range:6.5,width:.85,damage:1300,push:1.8,text:'地元の戦車で6.5マス突き進む。触れた敵を突き飛ばし、ボールを前へ飛ばし、壁も踏みつぶして道を開く。'},
  gadget:{type:'guard',name:'青森に幽閉',cool:12,time:1.2,cut:.6,radius:2.8,damage:400,push:1.2,text:'1.2秒こもって、受けるダメージを60%減らす。出てくる時に、腹にためたダメージをまとめて、まわりの敵へ返す。'},
  trait:{type:'grit',name:'まるでお寿司を食べていた',store:.5,max:2600,last:6,bath:{haste:1.2,last:1.5,hit:.8},text:'殴られても、受けたダメージの半分を腹にためる（2600まで）。6秒殴られないと消える。「青森に幽閉」で返す。寒い所の育ちなので、熱湯につかると逆に足が速くなり、湯桶も効きにくい。'}},
};
export const CHAR_IDS=Object.keys(CHARS);
export const TEAMS=[{name:'朱組',mark:'▲'},{name:'藍組',mark:'●'}];

// 左下原点。壁は整数マスに揃え、CPU の経路探索と衝突判定で同じ矩形を使う。
const symmetry=(W,H)=>{const mirror=r=>[r,{...r,y:H-r.y-r.h}];return [mirror,r=>[r,{...r,x:W-r.x-r.w}].flatMap(mirror)];};
// spin は、半回転させて重ねる並べ方。左右はそろわないが、どちらの組から見ても同じ形になる。
const spin=r=>[r,{...r,x:21-r.x-r.w,y:33-r.y-r.h}];
const [fold,quad]=symmetry(21,33),[foldV,quadV]=symmetry(21,29),[,quadD]=symmetry(21,21);
const tiles=(look,...lists)=>lists.flat().flatMap(r=>Array.from({length:r.w*r.h},(_,i)=>({x:r.x+i%r.w,y:r.y+Math.floor(i/r.w),w:1,h:1,hard:1,look})));
// マップごとに、有利な戦い方を変える（オーナー指定）。どれが何に向くかは画面に出さず、遊ぶ人が気づくようにする（オーナー指定）。
/** サッカーの全部のコートに置く、ゴールの両脇の箱。斜めからのシュートを止め、壊すと角度が開く。正面の壁はコートごとに決める。 */
const frame=tiles('crate',quad({x:7,y:3,w:2,h:1}));
export const MAPS={field:{
 id:'field',name:'商店街グラウンド',w:21,h:33,
 // 本家のサッカー用マップ6枚を見て決めた寸法：入口は箱にはさまれた3マス、開始位置は中央寄り、壁は必殺で壊れる、通路は3マス幅。
 // 配置そのものは独自。ゴールは箱を壊しても3マスのまま（広いと試合がすぐ終わる）。
 spawn:[{x:10.5,y:9.5},{x:10.5,y:23.5}],
 // 倒された人は、自分のゴールの中から復活する。攻める側から見ると、守りが後ろから湧いてくる。
 exits:[[{x:9.8,y:1.6},{x:11.2,y:1.6}],[{x:9.8,y:31.4},{x:11.2,y:31.4}]],
 ball:{x:10.5,y:16.5},
 // goals[t] は t 組が守るゴール。line を越えたら得点。
 goals:[{x:9,w:3,line:1.2,y:0},{x:9,w:3,line:31.8,y:33}],
 // コートの端は y=2。ゴールはそこから外へ出っ張った、幅3・奥行き2のくぼみ。左右は場外で、必殺でも壊れない。
 posts:quad({x:0,y:0,w:9,h:2}),stone:[],
 // hard は通常攻撃では壊れず、必殺だけで1マスずつ壊れる壁。look は見た目だけ。
 // ゴール正面に長い壁。壊さなければ両脇へ大きく回るしかなく、壊すと正面からシュートが通る。
 wood:[...frame,...tiles('crate',fold({x:6,y:6,w:9,h:1}),quad({x:7,y:11,w:2,h:1})),
  ...tiles('stone',quad({x:2,y:5,w:2,h:2}),quad({x:2,y:10,w:3,h:1}),quad({x:0,y:13,w:3,h:1}),quad({x:5,y:14,w:1,h:2}))],
 woodHp:1,
 bush:[...quad({x:0,y:7,w:2,h:3}),...fold({x:6,y:7,w:9,h:1}),...quad({x:5,y:11,w:2,h:2}),...quad({x:3,y:14,w:2,h:2})],
}};
// 同じ広さ・ゴール・開始位置のまま、壁と草だけを変えたコート。
const pitch=(id,name,grass,wood,bush)=>{MAPS[id]={...MAPS.field,id,name,grass,wood,bush};};
// 横に長い壁が互い違いに並ぶ。まっすぐな弾は止まり、壁を越える攻撃だけが届く。
pitch('danchi','団地うら広場',['#d9b777','#d2ae6c','#e2c285','#dcba7b'],[...frame,...tiles('crate',fold({x:8,y:7,w:5,h:1}),spin({x:1,y:6,w:3,h:1}),spin({x:16,y:7,w:5,h:1})),...tiles('stone',spin({x:3,y:9,w:5,h:1}),spin({x:12,y:10,w:6,h:1}),spin({x:0,y:12,w:4,h:1}),spin({x:6,y:13,w:5,h:1}),spin({x:14,y:13,w:5,h:1}),spin({x:2,y:15,w:5,h:1}))],
 [...spin({x:0,y:7,w:2,h:2}),...spin({x:3,y:10,w:4,h:2}),...spin({x:14,y:11,w:4,h:2}),...spin({x:19,y:13,w:2,h:3})]);
// ゴール前のほかは壁も草も少なく、端から端まで見通せる。
pitch('kasen','河川敷コート',['#9cc45a','#95bd52','#a8ce66','#a1c85e'],[...frame,...tiles('crate',fold({x:8,y:7,w:5,h:1}),spin({x:5,y:12,w:2,h:1})),...tiles('stone',spin({x:2,y:6,w:3,h:1}),spin({x:16,y:8,w:3,h:1}),spin({x:2,y:10,w:1,h:2}),spin({x:13,y:12,w:3,h:1}),spin({x:17,y:14,w:1,h:2}))],
 [...quad({x:0,y:3,w:2,h:3}),...fold({x:8,y:8,w:5,h:1}),...spin({x:0,y:13,w:2,h:3})]);
// 草むらだらけ。短い壁に隠れながら、すぐそばまで近づける。
pitch('yabu','神社の裏庭',['#8fa65a','#879e52','#9ab166','#93aa5f'],[...frame,...tiles('crate',fold({x:8,y:7,w:5,h:1}),fold({x:10,y:13,w:1,h:1}),quad({x:0,y:11,w:1,h:1})),...tiles('stone',quad({x:3,y:5,w:1,h:2}),quad({x:5,y:8,w:1,h:2}),quad({x:2,y:9,w:2,h:1}),quad({x:8,y:10,w:1,h:2}),quad({x:5,y:11,w:1,h:2}),quad({x:2,y:13,w:1,h:2}),quad({x:7,y:14,w:2,h:1}),quad({x:4,y:15,w:1,h:1}))],
 [...quad({x:4,y:4,w:2,h:3}),...quad({x:0,y:6,w:2,h:5}),...quad({x:6,y:8,w:2,h:3}),...quad({x:0,y:12,w:2,h:4}),...quad({x:5,y:13,w:2,h:3.5}),...fold({x:9,y:8,w:3,h:5})]);
// 金庫破りの地図。金庫 safes[t] は t 組が守る2×2マス。開始と復活は金庫の後ろ。壁は必殺だけで壊れる。
const vault=(id,name,grass,wood,bush)=>{MAPS[id]={id,name,w:21,h:29,grass,spawn:[{x:10.5,y:1.5},{x:10.5,y:27.5}],exits:[[{x:7,y:1.5},{x:14,y:1.5}],[{x:7,y:27.5},{x:14,y:27.5}]],
 safes:[{x:9.5,y:3.5,w:2,h:2},{x:9.5,y:23.5,w:2,h:2}],stone:[],wood,woodHp:1,bush};};
// 金庫が壁に囲まれている。壊さなければ、すぐ横まで回り込まないと撃てない。
vault('station','集落駅前',['#dfbe8f','#d9b685','#ecd0a6','#e6c89b'],[...tiles('crate',foldV({x:8,y:7,w:5,h:1}),quadV({x:6,y:11,w:2,h:1})),...tiles('stone',quadV({x:7,y:3,w:1,h:3}),quadV({x:2,y:8,w:2,h:1}),quadV({x:0,y:12,w:2,h:1}),quadV({x:3,y:13,w:1,h:1}))],
 [...quadV({x:0,y:8,w:2,h:3}),...foldV({x:9,y:9,w:3,h:2}),...quadV({x:4,y:13,w:3,h:1.5})]);
// 横に長い棚が並ぶ。壁を越える攻撃だけが、向こう側と金庫に届く。
vault('depot','倉庫どおり',['#c8b9a6','#c0b09c','#d4c6b4','#cdbeab'],[...tiles('stone',quadV({x:3,y:12,w:6,h:1}),quadV({x:1,y:9,w:3,h:1}),quadV({x:5,y:9,w:4,h:1})),...tiles('crate',foldV({x:8,y:7,w:5,h:1}),quadV({x:0,y:12,w:1,h:1}),quadV({x:4,y:6,w:3,h:1}))],
 [...quadV({x:0,y:10,w:2,h:2}),...quadV({x:6,y:10,w:2,h:2})]);
// 広くて見通しがよい。遠くから金庫も敵もねらえる。
vault('harbor','港の市場',['#c9d3d6','#c0cbcf','#d8e0e2','#d0d9dc'],[...tiles('stone',quadV({x:3,y:10,w:2,h:1}),quadV({x:1,y:6,w:1,h:2})),...tiles('crate',foldV({x:9,y:8,w:3,h:1}),quadV({x:7,y:12,w:1,h:1}))],
 [...quadV({x:0,y:11,w:2,h:2})]);
// 竹やぶの中を進み、金庫のそばまで見つからずに近づける。
vault('take','竹やぶの蔵',['#a9b26a','#a1aa62','#b5be77','#adb66f'],[...tiles('stone',quadV({x:3,y:5,w:1,h:2}),quadV({x:6,y:6,w:1,h:2}),quadV({x:2,y:9,w:2,h:1}),quadV({x:5,y:10,w:1,h:2}),quadV({x:8,y:9,w:1,h:2}),quadV({x:2,y:12,w:1,h:2}),quadV({x:7,y:13,w:2,h:1})),...tiles('crate',foldV({x:10,y:8,w:1,h:1}),foldV({x:10,y:12,w:1,h:1}),quadV({x:0,y:7,w:1,h:1}))],
 [...quadV({x:4,y:4,w:2,h:5}),...quadV({x:0,y:8,w:2,h:6}),...quadV({x:6,y:8,w:2,h:4}),...quadV({x:3,y:10,w:2,h:4.5}),...foldV({x:9,y:9,w:3,h:3})]);
// 訓練場。どのモードの順番にも入れない。
MAPS.drill={id:'drill',name:'訓練場',w:21,h:21,grass:['#b9c7a0','#b2c098','#c6d3ae','#bfcca7'],spawn:[{x:10.5,y:3},{x:10.5,y:18}],exits:[[{x:8,y:3},{x:13,y:3}],[{x:8,y:18},{x:13,y:18}]],stone:[],wood:tiles('stone',quadD({x:2,y:5,w:3,h:1}),quadD({x:7,y:5,w:1,h:1})),woodHp:1,bush:[...quadD({x:0,y:4,w:2,h:3})]};
/** 武器を持ち替えるキャラの、今の攻撃・射程・弾の回復。 */
const ALTS=Object.fromEntries(Object.entries(CHARS).map(([id,c])=>[id,{...c,...c.alt}]));
export const armOf=(id,alt)=>(alt?ALTS:CHARS)[id];
