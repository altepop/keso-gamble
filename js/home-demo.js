// Sample feed for the demo home. Invented names, never sent anywhere and never mixed with a live wallet.
export const demoWins=now=>[
 {id:'demo-1',name:'さんぷる太郎',label:'チンチロ',net:12000,time:now-3*60000},
 {id:'demo-2',name:'見本ちゃん',label:'アンレ',net:24000,time:now-14*60000},
 {id:'demo-3',name:'テスト丸',label:'競馬の的中',net:8400,time:now-31*60000},
 {id:'demo-4',name:'さんぷる太郎',label:'決闘',net:10000,time:now-55*60000},
];
export const demoFunds=now=>[{id:'demo-fund',title:'黄金の馬がほしい',owner:'見本ちゃん',mine:false,goal:50000,raised:36000,backers:2,need:1,funded:false,startedAt:now-2*86400000,endsAt:now+3*86400000+3600000,supporters:['さんぷる太郎','テスト丸']}];
export const demoLosses=now=>[{id:'demo-5',name:'テスト丸',label:'スイフト',net:-3000,time:now-8*60000}];
