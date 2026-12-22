# 鬼神卓 配備前チェック（本番未実施）
## 現在の配備方針
- 正式卓は換金不可のゲーム内KPのみ。全員共通条件、任意参加、5,000KP上限。プレイヤーの残高・本人属性によってAIや牌山を変えない。
- 本番の既存Worker配備ガードを維持し、正式卓をOFFにしたままにする。隔離構成の検証が終わる前にmainへマージしない。
- 旧比較試験専用のC3は既存固定モデルを用いるNode24プロセス。起動コマンドは `node --experimental-strip-types scripts/mahjong-east-c3-service.mjs`（services/valorant-results）。HOST=0.0.0.0、PORTは配置環境から取得、MAHJONG_C3_SERVICE_TOKENは秘密として設定。5資材のSHA256照合とモデル起動probeを通過した場合のみlistenする。モデルの永続キャッシュ容量と起動時間を確認する。
- 推論先は隔離Workerのサービスバインディング、または信頼済みRender HTTPSオリジン＋同一トークン。URL・トークンをクライアントへ送らない。リダイレクト拒否。新規契約や課金の承認はまだない。
- DOはMahjongEastMatch（SQLite）、binding MAHJONG_EAST_MATCH。既存3クラスを残す。隔離環境のみに新規namespace/migration。既存本番の設定復元スクリプトはこのbindingを拒否するため、本番有効化は別レビュー。
## デプロイ直前ゲート
1. 最新headの通常CI4項目、C3完走CI、ガイド、キャッシュ整合を全部成功させる。失敗したCOACH WebKitを除外・緩和して通さない。
2. 実Miniflare DO・D1で開始/切断/復元/再送/競合/終局/精算/参加者残高不足/推論停止/障害回復を検証する。D1 rows_read/writeとDOリクエスト・保存量を取得する。通常手のエスクロー0回だけでは全体負荷を証明しない。
3. 隔離DOと推論サーバーを実際に接続し、応答時間・メモリ・同時対局・費用を測る。必要なサービスとコストが確定するまで作成や追加課金しない。
4. システムからの直接付与と参加費の台帳照合、長期中断/返金のDOと台帳の整合、旧操作IDの再送、認証負荷の上限を確認。運営プールは不要。旧プール方式の卓を終了してから新スキーマを使用する。
5. 本番をOFFのまま配備するか、正式卓を有効化するかを分けて判断する。OFF配備の確認は404と既存KP/カジノの回帰試験。有効化はすべてのゲート・費用・台帳確認の後で別途承認。
## 停止・復旧
- 未決済の対局が残る間、単にモードをOFFにしてアクセス不能にしない。隔離モード durable-drain を追加し、新規開始を停止、既存の対局・開始再送・精算を継続できる。運用環境でのモード切替・個別復旧の照合は未検証。
- 参加・精算の意図保存済みで通信結果が不明なら同じ操作IDで再試行する。手牌を見た後の任意返金は認めない。
- 本番DB直接操作・一括返金・台帳変更をこの手順から自動実行しない。
## 今回の未達
実クラウド配置、全体D1負荷、drain運用の実環境検証、最新CI、正式公開。現時点をデプロイ可能と判定しない。

## 実DO統合試験
- 実モデルCIに、ローカルworkerdのSQLite Durable Object・D1・既存KP認証・C3実モデルを接続する試験を追加。5,000KPの隔離口座で完走、推論停止からの再送、重複精算、残高と台帳の一致、D1メタデータのrows_read/written、DO保存回数と最大チェックポイントサイズを確認する。測定は試験用ラッパーから取得し、認証のD1読み取りを含まない。CI実行結果が確認されるまで成功とは扱わない。

## 2026-12-03: 統合試験の初回失敗修正
- 固定Miniflare 5.20261019.2-betaで旧v4形式がERR_VALIDATIONとなった。Cloudflare upstreamのconfig/schema・v4-convertと既存の成功したD1試験を照合し、workers[].config、manifest、型付きenv、SQLite DO exports、fetcher handlerに置換。起動・認証・開始精算の段階ログを追加。旧形式に戻すためのダウングレードはしない。
- npm ciのHigh警告はroot 2件・worker 3件。件数だけではパッケージや脆弱性ID、修正版、実行時到達性を特定できない。CIでnpm audit JSONから依存名・GHSA等の情報・修正候補を出力し、別途評価する。強制アップグレード・自動監査修正は行わない。監査の取得自体が失敗したらCI失敗とする。

## Miai 正式卓（隔離試験用）
- 参加費は100、500、1,000、5,000KP。新規の隔離DBにv2スキーマを適用する。旧DBのCHECK制約は自動更新されない。
- https://github.com/nanomena/mikiri のネイティブライブラリと隣接する mikiri.json、Python bindings と NumPy、利用条件確認済みの四麻モデルが必要。PYTHONPATH に bindings/python、MIKIRI_LIBRARY と MIAI_MODEL に各ファイルの絶対パスを指定し、services/valorant-results で python3 scripts/mahjong-east-miai.py を起動する。旧接続設定 MAHJONG_C3_ORIGIN と MAHJONG_C3_SERVICE_TOKEN を再利用。Miaiのヘルスチェックで試験推論が完了してから開始する。
- 四麻東風、bot B。局ごとに各席視点の履歴を再生する。流局時のテンパイ宣言と槍槓の選択は既存ロジック。練習卓は従来CPU。EAST_C3_TEST_ONLY=1 は旧Miniflare比較試験限定。
- 公開前に実モデルで完走、鳴き・カン・リーチ、再送、推論時間とD1負荷を確認する。C3試験では代替できない。

### Miai 実モデル確認手順
Miai Mahjong by nanomena — https://riichi.miai.moe/
四麻モデルは nanomena/mikiri の v2612 にある riichi-4p-2612.safetensors を使用。SHA-256 は 00c647edef44bccef45b5df36ee5f2181fc6070bd26253968461dcb3892bae04。重みは同梱しない。配布する場合は同リリースの MODEL-LICENSE.txt を確認する。

サービスをローカルで立ち上げた後、同じPORTとトークンの環境で services/valorant-results から以下を実行する。

- node scripts/mahjong-east-miai-match.mjs 1 で3席の推論、合法手、画面生成、途中復帰、精算を確認する。
- node scripts/mahjong-east-miniflare-smoke.mjs --miai で隔離D1、Durable Object、障害時の再送、台帳保存を確認する。表示されるD1集計は対局アクター内のみ。認証分は含まない。
- 牌画像はMマネBに収録されたFluffyStuffのriichi-mahjong-tiles（CC0）。卓のレイアウトと操作は同リポジトリのsrc/ui/views/modeb.jsとassets/style.cssから移植。

## Miaiサーバーを眠らせない（2026-12-22 ユーザー指示）
- Renderの無料プランは15分ほど通信がないと停止し、次の起動に約1分かかる。本番Workerの毎分の定期処理から、10分ごとに `/health` を1回呼んで停止を防ぐ。推論・KP・対局データには触れない。
- 24時間動かすと31日の月で744時間になり、ワークスペースの無料枠750時間にほぼ達する。`keso-ai-miai` と同じワークスペースに別の無料サービスを追加しない。
- 正式卓がOFFの環境や接続先の設定がない環境では呼ばない。
