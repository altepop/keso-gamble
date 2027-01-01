// 遊技場: games that run on their own site, opened from here. Pure markup; app.js opens the link (data-companion).
import {homeIcon} from './home-icons.js?v=web-a4362cba8ccd5d6b';
/** The newest game. The home points at it until `until`; 遊技場 keeps it after that. */
export const ARCADE_NEW=Object.freeze({title:'KESO ARENA',from:Date.parse('2027-01-01T00:00:00+09:00'),until:Date.parse('2027-02-01T00:00:00+09:00')});
export const arcadeNews=now=>now>=ARCADE_NEW.from&&now<ARCADE_NEW.until?ARCADE_NEW:null;
const MODES=[['arena','ケソストライカー','ボールを相手のゴールへ。先に2点'],['vault','集落金庫破り','相手の金庫を先に壊す']];
export function arcadeScreen({cash,tabs='',nav='',now=Date.now()}){
 return `<div class="screen"><header class="topbar"><div class="toprow"><h1 class="title">遊技場</h1><span class="badge">${cash}</span></div></header>${tabs}<section class="cabinet" aria-labelledby="arena-name"><button type="button" class="cabinet-art" data-companion="arena" aria-label="KESO ARENAを開く"><img src="./assets/arcade/arena.webp" width="1200" height="600" alt="集落の6人が3対3で向き合っている">${arcadeNews(now)?'<b class="cabinet-new">新作</b>':''}</button><div class="cabinet-body"><h2 id="arena-name">KESO ARENA</h2><p class="cabinet-lead">集落のみんなで3対3。<span>1試合2〜3分。</span></p><ul class="cabinet-modes">${MODES.map(([icon,name,rule])=>`<li>${homeIcon(icon)}<span><strong>${name}</strong>${rule}</span></li>`).join('')}</ul><button type="button" class="cabinet-go" data-companion="arena">遊びに行く ↗</button><p class="cabinet-note">いまはテスト版。中で増えるKPは練習用で、この口座には入りません。Discordで本人を確かめてから始まります。スマホは横向きで。</p></div></section>${nav}</div>`;
}
