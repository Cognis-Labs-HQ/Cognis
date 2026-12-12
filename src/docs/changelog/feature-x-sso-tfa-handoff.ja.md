# SSO検証の継続

**機能ブランチ:** feature-x-sso-tfa-handoff

## 発行済みの認証を継続

TFAを使うSSOアカウントは通常のログイン画面に戻り、発行済みのコードを検証します。再試行とキャンセルで中断したログインに対応し、セッションの作成やメールの再送信は行いません。Auth 2.2.26が短期間のHttpOnly継続を提供し、X SSO 1.0.63が明示的なログイン画面の印を利用します。

## 保留中の試行を保護

期限切れ、不可分な検証、キャンセル、置き換え、ログアウトは対応するサーバー所有の試行を無効にします。古いタブは新しい試行を取り消したりCookieを上書きしたりできません。遅れたブラウザー処理は現在のフォームに限定されます。

## モジュールの設定を継続

「アダプターを設定」で管理画面を開いたとき、マーケットプレイスの更新のキャンセルはエラーとして表示されません。会議モジュールは、会議データを削除する前に、アカウントの削除が完了したことを Auth で確認できます。 サイドメニューでは、折り返されたラベルも含め、どの幅でもラベルの行頭がそろいます。

## 共有コンテンツの要件を確認

Share は共有コンテンツを開く前に、提供元が定めた要件を確認します。案内の表示と応答の検証は各提供元が担当します。

## 共有ミーティングを開く

ゲストにはリンクのパスワード入力より先に未完了の要件が表示されます。アクセスが許可されると、認可されたルームのパスワードとチャットの鍵が自動的に読み込まれます。

## 選択したリリースチャネルを更新する

ソースの更新では、選択したリリースチャネルを確認します。未選択の場合はインストール済みのチャネルを確認します。既定以外のチャネルのメタデータは、検出したコミットから取得します。取得に失敗した場合は既存の項目を保持し、警告を表示します。

## ゲストページの処理をセッションの範囲に限定する

アプリ内の移動中に共有の要件を取り消すと、共有ページは要件が未完了の状態に留まります。ゲストセッションではアカウントのスナップショット、プロフィール設定、アカウント用ナビゲーションプラグイン、ブラウザー診断のサーバー送信を行いません。

## ルーム認可を Messages の有効期間に合わせる

Messages が無効な間は外部ルーム認可フローを利用できません。再度有効にすると、提供元が引き続き登録しているフックが復元されます。

## 期限切れ後にログイン操作を復元する

確認の有効期限が切れた場合、［再試行］で認証情報の入力欄と設定済みのシングルサインオンボタンが再表示されます。

## Share フローをゲートウェイの有効期間に合わせる

コンテンツの読み込みフローは Share が管理します。初期化に失敗すると登録を解除し、ゲートウェイを再度有効にすると有効な要件フックとともにフローを復元します。

## ゲストのライブセッション

共有セッションが終了しました。Cognis を引き続き使うには、ログインするかアカウントを作成してください。

## 有効期限切れ後のログイン

認証の有効期限が切れて必須のコード欄が残っている場合も、再試行で通常のログインに戻れます。Auth は無効化されると認証画面の更新機能を取り消します。

## ゲストセッションの終了

共有リンクに要件があると、Share は提供元の一覧を更新します。サーバーが応答を受理すると、次にパスワード入力が必要な場合も、任意の `onSubmitted` コールバックを実行します。別のリンクを開くと新しいゲスト認証を使います。ライブ共有の終了後はログインと登録を案内します。 会議のチャットと通知には生成されたゲスト名が表示されます。

## ゲスト同意の読み込み

ブラウザーの一覧には、ケイパビリティ ID を公開せずにフローフックを登録する有効な独立プロバイダーも含まれます。共有リンクを直接開くとページ認証の結果を引き継ぎ、同意を一度確認してコンテンツをページに渡します。

## 共有リンクの同意確認

Share は未完了の要件を HTTP 202 で返します。同意の確認は共有リンクを開く手順に含まれます。

## キャンセル時にアカウントを復元

画面移動でゲストのキーリングの有効化が中止された場合、Share は中止された処理が認証情報を所有している間に一時キーリングを終了し、元の認証情報を復元します。新しいセッションの認証情報は保持されます。

## ゲストをダッシュボードへ移動

「ダッシュボードに戻る」はダッシュボードページをサーバーに要求し、既存のリダイレクトでゲストにログイン画面を表示します。

## ログインヘルプを見出しの横に移動

ログインページでは、ページシェルと同じ疑問符ボタンからガイドを開きます。

## アカウント作成前に同意内容を確認

「アカウントを作成」を押すと、文書ごとの同意ダイアログが開きます。キャンセルしてもフォームは残り、アカウントは作成されません。

## 同意の前にユーザー名を確認

登録時は、同意ダイアログを開く前にユーザー名を確認し、すでに使用されている場合は別の名前を選ぶよう案内します。 登録ゲートウェイは、段階的な事前確認フローで登録ポリシーとユーザー名の使用可否を確認します。

## ログインガイドを拡充

ログインパネルの右上からヘルプを開けます。利用できる場合は、アカウント登録とシングルサインオンもガイドに表示されます。

## 必要な場合だけエラーページをスクロール

エラー画面の高さは内容に合わせます。長いメッセージはページ全体でスクロールできます。

## 登録時の確認を各ゲートウェイに紐づける

登録ゲートウェイは事前確認フローを管理し、再有効化時に復元します。Auth はユーザー名の確認をバージョン付きの機能として拡張機能に公開します。

## ログインのヘルプを再訪時も利用可能にする

初期化中にログイン画面を離れると、画面のリソースが解放されます。次にログイン画面を開いたときもヘルプを利用できます。

