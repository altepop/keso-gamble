# 星環機関のテスト用DO

このディレクトリは独立のテストWorkerです。ホールと台・アセットのゲートを含みます。本番KP・D1バインディングはありません。テストKPは合成残高で、交換はプリセットIDだけを受け付けます。日付は日本時間です。残高、冪等応答、監査ログはDOのSQLiteへ保存します。


## 配備と検証の残件

- OAuth のログインは `/seikan-auth`、コールバックは `/seikan-auth/callback`。配備先は `https://keso-seikan-test.tealeaforest.workers.dev` です。プレビューURLは無効です。OAuthリダイレクトURIには `https://keso-seikan-test.tealeaforest.workers.dev/seikan-auth/callback` を登録し、スコープは `identify` を使います。
- テストWorkerの変更は `seikan-assets` にマージします。台を含む資産ブランチはGitHub Pagesの配備元にマージしません。Workerは認可確認後に固定SHAのGitHubファイルを取得します。
- `reserve` は最大100玉を確保し、`fired` を確保枠と残高から同時に相殺します。精算時に未使用枠を解放します。台の発射間隔と早期入賞、リクエストの並行順序は実台と照合が必要です。
- `spin-start` は発行済み保留をFIFOで開始します。最終STの開始時点で後続の保留を固定します。台の演出終了までを境界にする場合は、終了通知が必要です。

## 配備後のOAuth設定

Cloudflareの **Workers & Pages → keso-seikan-test → Settings → Variables and Secrets** で次を設定します。

| 名前 | 型 |
|---|---|
| `SEIKAN_DISCORD_CLIENT_ID` | Text |
| `SEIKAN_DISCORD_CLIENT_SECRET` | Secret |
| `SEIKAN_COOKIE_SECRET` | Secret（32文字以上のランダム値） |

`SEIKAN_PUBLIC_ORIGIN` は Wrangler の設定から配備します。通常の再配備は `--keep-vars` を使います。値はダッシュボードに直接入力してください。設定が揃うまではホール、台、API、ログインを閉じます。
