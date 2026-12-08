# #950 隔離配備リハーサル実行手順（ユーザー確認まで実行禁止）

## 0. 確認待ち

ユーザーの確認 **A または B のどちらか一方** が必須。確認がない間は新規リソースを作らない。

- A: Cloudflare ダッシュボードで対象の既存アカウントを選び、Workers & Pages のプラン／Manage Account → Billing → Subscriptions で Workers Free（有料 Workers 契約なし）と確認する。「対象アカウントは Workers Free と確認した」と回答すればよい。契約を変更しない。
- B: ダッシュボードの My Profile → API Tokens（アカウント所有トークンの場合は Manage Account → API Tokens）から既存トークンの権限へ Billing Read のみをユーザー自身が追加する。対象は同じアカウント。Billing Write は不要。トークンの値をチャット・PR・リポジトリ・コマンド履歴へ記載しない。新しいトークン値が発行された場合もユーザー自身が既存の Actions secret を安全に更新する。AI はトークンの発行、権限変更、課金変更を行わない。
- B では全件の契約一覧取得に成功し、Workers の無料契約または有料 Workers サブスクリプションの不在を確認する。A は明示的ユーザー確認を証拠とする。取得できた契約情報が A と矛盾する場合は停止。
- Account type=standard、default_usage_model=standard、Worker usage_model=standard、日次使用量、D1 数・容量は契約の証明にならない。

## 1. 実行前のゲート

- #950 の最終コードHEADで必須CI、offline rehearsal tests、日本語最終チェック、v6比較を確認。ドラフトのまま、main へのマージなし。
- GitHub Actions の既存 secrets CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN を利用できる信頼済み実行環境を使用する。トークンを出力しない。live workflowは承認マーカーの変更だけで起動する。マーカーはユーザーの確認前に作成しない。
- 以下のコマンドは承認後の手順。承認前の通常 CI は COACH_DEPLOYED_REHEARSAL を設定しない。環境変数の承認値はユーザーの明示確認を受けた後にだけ運用者が設定する。
- worktree は repo root の外に作成。ランナーの state と試行 JSONL もリポジトリ外の権限制限された永続領域に置く。state には試験専用ランダムゲートが含まれるので共有、PR添付、平文artifact化は禁止。試行 JSONL は応答本文、原本、生座標、認証値を含めない。
- GitHub hosted runner の場合は承認専用workflowで暗号化状態を引き継ぐ。state は既存SecretsからHKDFで導出したキーによるAES-256-GCMで暗号化し、暗号文だけをartifactに保存する。トークン値、平文state、fixtureはartifactに含めない。既存トークンが変わった場合の復号失敗は停止条件。

## 2. 既存コードを利用した実行手順

repo root で下記を準備する。SOURCE は固定済み比較コミット、STATE/OUTPUT はリポジトリ外の信頼できるディレクトリ。環境変数は secrets / runner から受け取り、トークン値をコマンドに直接書かない。

    git worktree add --detach "$COACH_MAIN_SOURCE" 255b57225568ae52b309e8db890315f5cad93bba
    git worktree add --detach "$COACH_POSITION_LEGACY_SOURCE" 9254b1070221438dad79228824f00d1ef7279
    cd services/valorant-results
    npm ci
    node --test test/coach-deployed-rehearsal.test.mjs

承認後、次の環境変数を runner で設定する。

| 環境変数 | 値・意味 |
|---|---|
| COACH_DEPLOYED_REHEARSAL | 950-EXPLICITLY-APPROVED（明示承認後のみ） |
| COACH_FREE_CONFIRMATION | dashboard-free または billing-read |
| COACH_MAIN_SOURCE / COACH_POSITION_LEGACY_SOURCE | 上記 worktree の絶対パス |
| COACH_DEPLOYED_STATE | 権限制限された永続状態 JSON（リポジトリ外） |
| COACH_DEPLOYED_OUTPUT | 反復ごとの新規 JSONL ファイル（リポジトリ外） |
| COACH_BENCH_REPETITION | 1、2、3 の順、各起動で1反復 |
| CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN | 既存の秘密設定から取得 |

    node --experimental-strip-types scripts/rehearse-position-archive.mjs

実行入口 rehearse-position-archive.mjs は、承認フラグなしでは既存のローカル計測のみ。明示承認モードでは coach-deployed-rehearsal.mjs へ処理を渡す。

### 実行順序と停止条件