## コミット

- [0e14cb6](https://github.com/Cognis-Labs-HQ/Cognis/commit/0e14cb64c42f3c5ae96710fdd1ae404db6875aed)
- [179b66a](https://github.com/Cognis-Labs-HQ/Cognis/commit/179b66ae334ffbda6a40877b39c5fa08b7005391)
- [6c07f0e](https://github.com/Cognis-Labs-HQ/Cognis/commit/6c07f0e711d0e2123a32602e13e6e4e35b935aa0)
- [ac1b45e](https://github.com/Cognis-Labs-HQ/Cognis/commit/ac1b45e4d85ad423630b2c848ca2788f5c2f40bf)
- [091f65b](https://github.com/Cognis-Labs-HQ/Cognis/commit/091f65b1e729d3fda6f2828fb97beb6b4132b55e)
- [f2bd043](https://github.com/Cognis-Labs-HQ/Cognis/commit/f2bd0437d74923d773d408a4b12e31f7fb180eee)
- [556d53f](https://github.com/Cognis-Labs-HQ/Cognis/commit/556d53fb9bdf0fd1132c0b5b4d8e2261fa32a054)
- [256fb40](https://github.com/Cognis-Labs-HQ/Cognis/commit/256fb409621c15bf1a27603f7ff9aea84f49f442)
- [cdf759a](https://github.com/Cognis-Labs-HQ/Cognis/commit/cdf759a00ac22fc2461e818018a08cd20be855ef)
- [d3c5221](https://github.com/Cognis-Labs-HQ/Cognis/commit/d3c5221109dc4b199ec003562704f237b2101d35)
- [10f3cae](https://github.com/Cognis-Labs-HQ/Cognis/commit/10f3cae0e7f8902bcc7b506089421dd098e86500)
- [2925f78](https://github.com/Cognis-Labs-HQ/Cognis/commit/2925f78f32d23a988fbbd2b529a508026c3e60fc)
- [f96cff5](https://github.com/Cognis-Labs-HQ/Cognis/commit/f96cff5eb73d61462dbccd7efd61edd82de2d9e4)
- [51c0483](https://github.com/Cognis-Labs-HQ/Cognis/commit/51c0483e9b192428b8a8ea45258fb83ecb615278)
- [d9b6df2](https://github.com/Cognis-Labs-HQ/Cognis/commit/d9b6df2ea120e211ee1b298af3b8f1dd0042d4a8)
- [eef8e0a](https://github.com/Cognis-Labs-HQ/Cognis/commit/eef8e0aae227e5054ddf0bef1a231868fe80db4a)
- [d59a914](https://github.com/Cognis-Labs-HQ/Cognis/commit/d59a9148b54f373e1762168b58c6abc532c73e7f)
- [3b3c8b7](https://github.com/Cognis-Labs-HQ/Cognis/commit/3b3c8b7d6004f8d0297896687601a5e4f399ab7b)
- [119d48d](https://github.com/Cognis-Labs-HQ/Cognis/commit/119d48d1b99f1710893cfbb15cf3bc8319cf3d77)
- [401a1a9](https://github.com/Cognis-Labs-HQ/Cognis/commit/401a1a98100a5dbef83d194a836a721cf1fb39ff)
- [8b9ca6e](https://github.com/Cognis-Labs-HQ/Cognis/commit/8b9ca6ee9d4aebf9d75dfd0ff7bcba5131653e96)
- [a749e50](https://github.com/Cognis-Labs-HQ/Cognis/commit/a749e50708d865d7cb88f132235c6987c9320c14)
- [9d565da](https://github.com/Cognis-Labs-HQ/Cognis/commit/9d565da5e2d202e5f004cd403cf0bb875521ccf4)
- [11f3371](https://github.com/Cognis-Labs-HQ/Cognis/commit/11f33718f3fff4e4099d3be7d4b9fc34a98fb9c6)
- [ff23640](https://github.com/Cognis-Labs-HQ/Cognis/commit/ff23640e4d405cd78a5f71e568cb22797817c15b)
- [e0f7f7e](https://github.com/Cognis-Labs-HQ/Cognis/commit/e0f7f7e6a2055e0be1f8fecda3723d5be74e2ed2)
- [902bbd1](https://github.com/Cognis-Labs-HQ/Cognis/commit/902bbd1215e7ffb54dbb6ee6f80ce00d780c1d30)
- [7c0402e](https://github.com/Cognis-Labs-HQ/Cognis/commit/7c0402e1af0f61f11bca93ef57c7657f42510a8c)
- [dcf6c3d](https://github.com/Cognis-Labs-HQ/Cognis/commit/dcf6c3d59378ddadc2a80381aec90351cc06a8a6)
- [2585f95](https://github.com/Cognis-Labs-HQ/Cognis/commit/2585f95175404a374fb8203f23d8e4e321196a40)
- [ebf008b](https://github.com/Cognis-Labs-HQ/Cognis/commit/ebf008b9c75e85cb807aff4be048c4c33f89a9ce)
- [8d03185](https://github.com/Cognis-Labs-HQ/Cognis/commit/8d03185be01b96351ccb6cabc28c7bd292b13d2d)
- [31e142d](https://github.com/Cognis-Labs-HQ/Cognis/commit/31e142da81b443df1e5b8c258eccd9b4956f2ac6)
- [9269fcb](https://github.com/Cognis-Labs-HQ/Cognis/commit/9269fcba3d2750ad939cd7f5274ecafef067f85d)
- [68f6536](https://github.com/Cognis-Labs-HQ/Cognis/commit/68f6536a01136866d44aaa60393f7f9ef809aeac)
- [7c3259f](https://github.com/Cognis-Labs-HQ/Cognis/commit/7c3259f8aa98135529a8a80253c9bf87775205b6)
