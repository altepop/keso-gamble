# KESO PACHINKO 実装・検証台帳

起案日: 2026-11-28 JST / 現在: 連チャン型の正式スペック承認済み、正式盤面の収支再計算は未達、Phase 20の判定資料は公開済み、本番遊技は既定OFF
正本: [マスター計画](PACHINKO_MASTER_PLAN.md) / [演出仕様](PACHINKO_EFFECTS_SPEC.md)
対象: altepop/keso-gamble のみ。定期監視や新規スケジュールをこの台帳のために追加しない。

## 1. 進捗管理規則

各フェーズは1件以上の独立PRに分割してよいが、1PR=1分割。実装の進捗はマージ・配備・実行検証と区別する。計画、コード閲覧、仮説、テスト準備だけで完了扱いにしない。下記のチェックは実際の成果と証跡を確認した時にのみ更新する。要件変更・優先順位変更・本番有効化は承認と理由を記録する。

状態: NOT_STARTED / DESIGN / DRAFT_PR / CI_PASS / MERGED / DEPLOYED / VERIFIED / BLOCKED。VERIFIED は当該分割の受入条件を満たしたことを意味し、全体完成を意味しない。

## 2. 20フェーズのロードマップ

| Phase | 内容 | 受入条件・成果物 | 要件 | 状態 |
|---|---|---|---|---|
| 01 | 現行カジノ境界と基準値 | 実コードの入口・既存精算・デモ分離・CI/D1基準・依存とテスト範囲を記録 | R01,R08,R09,R12 | VERIFIED |
| 02 | 機種・盤面・演出schema | 型、単位、version、互換性、バリデーターとfixture | R02,R15 | VERIFIED |
| 03 | 抽選・状態遷移エンジン | 純粋関数、通常/保留/時短/ST/RUSH/ラウンド/終了の網羅 | R05,R09 | VERIFIED |
| 04 | 数学・経済検証 | 理論還元率と大量試行、純損益分布、上限、KP供給の報告、正式スペック承認 | R11,R13 | DEPLOYED |
| 05 | 物理PoC | 固定ステップ、衝突、再現性、端末/Worker CPUとWASM互換 | R03,R04,R12 | VERIFIED |
| 06 | 盤面エディター | 釘・レール・入賞口・センサー編集、保存、schema検証、試射 | R02,R04 | VERIFIED |
| 07 | 初号機盤面 | 左右の遊技経路、風車、始動口、一般入賞口、アタッカーの試験 | R03,R04 | VERIFIED |
| 08 | 3D描画基盤 | 端末別性能、LOD、Canvas代替、GPU資源解放、遅延読込 | R06,R12 | VERIFIED |
| 09 | 筐体・操作系 | 3D筐体、ハンドル、停止・ボタン、PC/タッチ、表示の可読性 | R03,R06,R13 | VERIFIED |
| 10 | 物理・抽選統合 | サーバー権威入賞の方式決定、改ざん拒否、結果順序と保留 | R04,R05,R09 | VERIFIED |
| 11 | 液晶・演出エンジン | タイムライン、図柄、結果、ラウンド、RUSH、スキップ、単体プレビュー | R06,R07 | VERIFIED |
| 12 | 役物・素材・音響 | オリジナル筐体・役物・短編、権利台帳、減光、無音、通話検証 | R06,R07,R15 | VERIFIED |
| 13 | デモ | KP非接続で開始〜終了、全状態再現、鑑賞モード | R08,R13 | VERIFIED |
| 14 | 本番API/精算 | 認証、セッション、原子性、冪等性、競合、切断、復元、停止 | R09,R10 | VERIFIED |
| 15 | 公開条件・収支表示と公開準備 | 暫定スペック、本人の精算履歴と差分集計、支出・時間上限、配備証跡、権利台帳の表示 | R11,R12,R13,R14,R15 | VERIFIED |
| 16 | 既存カジノ統合 | 第8種目、ガイド、資産、フィード、既存7種回帰 | R01,R08,R11 | VERIFIED |
| 17 | 性能・安全検証 | 隔離D1、Workers CPU、FPS、CI、改ざん、長時間、同時接続 | R09,R12,R13 | VERIFIED |
| 18 | 隔離総合試験 | Discord、PC/iPhone/Android、復旧、権利、全受入テスト | R01〜R15 | DEPLOYED |
| 19 | 本番配備（既定OFF） | 全必須CI・SHA固定マージ・Pages/Worker同一SHA・スモーク・停止手順 | R10,R14 | VERIFIED |
| 20 | 正式有効化・完成判定 | 承認、要件証跡、実機確認、公開スペック一致、最終結論 | R01〜R15 | DEPLOYED |

