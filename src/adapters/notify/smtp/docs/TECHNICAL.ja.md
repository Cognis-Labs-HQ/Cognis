# 技術リファレンス

メール配信 の公開インターフェースと運用規則を説明します。

## インターフェース

メールアドレスの追加、確認コードの再送、アダプターのテストで `Prefer: respond-async` を利用できます。配信に 10 秒以上かかると HTTP 202 と `data.operationId` が返ります。同じアカウントで同じエンドポイントに `operationId` だけを POST してください。最終応答には元の結果、該当する場合は監視トークン、待機時間のヘッダーが含まれます。60 秒間問い合わせがなければ処理の参照は失効します。完了したキュー項目は本文、添付ファイル、設定を解放します。

### SMTP契約の所有者

SMTPは自身のブートストラップでメール用途、配送、ポリシー、テンプレートファクトリーの契約を宣言します。実行時定義は `contracts/declarations.ts`、任意の公開アクション型は `contracts/action-delivery.ts` に置きます。通知ゲートウェイはこれらの提供元APIを宣言せず、汎用の送信者と配送結果の型を保持します。他のアダプターもCoreにファイルを追加せず、同じホスト登録機構を使えます。

## 設定

`COGNIS_SMTP_HOST`、`COGNIS_SMTP_PORT`（587）、`COGNIS_SMTP_FROM`、必要に応じて `COGNIS_SMTP_USER`/`COGNIS_SMTP_PASS`、`COGNIS_SMTP_SECURE`（`none`、`starttls`、`tls`）を設定します。送信者名、EHLO ホスト、証明書・認証方針、コード長は既存のアダプター設定を使います。テストメールは上書き設定をキューに保持できます。

**コード長**はメール確認、メールコードによる二要素認証の設定とログインに使う桁数です。SMTP は 4～10 の整数（既定値は 6）を保存し、範囲外の値には最も近い上限または下限を適用します。

## 動作

SMTP通知アダプターは登録済みのメールアクションを配信し、メール確認とメールコードTFAで共有するコード長のポリシーを管理します。

設定画面とユーザー管理画面では、画面を閉じるかメールプロバイダーを解除すると確認メールの配信状況の取得を停止します。アダプターの設定画面を閉じるか管理画面を離れると、テスト送信の結果の照会が停止し、遅れて届いた応答の通知は表示されません。サーバーがすでに受け付けたメールの送信は取り消されません。

### メール用途の登録

SMTPがアクションの登録、メッセージの生成、キューを管理します。`notify:registerEmailPurpose`にはローカル識別子と、変数からメッセージを生成するアクション関数を渡します。ゲートウェイ、アダプター、外部モジュールは、それぞれのブートストラップ中にのみ登録でき、識別子には所有者が含まれます。Auth、Registration、TFA、Shareが各メッセージの内容を所有し、SMTPにアプリ固有の用途一覧はありません。

```js
const registerPurpose = ctx.getCapability("notify:registerEmailPurpose");
const purpose = await registerPurpose("digest", (variables) => ({
    subject: variables.subject,
    body: variables.body,
}));
const sendEmail = ctx.getCapability("notify:sendEmail");
await sendEmail({ purpose, recipientEmail, variables });
```

### ブートストラップとチャネル

`notify:sendEmail`には、登録済みの用途と変数を渡します。`templateId`は使用しません。用途が未指定または未登録の場合は拒否し、非同期アクションはキュー投入前に再確認します。ブートストラップの完了、失敗、タイムアウト後は登録できません。ゲートウェイの完了フックは、プロバイダーの起動後に同じ所有者の権限で実行します。

通知カテゴリには既存の`notify:registerCategory`を使用します。SMTPは登録時にキューを作成し、登録先に結び付いた配送関数をゲートウェイへ返します。ゲートウェイは送信方式に依存しません。送信時に用途を作成または推測することはなく、SMTPへの直接送信には登録済みの用途を明示する必要があります。

ゲートウェイの無効化やモジュールの解除時は、その所有者のアクションと保留中の配送を破棄します。再有効化時には新しいキューを復元し、中止したメールを再送しません。共有カテゴリは、他の登録済み所有者が有効な間は維持します。SMTP送信アダプターの無効化でもセッションを閉じて保留中の配送を中止し、再有効化では存在する登録だけを復元します。

