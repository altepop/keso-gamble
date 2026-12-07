# 星環機関のテスト用DO

このディレクトリは独立Workerのドラフトです。ホールと台・アセットのゲートを含みます。本番KP・D1バインディングはありません。テストKPは合成残高で、交換はプリセットIDだけを受け付けます。日付は日本時間です。残高、冪等応答、監査ログはDOのSQLiteへ保存します。


## 配備と検証の残件

- OAuth のログインは `/seikan-auth`、コールバックは `/seikan-auth/callback`。同じKESOPLAYホストへ `/pachinko*` と `/seikan-auth*` を割り当てる構成です。Workerが使う公開Origin、Discord OAuthのクライアントIDとsecret、署名secretの設定が必要です。Workers.devとプレビューURLは無効です。
- 台を含む資産ブランチはGitHub Pagesの配備元にマージしません。Workerは認可確認後に固定SHAのGitHubファイルを取得します。
- `reserve` は最大100玉を確保し、`fired` を確保枠と残高から同時に相殺します。精算時に未使用枠を解放します。台の発射間隔と早期入賞、リクエストの並行順序は実台と照合が必要です。
- `spin-start` は発行済み保留をFIFOで開始します。最終STの開始時点で後続の保留を固定します。台の演出終了までを境界にする場合は、終了通知が必要です。
