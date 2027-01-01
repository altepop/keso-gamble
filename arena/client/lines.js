// キャラのせりふ。[倒した時, 倒された時, ゴールした時]。見た目だけで、試合には影響しない。
export const LINES={
 vdk:['正真正銘ダイヤだけどね','言い訳ではない','運いいな'],
 ishihara:['逃げすぎ','悔しい‼️','残業ギガスが退社'],
 chiba:['俺の勝ち！','ちっ','やればわかる'],
 matsumoto:['うおw','兄さん…あかーん！','良かったこの距離で'],
 fujimura:['ざこおつ','帰還','やるやん'],
 kobe:['弱い‼️弱すぎる‼️','流石に悔し三','は‼️は‼️はま寿司‼️‼️‼️'],
 mechael:['耐えた','流石に無理です','楽して稼ぐ方法⁉️'],
 nagoya:['香川県民！','えぇ…（困惑）','勝ってんだよなぁ'],
 sasaki:['どの口が言ってんだ','説明してもらいましょうか','勝ったーーー！'],
};
/** 起きたことから、誰が何を言うか。down は倒した人と倒された人、goal は決めた人。自分のゴールに入れた人は言わない。 */
export function linesFor(e,info){
 const say=(id,n,at)=>{const text=LINES[info[id]?.char]?.[n];return text?[{id,text,...(at&&{at})}]:[];};
 if(e.type==='down')return [...(e.by===e.id?[]:say(e.by,0)),...say(e.id,1,{x:e.x,y:e.y})];
 if(e.type==='goal'&&info[e.id]?.team===e.team)return say(e.id,2);
 return [];
}