各キューは稼働中、配信結果をメモリに保持します。`notify:sendEmail` の戻り値はキューへの登録と配信完了を区別します。独立したキューは並行して動作し、待機時間はキュー内の正規化した宛先ごとに適用されます。

用途ごとに最大4件を並行して送信します。通常のメールは宛先ごとに順番を維持します。`notify:sendEmail` に `interactive: true` を指定すると、SMTP 送信の完了を待ち、重複したリクエストをキューに追加する前に拒否します。異なる共有リンクなどの独立したリソースは、固定の `cooldownScope` で区別します。15秒の待ち時間は送信成功時に始まり、失敗時にはすぐに送信枠を解放します。画面では成功時の `RateLimit-Reset` と HTTP 429 の `Retry-After` を秒単位で読み取ります。送信中の場合は1秒後に再試行できます。

ゲートウェイは `testSender(senderId, recipient, config)` から送信元の `test(recipient, config)` を呼び出します。初期化、チャネル、ライフサイクルのフックは任意です。

### 確認コードのポリシー

SMTPは公開契約 `notify:emailDeliveryPolicy` バージョン1を通じて、現在の値と `minimumIntervalMs` を提供します。利用側は新しいコードを発行するたびにこのポリシーを読み取ります。保存した変更は、再送時の置き換えコードを含む、その後に発行するコードに適用されます。発行済みのコードは、使用・置き換え・有効期限切れまで元の長さを保持し、設定変更で解釈が変わることはありません。

拡張機能は `notify:emailDeliveryPolicy().codeLength` から長さを取得します。利用側とポリシー提供元が同じ契約を使うよう、通知ゲートウェイとSMTP・メールコードTFAアダプターは一緒に展開してください。

SMTPポリシーの提供元が存在しない場合、無効な場合、または未設定の場合、メール確認とメールコードTFAの新規コード発行は明示的に失敗します。利用側が独自の既定コード長で代用することはありません。

### ファクトリーと受信者のテーマ

`notify:emailTemplates` は `blocks`、`compose`、`registerFactory`、`bindFactory`、`listFactories`、`render` を提供します。標準ファクトリーは `standard`、`code`、`action`、`digest` です。モジュールはブートストラップ中に `id`、`labelKey`、`stringsBaseUrl`、型付き `options`、`render(message, { theme, variables, options })` 関数を持つ独自ファクトリーを登録できます。返されたIDには所有者が含まれます。用途登録の第3引数に `{ factory, options }` を渡します。オプションは必須値、既定値、選択肢を指定でき、不明または不正な値はキュー作成前に拒否します。段落、見出し、コード、リスト、表、区切り、HTTP(S)アクションリンクを組み立てられます。テキストをエスケープし、テンプレート置換は1回だけ行います。HTMLとプレーンテキストの内容は共通です。ブランド、ロゴ、プレビュー、フッターを設定できます。テーマは受信アカウントの `ui-preferences.mode` を使い、不明な受信者や設定がない場合はライトモードにします。呼び出し側のテーマ指定で上書きできません。無効化やブートストラップ失敗でファクトリーを削除し、失効した所有者の処理中の結果も拒否します。

```js
export async function registerReport(ctx, heading) {
    const templates = ctx
        .getCapability("system:contracts")
        .resolve("notify:emailTemplates", 1);
    const factory = await templates.registerFactory({
        id: "report",
        labelKey: "module.example.report",
        stringsBaseUrl: "/static/modules/example/languages",
        options: {
            heading: {
                type: "string",
                labelKey: "module.example.heading",
                required: true,
            },
        },
        render(message, { options }) {
            return templates.compose(message, {
                blocks: [
                    templates.blocks.heading(options.heading),
                    templates.blocks.paragraph(message.body),
                ],
            });
        },
    });
    const purpose = await ctx.getCapability("notify:registerEmailPurpose")(
        "report",
        (variables) => ({ subject: variables.subject, body: variables.body }),
        { factory, options: { heading } },
    );
    return purpose;
}
```

#### 読みやすいメール本文

