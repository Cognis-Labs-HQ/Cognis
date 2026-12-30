# 技術リファレンス

HTTP ホストは登録ルートに要求を振り分け、コンポーネント検出とバージョン付き文書を配信します。

## インターフェース

`GET /api/v1/system/healthcheck` は軽量な生存確認です。`GET /api/v1/system/health` はコンポーネントの状態を含みます。`GET /api/v1/ui/capability-providers` はセッションとアクセス規則で提供者を絞り、匿名呼び出しには明示的に公開されたロール制限のない提供者だけを返します。

文書のメソッド、応答項目、言語選択は[サーバーのリファレンス](/docs/components/api/technical)を参照してください。ドメインのエンドポイントは [Auth](/docs/gateways/auth/technical)、[Calendar](/docs/gateways/calendar/technical)、[Share](/docs/gateways/share/technical)などが所有します。

## 設定

ソース実行時は `PORT`（既定 `3000`）と `LISTEN_HOST`（既定 `0.0.0.0`）を読みます。`COGNIS_GATEWAYS_ROOT` と `COGNIS_ADAPTERS_ROOT` は検出先を変更します。コンテナーと接続の設定は [DevOps](/docs/devops/technical)、ドライバーの設定は [DB](/docs/gateways/db/technical)が説明します。

## 動作

起動処理はゲートウェイのルートと UI 情報を読み込みます。ホストは HTTP 要求を振り分け、各ドメインが検証、永続化、認可を処理します。ブラウザーでの検出はセッションに従い、識別情報の変更で再取得します。公開の生存確認は遅い任意コンポーネントの診断を実行しません。

コンポーネントが宣言し、読み取りキャッシュで処理されるセッション GET 応答には、通信による読み取りを開始した呼び出しだけに `x-cognis-read-source: live`、すでに進行中の読み取りに合流した呼び出しに `shared`、保存済みデータやコンポーネントによる復元結果に `cached` が含まれます。共有された応答は新たな読み取り時点を意味しません。後の呼び出しが別の通信を開始した場合、ペイロードが同一でも `live` になります。この値は完了時の接続状態ではなく、実際に返される結果の取得元を示します。既存の応答ステータス、ヘッダー、投影後のペイロードは変更しません。キャッシュの利用側は任意の第 5 引数 `read(key, load, canCache, refresh, onSource)` で呼び出しごとの取得元を受け取れます。成功時にコールバックへ `live`、`shared`、`cached` のいずれかを渡し、通常の読み取りの戻り値は従来どおりです。バックグラウンドの再検証が完了しても、先にキャッシュから返した結果の取得元は変わりません。古いスナップショットや明示的に置き換えられたスナップショットは、進行中の読み取りに合流した呼び出しへ返す場合も `cached` のままです。スナップショットのメタデータにも既存のキャッシュ上限、アカウント・セッションの無効化、所有者の終了時の解放が適用されます。

未宣言のリクエスト、ゲストの認証情報、明示的な Authorization ヘッダー、`bufferOffline: false` による読み取りでは、元の Response を変更せずに返します。ステータスが 0 のエラー応答や不透明な Response も、追加の取得元表示なしでそのまま返します。管理対象の HTTP エラーを共有する各呼び出しは、独立して読める本文ストリームを受け取ります。これらの値はクライアント側の読み取り結果を示し、サーバーのリビジョンや認可の判断ではありません。既存の所有者およびアクセスの確認は引き続き適用されます。

## セキュリティ

保護された処理の前にセッションまたは Bearer のクレームとルート規則を確認します。ロールはリソースの検証を代替しません。認証情報、私的データ、認可判断を公開文書や診断 URL に含めてはいけません。

## リファレンス

- [src/api/main.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/main.ts)
- [src/api/server.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/server.ts)
- [src/api/reuse/route-registry.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/reuse/route-registry.ts)
- [src/api/routes/docs/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/routes/docs/index.ts)