注: Rxxはマスター計画のPK-Rxxを指す。Phase 05の結果によってPhase 10の方式を決め、負荷に収まらない場合は本番実装へ進まない。Phase 04のST60回転版は正式承認済み。正式盤面からの収支再計算は未達。Phase 12の音声は通話共存が確認できなければ無音運用とし、その判断を記録。

## 3. テストマトリクス

| ID | 試験 | 最低条件 |
|---|---|---|
| T01 | schema | 不正値、未知ID、古い版、単位、上限、欠損を拒否/復元 |
| T02 | 抽選 | 理論値と大量試行の統計比較、乱数境界、独立性、確定順 |
| T03 | 状態遷移 | 全遷移、禁止遷移、保留上限・残保留、時短/ST/RUSH終了 |
| T04 | 賞球 | 全入賞口、全当選種別、ラウンド、整数丸め、総量一致 |
| T05 | 物理 | 衝突、すり抜け、風車、玉詰まり、最大数、固定step |
| T06 | 再現性 | 同一version・seed・入力を異なる端末/Workerで比較 |
| T07 | 信頼境界 | 偽入賞・偽払出・入力範囲外・秘密seed漏洩・別人操作拒否 |
| T08 | 精算 | 台帳、残高、持ち玉、借KP制限、上限、部分失敗時の原子性 |
| T09 | 再送 | 同じ操作IDの重複実行なし、異なるhash拒否 |
| T10 | 並行 | 同一ユーザーの2端末/2タブ、状態version競合 |
| T11 | 切断/復元 | 発射中、変動中、当選中、精算中、再読込、画面復帰 |
| T12 | バージョン | 機種更新・ロールバック・旧セッション継続 |
| T13 | 演出 | 確定結果との一致、キャンセル、スキップ、描画失敗、再抽選なし |
| T14 | アクセシビリティ | 減光、動き軽減、無音、文字による結果、操作導線 |
| T15 | 音響 | 通話・外部音楽・画面遷移、初期OFF |
| T16 | デモ隔離 | API/KP本番書込なし、鑑賞は抽選・KP変動なし |
| T17 | D1 | 同一fixtureのrows_read/written、EXPLAIN、有界取得 |
| T18 | Worker | CPU、メモリ、負荷上限、10人並行・エラー率 |
| T19 | 端末性能 | FPS、p95フレーム時間、長時間メモリ、温度、非表示停止 |
| T20 | ブラウザ | Chromium、WebKit、縦横画面、WebGL不可・context lost |
| T21 | 実機 | Discord Activity内のiPhone、Android、PC。動画/手順/端末情報 |
| T22 | CI | 変更前後の同条件計測、既存必須テスト省略なし |
| T23 | 既存回帰 | カジノ7種、口座、指名、競馬、株、フィード、ガイド |
| T24 | 運用 | feature flag、障害時の新規停止、残玉精算、復旧訓練 |
| T25 | 素材 | 出所、license、hash、許諾、軽量/無音版 |
| T26 | 遊技表示 | 公開確率・実純損益・時間/予算上限、停止、誤認防止 |

パチンコ実装に対する各試験の証跡は、該当フェーズごとに追記する。CIのモック成功と実機/実環境の成功は別扱い。D1は隔離環境で測定し、無断で本番データを書き換えない。

## 4. 完成判定チェックリスト

要件ごとの判定結果と証跡は [Phase 20の完成判定](PACHINKO_PHASE20_COMPLETION.md) を参照。既定OFFの配備は確認済みです。正式有効化と全体の完成判定は未完了です。

