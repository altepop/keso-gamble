# 素材クレジット / Asset Credits

このデモで使用している素材の一覧です。外部素材はすべてライセンスが明確なフリー素材で、
取得したファイルをこのフォルダ内に埋め込んでいます（外部ホットリンクなし）。
既存作品（CRエヴァンゲリオン等）の素材・キャラクター・名称は使用していません。

## イラスト・図柄（実写不使用）

| ファイル / 形式 | 内容 |
|---|---|
| seikan-bg.webp | 深宇宙に金の軌道環・ガラスの環を描いた背景アート。本デモ用に生成したオリジナル画像（深紺×白×金のエレガントSF調） |
| 図柄（index.html 内のインライン SVG） | 数字を主役にしたメダリオン図柄。数字は Cinzel 900 の金属グラデーションで描き、惑星・宝石モチーフのオリジナル SVG アートは背景装飾として薄く敷く。実写写真は不使用 |
| char-main.webp | 専属秘書セイラ 通常ポーズ（銀白ロングストレート・凛とした美少女、紺×白×金に星環の刺繍の端正な衣装、ピンクは胸元の小さなリボンのみ）。タイトル画面の一枚絵・常駐表示に使用。本デモ用に生成した完全オリジナルキャラクター |
| char-blink-mid.webp | セイラ まばたき中間差分（半眼）。char-main を基に目元だけを変更して制作（1120×2240）。待機時の瞬きの中間フレームとして使用（第5次監査・第5弾で実制作） |
| char-closed.webp | セイラ 閉眼差分。char-main を基に目元だけを変更して制作（1120×2240）。瞬きの最下点に使用（同上） |
| char-gaze-l.webp ／ char-gaze-r.webp | セイラ 視線移動差分（左／右）。char-main を基に瞳の向きだけを変更して制作（1120×2240）。待機時の視線移動に使用（同上） |
| char-joy.webp | セイラ 祝福ポーズ（普段クールな彼女の稀なデレ笑顔。大当たり・FEVER・ST突入のカットイン用） |
| char-serious.webp | セイラ 覚醒ポーズ（秘書の本領発揮。リーチ発展・クライマックスのカットイン用） |
| char-awaken.webp | セイラ 覚醒形態の専用ビジュアル（第3段で新設。通常形態からの具体的な変化として、白×金の礼装＋金の肩鎧／専用武器「星環杖」／環の文様を宿した金の瞳／頭上に開く環冠／金に染まる毛先を描く。覚醒カットイン・必殺技「星環杖・斉射」・全回転シーン「星輪斉一」の中央像に使用） |
| reach-keys.webp | リーチ系統キービジュアル3枚（左：黄金の環／中：結晶／右：艦隊）を1枚に描き分けたトリプティク。CSSの background-position で系統ごとに切り出して使用 |

## BGM（差し替えスロット）

場面ごとの差し替えスロットを用意してあります：`audio/bgm-normal.mp3`（通常時）／
`audio/bgm-reach.mp3`（共鳴時）／`audio/bgm-st.mp3`（連星の刻）／`audio/bgm-fever.mp3`（大当たり）
を置くか、画面下のスロットでファイルを選ぶと、その場面で自動的に差し替わります。
未配置の場面は Web Audio のシンセ演奏（仮当て）が鳴ります。効果音・実録サンプルは別レイヤーです。

- `bgm-normal.mp3`：配置済み。ユーザーが Suno で制作し採用した通常時BGM
  （原録 `ScreenRecording_12-01-2026_10-50-52_1.mp3`、3分17秒）のループ加工版。
  残り3場面（reach／st／fever）は未配置で仮当てシンセが鳴ります。

※ 旧版のパステル・ポップ調背景（pop-bg.webp）と、さらに旧版の NASA 等の実写素材は、
トーン変更に伴い全廃止しました（ファイルも削除済み）。
※ 既存作品（HoYoverse作品を含む）の素材・キャラクター・ロゴ・固有名詞は使用していません。
世界観・図柄・アートはすべてオリジナルです。

