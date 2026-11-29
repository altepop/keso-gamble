# パチンコ Phase 20 正式有効化・完成判定

**判定は未完了。KPを使う遊技は本番で既定OFFです。** PK-R01〜R15のうち、隔離試験またはOFF配備の条件を満たした4件と、未達の11件を記録します。合成口座・ヘッドレスブラウザーでの確認、実機での確認、本番運用の確認は、それぞれの証跡に明記します。

確認基準は [マスター計画の要件](PACHINKO_MASTER_PLAN.md#2-要件と完成の定義) と [進捗台帳の試験項目](PACHINKO_DELIVERY_TRACKER.md#3-テストマトリクス) です。右端のT番号は該当する試験項目を指します。各試験の確認範囲と未実施項目は要件の行に記録します。

## 完成判定チェックリスト

| 確認 | 要件 | 対象 | 判定 | 照合した証跡 | 残件・再検証条件 | 試験 |
|---|---|---|---|---|---|---|
| ☐ | PK-R01 | カジノの入口・遊び方 | 未達 | [Phase 16](PACHINKO_PHASE16_INTEGRATION.md) で第8種目、ガイド、既存7種の回帰。[ブラウザー総合試験](https://github.com/altepop/keso-gamble/actions/runs/46260426972/job/141338667430) で口座接続からパチンコの精算まで3画面幅で確認。 | PC・iPhone・AndroidのDiscord Activityで入口、ガイド、既存種目への復帰を確認する。 | T20・T21・T23 | 
| ☐ | PK-R02 | 定義の分離・版固定・旧セッション | 未達 | [schema試験](../services/valorant-results/test/pachinko-definitions.test.mjs) で正しい旧版を解決し、混在や版据え置き変更を拒否。APIは保存済み設定ハッシュとの不一致を拒否する。 | 有効なセッションを残した機種更新とロールバックで、開始時の定義を使う復元・精算を通しで確認する。 | T01・T12 | 
| ☐ | PK-R03 | ハンドル・停止・玉の物理 | 未達 | [固定ステップ物理](PACHINKO_PHASE05_PHYSICS.md)、[筐体操作](PACHINKO_PHASE09_CONTROLS.md)、[描画計測](PACHINKO_PHASE17_PERFORMANCE.md)。試作でキー・タッチ・フォーカス喪失時停止を確認。 | KP遊技の入口から筐体ハンドルに接続し、実機で操作、停止、軌道、衝突、FPSを確認する。 | T05・T06・T19・T20・T21 | 
| ☐ | PK-R04 | 盤面の釘・風車・レール・入賞口 | 未達 | [初号機盤面](PACHINKO_PHASE07_BOARD.md) で左右202通りを試射し、始動口・一般入賞口・アタッカーへの到達を集計。[方式Cの検証](PACHINKO_PHASE10_AUTHORITY.md) でサーバーが登録済み軌道を照合。 | 回転する風車、ゲートが閉じたときの反射、玉同士の衝突を含む正式盤面で、連射時の入賞・消費・賞球分布を確認する。 | T04・T05・T06 | 
| ☑ | PK-R05 | 保留・通常・時短/ST・RUSH・ラウンド・残保留 | 達成（隔離） | [状態遷移テスト](../services/valorant-results/test/pachinko-engine.test.mjs) で保留上限、禁止遷移、ラウンド制限、時短、ST更新と残保留処理を確認。 | 正式スペック決定後に同じ遷移試験を再実行する。 | T02・T03・T04 | 
| ☐ | PK-R06 | 3D筐体・液晶・照明・可動役物 | 未達 | [描画基盤](PACHINKO_PHASE08_RENDERER.md) のLOD・Canvas代替と [液晶](PACHINKO_PHASE11_LCD.md)・[役物](PACHINKO_PHASE12_STAGE.md) の試作がある。 | 実遊技の画面に統合し、Discord実機の録画・画面・軽量モードを保存する。 | T13・T14・T19・T20・T21 | 
| ☐ | PK-R07 | オリジナル演出の同期・スキップ・縮小 | 未達 | [液晶](PACHINKO_PHASE11_LCD.md) と [役物](PACHINKO_PHASE12_STAGE.md) のブラウザー試験で演出、スキップ、減光、動き軽減、無音を確認。 | サーバー確定結果との同期、スキップ・復帰時の再抽選防止、表示と通話への影響を実遊技の導線で確認する。 | T13・T14・T15・T21 | 
| ☑ | PK-R08 | デモとKP遊技の分離 | 達成（隔離） | [デモと鑑賞](PACHINKO_PHASE13_DEMO.md) はCSPで通信を閉じて開始・再現・終了を検証。[統合試験](../services/valorant-results/test/pachinko-integration.test.mjs) で未接続・OFFのときにKP操作が発生しないことを確認。 | 正式公開版でも同じ分離テストを実行する。 | T16・T23 | 
| ☑ | PK-R09 | サーバー権威の入賞・抽選・精算 | 達成（隔離） | [API・精算](PACHINKO_PHASE14_API.md)、[負荷・安全](PACHINKO_PHASE17_PERFORMANCE.md)、[総合試験](https://github.com/altepop/keso-gamble/actions/runs/46260426972/job/141338667430) で偽入賞・別人操作の拒否、再送、競合、ロールバック、残高と台帳の一致を確認。 | 正式な機種設定と承認された配備先で再検証する。本番でのKP精算は未実施。 | T07・T08・T09・T10 | 
| ☐ | PK-R10 | 中断・復元・機種更新・停止 | 未達 | [総合試験](https://github.com/altepop/keso-gamble/actions/runs/46260426972/job/141338667430) で再読込、停止中の精算、精算直後に応答を失った場合の同一操作再送を確認。[停止手順](PACHINKO_PHASE19_DEPLOY.md) を記録。 | 実機で発射・変動・当選それぞれの中断と復帰を確認する。旧セッションを維持する機種更新・復旧訓練を行う。 | T11・T12・T24 | 
| ☐ | PK-R11 | 公開スペック・純損益・時間・履歴 | 未達 | [理論と大量試行](PACHINKO_PHASE04_ECONOMY.md) の3候補比較。[暫定条件・収支](PACHINKO_PHASE15_RECORDS.md) と [総合試験](https://github.com/altepop/keso-gamble/actions/runs/46260426972/job/141338667430) で表示と精算を確認。 | 候補BのST60回転版は承認済みで、理論計算と20万試行を再検証済み。正式盤面で得た入賞・消費分布による再計算と、稼働機種・公開表示・精算の一致確認は未達。 | T02・T04・T26 | 
| ☐ | PK-R12 | D1・Worker・端末・CIの軽量性 | 未達 | [Phase 17](PACHINKO_PHASE17_PERFORMANCE.md) の隔離10人試験で最大27読取行/人、60セッション/日で1,620行/日の試算。[main CI](https://github.com/altepop/keso-gamble/actions/runs/46258103604/attempts/2) とPhase 16の同名ジョブを比較。 | 正式盤面と実利用想定でD1全体・増分とクエリ計画を確認する。配備先のCPU/メモリ・エラー率、端末のFPS・温度・バッテリー・長時間メモリを測る。 | T17・T18・T19・T20・T22 | 
| ☐ | PK-R13 | 遊技の予算・休憩・任意終了 | 未達 | [収支画面](PACHINKO_PHASE15_RECORDS.md) と [API](PACHINKO_PHASE14_API.md) で暫定の支出・時間上限、追加貸出なし、任意精算、純損益表示を確認。休止は[デモ](PACHINKO_PHASE13_DEMO.md) で確認。 | KP遊技でも残り時間と予算を把握できること、休憩・途中終了が選べること、正式確率と確定純損益の表示で誤認を招かないことを確認する。 | T08・T14・T26 | 
| ☑ | PK-R14 | 本番配備と証跡 | 達成（既定OFF） | [#933](https://github.com/altepop/keso-gamble/pull/933) の最終HEAD CI、[同一SHAのPages](https://github.com/altepop/keso-gamble/actions/runs/46261532214) と [Worker・OFFスモーク](https://github.com/altepop/keso-gamble/actions/runs/46261532662/job/141344192737)。4経路のOFF応答を確認。 | 正式有効化は別の判定。承認後は状態・精算・停止のスモークを記録する。既存の認証付きウォレット読取は試験用設定がなく未確認。 | T22・T24 | 
| ☐ | PK-R15 | 素材の出所・権利 | 未達 | [権利台帳](../pachinko/art/rights-ledger.json) の4件に出所・ハッシュ・無音/静止素材等を記録。[素材試験](../services/valorant-results/test/pachinko-art.test.mjs) で照合。 | 4件の公開条件を確認し、承認日を台帳に記録する。通話との共存を確認するまで無音とする。 | T15・T25 | 

### CI比較と本番OFFの証跡

Phase 16・17のmainで同名ジョブの開始から完了までを比較しました。秒数は共有ランナーでの観測値です。Phase 17のBrowser (extended)は再実行の成功時です。

| main | check | core | extended | browser集約 |
|---|---:|---:|---:|---:|
| [Phase 16](https://github.com/altepop/keso-gamble/actions/runs/46257161889) | 126秒 | 118秒 | 165秒 | 4秒 |
| [Phase 17](https://github.com/altepop/keso-gamble/actions/runs/46258103604/attempts/2) | 113秒 | 113秒 | 163秒 | 4秒 |

Phase 19の本番確認はmain SHA `fde8fd374c1bfa5cc8093eedc2dc5d3fc48ae966`、Worker Version `69e101d6-ddd3-430d-9030-6fbd12195b54` で実施しました。Activity、bootstrap、Duel導線、KP status とパチンコ4経路のOFF応答が成功しました。[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46261532214) · [配備・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46261532662/job/141344192737)

## 正式有効化に必要な判断と証跡

- [x] **正式スペックを承認する**。ST60回転版をユーザーが承認しました。理論還元率94.56%、中央値−100 KP、全損率87.55%です。 [Phase 04の正式スペックと20万試行](PACHINKO_PHASE04_ECONOMY.md#正式スペック連チャン型)
- [ ] **正式盤面の実測値で収支を再計算する**。連射での入賞、消費、賞球分布を計測し、5玉/回転を固定したモデルの結果と照合します。 [Phase 04の盤面検証範囲](PACHINKO_PHASE04_ECONOMY.md#盤面を使った再計算)
- [ ] **未達の要件を再判定する**。公開版の機種定義・公開表示・精算結果の一致、DiscordのPC・iPhone・Androidでの操作・復帰・通話、負荷、素材の公開条件を確認します。実機では機種・OS・Discord版・日時・検証SHAと画面または動画を記録します。 [実機確認手順](PACHINKO_PHASE18_E2E.md)
- [ ] **本番での有効化を別途承認する**。適用するスキーマ、初期設定、対象範囲と精算時の切り戻し方針を確定した上で、`active → drain → off` を隔離環境で再検証します。承認後は別PRで作業し、同一SHAの配備と、認証・試射・精算・停止のスモークを記録します。 [配備と停止の手順](PACHINKO_PHASE19_DEPLOY.md)

このドラフトで更新するのは判定資料と台帳です。機能設定とパチンコ用本番D1は変更しません。
