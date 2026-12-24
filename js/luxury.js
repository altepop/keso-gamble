// Luxury items: big sinks for KP won at the races (docs/RACING_PLAN.md §11). Shared by the screen and
// the Worker; the Worker validates every purchase. Items aimed at someone need their roast level above "mild".
export const LUXURY=[
 {id:'title',label:'称号',price:20000,detail:'ホームと稼ぎchの結果投稿で、名前に称号が付きます（ずっと）',needs:'title'},
 {id:'ichigeki-goka',label:'業火の一撃札',price:25000,detail:'試合で稼いだあとDiscordの /ichigeki で使う札。勝つ限り1日に何度でも切れて、負けたら燃え尽きます（月1回購入・持てるのは1枚）',needs:'none'},
 {id:'ichigeki-book',label:'丁半の回数札（5回）',price:50000,detail:'/ichigeki で使える一撃札5回分。使えるのは1日1回です（週1回購入・10回分まで持てます）',needs:'none'},
 {id:'ichigeki-license',label:'壺振りの黒免状',price:500000,detail:'/ichigeki で週2回・ずっと使える免状。称号「壺振り」が付き、勝負すると稼ぎchに速報が出ます（1日1回・1人1枚）',needs:'none'},
 {id:'crown-name',label:'冠レース命名権',price:30000,detail:'好きな名前のレースを次の空き枠で開催。あなたの名前の馬も出走します',needs:'text'},
 {id:'roast-post',label:'特製煽り投稿',price:30000,detail:'稼ぎchに相手宛ての煽りを投稿します',needs:'target'},
 {id:'convict',label:'戦犯認定',price:50000,detail:'相手が今日いっぱい「本日の戦犯」としてホームに出ます',needs:'target'},
 {id:'crown-target',label:'強制冠レース',price:150000,detail:'「◯◯を笑う会」を開催。相手の名前の馬が出て、相手に見舞金も入ります',needs:'target'},
 {id:'statue',label:'殿堂入りの銅像',price:300000,detail:'引退した愛馬に銅像を建て、殿堂で目立たせます',needs:'retired'},
 {id:'billboard',label:'看板馬',price:2000000,detail:'あなたの馬が1週間、全員のタイトル画面とホームに登場します',needs:'horse'},
];
export const TITLES=['KP長者','養分','競馬の神','万年金欠','ガチャ中毒','穴党','本命党','夜ふかし常連','反面教師','伝説の馬主'];
/** The three 一撃札 go on sale here; the shop week and the 業火 month both start on a Saturday at 0:00 JST. */
export const ICHIGEKI_SALE_START=Date.parse('2026-12-26T00:00:00+09:00');
export const BILLBOARD_MS=7*86400000;
export function validCrownName(text){
 const value=String(text??'').normalize('NFKC').trim();
 if(value.length<1||value.length>16||/[\u0000-\u001f@#`*_~<>|\\/:[\]()]/.test(value)||/https?|www\./i.test(value))throw Error('レース名は1〜16文字で、記号やURLは使えません');
 return value;
}
/** End of the current JST day, for "today only" items. */
export function endOfJstDay(now){const jst=9*3600000;return Math.floor((now+jst)/86400000)*86400000+86400000-jst;}
