// 技のロゴ。48×48の白い絵に濃い縁を付ける。文字は使わない。キャラを足したら ICONS にウルトとガジェットの2つを足す。
const line=(d,w=5)=>`<path class="e" d="${d}" style="stroke-width:${w+5}"/><path class="w" d="${d}" style="stroke-width:${w}"/>`,ink=(d,w=3)=>`<path class="e" d="${d}" style="stroke-width:${w}"/>`,dot=(x,y,r)=>`<circle class="k" cx="${x}" cy="${y}" r="${r}"/>`;
const ball='<circle cx="24" cy="24" r="17"/><path class="k" d="M24 16l8 6-3 9H19l-3-9z"/>'+ink('M24 16V8M32 22l8-3M29 31l5 7M19 31l-5 7M16 22l-8-3');
export const ACTIONS={
 aim:line('M24 11a13 13 0 1 0 .01 0',4)+line('M24 4v9M24 35v9M4 24h9M35 24h9',4)+'<circle cx="24" cy="24" r="3.5"/>',
 kick:ball,
 power:line('M3 15h11M2 25h9M5 35h9',4)+`<g transform="translate(9 3) scale(.84)">${ball}</g>`,
};
export const ICONS={
 // ダイヤ／下がってから上がる線
 vdk:['<path d="M14 8h20l9 12-19 22L5 20z"/>'+ink('M5 20h38M14 8l3 12 7 22 7-22 3-12M17 20l7-12 7 12',2.5),line('M5 13l11 17 8-8 13-12')+'<path d="M28 6h15v15z"/>'],
 // 走る馬／引き直し
 ishihara:['<path d="M13 43c0-12 7-14 8-21l-9 4-6-6L17 9l3-6 5 5c12 2 17 14 15 35z"/>'+dot(21,14,2)+ink('M32 13c4 6 5 13 5 20',2.5),line('M39 21A16 16 0 0 0 11 15M9 27a16 16 0 0 0 28 6')+'<path d="M5 8l1 14 12-5zM43 40l-1-14-12 5z"/><rect x="18" y="18" width="12" height="12" rx="2"/>'+dot(24,24,2)],
 // 辺だけの三角／出口へ
 chiba:['<path fill-rule="evenodd" d="M24 4l21 37H3zM24 19l-8 14h16z"/>','<path fill-rule="evenodd" d="M6 5h22v38H6zM12 11v26h10V11z"/>'+line('M19 24h15')+'<path d="M32 14l13 10-13 10z"/>'],
 // 等しく分けるハート／止める手
 matsumoto:['<path d="M24 43C8 31 4 24 4 16 4 5 19 3 24 13 29 3 44 5 44 16c0 8-4 15-20 27z"/>'+ink('M15 18h18M15 26h18',4.5),'<path d="M13 27V13a3.4 3.4 0 0 1 6.8 0V8a3.4 3.4 0 0 1 6.8 0v3a3.4 3.4 0 0 1 6.8 0v5a3.4 3.4 0 0 1 6.8 0v14c0 9-5 14-13 14-7 0-11-4-15-11L5 25c2-4 6-3 8 2z"/>'+ink('M19.8 13v10M26.6 11v12M33.4 16v7',2.2)],
 // 囲い／時計を巻き戻す
 fujimura:['<path fill-rule="evenodd" d="M5 5h38v38H5zM15 15v18h18V15z"/>'+ink('M18 5v10M31 5v10M18 33v10M31 33v10M5 18h10M5 31h10M33 18h10M33 31h10',2.2),line('M12 13a17 17 0 1 1-4 16')+'<path d="M4 5l2 17 15-6z"/>'+'<circle cx="28" cy="27" r="6"/>'],
 // ルーレット盤／大盛り
 kobe:['<circle cx="24" cy="24" r="20"/><path class="k" d="M24 24L24 6a18 18 0 0 1 12.7 5.3zM24 24h18a18 18 0 0 1-5.3 12.7zM24 24v18a18 18 0 0 1-12.7-5.3zM24 24H6a18 18 0 0 1 5.3-12.7z"/><circle cx="24" cy="24" r="6"/>','<path d="M9 24c0-13 7-19 15-19s15 6 15 19z"/><path d="M4 23h40c0 9-5 14-11 16v4H15v-4C9 37 4 32 4 23z"/>'+ink('M18 14l3 2M27 11l3 2M24 18l3 1',2.5)],
 // 札束／カード
 mechael:['<path d="M9 9l34-4v18l-34 4z"/><path d="M4 18h38v23H4z"/>'+ink('M17 23l6 7 6-7M23 30v8M17 31h12M17 35h12',2.6),'<rect x="3" y="9" width="42" height="30" rx="5"/><path class="k" d="M3 15h42v7H3z"/>'+ink('M9 31h9',3.5)+ink('M34 27v8M30 31h8',3.5)],
 // 舌を出した顔／温泉
 nagoya:['<circle cx="24" cy="23" r="19"/>'+ink('M11 19l5-4 5 4M27 19l5-4 5 4M12 27c3 8 21 8 24 0z')+'<path d="M20 32h10v7a5 5 0 0 1-10 0z"/>'+ink('M25 33v5',2),line('M14 7c-4 6 4 8 0 15M24 4c-4 7 4 10 0 18M34 7c-4 6 4 8 0 15',4)+line('M10 24c-12 14 8 18 14 18s26-4 14-18')],
 // 戦車／鉄格子
 sasaki:['<path d="M15 12h15l3 5h13v5H33l2 5H10z"/><rect x="3" y="26" width="38" height="16" rx="8"/>'+dot(11,34,3)+dot(22,34,3)+dot(33,34,3),line('M12 7v34M24 7v34M36 7v34')+'<rect x="4" y="4" width="40" height="7" rx="2"/><rect x="4" y="37" width="40" height="7" rx="2"/>'],
};
export const icon=s=>`<svg class="ico" viewBox="0 0 48 48" aria-hidden="true">${s}</svg>`;
const face='<circle cx="24" cy="24" r="20"/>';
/** スタンプ [読み上げる名前, 地の色, 絵]。順番は room.js の番号と同じ。 */
export const STAMPS=[
 ['笑う','#ffd023',face+ink('M12 20l4-4 4 4M28 20l4-4 4 4')+'<path class="k" d="M12 26h24c0 8-5 12-12 12s-12-4-12-12z"/>'],
 ['泣く','#6fc7ff',face+ink('M12 18l8 2M36 18l-8 2M17 36c3-5 11-5 14 0')+'<path class="t" d="M14 23h5v15c0 4-5 4-5 0zM29 23h5v15c0 4-5 4-5 0z"/>'],
 ['怒る','#ff6a4d',face+ink('M11 15l10 6M37 15l-10 6M16 35c4-5 12-5 16 0',3.5)+dot(18,24,2.4)+dot(30,24,2.4)],
 ['いいね','#3fc46b','<path d="M5 21h9v22H5zM17 22l8-17c5 0 7 4 6 8l-1 6h11c3 0 4 3 3 6l-4 14c-1 3-3 4-6 4H17z"/>'],
 ['びっくり','#ffa63d',face+dot(16,19,3)+dot(32,19,3)+'<ellipse class="k" cx="24" cy="33" rx="5" ry="7"/>'],
 ['ごめん','#c79bff',face+ink('M12 21h8M28 21h8M18 34h12')+'<path class="t" d="M39 4c5 7 5 11 0 11s-5-4 0-11z"/>'],
];
/** メニューのロゴ。 */
export const UI={
 chars:'<path d="M12 8h24v6H12z"/><circle cx="24" cy="20" r="11"/><path d="M8 44c0-9 6-13 16-13s16 4 16 13z"/>'+dot(20,21,2)+dot(28,21,2),
 gacha:'<circle cx="24" cy="26" r="18"/>'+ink('M24 8v36M8 17l32 18M40 17L8 35',2.5)+'<circle cx="24" cy="26" r="5"/><path d="M17 3h14l-7 11z"/>',
 friends:'<circle cx="33" cy="16" r="7.500"/><path d="M22 41c0-10 4-14 11-14s12 4 12 14z"/><circle cx="16" cy="18" r="9"/><path d="M3 44c0-10 5-14 13-14s13 4 13 14z"/>',
 gear:'<path d="M20 4h8l1 6 5 2 5-3 5 6-4 5 1 4 5 3-3 8-6-1-4 4 1 6h-9l-2-5h-3l-4 4-7-4 1-6-3-4-6-1v-8l6-2 2-5-3-5 6-6 5 3 4-2z"/>'+'<circle class="k" cx="24" cy="24" r="7"/>',
 shrink:line('M17 6v11H6M31 6v11h11M31 42V31h11M17 42V31H6',5),
 full:line('M6 17V6h11M31 6h11v11M42 31v11H31M17 42H6V31',5),
 exit:line('M12 12l24 24M36 12L12 36',6),
};