## 液晶ムービー（本デモ用オリジナル生成映像）

液晶で流れる映像はすべて本デモ用に生成したオリジナル映像です。既存作品の映像・素材・名称は使用していません。
モバイル向けに無音化し、640×360 / 24fps / H.264 に圧縮して同梱しています（合計 約3.4MB）。

| ファイル | 内容 | 長さ |
|---|---|---|
| video/reach-orbit.mp4 | リーチ発展・軌道系：金の軌道環が起動する映像 | 8秒 |
| video/reach-crystal.mp4 | リーチ発展・結晶系：結晶が砕けて光る映像 | 7秒 |
| video/reach-voyage.mp4 | リーチ発展・航行系：艦隊がワープする映像 | 7秒 |
| video/jackpot.mp4 | 大当たり確定：光と粒子の祝祭映像 | 5秒 |
| video/st-entry.mp4 | ST突入：星環が開く遷移映像 | 5秒 |
| video/st-ambient.mp4 | ST中：背面ループの宇宙アンビエント映像 | 8秒 |
| video-poster-*.webp | 各ムービーのポスター画像（同映像からの切り出し） | — |

## 新規映像16本（第6次監査・第1弾で組み込み）

2026-12-04 に生成した環境映像6本＋セイラ入り10本を、`video2/` に
外部素材として配置した。全本とも音声トラックは除去済みで、再生時も
常に無音（動画内音声の不使用は第6次監査 §30 の決定事項。音は既存の
BGM／SE／環境音が担う）。圧縮は 960×540（覚醒のみ縦型 504×1008、
セイラSTループ 960×480）／24fps／H.264、合計 約31.4MB。
役割定義の詳細は `verification-6th-1/video-roles.md`。

| ファイル | 内容 | 使う場面 |
|---|---|---|
| video2/amb-orbit.mp4 ／ seira-orbit.mp4 | 軌道系：黄金の環／セイラの反応 | 軌道リーチ発展（二段構成） |
| video2/amb-crystal.mp4 ／ seira-crystal.mp4 | 結晶系：結晶の形成／セイラの反応 | 結晶リーチ発展（二段構成） |
| video2/amb-voyage.mp4 ／ seira-voyage.mp4 | 航行系：暗礁宙域／セイラの反応 | 航行リーチ発展・全画面演出 |
| video2/amb-jackpot.mp4 ／ seira-jackpot.mp4 | 機関コア点火／歓喜のセイラ | 大当たり確定後（二段構成） |
| video2/amb-st-entry.mp4 ／ seira-st-entry.mp4 | 門の開放／見守るセイラ | ST突入・星環チャレンジ |
| video2/seira-st-loop.mp4 | 連星の刻を見守るセイラ | ST導入（1回のみ） |
| video2/st-loop-amb.mp4 | amb-st-loop を継ぎ目なしに編集した環境ループ | ST中の背面ループ |
| video2/seira-cruise-fixed.mp4 | 艦橋のセイラ（冒頭の人物重複を除去した修正版） | 通常巡航の背面 |
| video2/seira-awaken.mp4 | 覚醒するセイラ（縦型 672×1344 原版） | 覚醒ステージ |
| video2/seira-zenkai.mp4 | 大環の前のセイラ | 全回転シーンの背面 |
| video2/seira-result.mp4 | 笑顔で腕を上げるセイラ | 大当たり成功時の結果カードのみ |

## テクスチャ — Poly Haven（すべて CC0）

| ファイル | Poly Haven アセット |
|---|---|
| tex-frame.jpg | Metal Plate |
| tex-bezel.jpg | Metal Plate 02 |
| tex-blue.jpg | Blue Metal Plate |

https://polyhaven.com/license （CC0）