生成したブロックを段落で囲まず、ブロックコンテナーに配置します。段落、コード、リスト項目、表のセルにテーマの文字色を明示します。ダークモードのフッターとライトモードのリンクにも十分なコントラストを確保します。

#### 共有とテストの信頼性

SMTP 設定テストは、通常の配信を有効にせず、送信機能が無効でも実行できます。テストにはブートストラップで登録した専用診断キューと段階的なフローを使用し、ゲートウェイの無効化時にキューを停止します。空のパスワード上書きは、非表示の保存済みパスワードを維持します。診断ログには安全な通信エラーコードとプロトコル応答コードを記録し、認証情報やサーバー応答文は含めません。

#### レビューとライフサイクルの強化

SMTP 接続の確立と TLS ネゴシエーションには、それぞれ 30 秒の期限を設けます。停止した接続は破棄し、診断要求が待機し続けることを防ぎます。直接 TLS と STARTTLS は、設定されたホスト名を TLS の識別と DNS 名の SNI に使用します。IP アドレスは SNI 名として送信しません。

#### 型付き配信契約

SMTPキューの項目は配信と再試行を通じて必須の件名を保持します。TLS接続オプションは直接TLSとSTARTTLSの中止シグナルを受け取ります。証明書ポリシー、タイムアウト処理、接続の後始末は変更しません。

### 有効期限付きチャレンジ配送

`notify:deliverEmail` バージョン1は登録済み用途、宛先、変数に加え、必須の `signal: AbortSignal` と絶対ミリ秒時刻 `expiresAt` を受け取ります。既存の validate/render/enqueue フローと用途別キューを再利用します。受付時に `{ receipt, completion }` を返し、`completion` は最終的な `sent` または `failed` の結果を返します。待機中、制限中、送信処理中は配送完了を意味しません。中止、期限切れ、用途の破棄でキューと通信を中止し、遅い成功結果が失敗を上書きすることはありません。通常の `notify:sendEmail` の遅延配送は変更しません。既定のグレイリスト再試行は5分待機を2回ですが、所有者の期限が先ならそこで停止します。宛先SMTPサーバーが受領済みのメールは取り消せません。 キューは送信直前と成功を記録する直前に絶対期限を確認します。期限切れタイマーの処理が遅れても、期限以降に完了した送信は失敗として記録し、待機時間を開始しません。

### メールアドレスと確認

SMTP は `user_emails` スキーマとアドレスの照会を所有します。起動時に `notify:getPrimaryEmail`、`notify:getAccountIdByEmail`、`notify:isEmailRegistered`、`notify:hasVerifiedEmail`、`notify:upsertVerifiedPrimaryEmail`、`notify:provisionUserEmails` を ctx に登録します。アカウントのアドレスは SMTP 送信時に解決され、既存のアドレスは同じテーブルに保持されます。

SMTP は `/api/v1/notify` のアドレス管理と確認、公開ページ `/verify-email`、ブラウザープロバイダー `notify:emailClient` を提供します。認証済みのステータス応答には配信の可否のみが含まれます。SMTP が未設定の場合は、保存済みのアドレスを参照できますが、メールは送信できません。

Auth には `email` 検証モードと、範囲を限定した `notify:smtp:email:add` と `notify:smtp:email:verify` が登録されます。アダプターは `constructRegistrationUi` に連携を追加します。コードとリンクはアカウントとアドレスに紐付き、それぞれの有効期限を持ちます。SMTP がない場合、必須のメール確認は利用不可となり、任意のメール操作は表示されません。他の通知経路と手動招待は引き続き利用できます。

失敗した配送結果の `transportFailure: true` は、実行中の送信操作自体が期限前に失敗した場合のみ付きます。キューの中止、期限切れ、破棄には付きません。利用側は実際の通信障害と待機・未確定の状態を区別します。

## セキュリティ

SMTP の秘密情報は管理者が管理します。TLS と証明書検証で通信を保護し、確認メールには有効期間内の登録目的と検証済みの宛先を使います。

## リファレンス

- [src/adapters/notify/smtp/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/manifest.json)
- [src/adapters/notify/smtp/package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/package.json)
- [src/adapters/notify/smtp/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/index.ts)
- [src/adapters/notify/smtp/bootstrap.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/notify/smtp/bootstrap.ts)