1. 承認と固定マニフェストを検証する。既存アーカイブの許可済み SELECT のみを読み取り、520件とSHA-256照合。ローカルMiniflare二系統で同じ fixture を構築し、書き込みSQL・型付きパラメータ・バッチ順をメモリに記録、ローカル既存応答との一致を確認する。ローカル原本やjournalをartifactへ出さない。
2. 契約確認、アカウント全D1一覧・Worker一覧・全設定、既存workers.dev、当日共有D1行数を再照会。D1 2件分の空き、4つの専用名が未使用、読取推計230万以下、書込推計4万以下を開始条件とする。未取得・異常・名前衝突なら停止。
3. 新規DBを専用名で作成（keso-coach-rehearsal-primary-950 / keso-coach-rehearsal-archive-950）。各作成直前の全既存DB ID・全既存WorkerバインディングIDと新規IDの非一致を確認し、作成後に一覧の名前/IDと既存Worker設定の不変性を再照合。既存DBへの書込やmigrationはしない。
4. ローカルjournalを新規DB 2件にだけ、元のバッチ単位で投入する。型を勝手に変えず、REST APIが拒否したら停止。書込4万行の予約を超えない。自動再送しない。専用ARCHIVEの件数520・マニフェスト再照合。
5. light / load の2 Worker（keso-coach-rehearsal-light-950 / keso-coach-rehearsal-load-950）を新規専用名でアップロードする。PRIMARY・ARCHIVE と試験ゲートの secret_text、役割の plain_text だけをバインド。既存アカウントの workers.dev 内の専用サブドメインだけ有効化。カスタムルート、Cron、既存Workerへの変更、課金変更は行わない。原本を配信せず、認証なし404、POST拒否405、他所有者・無効セッション拒否を確認する。作成後のID/設定を再確認する。
6. 250/520件 × 分離混合/軽量のみ × 8経路（5件ページ2回を別計上）× 各60回 = 1,920論理試行/反復。順序を交互に変える。軽量側は本番の認証・集計読取関数、ブラウザーの実際の request/recovery 実装を使用し、別load Workerで総合診断を並行起動する。計測は先行リハーサルと同じ専用ハーネスであり、本番 kpApi 全体そのものではない。初回・再送・再認可・フォールバック・最終応答一致を区別して、全試行をJSONLに追記する。負荷側も失敗を除外しない。
7. 実行中もUTC日、共有D1推計を10ラウンドごとに照会。開始後読取340万・書込7万を超える／照会不能なら中断し、保存済み試行を保持して判断待ち。D1推計は実際の制限を保証しない。各反復前に開始条件を再評価する。同日3反復を前提にしない。
8. Cloudflare Observability の invocation CPU/outcome を試行IDに照合し、工程到達ログ、D1のSQL実測時間/行数を別々に保持。配備環境の壁時計をCPUとみなさない。ログの不足、応答不一致、利用者に見える失敗、背景処理失敗を合格扱いしない。保護IDの再照合と既存設定の不変性を確認する。
9. 反復1の完全な成功と照合後のみ、同じstateと新規outputを指定して反復2、3へ進む。既存名との衝突を許すのは自分のstateに記録された同一IDが完全に照合できた再開時だけである。部分作成・失敗時は自動削除、上書き、再送、再試行をしない。
10. 3反復の5,760論理試行、全試行の成功と応答一致、認可拒否維持、POST非再送、必要なinvocation証拠が揃うまでは本番承認資料を完成扱いしない。吸収できない失敗・CPU超過・ログ欠損は全件保持し、事前計算/配信分割/経路分離の改善案を記録して停止。ドラフト維持。

## 3. 検証範囲・限界

- ここでの新コードは承認前にクラウドへ書き込まない。オフライン検査は承認・ID衝突・Workerビルド・認可入口・実ブラウザーrequestの503復旧/再認可/POST非再送を確認する。実配備、APIの書込権限、D1 REST seed の実行結果、ログの取得権限・完全性はユーザー確認後の実行で初めて確定する。
- ユーザー確認後も、運用者が承認値を設定し、再開可能な安全なランナーを準備し、当日予算を取得する。権限変更・課金変更・外部サービス接続はしない。
- 既存の本番フラグ、binding、ルート、Cron、座標取得、本番D1 migration、KPや他機能に手を加えない。全機能維持。

## 4. 承認後のGitHub Actions起動（実行可能なワークフロー準備済み・未起動）

`.github/workflows/coach-deployed-rehearsal-execute.yml` は、#950ブランチの `.github/coach-deployed-rehearsal-approval.json` のみを変更するpushで動く。承認前はマーカーを作成しない。通常CIや定期実行からは起動しない。マーカーcommitの親HEADにおける必須CI成功・v6比較artifact・PRドラフト状態・変更ファイルがマーカーだけであることを検証し、失敗時はCloudflareを操作しない。

ユーザー確認後に運用者がマーカーの authorization を `950-EXPLICITLY-APPROVED`、freeConfirmation を `dashboard-free` または `billing-read`、repetition を 1、priorRunId を null、approvedHead を必須CIに成功した親コミットSHAに設定して単独コミットする。2回目以降は直前の成功run IDと次の反復番号を明示する。1起動1反復とし、当日共有枠の開始条件を毎回再判定。未確認のマーカーは今は存在しない。

Actionsは試行JSONLと暗号化stateのみをartifact化し、平文state・fixture・生座標・トークン値は保存しない。暗号化stateの改ざん、誤キー、前回失敗、異なるDB ID、異なるfixtureは停止。成果物保持期間14日。暗号化は既存APIトークンの値をキーそのものとせず、ランダムsaltとHKDF-SHA256で別用途キーを導出する。トークン変更後に復号できない場合は新規作成や上書きを行わず判断待ち。