### ゲーム本体
- [ ] 既存カジノに追加され、7種の動作に影響しない
- [ ] オリジナル初号機・公開スペック・機種version
- [ ] 玉の物理挙動、釘・風車・入賞口、左右打ち
- [ ] 筐体3D、ハンドル・停止、PC/スマホ操作
- [ ] 保留、通常、図柄、大当たり、ラウンド、RUSH、終了
- [ ] タイムライン演出、役物、液晶、オリジナル映像
- [ ] 軽量・無音・減光・スキップ・鑑賞モード
- [ ] データカウンター、確定純損益・履歴

### サーバーとKP経済
- [ ] 正式な理論還元率・大量試行・KP供給影響を承認
- [ ] サーバー権威の抽選・入賞判定
- [ ] KPと持ち玉交換、整数演算、原子性、借KP制限
- [ ] 再送・競合・改ざん・別人操作対策
- [ ] 途中退出・切断・復元・終了精算
- [ ] デモ、本番、開発用結果注入の完全分離
- [ ] 上限・休憩・任意終了、誤認や再遊技誘導なし
- [ ] 秘密情報と素材権利を確認

### 性能と配備
- [ ] D1増分と合計、rows_read/written、クエリ計画の証拠
- [ ] Workers CPU、同時利用、負荷制限の証拠
- [ ] PC・iPhone・Androidの性能、実機Discord確認
- [ ] 通話共存（未確認なら音声OFFのまま）
- [ ] CI時間の比較、全必須CI成功、既存回帰
- [ ] head SHA固定マージ、同一main SHA Pages/Worker成功
- [ ] 機能OFFでの本番スモークと復旧/停止手順
- [ ] 正式有効化承認、全要件と証跡確認、最終結論

## 5. 各PRの記録テンプレート

```text
Phase / 分割ID:
対象要件ID / テストID:
目的と対象外:
変更ファイル:
基準SHA / head SHA:
実行コマンド・fixture:
期待値 / 実測値 / 差分:
D1 read/write・CPU・CIへの影響:
成功した試験 / 未実行の試験:
CI run ID / attempt / 全必須結果:
競合確認:
merge SHA:
同一SHA Pages run / Worker run:
本番スモーク（実行範囲・結果）:
実機確認（端末・日時・結果）:
未解決事項 / リスク:
最終結論（未実装・実装・配備・検証を区別）:
```

## 6. 証跡履歴

| 日付 | 分割 | PR/commit | 証拠 | 状態 |
|---|---|---|---|---|
| 2026-11-28 | 設計資料初版 | 資料追加PR参照 | マスター計画、演出仕様、実装台帳を作成 | 設計資料のみ |

