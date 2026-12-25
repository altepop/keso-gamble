// Samples for the demo. Invented names, never sent anywhere and never mixed with a live wallet.
export const demoWins=now=>[
 {id:'demo-1',name:'ねぎま',label:'ポーカー',net:12000,time:now-3*60000},
 {id:'demo-2',name:'麦茶',label:'アンレ',net:24000,time:now-14*60000},
 {id:'demo-3',name:'深夜の卵',label:'競馬の的中',net:8400,time:now-31*60000},
 {id:'demo-4',name:'ねぎま',label:'決闘',net:10000,time:now-55*60000},
];
export const demoFunds=now=>[{id:'demo-fund',title:'黄金の馬がほしい',owner:'麦茶',mine:false,goal:50000,raised:36000,backers:2,need:1,funded:false,startedAt:now-2*86400000,endsAt:now+3*86400000+3600000,supporters:['ねぎま','深夜の卵']}];
export const demoLosses=now=>[{id:'demo-5',name:'深夜の卵',label:'スイフト',net:-3000,time:now-8*60000}];
// What the other pages look like with something on them. Display only: nothing here is written to the demo wallet.
export const demoSkills={skills:[['othello',820,64,41],['connect4',412,38,20],['trio',304,31,17],['poker',156,14,8],['gomoku',96,9,5],['hitblow',40,4,2]].map(([game,points,verified_games,wins])=>({mode:'pve',game,points,verified_games,wins})).concat({mode:'pvp',game:'connect4',points:96,verified_games:8,wins:5})};
export const demoLedger=now=>[["アンレ","勝ち",12000,20],["ポーカー","フラッシュ",3000,65],["競馬","単勝",-500,130],["決闘","オセロ",10000,300],["スイフト","負け",-300,1500]].map(([label,detail,delta,ago],i)=>({id:"demo-ledger-"+i,label,detail,delta,time:now-ago*60000}));
export const demoJackpot=184200;
export const demoHorses=[{id:'demo-horse',name:'ヨナカノラーメン',nickname:'',gradeLabel:'中級',style:2,races:9,wins:3,seconds:2,thirds:1,earnings:24600,racesLeft:11,sellValue:4200,retired_at:null}];
// A few of the real rewards at their real prices (tests compare them with the server's list).
export const demoGifts={categories:[{id:'horse',name:'馬'},{id:'relic',name:'遺物'},{id:'order',name:'指名・回避'},{id:'joke',name:'ネタ・煽り'},{id:'ichigeki',name:'一撃札'},{id:'fame',name:'称号・自慢'},{id:'goods',name:'オリジナルグッズ'},{id:'stock',name:'株'},{id:'set',name:'お得セット'}],items:[
 {id:'horse-silver',cat:'horse',name:'馬ボックス シルバー',base:15000,off:40,detail:'My馬を1頭。名前は受け取る時に付ける（持てるのは3頭まで）',price:9000,limited:false,counts:[1]},
 {id:'horse-gold',cat:'horse',name:'馬ボックス ゴールド',base:60000,off:40,detail:'My馬を1頭。名前は受け取る時に付ける（持てるのは3頭まで）',price:36000,limited:false,counts:[1]},
 {id:'relic-100',cat:'relic',name:'遺物召喚 100回分',base:20000,off:40,detail:'受け取った時にまとめて召喚する',price:12000,limited:false,counts:[1]},
 {id:'order-unrated',cat:'order',name:'アンレ指名券',base:20000,off:30,detail:'相手を選んでアンレを指名。未達成のときの返金は支払額の半分まで',price:14000,limited:false,counts:[1]},
 {id:'lux-roast-post',cat:'joke',name:'特製煽り投稿',base:30000,off:50,detail:'相手を選んで稼ぎchで煽る',price:15000,limited:false,counts:[1]},
 {id:'ichigeki-goka',cat:'ichigeki',name:'業火の一撃札',base:25000,off:30,detail:'勝つ限り1日何度でも。負けたら燃え尽きる（同時に1枚）',price:17500,limited:false,counts:[1]},
 {id:'ichigeki-book',cat:'ichigeki',name:'丁半の回数札（5回）',base:50000,off:30,detail:'1日1回、5回使える（10回分まで）',price:35000,limited:false,counts:[1]},
 {id:'lux-title',cat:'fame',name:'称号',base:20000,off:50,detail:'10種類から選ぶ',price:10000,limited:false,counts:[1]},
 {id:'goods-doll',cat:'goods',name:'身代わり人形',base:15000,off:0,detail:'使った後、VALORANTで1,000 KP以上減った最初の負けを肩代わり（1回・20,000 KPまで・所持1体）',price:15000,limited:true,counts:[1]},
 {id:'goods-mayor',cat:'goods',name:'ケソタウン市長',base:1000000,off:0,detail:'7日間、称号が市長に。就任発表と、1日1回の市長のひとことつき（市長は同時に1人）',price:1000000,limited:true,counts:[1]},
 {id:'stock-20000',cat:'stock',name:'好きな株 20,000 KP分',base:20000,off:10,detail:'好きな銘柄を選ぶ。受け取りから7日は売れない・1つの募集で1つまで。発起人の取り分にはならない',price:18000,limited:false,counts:[1]},
 {id:'set-start',cat:'set',name:'馬主デビューセット',base:28000,off:45,detail:'馬ノーマル＋シルバー＋遺物召喚50回',price:15400,limited:false,counts:[1]},
 {id:'set-fame',cat:'set',name:'目立ちたがりセット',base:80000,off:55,detail:'称号＋冠レース命名権＋特製煽り投稿',price:36000,limited:false,counts:[1]}
]};
// Real relics with their real effects (tests compare them with the server's catalog).
export const demoRelics=[{name:'野良の羅針盤',rarity:'一般',mode:'アンレ',short:'偶数KPの報酬：KP報酬＋1%'},{name:'負け知らずの札',rarity:'希少',mode:'カジノ',short:'各桁合計が7の倍数：KP報酬＋16%'},{name:'夜会の拳銃',rarity:'伝説',mode:'アンレ',short:'数字が2つ連続：KP報酬＋19%'},{name:'平方根の旅靴',rarity:'伝説',mode:'全ゲーム共通',short:'検証済み報酬の平方根（切り捨て）×3KP'}];
