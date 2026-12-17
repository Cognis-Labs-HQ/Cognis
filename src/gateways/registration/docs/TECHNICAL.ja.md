# 技術リファレンス

登録 の公開インターフェースと運用規則を説明します。

## インターフェース

ゲートウェイが登録管理画面を提供します。`GET /api/v1/registration/policy` は有効な公開登録アダプターのラベルと `auth:listRegistrationProviders` の SSO 選択肢を返します。初期値が空の `activeSsoProviders` を PUT で変更できるのは所有者だけです。`gateAccountCreation` は新規ユーザーのプロバイダーを確認し、招待による登録も受け付けます。

招待フォームはメール送信時に `Prefer: respond-async` を使用します。HTTP 202 の後、返された `operationId` を同じエンドポイントに POST します。結果を取得できるのは元の招待者だけです。問い合わせによって新しいトークンが発行されることはありません。

`POST /api/v1/registration/check`

登録時は、同意ダイアログを開く前にユーザー名を確認し、すでに使用されている場合は別の名前を選ぶよう案内します。 登録を続ける前に、ゲートウェイは `registration:checkAccount` フローを実行します。拡張機能は `authorizeRegistration` または `validateUsername` から拒否コードを返せます。ポリシーにより拒否された場合は Auth のユーザー名照会を省略し、招待は未使用のままです。 事前確認フローは登録ゲートウェイが有効な間に利用できます。

`GET /api/v1/registration/state`

`GET /api/v1/registration/policy`

`PUT /api/v1/registration/policy`

`POST /api/v1/registration/invite`

`POST /api/v1/registration/redeem`

`GET /api/v1/registration/tokens`

`POST /api/v1/registration/tokens`

`POST /api/v1/registration/redeem` は `token`、`username`、`password`、任意の `email` と `displayName` を受け取ります。成功時の応答には `createdAccountId`、`inviterAccountId`、オンボーディング資格情報の `verifyToken`、Auth の操作 ID を格納する `onboardingOperations` が含まれます。

公開登録は `registration:public:isEnabled` で利用可否を確認し、`registration:public:register` でアカウントを作成します。実行時にゲートウェイとプロバイダーの状態を確認し、利用できない場合はそれぞれ `gateway_disabled` または `public_disabled` を返します。

登録はアカウント作成の認可に `gateAccountCreation` を、フォームの構成に `constructRegistrationUi` を拡張します。完了処理プロバイダーは `onboardingOperations` を含む記述子を提供し、`completeRegistration({ values, invite, signal, i18n, descriptor, executeOnboarding })` を公開します。`executeOnboarding(operation, input)` は操作の結果を返します。Auth は ctx 経由でブラウザークライアントを提供します。 プロバイダーは `prepareRegistration({ values, invite, signal, i18n, descriptor })` を公開して、アカウント作成前に利用者の判断を求められます。`false` を返すと作成を中止します。結果はそのプロバイダーの完了ハンドラーだけに `prepared` として渡します。

## 設定

招待のポリシーと有効な登録プロバイダーにより、アカウントと招待を作成できる人を決定します。トークンと登録状態はデータベースのゲートウェイを通じて保存します。

## 動作

招待プロバイダーはトークンを検証し、アカウントを作成して招待の利用を記録します。CLI の `invite:create`、`invite:list`、`invite:state` はゲートウェイの HTTP 操作を呼び出します。

### 登録の完了

登録画面はアカウントの作成前に完了処理の記述子とハンドラーを検証し、連携機能を読み込む前に操作の宣言を固定します。必須ハンドラーが見つからない場合や、完了処理に操作の宣言がない場合は登録を停止します。任意の入力項目だけを提供する連携機能は個別に読み込まれます。Auth が登録設定を構成できない場合、`GET /api/v1/auth/registration-config` は HTTP 503 と `registration_configuration_unavailable` を返します。

画面は一度に一件の送信を処理し、フォームの構成順にコールバックを実行します。`false` が返ると完了処理を取り消します。完了、取り消し、画面からの離脱時には資格情報の失効処理を行います。画面を離れた後に応答が届いた場合は、コールバックや画面遷移を実行せずに後処理を行います。アカウントの作成後に資格情報の発行が失敗した場合、エラー応答には `data.accountCreated: true` が含まれます。アカウントの作成と資格情報の発行は別々の操作です。

### パスワードフォームの文言

Registration 1.2.9 はホスト所有の `ui.reuse.password_requirements` と `ui.reuse.passwords_match` をセキュリティと共有します。対応するホスト UI カタログを配置し、これらの文言を使う連携も共有キーへ更新してください。優先言語の値がない場合は同じ英語 XML キーを参照し、英語の値も欠落または空なら明示的に失敗します。公開登録ページはログイン後のチュートリアル対象外のままで、招待とポリシーのガイド操作は変更しません。

## セキュリティ

状態の参照にはログインが必要です。ポリシーの管理には管理者の権限が必要で、招待の作成と一覧は現在のポリシーに従います。保留中の外部認証情報はサーバーで管理します。

Auth が発行する資格情報は、作成したアカウントに対する宣言済みのオンボーディング操作だけを許可します。操作はプロバイダーの宣言と Auth の操作一覧の両方に含まれ、`auth:onboarding` で登録した有効なサーバーハンドラーが必要です。ブラウザーは資格情報を登録処理内で保持します。同意を扱うプロバイダーは利用者の明示的な選択を取得し、文書のバージョンを検証します。通常のログインには固有の TFA 要件が適用されます。

## リファレンス

### 技術仕様

登録方針のガイドでは、利用できる方法がある場合に限り、所有者にプロバイダーの表を表示します。所有者は招待権限も確認できます。他の管理者には最初に招待リンクを表示します。

| ページ・画面                        | ガイド       | アクセス           |
| ----------------------------------- | ------------ | ------------------ |
| `/invite`                           | 招待の使い方 | ログイン済み利用者 |
| `/administration` · `#registration` | 登録の方針   | 管理者             |

公開機能 `ui:tutorials` を通じて、コンポーネント所有の定義、カタログ、対象、ライフサイクルのシグナルを登録します。ページ、表示中の領域、アクセス権により利用可否が決まります。コンポーネントを解除するとガイドも解除します。共通の表示と完了動作は[ホストのチュートリアル契約](/docs/tutorials)を参照してください。
