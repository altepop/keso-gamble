# パチンコ Phase 17 性能・安全検証

候補Bの正式採用は承認待ちです。初号機と暫定スペックを使い、隔離環境で測ります。本番のD1、KP、Cloudflare設定は変更しません。

| 項目 | 試験と出力 |
|---|---|
| Worker／D1 | MiniflareでWorkerのパチンコAPI・履歴・集計を実行。2サーバー、合計10人が同時に操作。開始、再送、試射4玉、停止中の精算、履歴、集計を計測 |
| D1の計測値 | 文ごとの `rows_read`・`rows_written`、操作別p50／p95、1人1セッション当たりの最大読取を `PACHINKO_PHASE17_LOAD` に出力 |
| 負荷の仮定 | 60セッション／日 × 同じ試験の最大読取行数。マスター計画の暫定5万行／日と比較。実際の利用量、認証や配信全体の読取は別途計測 |
| CPU | Linuxで専用workerdプロセスのCPU時間の差分を集計。取得できない環境ではnull。p50／p95の経過時間と、本番WorkersのリクエストCPU時間は別の値 |
| 安全 | 本人以外のセッション、入賞口を付けた発射入力を拒否。開始・停止時の精算の再送は保存済み応答と一致し、追加書き込みがゼロ。残高・確定収支も照合 |
| 描画 | Chromium／WebKitでデスクトップと375pxの各30フレーム間隔を観測し、FPS、フレーム間隔p95、8固定tickと描画処理のp95を `PACHINKO_PHASE17_RENDER` に出力 |
| 長時間の物理 | 暫定盤面を5分相当進め、500玉の発射上限、盤外・寿命・各入賞口の件数の一致を検査 |

Worker/D1の再現は `node --test services/valorant-results/test/pachinko-performance.test.mjs` です。描画は `node scripts/pachinko-editor-browser-check.cjs` と `node scripts/pachinko-editor-browser-check.cjs webkit` です。D1マイグレーション、口座作成と負荷前の準備は計測から除きます。計測器はリクエストごとにD1を包むため、既存の操作レート制限の初期化も含む保守的な読取です。

CI上の測定は共有ランナーの値です。Discord実機のFPS・温度・バッテリー・通話、実際の連続接続時のメモリや本番WorkersのCPU制限は未確認です。CI時間はPRとmainの同一SHAのジョブ開始・完了時刻を記録し、前フェーズと比較します。閾値と利用想定の確定は実機・配備先の検証後です。

## CI比較の基準

| main | check | core | extended | browser集約 |
|---|---:|---:|---:|---:|
| [Phase 15](https://github.com/altepop/keso-gamble/actions/runs/46255092798) | 111秒 | 132秒 | 157秒 | 2秒 |
| [Phase 16](https://github.com/altepop/keso-gamble/actions/runs/46257161889) | 126秒 | 118秒 | 165秒 | 4秒 |

開始から完了までの時間です。Phase 17の結果は隔離負荷テスト追加後の同じジョブと比較します。