## 筐体専用素材 — 本デモ用に実制作（第6次監査・第5弾 §11、すべてオリジナル）

D2（PC艦橋型）の機械表現専用に、部品単位で制作した素材。光源は全点で左上に統一。

| ファイル | 種別 | 用途 |
|---|---|---|
| cab-chassis.jpg | 生成（2736×912） | シャーシ・デッキプレート（主機デッキ背面／詳細ドロワー地） |
| cab-console.jpg | 生成（2736×912） | コンソール前面板（スピーカーグリル／ベント／操作デッキ地） |
| cab-hinge.svg | 描画 | ヒンジ・ナックル（液晶⇔盤面の接合部 ×3） |
| cab-strut.svg | 描画 | 支持脚・ピストン（デッキ⇔コンソール列の支持 ×2） |
| cab-antenna.svg | 描画 | 通信ステーションのアンテナ |
| cab-vent.svg | 描画 | ベントスロット・タイル（背骨ビーム） |
| cab-glass.svg | 描画 | ガラス縁の断層（両枠上縁のガラス厚） |

生成時の原素材は media-generation-cab-chassis-*.jpg／media-generation-cab-console-*.jpg として併存。

## 効果音

### Kenney「Casino Audio」（CC0）— audio/KENNEY-CC0-LICENSE.txt 参照
- clack1.mp3 / clack2.mp3 / pocket.mp3 / payout.mp3 / slide.mp3

### freesound.org（すべて CC0、各サウンドページでライセンス確認済み）
| ファイル | 作品 | 作者 | URL |
|---|---|---|---|
| roll.mp3 | ball roll equal (566080) | swordofkings128 | https://freesound.org/people/swordofkings128/sounds/566080/ |
| marble.mp3 | marble rolling (334223) | jradcoolness | https://freesound.org/people/jradcoolness/sounds/334223/ |
| pinping.mp3 | AH_1 hit pings pin ball arcade (441845) | Yarmonics | https://freesound.org/people/Yarmonics/sounds/441845/ |
| bumper.mp3 | Bumper (361129) | tec_studio | https://freesound.org/people/tec_studio/sounds/361129/ |
| coins.mp3 | Drop Coins 3 (211453) | FlatHill | https://freesound.org/people/FlatHill/sounds/211453/ |
| balllift.mp3 | slickchick_ball_lift (172277) | relwin | https://freesound.org/people/relwin/sounds/172277/ |

（freesound のプレビュー音源を使用。CC0 のため再配布・改変可。）

### 本デモで合成した効果音
- se-launch.mp3（発射音）：上記CC0サンプル（clack1／clack2／pocket／marble）の
  打音を多数重ねて作った「玉がジャラジャラと流れる音」。0.55秒、ピーク −3dB。
  配置により発射時の合成音（SE-59）はこのファイル再生へ切り替わる。

## セイラの絵と動画（9.55で追加）
- video60s／video60m／video30m の m955-*.mp4、m955-*.webp、char-cut-*-956.webp：
  所有者が Muse で生成した素材（2026-12-24 受領）。毎秒60コマへの補間・切り出し・背景抜きのみ加工。

- m956-*.mp4、m956-*.webp（9.56）：同じく所有者が Muse で生成した静止画9枚に、髪の揺れ・光・カメラの動きを付けたもの。
  m956-dawnring だけは Muse の動画 hit-01 の切り出し。

## セイラの声について
- 合成音声は不採用のため、同梱なし。セリフは文字表示のみ。
  声を付ける場合は、人が実際に演じた肉声の録音に限る。

## フォント（SIL Open Font License）
- Shippori Mincho B1（700/800）/ Cinzel（400/700/900）/ Zen Kaku Gothic New（700/900）/ Anton
- 日本語フォントはページで使用する文字のみを抽出したサブセットを fonts/ 内に同梱
  （Google Fonts の text= サブセット機能で生成）。Cinzel / Anton は latin サブセット。
