// Load with the board module, before any tile can be painted.
export const boardStyle = String.raw`
.tile { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 33px; height: 45px; border-radius: 5px; background: linear-gradient(#fffef9, #efeadb); border: 1px solid #cfc7b0; box-shadow: 0 3px 0 #d9a441; user-select: none; -webkit-user-select: none; vertical-align: bottom; flex: none; }
.tile > img { display: block; width: 92%; height: 94%; object-fit: contain; pointer-events: none; }
.tile.mini { width: 24px; height: 33px; box-shadow: 0 2px 0 #d9a441; }
.tile.back { background: linear-gradient(#f0b54a, #d98f22); border-color: #b87414; box-shadow: 0 3px 0 #9d6311; }
.tile.focus { outline: 3px solid #ffd54a; outline-offset: 1px; }
.tile.called { opacity: .3; }
.tile.same { box-shadow: 0 3px 0 #d9a441, 0 0 0 3px #4fd1ff; }
.mb-fit { position: absolute; overflow: hidden; }
.mb-stage { position: absolute; top: 0; left: 0; width: 1280px; height: 720px; transform-origin: top left; color: #fff; overflow: hidden; }
.mb-felt { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 44%, #2c5d8a 0%, #1d4166 45%, #12283f 100%); }

.mb-info { position: absolute; left: 12px; top: 12px; padding: 8px 10px; border-radius: 10px; background: rgba(0, 0, 0, .55); border: 1px solid rgba(255, 255, 255, .25); }
.mb-info-top { display: flex; align-items: center; gap: 8px; } .mb-info-top b { font-size: 22px; }
.mb-dora { display: inline-flex; gap: 2px; }
.mb-dora .tile.mini { width: 30px; height: 41px; }
.mb-info-sub { display: flex; gap: 16px; margin-top: 6px; font-size: 16px; color: #e8edf3; }
.mb-info-sub span { display: inline-flex; align-items: center; gap: 4px; }
.mb-honba-stick, .mb-kyotaku-stick { display: inline-block; width: 26px; height: 6px; border-radius: 3px; background: #fff; position: relative; }
.mb-honba-stick::after { content: ""; position: absolute; inset: 1px 4px; background: repeating-linear-gradient(90deg, #222 0 2px, transparent 2px 5px); }
.mb-kyotaku-stick::after { content: ""; position: absolute; left: 50%; top: 50%; width: 4px; height: 4px; border-radius: 50%; background: #c62828; transform: translate(-50%, -50%); }
.mb-exit { position: absolute; right: 14px; top: 12px; padding: 10px 18px; border-radius: 10px; background: rgba(0, 0, 0, .5); color: #fff !important; text-decoration: none; border: 1px solid rgba(255, 255, 255, .3); z-index: 3; font-size: 16px; }

/* 中央の箱（押すと点差表示） */
.mb-center { position: absolute; left: 514px; top: 186px; width: 252px; height: 252px; padding: 0; border-radius: 16px; background: linear-gradient(#2b3440, #161c24); border: 2px solid #4b5a6b; box-shadow: 0 6px 20px rgba(0, 0, 0, .45); color: #fff; cursor: pointer; font: inherit; }
.mb-round { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); display: grid; justify-items: center; gap: 0; padding: 6px 12px; border-radius: 8px; background: #0d1218; border: 1px solid #3a4655; }
.mb-round b { font-size: 24px; color: #7fe3c4; white-space: nowrap; }
.mb-left { font-size: 15px; color: #9fb3c8; } .mb-left em { font-style: normal; font-size: 32px; font-weight: 800; color: #fff; margin-left: 2px; }
.mb-cs { position: absolute; display: flex; align-items: center; gap: 5px; font-variant-numeric: tabular-nums; }
.mb-cs b { font-size: 23px; color: #ffd36b; } .mb-cs b.diff { color: #9fe3ff; } .mb-cs.active b { color: #fff; text-shadow: 0 0 8px #7fe3c4; }
.mb-cw { display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 4px; background: #3a4655; font-size: 13px; }
.mb-cs.dealer .mb-cw { background: #c62828; }
.mb-cs.pos-self { left: 50%; top: calc(100% - 24px); transform: translate(-50%, -50%); }
.mb-cs.pos-right { left: calc(100% - 24px); top: 50%; transform: translate(-50%, -50%) rotate(-90deg); }
.mb-cs.pos-top { left: 50%; top: 24px; transform: translate(-50%, -50%) rotate(180deg); }
.mb-cs.pos-left { left: 24px; top: 50%; transform: translate(-50%, -50%) rotate(90deg); }
.mb-stick { position: absolute; left: 50%; top: -11px; transform: translateX(-50%); display: block; width: 44px; height: 6px; border-radius: 3px; background: #fff; }
.mb-stick::after { content: ""; position: absolute; left: 50%; top: 50%; width: 5px; height: 5px; border-radius: 50%; background: #c62828; transform: translate(-50%, -50%); }
.mb-turnbar { position: absolute; background: #7fe3c4; box-shadow: 0 0 12px #7fe3c4; border-radius: 3px; animation: mbPulse 1s ease-in-out infinite alternate; }
.mb-turnbar.pos-self { left: 24px; right: 24px; bottom: -3px; height: 5px; }
.mb-turnbar.pos-top { left: 24px; right: 24px; top: -3px; height: 5px; }
.mb-turnbar.pos-left { top: 24px; bottom: 24px; left: -3px; width: 5px; }
.mb-turnbar.pos-right { top: 24px; bottom: 24px; right: -3px; width: 5px; }
@keyframes mbPulse { from { opacity: .45; } to { opacity: 1; } }

/* 河：大きめの牌で6枚ずつ。自分の河を中央の箱の下に置き、他家は箱の中心を軸に回す */
/* 中央の箱と河の幅をそろえ（6枚＝252px）、4方向の河が角で重ならないようにする */
.mb-river { position: absolute; left: 514px; top: 444px; width: 252px; display: flex; flex-wrap: wrap; align-content: flex-start; transform-origin: 126px -132px; transform: rotate(var(--rot)); }
.mb-river .tile { width: 42px; height: 56px; box-shadow: 0 3px 0 #d9a441; }
.mb-river .tile.tsumogiri { background: linear-gradient(#a9aeb7, #8d939e); border-color: #6f7682; }
.mb-river .tile.tsumogiri > img { opacity: .85; }
.mb-river .tile.sideways { width: 56px; height: 42px; margin: 7px 0; }
.mb-river .tile.sideways > img { flex: none; width: 39px; height: 52px; transform: rotate(90deg); }
.mb-river .tile.last { animation: mbDrop .35s ease-out; box-shadow: 0 3px 0 #d9a441, 0 0 0 3px #ff5a3c; }
.mb-river .tile.last::after { content: ""; position: absolute; left: 50%; top: -14px; transform: translateX(-50%); border: 7px solid transparent; border-top-color: #ff5a3c; }
@keyframes mbDrop { from { transform: translateY(-24px) scale(1.25); opacity: .3; } to { transform: none; opacity: 1; } }

/* 他家の札：名前・順位・小さな手牌（伏せ）・副露 */
.mb-opp { position: absolute; display: grid; gap: 6px; justify-items: start; }
.mb-plate { display: flex; align-items: center; gap: 8px; padding: 6px 10px 6px 6px; border-radius: 10px; background: rgba(0, 0, 0, .6); border-left: 6px solid var(--tc, #7fe3c4); min-width: 172px; max-width: 186px; }
.mb-plate-name { display: grid; min-width: 0; } .mb-plate-name b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .mb-plate b { font-size: 17px; } .mb-plate small { font-size: 12px; color: #c8d3df; }
.mb-plate-logo { width: 32px; height: 32px; object-fit: contain; background: #fff; border-radius: 6px; padding: 2px; flex: none; }
.mb-plate-rank { margin-left: auto; padding: 2px 6px; border-radius: 6px; background: rgba(255, 255, 255, .15); font-weight: 800; font-size: 14px; white-space: nowrap; flex: none; }
.mb-plate-rank.r1 { background: #ffd36b; color: #2a1c00; }
/* リーチの札は名前札の右上の角に重ねる（名前と同じ行に並べると、長い名前が「二…」と切れるため）。 */
.mb-plate { position: relative; }
.mb-plate-riichi { position: absolute; right: -8px; top: -12px; font-style: normal; font-size: 12px; line-height: 1.4; padding: 2px 8px; border-radius: 999px; background: #c62828; font-weight: 800; white-space: nowrap; box-shadow: 0 2px 6px rgba(0, 0, 0, .5); }
.mb-opp.active .mb-plate { box-shadow: 0 0 0 3px #7fe3c4, 0 0 16px rgba(127, 227, 196, .6); }
.mb-mini-backs { display: flex; gap: 1px; } .mb-mini-backs .tile.back { width: 13px; height: 19px; box-shadow: 0 2px 0 #9d6311; border-radius: 3px; }
.mb-open-hand { display: flex; flex-wrap: wrap; gap: 1px; max-width: 360px; } .mb-open-hand .tile.mini { width: 26px; height: 36px; }
.mb-opp-melds { display: flex; flex-wrap: wrap; gap: 6px; max-width: 300px; } .mb-opp-melds .tile { width: 26px; height: 36px; }
.mb-opp.pos-top { left: 790px; top: 14px; }
.mb-opp.pos-left { left: 150px; top: 196px; } .mb-opp.pos-left .mb-mini-backs, .mb-opp.pos-right .mb-mini-backs { flex-wrap: wrap; max-width: 186px; }
.mb-opp.pos-right { left: 954px; top: 196px; }
.mb-replay .mb-opp.pos-left { left: 130px; top: 220px; } .mb-replay .mb-opp.pos-right { left: 954px; top: 220px; } .mb-replay .mb-opp.pos-top { top: 70px; }

/* 自分：手牌は下の中央。副露は右下、待ちは左下、順位は手牌の左 */
/* --mb-hand-lift：手牌を画面の下端から離す量。iPhoneなどは下端からの上スワイプがホームへ戻る操作になるため、打牌のスワイプと重ならないようにする。 */
.mb-stage { --mb-hand-lift: 24px; }
.mb-stage.mb-replay { --mb-hand-lift: 0px; }
.mb-me { position: absolute; left: 0; right: 0; bottom: calc(10px + var(--mb-hand-lift)); height: 100px; }
.mb-hand-wrap { position: absolute; left: 0; right: 0; bottom: 0; display: flex; justify-content: center; }
.mb-hand { display: flex; align-items: flex-end; gap: 1px; }
.mb-hand .tile { width: 60px; height: 84px; border-radius: 7px; box-shadow: 0 5px 0 #d9a441; transition: transform .08s; }
.mb-hand .tile.pick { cursor: pointer; touch-action: none; }
.mb-hand .tile.dragging { transition: none; z-index: 5; box-shadow: 0 5px 0 #d9a441, 0 0 0 4px #ff5a3c; }
@media (hover: hover) { .mb-hand .tile.pick:hover { transform: translateY(-12px); } }
.mb-hand .tile.selected { transform: translateY(-22px); box-shadow: 0 5px 0 #d9a441, 0 0 0 4px #ffd36b; }
.mb-hand .tile.off { filter: brightness(.6); }
.mb-hand .tile.drawnmark { box-shadow: 0 5px 0 #d9a441, 0 0 0 3px #7fe3c4; }
.mb-hand .tile.tenpai-cand::before { content: "聴"; position: absolute; top: -22px; left: 50%; transform: translateX(-50%); padding: 0 6px; border-radius: 4px; background: #ff5a3c; color: #fff; font-size: 14px; font-weight: 900; line-height: 19px; }
.mb-drawn { margin-left: 16px; display: inline-flex; }
.mb-my-melds { position: absolute; right: 16px; bottom: 0; display: flex; gap: 8px; align-items: flex-end; }
.mb-my-melds .tile { width: 40px; height: 56px; }
.meld { display: inline-flex; gap: 1px; align-items: flex-end; }
/* 鳴いた牌：もらった相手の方向に横向き */
.mb-stack { display: grid; gap: 2px; }
.mb-my-melds .tile.sideways { width: 56px; height: 40px; } .mb-my-melds .tile.sideways > img { flex: none; width: 37px; height: 50px; transform: rotate(90deg); }
.mb-opp-melds .tile.sideways { width: 36px; height: 26px; } .mb-opp-melds .tile.sideways > img { flex: none; width: 24px; height: 33px; transform: rotate(90deg); }
.mb-opp-melds.many .tile { width: 22px; height: 30px; } .mb-opp-melds.many .tile.sideways { width: 30px; height: 22px; } .mb-opp-melds.many .tile.sideways > img { width: 20px; height: 28px; }
.tile.dora::before { content: ""; position: absolute; right: 0; top: 0; border: 9px solid; border-color: #ff7a1a #ff7a1a transparent transparent; border-radius: 0 5px 0 0; z-index: 1; }
.mb-limit { font-size: 34px; font-weight: 900; color: #ffd36b; }
.mb-noten { font-size: 25px; }
.mb-drawn-hands { display: grid; gap: 10px; margin: 6px 0; } .mb-drawn-row { display: flex; align-items: center; gap: 14px; min-height: 40px; font-size: 20px; } .mb-drawn-row > b { width: 150px; flex: none; }
.mb-drawn-tiles { display: flex; align-items: flex-end; gap: 1px; } .mb-drawn-tiles .tile { width: 36px; height: 50px; } .mb-drawn-tiles .meld { margin-left: 8px; }
.mb-drawn-waits { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.mb-portrait .mb-drawn-row { flex-wrap: wrap; font-size: 26px; gap: 6px 14px; } .mb-portrait .mb-drawn-row > b { width: 210px; } .mb-portrait .mb-drawn-tiles { order: 3; width: 100%; } .mb-portrait .mb-drawn-tiles .tile { width: 44px; height: 61px; } .mb-portrait .mb-drawn-waits .tile { width: 33px; height: 45px; }
.mb-goal { position: absolute; right: 14px; top: 98px; padding: 8px 14px; border-radius: 10px; background: #09192fdd; font-size: 19px; line-height: 1.35; font-weight: 700; white-space: nowrap; } .mb-goal b { margin-right: 10px; color: #ffd36b; } .mb-goal span + span { display: block; }
.mb-portrait .mb-goal { right: auto; left: 100px; top: auto; bottom: 8px; padding: 4px 10px; font-size: 23px; } .mb-portrait .mb-goal ~ .table-name { display: none; }
.mb-river .tile.taken { outline: 4px solid #ffd54a; outline-offset: 1px; }
/* 鳴き・リーチ・和了の声：声を出した人の側に出す */
.mb-shout { position: absolute; z-index: 4; left: 50%; bottom: 200px; transform: translateX(-50%); padding: 4px 26px; border-radius: 10px; background: #0b1626ee; border: 3px solid #fff; font-size: 52px; font-weight: 900; line-height: 1.25; white-space: nowrap; pointer-events: none; }
.mb-shout.pos-top { bottom: auto; top: 96px; } .mb-shout.pos-left { left: 22%; bottom: 50%; } .mb-shout.pos-right { left: 78%; bottom: 50%; }
.mb-shout { text-align: center; } .mb-shout small { display: block; width: max-content; max-width: 14em; margin: 0 auto; white-space: normal; word-break: keep-all; text-wrap: balance; font-size: 24px; font-weight: 700; text-align: center; color: #ffd36b; } .mb-res-foot { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-top: 8px; } .mb-taunt { margin: 0; font-size: 26px; font-weight: 800; color: #ffd36b; line-height: 1.35; } .mb-taunt b { display: block; font-size: 17px; color: #c8d3df; } .mb-portrait .mb-taunt { font-size: 32px; } .mb-portrait .mb-taunt b { font-size: 22px; }
.mb-shout.end { font-size: 84px; padding: 6px 40px; background: #a3261dee; }
.mb-portrait .mb-shout.pos-self { bottom: 430px; } .mb-portrait .mb-shout.pos-top { top: 250px; }
.mb-me.active .mb-hand { filter: drop-shadow(0 0 10px rgba(127, 227, 196, .55)); }
.mb-my-rank { position: absolute; left: 16px; bottom: 30px; padding: 6px 14px; border-radius: 10px; background: rgba(0, 0, 0, .55); font-size: 22px; font-weight: 900; }
.mb-my-rank.r1 { color: #ffd36b; } .mb-my-rank.r4 { color: #ff8a80; }
.mb-waits-slot { position: absolute; left: 16px; bottom: calc(120px + var(--mb-hand-lift)); }
.mb-waits { padding: 10px 12px; border-radius: 12px; background: rgba(0, 0, 0, .75); border: 1px solid rgba(255, 255, 255, .3); }
.mb-waits-head { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 8px; font-size: 16px; }
.mb-waits-head b { color: #ffd36b; } .mb-waits-head em { font-style: normal; font-size: 22px; font-weight: 900; margin: 0 2px; }
.mb-furiten { padding: 0 8px; border-radius: 4px; background: #c62828; font-weight: 900; font-size: 16px !important; }
.mb-waits-tiles { display: flex; gap: 8px; }
.mb-wait { display: grid; justify-items: center; gap: 4px; } .mb-wait .tile.mini { width: 32px; height: 44px; }
.mb-wait small { font-size: 16px; font-weight: 800; } .mb-wait small.zero { color: #ff8a80; }

/* 補助の切り替え（左の縦並び・大きめ） */
.mb-autos { position: absolute; left: 12px; top: 130px; display: grid; gap: 8px; }
.mb-auto { display: flex; align-items: center; gap: 8px; width: 128px; padding: 10px 12px; border-radius: 12px; border: 2px solid rgba(255, 255, 255, .35); background: rgba(0, 0, 0, .5); color: #c8d3df; font-size: 16px; font-weight: 800; cursor: pointer; }
.mb-auto i { width: 14px; height: 14px; border-radius: 50%; border: 2px solid currentColor; flex: none; }
.mb-auto.on { background: linear-gradient(#3c8ad8, #1f5fa8); color: #fff; border-color: #fff; } .mb-auto.on i { background: #7fe3c4; border-color: #7fe3c4; }
.mb-auto-help { justify-self: center; } .mb-auto-help .help { color: #fff; border-color: #fff; }

.mb-actions { position: absolute; right: 24px; bottom: calc(124px + var(--mb-hand-lift)); display: grid; justify-items: end; gap: 10px; z-index: 2; }
.mb-hint { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 8px; background: rgba(0, 0, 0, .7); font-size: 17px; font-weight: 700; }
.mb-btns { display: flex; gap: 12px; }
.mb-btn { min-width: 120px; height: 62px; padding: 0 20px; border-radius: 31px; border: 3px solid #fff; background: linear-gradient(#3c8ad8, #1f5fa8); color: #fff !important; font-size: 24px; font-weight: 900; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 0; cursor: pointer; box-shadow: 0 4px 12px rgba(0, 0, 0, .45); text-decoration: none; line-height: 1.1; }
.mb-btn small { font-size: 13px; font-weight: 700; opacity: .95; }
.mb-btn.big { min-width: 170px; height: 74px; border-radius: 37px; }
.mb-btn.ron { background: linear-gradient(#ff7a5c, #d8341a); }
.mb-btn.riichi { background: linear-gradient(#ffb74a, #e08a00); }
.mb-btn.skip { background: linear-gradient(#6b7685, #434c58); }
.mb-btn.on { background: linear-gradient(#ffd36b, #e0a800); color: #2a1c00 !important; }
.mb-btn.chi { flex-direction: row; gap: 6px; } .mb-btn span { display: inline-flex; gap: 1px; }
.mb-portrait .mb-stage:not(.mb-replay) { --mb-hand-lift: 150px; }
.mb-portrait .mb-stage .mb-center { left: 306px; top: var(--mb-center-top); width: 288px; height: 288px; }
.mb-portrait .mb-stage .mb-center .mb-cs b { font-size: 30px; }
.mb-portrait .mb-river { left: 306px; top: calc(var(--mb-center-top) + 294px); width: 288px; transform-origin: 144px -150px; }
.mb-portrait .mb-river .tile { width: 48px; height: 64px; }.mb-portrait .mb-river .tile.sideways { width: 64px; height: 48px; margin: 8px 0; }.mb-portrait .mb-river .tile.sideways > img { width: 45px; height: 60px; }
/* A phone held upright has room to spare: larger discards, larger names. */
.mb-tall .mb-stage .mb-center { left: 288px; width: 324px; height: 324px; }
.mb-tall .mb-river { left: 288px; top: calc(var(--mb-center-top) + 330px); width: 324px; transform-origin: 162px -168px; }
.mb-tall .mb-river .tile { width: 54px; height: 72px; }.mb-tall .mb-river .tile.sideways { width: 72px; height: 54px; margin: 9px 0; }.mb-tall .mb-river .tile.sideways > img { width: 51px; height: 68px; }
.mb-portrait .mb-stage .mb-opp.pos-left { left: 14px; top: calc(var(--mb-center-top) + 312px); }
.mb-portrait .mb-stage .mb-opp.pos-right { left: 676px; top: calc(var(--mb-center-top) - 128px); }
.mb-portrait .mb-stage .mb-opp.pos-top { left: 330px; top: calc(var(--mb-center-top) - 400px); }
/* 牌譜は舞台の高さが900しかなく、対面の河の上に余白がないため、対面の札と手牌を左上（局の表示の下）に置く。 */
.mb-portrait .mb-stage.mb-replay .mb-opp.pos-top { left: 14px; top: 104px; }
.mb-portrait .mb-stage.mb-replay .mb-opp.pos-right { top: calc(var(--mb-center-top) - 166px); }
.mb-portrait .mb-plate { min-width: 210px; max-width: 210px; }.mb-portrait .mb-plate b { font-size: 26px; }.mb-portrait .mb-plate small { font-size: 17px; }
.mb-tall .mb-stage .mb-opp.pos-left { top: calc(var(--mb-center-top) + 372px); }.mb-tall .mb-stage .mb-opp.pos-right { left: 640px; top: calc(var(--mb-center-top) - 150px); }.mb-tall .mb-stage .mb-opp.pos-top { left: 325px; top: calc(var(--mb-center-top) - 432px); }
.mb-tall .mb-plate { min-width: 250px; max-width: 250px; }.mb-tall .mb-plate b { font-size: 31px; }.mb-tall .mb-plate small { font-size: 22px; }.mb-tall .mb-stage .mb-opp .mb-mini-backs { max-width: 250px; }.mb-tall .mb-mini-backs .tile.back { width: 17px; height: 25px; }
/* 白: an empty face reads as a missing tile. */
.tile[data-k="31"] > img { border: 2px solid #3d6fb0; border-radius: 4px; width: 78%; height: 84%; }
.mb-portrait .mb-replay .mb-open-hand { max-width: 190px; }.mb-portrait .mb-autos { top: 140px; grid-template-columns: 1fr 1fr; }.mb-portrait .mb-auto { width: 190px; font-size: 24px; white-space: nowrap; }
.mb-portrait .mb-result { width: calc(100% - 28px); max-height: 95%; }.mb-portrait .mb-btn { min-height: 90px; font-size: 30px; }.mb-portrait .mb-hint { font-size: 25px; }
:host{position:fixed!important;inset:0!important;display:block!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;margin:0!important;background:#0b1622!important;border:0!important;padding:0!important;z-index:2147483640;overflow:hidden;touch-action:none;color:white;font:16px/1.3 system-ui,sans-serif;user-select:none;-webkit-user-select:none}
*{box-sizing:border-box}
button{cursor:pointer;font:inherit;color:inherit;border:0}
[hidden]{display:none!important}
.frame{position:absolute;inset:var(--activity-top-inset,env(safe-area-inset-top)) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
.mb-btns{flex-wrap:wrap;justify-content:flex-end;max-width:760px}
.mb-portrait .mb-btns{max-width:840px}
.mb-portrait .mb-my-rank{bottom:42px}
.mb-portrait .mb-my-melds{bottom:-98px}
.mb-portrait .mb-exit{font-size:25px}
.mb-portrait .mb-autos{top:135px}
.mb-portrait .mb-mini-backs{gap:0}
.mb-portrait .mb-me{bottom:100px}
.mb-portrait .mb-actions{bottom:225px}
.mb-portrait .mb-waits-slot{bottom:205px}
.mb-waits-slot{pointer-events:none}
.mb-hint{background:#09192fdd;padding:6px 12px;border-radius:8px}
.mb-exit{display:flex;align-items:center;gap:16px}
.mb-exit button{background:#31577a;padding:8px;border-radius:6px}
.mb-auto{white-space:nowrap}
.mb-river .tile.same{outline:3px solid cyan}
.mb-me .mb-hand{touch-action:none}
.mb-portrait .mb-opp.pos-top{margin-top:38px}
.mb-result-bg { position: absolute; inset: 0; z-index: 7; background: rgba(5, 12, 20, .8); display: grid; place-items: center; animation: mbFade .25s ease-out; animation-delay: calc(0s - var(--ago, 0s)); }
@keyframes mbFade { from { opacity: 0; } }
.mb-result { width: 960px; max-height: 690px; overflow: auto; padding: 20px 26px; border-radius: 16px; background: linear-gradient(#1b2b3d, #0f1a26); border: 2px solid #ffd36b; box-shadow: 0 16px 50px rgba(0, 0, 0, .6); color: #fff; }
.mb-res-title { display: flex; align-items: baseline; gap: 18px; padding-left: 14px; border-left: 8px solid var(--tc, #7fe3c4); }
.mb-res-title b { font-size: 56px; font-weight: 900; color: #fff6d6; -webkit-text-stroke: 2px #d8341a; } .mb-res-title.draw b { -webkit-text-stroke-color: #1f5fa8; }
.mb-res-title span { font-size: 22px; font-weight: 700; }
.mb-res-sub { margin: 2px 0 10px 22px; color: #9fb3c8; }
.mb-res-hand { display: flex; align-items: flex-end; gap: 1px; margin: 8px 0; } .mb-res-hand .tile { width: 46px; height: 64px; box-shadow: 0 4px 0 #d9a441; } .mb-res-hand .meld { margin-left: 10px; }
.mb-res-dora { display: flex; align-items: center; gap: 4px; margin: 8px 0 12px; color: #c8d3df; } .mb-res-dora span { margin: 0 6px 0 12px; } .mb-res-dora span:first-child { margin-left: 0; }
.mb-res-body { display: grid; grid-template-columns: 1fr 300px; gap: 20px; align-items: end; }
.mb-yaku { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 6px 20px; }
.mb-yaku li { display: flex; justify-content: space-between; padding: 6px 10px; border-bottom: 1px solid rgba(255, 255, 255, .15); font-size: 20px; opacity: 0; animation: mbYaku .35s ease-out forwards; animation-delay: calc(var(--i) * .25s + .2s - var(--ago, 0s)); }
.mb-yaku li b { color: #ffd36b; }
@keyframes mbYaku { from { opacity: 0; transform: translateX(-16px); } to { opacity: 1; transform: none; } }
.mb-res-score { display: grid; justify-items: end; gap: 4px; opacity: 0; animation: mbYaku .4s ease-out forwards; animation-delay: calc(var(--n) * .25s + .4s - var(--ago, 0s)); }
.mb-stamp { padding: 4px 18px; border: 4px solid #ff5a3c; border-radius: 10px; color: #ff5a3c; font-size: 40px; font-weight: 900; transform: rotate(-6deg); background: rgba(255, 90, 60, .08); }
.mb-res-han { font-size: 22px; color: #c8d3df; }
.mb-res-pts { font-size: 56px; font-weight: 900; font-variant-numeric: tabular-nums; } .mb-res-pts small { font-size: 22px; margin-left: 4px; }
.mb-deltas { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 16px; }
.mb-delta { display: grid; padding: 8px 12px; border-radius: 10px; background: rgba(255, 255, 255, .06); border-left: 5px solid var(--tc, #7fe3c4); }
.mb-delta span { font-size: 14px; color: #c8d3df; } .mb-delta b { font-size: 24px; font-variant-numeric: tabular-nums; }
.mb-delta .plus { color: #7fe3a0; } .mb-delta .minus { color: #ff8a80; }
.mb-next { margin: 16px 0 0 auto; display: flex; }
.mb-draw-rows { display: grid; gap: 8px; }

.mb-dora{align-items:center;padding:4px 7px;border-radius:7px;background:#163b5b;color:#aee2ff}
.mb-dora b{font-size:16px!important;margin-left:5px}
.mb-plate .mb-plate-name b{font-size:16px}.mb-portrait .mb-plate .mb-plate-name b{font-size:20px}
.mb-plate-name .origin{font-size:16px;font-weight:800;color:#ffdb84}
.mb-plate-name .origin.drawn{color:#a8d5fa}
.throw-label{display:flex;gap:14px;align-items:center;font-size:24px;color:#ffe7a1}
.throw-label .tile.mini{width:36px;height:48px}
.mb-exit{gap:6px;padding:6px;font-size:17px}
.mb-exit button{padding:10px 12px}
.mb-river{--tile-w:42px}.mb-portrait .mb-river{--tile-w:48px}.mb-tall .mb-river{--tile-w:54px}
.mb-river-row{display:flex;flex:none;width:100%}.mb-river-row .tile{flex:none}.mb-river-row .tile+.tile{margin-left:calc(var(--tile-w)*-1*var(--squeeze))!important}
/* Sideways, the waits stay in the free strip left of the discards. */
.frame:not(.mb-portrait) .mb-waits-slot{max-width:312px}
.mb-waits-tiles{flex-wrap:wrap}
.mb-portrait .mb-exit{font-size:23px}
.mb-portrait .mb-plate-name .origin{font-size:21px}
.throw-label.waiting{animation:table-wait 1.1s ease-in-out infinite alternate}
@keyframes table-wait{from{opacity:.45}to{opacity:1}}
.mb-portrait .throw-label{font-size:31px}
.mb-portrait .mb-info-top{gap:4px}
.table-name{position:absolute;left:16px;bottom:90px;font-size:16px;color:#c1d9ec}
.decision{position:absolute;right:14px;bottom:22px;display:flex;gap:6px;align-items:center;justify-content:center;padding:5px 14px;background:#0b1c2cde;border:1px solid #6385a0;border-radius:12px;font-size:28px;font-weight:bold;font-variant-numeric:tabular-nums}
.decision span{font-size:.65em;color:#acbbca}
.decision em{font-style:normal;color:#ffd36b}
.decision.urgent em{color:#ff8670}
.mb-portrait .decision{font-size:36px;bottom:20px;right:18px}
.mb-portrait .table-name{left:110px;bottom:37px;font-size:22px}
.mb-portrait .mb-my-melds{bottom:112px;right:15px}
.mb-portrait .mb-my-rank{bottom:29px}
.mb-portrait .mb-opp.pos-top{margin-top:95px}
.mb-portrait .mb-autos{top:130px}
.mb-portrait .mb-actions{bottom:255px}
.mb-portrait .mb-waits-slot{bottom:235px}
.mb-portrait .mb-result{width:94%}
.proof-result{margin-top:18px;background:#205982}
.wall-check{box-sizing:border-box;width:min(460px,94vw);max-height:85dvh;padding:20px;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;border:1px solid #426585;border-radius:18px;background:#0d2338;color:#f1f6fc;font-size:15px;line-height:1.5;text-align:left;box-shadow:0 20px 80px #0015}
.wall-check::backdrop{background:#05131ec9}
.wall-check h2,.wall-check h3{margin:0 0 12px}
.wall-check h3{margin-top:16px;color:#ffd36b}
.wall-check code{display:block;overflow-wrap:anywhere;padding:10px;margin:6px 0 10px;background:#05182c;border-radius:8px;font:14px/1.5 monospace;color:#bfe5ff;user-select:text;-webkit-user-select:text}
.wall-check p,.wall-check small{color:#bbd1e3}
.wall-check select{width:100%;font-size:14px;color:white;background:#193755;border:1px solid #7392ac;padding:9px 4px;border-radius:8px}
.voice-compare{display:grid;grid-template-columns:1fr auto auto;gap:7px;align-items:center;text-align:left;font-size:14px}
.wall-check .voice-compare button{font-size:14px;padding:8px;white-space:nowrap}
.wall-check button{border-radius:8px;padding:9px 14px;background:#2f5577;font-weight:600}
.wall-check [data-dismiss]{float:right}
.wall-check summary{color:#ffe2a0;cursor:pointer;padding:10px 0}
.wall-tiles{display:flex;flex-wrap:wrap;gap:4px}
/* Finger-sized controls: the stage is scaled to about 0.42-0.48 on phones, so sizes here are over twice the pixels on screen. */
.mb-exit button{min-height:62px;padding:0 13px;white-space:nowrap}
.mb-dora{min-height:58px}
.mb-auto{min-height:58px}
.mb-portrait .mb-exit{top:10px;right:10px;padding:5px}
.mb-portrait .mb-exit button{min-height:86px;padding:0 14px}
.mb-portrait .mb-info{top:10px;left:10px}
.mb-portrait .mb-dora{min-height:72px}
.mb-portrait .mb-autos{top:148px;left:10px;right:10px;grid-template-columns:repeat(3,1fr)}
.mb-portrait .mb-actions{bottom:300px}
.mb-portrait .mb-auto{width:auto;min-height:84px;justify-content:center}
/* The seat across: its name sits beside its discards when the screen is wide, and above them on a phone. */
.frame:not(.mb-portrait) .mb-opp.pos-top{left:auto;right:772px;justify-items:end}
.frame:not(.mb-portrait) .mb-opp.pos-top .mb-opp-melds{max-width:186px;justify-content:flex-end}
.mb-portrait .mb-stage .mb-opp.pos-top{left:14px;top:calc(var(--mb-center-top) - 130px);margin-top:0}
.mb-tall .mb-stage .mb-opp.pos-top{left:325px;top:auto;bottom:calc(100% - var(--mb-center-top) + 230px)}
.mb-portrait .mb-stage .mb-opp.pos-right{top:auto;bottom:calc(100% - var(--mb-center-top) + 6px)}
.frame:not(.mb-portrait) .mb-opp.pos-left .mb-opp-melds{max-width:186px}
.mb-portrait .mb-opp-melds{max-width:260px}
.mb-tall .mb-stage .mb-opp.pos-left{top:auto;bottom:calc(100% - var(--mb-center-top) + 6px)}
.mb-portrait .mb-waits-slot{max-width:264px}
.mb-portrait:not(.mb-tall) .mb-waits-slot{bottom:112px}
.mb-portrait:not(.mb-tall) .mb-actions{bottom:290px}
.mb-portrait:not(.mb-tall) .mb-stage .mb-opp.pos-left{top:calc(var(--mb-center-top) + 298px)}
.mb-portrait .mb-yaku{grid-template-columns:1fr}.mb-portrait .mb-yaku li{font-size:28px}.mb-portrait .mb-res-dora{font-size:24px}.mb-portrait .mb-res-dora .tile{width:36px;height:50px}.mb-portrait .mb-res-han{font-size:28px}
.mb-res-title b{paint-order:stroke fill}.mb-portrait .mb-delta{padding:8px 8px}.mb-portrait .mb-delta span{font-size:22px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mb-portrait .mb-delta b{font-size:28px}.mb-portrait .mb-res-sub{font-size:24px}
`;
