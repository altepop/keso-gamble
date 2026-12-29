// 打ち方の傾向. The numbers describe a style; none of them says a move was good or bad. Shared by the screen (habit-view.js) and the Discord post.
// Ten hands (about two 東風) give a first name, marked 仮; it settles at thirty.
export const HABIT_HANDS=10,HABIT_SETTLED=30,HABIT_SHARE_MS=600_000;
const scale=(x,low,high)=>Math.max(0,Math.min(100,Math.round((x-low)/(high-low)*100)));
const mix=(...parts)=>{const known=parts.filter(([x])=>Number.isFinite(x)),w=known.reduce((n,[,k])=>n+k,0);return w?Math.round(known.reduce((n,[x,k])=>n+x*k,0)/w):50;};
const part=(a,b)=>b?a/b:NaN,pct=x=>Math.round(x*100)+'%';
// The first line that fits names the style, from the most particular to the least.
const TYPES=[
 ['全ツッパ型',a=>a.attack>=70&&a.guard<40,'リーチが来ても、自分の手を曲げない'],
 ['速攻の鳴き型',a=>a.call>=60&&a.speed>=55,'鳴いて早く仕上げ、先に終わらせる'],
 ['大物の仕掛け型',a=>a.call>=60&&a.value>=60,'鳴いても安くまとめない'],
 ['鳴き主体型',a=>a.call>=60,'チャンスがあれば、まず鳴く'],
 ['先行逃げ切り型',a=>a.attack>=60&&a.speed>=60,'早くリーチして、押し切る'],
 ['一撃狙い型',a=>a.attack>=60&&a.value>=60,'高い手でリーチを打つ'],
 ['鉄壁型',a=>a.guard>=70&&a.attack<45,'危ない牌は切らず、じっと待つ'],
 ['カウンター型',a=>a.guard>=60&&a.value>=60,'守りながら、高い手で返す'],
 ['門前の職人型',a=>a.call<=25&&a.value>=55,'鳴かずに手を育てる'],
 ['最速テンパイ型',a=>a.speed>=65,'とにかくテンパイが早い'],
 ['攻め重視型',a=>a.attack>=60,'迷ったら前に出る'],
 ['守り重視型',a=>a.guard>=60,'迷ったら下がる'],
 ['バランス型',()=>true,'場に合わせて打ち方を変える'],
];
/** null before the first counted hand; `ready` once there are enough of them to name a style. */
export function readHabit(habit){
 const s=habit?.sums,hands=Number(s?.hands??0);if(!hands)return null;
 const g=k=>Number(s[k]??0),push=part(g('push'),g('threat')),turn=part(g('readyTurn'),g('ready')),keep=1-part(g('doraCut'),g('dora'));
 const axes={
  attack:mix([scale(g('riichi')/hands,.08,.3),1],[scale(push,.05,.55),1]),
  guard:mix([scale(g('dealt')/hands,.2,.06),2],[scale(push,.6,.05),1]),
  speed:mix([scale(turn,12,7),1],[scale(g('ready')/hands,.2,.55),1],[scale(part(g('advance'),g('turns')),.7,1),1]),
  value:mix([scale(part(g('points'),g('wins')),3000,9000),3],[scale(keep,.7,1),1]),
  call:mix([scale(g('called')/hands,.05,.55),2],[scale(part(g('calls'),g('chances')),0,.45),1]),
 };
 const [name,,line]=TYPES.find(t=>t[1](axes)),notes=[];
 // `text` is the sentence for Discord; the screen shows the same thing as a label, a number and what it means.
 const say=(enough,label,value,hint,text,bar=null)=>{if(enough)notes.push({label,value,hint,text,bar});};
 say(g('threat')>=10,'リーチを受けて押す',pct(push),push>=.4?'危ない牌でも、自分の手を優先する':push<=.12?'ほとんど安全な牌を選ぶ':'安全な牌を選ぶことの方が多い','リーチを受けて危ない牌を切るのは、'+pct(push)+'の打牌',push);
 const dama=1-part(g('riichi'),g('canRiichi'));
 say(g('canRiichi')>=8,'リーチできても黙って待つ',pct(dama),dama>=.3?'ダマテンをよく使う':'リーチできれば、ほぼリーチする','リーチできる局の'+pct(dama)+'は、黙って待つ',dama);
 const honor=part(g('honorCut'),g('honor'));
 say(g('honor')>=15,'字牌を2巡目までに切る',pct(honor),honor>=.75?'1枚だけの字牌は、すぐ手放す':honor<=.4?'1枚だけの字牌を、しばらく残す':'手によって、残すか切るかを変える','1枚だけの字牌を2巡目までに切るのは、'+pct(honor)+'の局',honor);
 say(g('dora')>=15,'ドラを切らずに持つ',pct(keep),keep>=.9?'ドラは最後まで離さない':keep<=.65?'使いにくいドラは、あっさり切る':'手に合わなければ、ドラも切る','ドラを切らずに持ち続けるのは、'+pct(keep)+'の局',keep);
 say(g('ready')>=8,'テンパイまでの早さ',turn.toFixed(1)+'巡目',pct(part(g('ready'),hands))+'の局でテンパイしている','テンパイは平均'+turn.toFixed(1)+'巡目');
 const points=Math.round(part(g('points'),g('wins')));
 say(g('wins')>=5,'上がった時の点数',points.toLocaleString('ja-JP')+'点',g('wins')+'回上がった平均','上がった時は平均'+points.toLocaleString('ja-JP')+'点');
 const yaku=Object.entries(habit.yaku??{}).sort((a,b)=>b[1]-a[1]);
 return {hands,ready:hands>=HABIT_HANDS,settled:hands>=HABIT_SETTLED,axes,name,line,notes,yaku};
}
export const AXES=[['attack','攻め'],['speed','速さ'],['value','打点'],['call','鳴き'],['guard','守り']];
export const habitPost=h=>['打ち方は **'+h.name+'**','_'+h.line+'_',AXES.map(([k,n])=>n+' '+h.axes[k]).join('／'),...h.notes.slice(0,3).map(x=>'・'+x.text),
 ...(h.yaku.length?['得意な役：'+h.yaku.slice(0,3).map(([n,c])=>n+' '+c+'回').join('、')]:[]),'（鬼神卓 '+h.hands+'局の記録'+(h.settled?'':'・仮の型')+'）'].join('\n');
