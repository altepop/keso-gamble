# KESO ARENA（内戦ゲーム）

企画の正本は Google Drive の「KESO ARENA｜kesotown内戦ゲーム 企画・戦闘仕様・実装計画 v1.0」。この文書は実装の現在地だけを書く。

## 遊び方・起動

- CPU戦：`arena/index.html` を HTTP で配信すれば動く（`npm start` → `http://localhost:8000/arena/`）。
- 対人戦：`npm --prefix services/arena ci && npm --prefix services/arena start` → `http://localhost:8787/arena/`。同じ LAN の端末は `http://<PCのIP>:8787/arena/` から部屋コードで入る。
- 公開サーバーを用意したら `arena/client/env.js` の `ARENA_SERVER` に `wss://…/arena-ws`、サーバー側の `ARENA_ORIGINS` に画面の接続元を入れる。空の間、公開画面には CPU 戦だけが出る。

## 構成

| 場所 | 役割 |
|---|---|
| `arena/shared/` | 規則・CPU・部屋。DOM と通信に依存せず、サーバーと端末内 CPU 戦と試験で同じものを使う |
| `arena/client/` | 描画（three.js）、入力、自機予測と補間、効果音 |
| `services/arena/` | WebSocket サーバー（`ws` のみ）、負荷試験 `load.mjs`、three.js の同梱 `build-three.mjs` |

サーバーが毎秒30回確定し、毎秒15回チーム別の写しを送る。草むらに隠れた敵は座標・HP・行動を送らない。部屋はメモリだけに置き、D1・KP・KESO LOOP には触れない。

## 実装済み

集落金庫破り（伝票・窓口・非常ベル・延長）、集落駅前、VDK／石原／千葉ゆうや、CPU 3段階、1対1〜3対3、最大10人の部屋、進行役の移譲、チーム自動編成、切断3秒でのCPU代行と復帰、再戦投票、試合後の記録、スマホ／PC操作と表示設定。

## 企画書にない値（仮置き。プレイテストで決める）

弾速、連射の間隔、散弾の広がり、聴牌の大きさと辺の太さ、ベルの半径、壁・木柵・草むらの配置。1対1と2対2は「鬼神横丁」の8点先取・120秒・6秒ごと・上限6枚を集落駅前で代用している。Colyseus ではなく `ws` を使う（部屋数が少なく、規則と部屋を自前の共通コードに置いたため）。

## 未実装・公開前に必要

- Discord／KESO PLAY の本人確認と短命の入室券。今は部屋コードと自己申告の名前だけなので、**このままインターネットへ公開しない**。
- 常駐サーバーの選定と実機の通信計測、Discord Activity 内からの接続確認。
- 松本等しい・セイラ・藤村、不労所得競馬場・鬼神横丁、射撃場、決闘・個人戦・生存戦。
- 有料の対抗戦（KP）。テスト台帳で確認するまで作らない。

## 検証

`node --test tests/arena-*.test.js`（規則・部屋。`npm test` にも含まれる）、`npm --prefix services/arena test`（実通信）、公開前に `node services/arena/load.mjs soak 100` と `node services/arena/load.mjs rooms 3 10 30`。プレイ中の計測値は開発者ツールで `kesoArena.stats()`。