| 2026-11-28 | Phase 01 | [#913](https://github.com/altepop/keso-gamble/pull/913) | [境界とD1・CI基準](PACHINKO_PHASE01_BASELINE.md)、[mainの検証と配備](https://github.com/altepop/keso-gamble/actions/runs/46154030287) | VERIFIED |
| 2026-11-28 | Phase 02 | [#914](https://github.com/altepop/keso-gamble/pull/914) | [静的定義と旧版解決](PACHINKO_PHASE02_DEFINITIONS.md)、[mainの検証と配備](https://github.com/altepop/keso-gamble/actions/runs/46204167164) | VERIFIED |

| 2026-11-29 | Phase 03 | [#915](https://github.com/altepop/keso-gamble/pull/915) | [純粋エンジンの試験](https://github.com/altepop/keso-gamble/actions/runs/46204564099)、[main配備](https://github.com/altepop/keso-gamble/actions/runs/46205630380) | VERIFIED |

| 2026-11-29 | Phase 04 | [#916](https://github.com/altepop/keso-gamble/pull/916) | [収支比較](PACHINKO_PHASE04_ECONOMY.md)、[main配備](https://github.com/altepop/keso-gamble/actions/runs/46207951819)。ST60回転版の承認と固定条件の再計算は後日の証跡を参照 | DEPLOYED |

| 2026-11-29 | Phase 05 | [#917](https://github.com/altepop/keso-gamble/pull/917) | [固定ステップの測定](PACHINKO_PHASE05_PHYSICS.md)、[main配備・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46210658443)。端末実機・本番の物理CPUは別途検証 | VERIFIED |
| 2026-11-29 | Phase 06 | [#919](https://github.com/altepop/keso-gamble/pull/919) | [編集・保存・検証・試射](PACHINKO_PHASE06_EDITOR.md) ・[PRの全必須CI](https://github.com/altepop/keso-gamble/actions/runs/46212296646)・[mainのCI・Worker・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46228717140)・[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46228717094)。同一SHA `e617968`。認証付きウォレット読み取りは未実行 | VERIFIED |
| 2026-11-29 | Phase 07 | [#920](https://github.com/altepop/keso-gamble/pull/920) | [左右202通りの試射](PACHINKO_PHASE07_BOARD.md)・[PRの必須CI](https://github.com/altepop/keso-gamble/actions/runs/46229075994)・[mainのCI・Worker・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46230165473)・[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46230165126)。同一SHA `c0c01b6`。入門ガイドは対象パス変更なし | VERIFIED |
| 2026-11-29 | Phase 08 | [#921](https://github.com/altepop/keso-gamble/pull/921) | [描画基盤](PACHINKO_PHASE08_RENDERER.md)・[Chromium／WebKitと必須CI](https://github.com/altepop/keso-gamble/actions/runs/46230483269)・[mainのCI・Worker・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46231652172)・[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46231652102)。同一SHA `e8e09bf`。端末実機の性能計測は後工程 | VERIFIED |
| 2026-11-29 | Phase 09 | [#922](https://github.com/altepop/keso-gamble/pull/922) | [筐体と操作](PACHINKO_PHASE09_CONTROLS.md)・[修正後の必須CI](https://github.com/altepop/keso-gamble/actions/runs/46233020163)・[mainのCI・Worker・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46233302694)・[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46233301933)。同一SHA `6018f17`。実機確認は後工程 | VERIFIED |
| 2026-11-29 | Phase 10 | [#923](https://github.com/altepop/keso-gamble/pull/923) | [方式Cの隔離検証](PACHINKO_PHASE10_AUTHORITY.md)・[必須CI・workerd対照試験](https://github.com/altepop/keso-gamble/actions/runs/46233609378)・[mainのCI・Worker・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46234480046)・[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46234479611)。同一SHA `1a3c45e`。本番方式の確定と配備先CPU検証は後工程 | VERIFIED |
| 2026-11-29 | Phase 11 | [#924](https://github.com/altepop/keso-gamble/pull/924) | [液晶・演出](PACHINKO_PHASE11_LCD.md)・[必須CI・両ブラウザー](https://github.com/altepop/keso-gamble/actions/runs/46234822851/attempts/2)・[mainのCI・Worker・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46236063694)・[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46236062995)。同一SHA `966297e` | VERIFIED |
| 2026-11-29 | Phase 12 | [#925](https://github.com/altepop/keso-gamble/pull/925) | [素材・無音版](PACHINKO_PHASE12_STAGE.md)・[必須CI・両ブラウザー](https://github.com/altepop/keso-gamble/actions/runs/46236404828)・[mainのCI・Worker・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46237409786)・[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46237409305)。同一SHA `5fb88d6`。公開条件と実機通話は未確認、無音を維持 | VERIFIED |
| 2026-11-29 | Phase 13 | [#926](https://github.com/altepop/keso-gamble/pull/926) | [隔離デモと鑑賞](PACHINKO_PHASE13_DEMO.md)・[必須CIと両ブラウザー](https://github.com/altepop/keso-gamble/actions/runs/46239177140)・[mainのCI・Worker・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46239821970)・[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46239821016)。同一SHA `a2bfa3b` | VERIFIED |
| 2026-11-29 | Phase 14 | [#927](https://github.com/altepop/keso-gamble/pull/927) | [API・精算](PACHINKO_PHASE14_API.md)・[最終HEADのCI](https://github.com/altepop/keso-gamble/actions/runs/46252020312)・[mainのCI・Worker・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46252966246)・[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46252965744)。#927のマージは `3de9000`、[配備修正 #928](https://github.com/altepop/keso-gamble/pull/928) の同一配備SHAは `1fb5833`。起動設定と本番D1は未適用 | VERIFIED |
| 2026-11-29 | Phase 15 | [#929](https://github.com/altepop/keso-gamble/pull/929) | [公開条件・収支](PACHINKO_PHASE15_RECORDS.md)・[PRの必須CI](https://github.com/altepop/keso-gamble/actions/runs/46253684629)・[main CI・Worker・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46255092798)・[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46255091855)。同一SHA `01632c7`、APIは既定OFF | VERIFIED |
| 2026-11-29 | Phase 16 | [#930](https://github.com/altepop/keso-gamble/pull/930) | [第8種目、ガイド、資産・共有フィード](PACHINKO_PHASE16_INTEGRATION.md)・[修正後CI](https://github.com/altepop/keso-gamble/actions/runs/46256810795)・[main CI・Worker・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46257161889)・[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46257161248)・[入門ガイド](https://github.com/altepop/keso-gamble/actions/runs/46257161931)。同一SHA `9e94b11`、APIは既定OFF | VERIFIED |
| 2026-11-29 | Phase 17 | [#931](https://github.com/altepop/keso-gamble/pull/931) | [D1・Worker CPU・描画・長時間試験](PACHINKO_PHASE17_PERFORMANCE.md)・[PRの全必須CI](https://github.com/altepop/keso-gamble/actions/runs/46257562743)・[main CI・Worker・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46258103604)・[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46258102986)。同一SHA `185186f`。本番負荷と実機は未確認 | VERIFIED |
| 2026-11-29 | Phase 18 | [#932](https://github.com/altepop/keso-gamble/pull/932) | [隔離総合試験手順](PACHINKO_PHASE18_E2E.md)・[PRの必須CI](https://github.com/altepop/keso-gamble/actions/runs/46258770730)・[main CI・Worker・スモーク](https://github.com/altepop/keso-gamble/actions/runs/46259915272/attempts/1)・[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46259914832)。同一SHA `a7f4913`。試験呼び出しをPhase 19で修正し、[Chromium 1280px・412px／WebKit 375pxのログ](https://github.com/altepop/keso-gamble/actions/runs/46260426972/job/141338667430)で復元・精算再送まで確認。Discord実機・通話は未実施 | DEPLOYED |
| 2026-11-29 | Phase 19 | [#933](https://github.com/altepop/keso-gamble/pull/933) | [配備・停止・切り戻し](PACHINKO_PHASE19_DEPLOY.md)・[最終HEADの必須CI](https://github.com/altepop/keso-gamble/actions/runs/46260789826)・[main CI・Worker・OFFスモーク](https://github.com/altepop/keso-gamble/actions/runs/46261532662/attempts/2)・[Pages公開](https://github.com/altepop/keso-gamble/actions/runs/46261532214)。同一SHA `fde8fd3` でOFF専用の4経路を確認 | VERIFIED |
| 2026-11-29 | Phase 20 | 完成判定ドラフト | [PK-R01〜R15の証跡](PACHINKO_PHASE20_COMPLETION.md)。隔離・OFF配備の条件達成4件、未達11件。判定時点で正式スペック・有効化は承認待ち | DEPLOYED |
| 2026-11-30 | Phase 04・20 | 連チャン型の正式スペック承認 | [正式定義と20万試行](PACHINKO_PHASE04_ECONOMY.md#正式スペック連チャン型)。固定条件で理論還元率94.56%。正式盤面の再計算は未達。正式有効化は別途承認 | VERIFIED |

## 7. 次の一手

正式スペックの承認と固定条件の再計算は完了。正式盤面の実測収支、Discord実機、負荷、素材権利などは未達。本番での有効化は別途判断する。

全体完成の宣言はマスター計画の要件と上記チェックの確認後に限定する。
