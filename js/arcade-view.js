// 遊技場: games that run on their own site, opened from here. Pure markup; app.js opens the link (data-companion).
import {homeIcon} from './home-icons.js?v=web-92ff2d919d33f628';
import {WIN as DECK_WIN,PLAY as DECK_PLAY,FIRST as DECK_FIRST,DEBUT as DECK_DEBUT} from '../deck/shared/pay.js?v=web-92ff2d919d33f628';
import {DEBUT,PAY,FIRST} from '../arena/shared/pay.js?v=web-92ff2d919d33f628';
const kp=n=>Number(n).toLocaleString('ja-JP')+' KP';
/** What KESO ARENA still pays this member. A new member starts with three characters, so the demo shows that. */
export function arenaPitch(arena){
 const o=arena??{debut:DEBUT,first:FIRST*3,wins:3,prize:0};
 if(o.debut>0)return {value:'+'+kp(o.debut),why:'最初の1勝',note:'最初の1勝でもらえる。1人1回だけ'};
 if(o.first>0)return {value:'+'+kp(o.first),why:'今日の初勝利',note:`今日まだ取れる初勝利。キャラごとに +${kp(FIRST)}`};
 if(o.prize>0)return {value:'+'+kp(o.prize),why:'トロフィーのごほうび',note:'まだ取れるトロフィーのごほうび'};
 return {value:'+'+kp(PAY.win),why:'1勝ごと',note:'勝つたびに入る'};
}
/** The newest game. The home points at it until `until`; 遊技場 keeps it after that. */
export const ARCADE_NEW=Object.freeze({title:'KESO ARENA',from:Date.parse('2027-01-01T00:00:00+09:00'),until:Date.parse('2027-02-01T00:00:00+09:00')});
export const arcadeNews=now=>now>=ARCADE_NEW.from&&now<ARCADE_NEW.until?ARCADE_NEW:null;
const MODES=[['arena','ケソストライカー','ボールを相手のゴールへ。先に2点'],['vault','集落金庫破り','相手の金庫を先に壊す']];
const payLines=arena=>{
 const o=arena??{debut:DEBUT,first:FIRST*3,prize:0};
 return [...(o.debut?[['最初の1勝<small>1人1回だけ</small>',`+${kp(o.debut)}`]]:[]),[`今日の初勝利<small>キャラごとに +${kp(FIRST)}・朝9時に更新</small>`,o.first?`あと +${kp(o.first)}`:'受取済み'],...(o.prize?[['トロフィーのごほうび<small>全キャラの残り</small>',`最大 +${kp(o.prize)}`]]:[]),['1勝ごと<small>負けや引き分けでも +'+kp(PAY.play)+'</small>',`+${kp(PAY.win)}`]].map(([name,value])=>`<div><dt>${name}</dt><dd class="led amber">${value}</dd></div>`).join('');
};
const deckPay=()=>[['はじめての1勝<small>1人1回だけ</small>',DECK_DEBUT],['今日の初勝利<small>朝9時に更新</small>',DECK_FIRST],[`1勝ごと<small>相手の強さで変わる。負けても +${kp(DECK_PLAY)}</small>`,DECK_WIN.hard]].map(([n,v],i)=>`<div><dt>${n}</dt><dd class="led amber">${i===2?'最大 ':''}+${kp(v)}</dd></div>`).join('');
/** The card game. The amounts are the general rules, not what this member still has left. */
const deckCabinet=()=>`<section class="cabinet" aria-labelledby="deck-name"><button type="button" class="cabinet-art" data-companion="deck" aria-label="KESOMINIONを開く"><img src="./assets/arcade/deck.webp" width="1200" height="600" alt="集落の人や店が描かれた札が、扇のように並んでいる" loading="lazy"></button><div class="cabinet-body"><h2 id="deck-name">KESOMINION</h2><p class="cabinet-lead">カードを買って、自分のデッキを育てる。<span>1〜4人、CPUとも遊べる。</span></p><dl class="cabinet-pay">${deckPay()}</dl><button type="button" class="cabinet-go" data-companion="deck">遊びに行く ↗</button><p class="cabinet-note">KPはこの口座に入ります。Discordで本人を確かめてから始まります。スマホは縦向きで。</p></div></section>`;
export function arcadeScreen({cash,arena=null,tabs='',nav='',now=Date.now()}){
 return `<div class="screen"><header class="topbar"><div class="toprow"><h1 class="title">遊技場</h1><span class="badge">${cash}</span></div></header>${tabs}<section class="cabinet" aria-labelledby="arena-name"><button type="button" class="cabinet-art" data-companion="arena" aria-label="KESO ARENAを開く"><img src="./assets/arcade/arena.webp" width="1200" height="600" alt="集落の6人が3対3で向き合っている">${arcadeNews(now)?'<b class="cabinet-new">新作</b>':''}</button><div class="cabinet-body"><h2 id="arena-name">KESO ARENA</h2><p class="cabinet-lead">集落のみんなで3対3。<span>1試合2〜3分。</span></p><dl class="cabinet-pay">${payLines(arena)}</dl><button type="button" class="cabinet-go" data-companion="arena">遊びに行く ↗</button><ul class="cabinet-modes">${MODES.map(([icon,name,rule])=>`<li>${homeIcon(icon)}<span><strong>${name}</strong>${rule}</span></li>`).join('')}</ul><p class="cabinet-note">KPはこの口座に入ります。Discordで本人を確かめてから始まります。スマホは横向きで。</p></div></section>${deckCabinet()}${nav}</div>`;
}
