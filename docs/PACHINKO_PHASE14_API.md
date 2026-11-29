# パチンコ Phase 14 APIと精算

開発用のスキーマとAPI実装です。Phase 04の候補Bは承認待ちで、Cloudflareの本番設定やD1は変更していません。隔離D1に適用するスキーマは `services/valorant-results/schema/pachinko-phase14.sql` です。既存の自動マイグレーションには追加していません。

## API

既存のKP APIでOriginとBearerセッションを検証し、所属サーバーと本人IDでセッションを検索します。変更操作は `POST /api/kp/pachinko` です。

| 操作 | 入力 | 処理 |
| --- | --- | --- |
| 開始 | `{action:"start", operationId}` | 初回の貸し玉に必要なKPを引き、1人1セッションを開始 |
| 試射 | `{action:"play", operationId, sessionId, version, shots:[{route,power}]}` | 0〜4件の発射と、サーバー時刻までの到達・抽選・ラウンドを処理 |
| 復元 | `GET /api/kp/pachinko?sessionId=...` | 本人の保存済みversionと確定状態を返す。ID省略時は開いているセッション |
| 精算 | `{action:"settle", operationId, sessionId, version}` | 受付済みの玉と保留を処理し、残玉を暫定の整数交換率で精算 |

追加貸出はありません。試射受付は盤面の固定入力・発射間隔・持ち玉・終了時刻、および既存のKP操作レート制限で制御します。精算と確定済み応答の再取得は操作レート制限の対象外です。試射の抽選はサーバー乱数で行い、本人向け応答の項目を限定します。

切断後はGETで最後に確定した状態を確認できます。応答を受け取れなかった場合、同じ操作IDと入力を再送すると保存済みの応答を返します。同じ操作IDで違う入力、別端末が更新した後の旧version、他人のセッションIDを拒否します。

## 原子性と停止

`pachinko_operations` への挿入を起点とするD1トリガーが、セッションのversion、KP残高、台帳を同じSQL文で更新します。条件不成立や台帳書き込みの失敗は文全体をロールバックします。既存のKP口座のversionも同時に更新し、他の残高操作との競合を引き継ぎます。

`KP_PACHINKO_MODE` が未設定の場合はルートを閉じます。隔離環境で `active` とバージョンが一致する `KP_PACHINKO_CONFIG` を用意すると試験できます。運用停止は `drain` を使い、新規開始と発射を止めたまま、復元と精算を続けられます。既存セッションを閉じるまでは開始時の設定を維持します。

検証は `node --test services/valorant-results/test/pachinko-api.test.mjs` です。Miniflareの隔離D1で同一入力の再送、同時操作、本人確認、不正入力、切断からの復元、停止中の精算、台帳エラーでのロールバックを確認します。履歴・統計、実負荷測定、正式条件での公開は後工程です。
