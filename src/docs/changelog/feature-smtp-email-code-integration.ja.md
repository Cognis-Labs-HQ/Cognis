# メールコード長の共通設定

**機能ブランチ:** feature-smtp-email-code-integration

## SMTP 確認コード

- SMTP のコード長はメール確認とメールコードによる二要素認証の設定、ログインに適用されます。既定値は 6 桁で、4～10 桁を指定できます。空の数値欄は保存済みの値を維持します。

- メール送信ボタンには残りの待ち時間が表示され、時間が経つと自動的に有効になります。テスト送信先を変更すると、別のアドレスにすぐ送信できます。

- 設定とログインでは送信用途を分けています。再送信が拒否された場合や失敗した場合でも、有効期限内のコードは引き続き使用できます。新しいコードは送信成功後に有効になります。

- SMTP設定の変更は、再送による置き換えを含む、新しく発行するコードに適用されます。保留中の設定・ログイン用コードは、使用・置き換え・有効期限切れまで発行時の長さを保持します。設定とログインの入力は有効なチャレンジの長さのメタデータを使います。必須メール確認では、別の固定入力上限を設けず、保留中のコード全体を受け付けます。

- コードの発行には設定済みで有効な SMTP 送信元が必要です。認証方式を無効にするか TFA ゲートウェイを停止すると未使用のコードは失効します。

## メールのテストと配信

- 「テスト送信先」で Enter キーを押すと、設定を保存せずに現在の入力内容でテストメールを送信できます。入力欄はテストボタンの横の空き幅に合わせて広がります。

- 確認メールの配信が遅れている間は設定画面を開いたままにしてください。配信が完了するとコード入力画面が開きます。アダプターのテスト、デバッグメッセージ、招待メールも再送せずに最初の結果を待ちます。

- 確認とログインには最初の配信結果を使用します。配信待ち時間のうち最大 10 分間はログインの制限時間 5 分に含まれません。有効なログイン画面を再読み込みすると、再送せずに発行時のコード長を復元します。

- 設定ガイドが保存済みの SMTP 認証情報を認識するようになりました。画面を離れるとデバッグ送信と確認メールの配信状況の取得を停止し、遅れて届いた応答による次の画面でのダイアログや通知の表示を防ぎます。アダプターの設定画面を閉じるか管理画面を離れると、テスト送信の結果の照会が停止し、遅れて届いた応答の通知は表示されません。

## 共有リンク

- 共有ダイアログには再試行用に失敗した宛先が残ります。閉じると結果の照会が止まり、送信済みの要求はキューに残ります。配信ログはメールアドレスを記録せずに失敗した宛先の位置を示します。

- 共有メールの送信結果を受け取れなかった場合は、同じダイアログで再試行すると結果を取得できます。期限が切れると宛先一覧は消去されます。再送する前に、リンクを受け取った人を確認してください。

## 送信元の設定と API

- 独立した機能 `notify:emailCodeLength` は削除されます。拡張機能は `notify:emailDeliveryPolicy().codeLength` を参照し、通知ゲートウェイと両メールアダプターを一緒に展開する必要があります。提供元の設定は実行時に適用する前に正規化・保存します。適用に失敗すると提供元を無効化し、以前の保存済み設定を無効状態で復元して管理者による復旧を必要とします。通常のSMTP認証とメール確認への同意は変更しません。

- 設定の保存と更新、有効状態の変更、保存済み設定の再読み込みは、保存失敗時の復元を含めて送信者ごとに順番に実行します。異なる送信者は独立して処理します。設定処理中の登録済み送信者を置き換える操作は明示的に失敗し、処理完了後に置き換え可能になります。設定リスナーはトランザクション解放後に実行するため、後続の更新を待機できます。`notify:onSenderConfigChange` のデータからは、提供元のスキーマで `password` と宣言したフィールドと `getConfiguredSecretFields()` が列挙したフィールドを、新しく送信された値も含めて除外します。公開可能な正規化済みフィールドと有効状態は引き続き含まれますが、リスナーは未加工の認証情報に依存できません。

## 登録と一斉配信

- 所有者は公開登録と各 SSO プロバイダーの登録可否を個別に設定できます。招待画面ではメールとトークンの操作を同じスタイルで表示します。通知の送信に成功すると送信した下書きを消去します。

- 登録方法の有効化と招待権限の設定を説明し、利用できない項目はスキップします。

- 初期状態では「全ユーザー」が選択され、表に選択したロール数が表示されます。

- 一斉通知の一覧は表示幅に合わせて配置を調整します。再生と一時停止で表示を切り替えられます。ごみ箱ボタンでは確認後に通知と応答履歴を完全に削除します。

## コンポーネントと依存関係

- 管理画面で有効または無効にしたアダプター、ゲートウェイ、モジュールの名前が表示されます。時間がかかる場合は処理中の表示が出ます。失敗した場合は対象の名前を通知し、操作欄を更新します。

- インストール時に必須と任意のモジュールを区別します。インストールして続けて有効にする際、同じ依存関係の確認は一度だけです。すべての対象の設定が有効な場合は案内を省略します。リンクから対象のコンポーネントを展開し、該当行へスクロールします。設定がある行には歯車が表示されます。モジュール画面を開き直すと一覧が表示されます。変更を破棄するダイアログではキャンセルを強調します。

- 依存関係の操作はダイアログを開いたままカタログに反映されます。関連モジュールを無効にした際のチュートリアル警告の連続表示を防ぎました。モジュール詳細から別の画面の設定に直接移動できます。

## 学習と辞書

- 学習通知とライブラリのリンクは学習登録に従います。登録を解除した言語のリンクからは言語設定が開きます。最初の言語を有効にすると、すぐに Study ボタンが使えます。コンポーネントやモジュールを有効にすると、そのページで未読のリリースノートを確認できます。

- Explore では、現在の階層でプラスボタンを使える場合にのみカード作成を案内します。アルファベットなどの読み取り専用の階層では、別の階層に移動せず、最後のステップに「完了」が表示されます。

- フラッシュカードのプラスボタンはカレンダーと同じアイコンを使います。ボタンを押すとデッキを作成またはインポートできます。

- 参照欄には、同じ文字が繰り返される場合もカードに現れる順にすべて表示されます。「test」の最初と最後のボタンは、同じ「t」のカードを開きます。

- 辞書の検索結果からカードを作成すると、Explore でそのカードが開きます。閲覧権限のあるユーザーは同じ検索結果から直接カードを開けます。他の語義のカードは引き続き作成できます。

## ログインとキーリング

- タイムアウトの変更でセッションが終了した場合、ログイン画面に理由が表示されます。最新の上限を確認するにはセキュリティ設定を再読み込みします。無期限に固定された選択欄では禁止カーソルが表示されます。

- ユーザーパスワードを使うボタンを左側に移し、標準の配色にしました。設定フォームで Enter キーを押すと、入力したパスワードでキーリングを設定します。チュートリアルのフローティングメニューでは、スキップにキャンセルと同じ配色を使います。

- 「パスワードを変更」の色は中立色のまま、余白と角の丸みをキーリングの他のボタンに合わせました。

## チュートリアル、メッセージ、ドキュメント

- チュートリアル、学習の初期設定、カード作成、モジュール設定では、次に押すボタンがゆっくり光ります。フラッシュカードでは、必要に応じて答えを表示するボタンが光り、次に進めるときは次のカードのボタンが光ります。視差効果を減らす設定では動きません。

- 「送信」の文字は折り返さずに表示されます。スマートフォンでも大きな画面でも、メッセージ入力欄が残りの幅に合わせて伸縮します。

- 選択した表示のボタンがすぐに強調されます。読み込みに時間がかかると共通の読み込みアイコンが表示されます。読み込みに失敗した場合は、画面に残っている文書のボタンが再び選択されます。

## オフラインストレージ

- Cognis は更新時に古いバンドルを削除し、変更のないカタログの再書き込みを省きます。ブラウザーの空き容量がなくなると、不要なモジュールのファイルを削除し、再試行を制限します。設定でオフラインモードを有効にすると、対応するブラウザーに永続ストレージをリクエストします。容量の上限はブラウザーが決定します。

## 学習画面の言語名

学習画面の言語選択と設定では、言語名、ツールチップ、読み上げ用のラベルを表示言語に合わせます。学習対象の言語は変わりません。

## ライブラリへのアクセスとエラーログ

Classes を無効にするとライブラリも無効になります。配信の操作やブラウザーの永続ストレージの要求に失敗した場合や、セッション拒否の応答を読み取れない場合は、エラーログに記録されます。

## コミット

- [569ad97](https://github.com/Cognis-Labs-HQ/Cognis/commit/569ad9700af1f4b55c1aeb77e478e62c9a97c494)
- [a34e813](https://github.com/Cognis-Labs-HQ/Cognis/commit/a34e813acc544eb2ac555a688d044906a1f21bcb)
- [d128463](https://github.com/Cognis-Labs-HQ/Cognis/commit/d1284631bc603dbaf0a194472efa5a0a246e2488)
- [0281a7b](https://github.com/Cognis-Labs-HQ/Cognis/commit/0281a7b53365cc39e73f6c7e0f9a00026b18be33)
- [cbb66f4](https://github.com/Cognis-Labs-HQ/Cognis/commit/cbb66f449abea0a63f723df9feb09fa933f9b448)
- [40c4414](https://github.com/Cognis-Labs-HQ/Cognis/commit/40c44144042d329fcf0e7478b01ea7525e1c8951)
- [9ac203f](https://github.com/Cognis-Labs-HQ/Cognis/commit/9ac203fa16571e86fcb049b148402ee0ba1f9c3d)
- [c064e7a](https://github.com/Cognis-Labs-HQ/Cognis/commit/c064e7ab313e85df07fad21f52d6951a8c27602b)
- [1f88ac1](https://github.com/Cognis-Labs-HQ/Cognis/commit/1f88ac110afd8b920e5c67896199cad714fe59db)
- [5306896](https://github.com/Cognis-Labs-HQ/Cognis/commit/5306896c4fe9c05b7a4af854ca9cce6d2a14c2c6)
- [45661d0](https://github.com/Cognis-Labs-HQ/Cognis/commit/45661d08bc55bd4d24a66aa3ca160cb185013590)
- [2ef5a0b](https://github.com/Cognis-Labs-HQ/Cognis/commit/2ef5a0bd6a9d4a4f3ee9f862e0d5b28de1aa5d51)
- [6923f93](https://github.com/Cognis-Labs-HQ/Cognis/commit/6923f9380b49a7aed139e90c78c1660b73f268b4)
- [b0cddb7](https://github.com/Cognis-Labs-HQ/Cognis/commit/b0cddb76dd8adf27e8373ba786f9abe4db1cc220)
- [f932b5b](https://github.com/Cognis-Labs-HQ/Cognis/commit/f932b5bd7f546dd575e0277aab7ba30906043c29)
- [82753bd](https://github.com/Cognis-Labs-HQ/Cognis/commit/82753bd17d548a1bd5f37c55f3e75d0ca04e0d38)
- [ed24ca5](https://github.com/Cognis-Labs-HQ/Cognis/commit/ed24ca5e7e3cfe7d3e7d8325853efe02d2733d5e)
- [5c0e00e](https://github.com/Cognis-Labs-HQ/Cognis/commit/5c0e00e966031910497237d8b7ce7a78293e0e3e)
- [3cd1e06](https://github.com/Cognis-Labs-HQ/Cognis/commit/3cd1e06aa005f04177c972af93a7821235b7e7f8)
- [a492521](https://github.com/Cognis-Labs-HQ/Cognis/commit/a4925210c0cb8c1de8b4407acfd8a651ddba3f5d)
- [061b6a0](https://github.com/Cognis-Labs-HQ/Cognis/commit/061b6a026e9c19e104282a47a79f7616da3475e6)
- [04a3346](https://github.com/Cognis-Labs-HQ/Cognis/commit/04a33468b5dcf9648bc2b9e9c4d603032d0e4854)
- [c77c105](https://github.com/Cognis-Labs-HQ/Cognis/commit/c77c10599e4f666072787403255702edf17b700b)
- [6478c88](https://github.com/Cognis-Labs-HQ/Cognis/commit/6478c881ac00e189c8c6a31ffeefe1bd4722becc)
- [5fd28d4](https://github.com/Cognis-Labs-HQ/Cognis/commit/5fd28d49ed847e779978eeb25b0eb041d97409ef)
- [cb41c8b](https://github.com/Cognis-Labs-HQ/Cognis/commit/cb41c8b91608b16e6f5a88aa8e2c534e10385697)
- [9575c29](https://github.com/Cognis-Labs-HQ/Cognis/commit/9575c29ec13de355338014bcc0d2a3798912ff5f)
- [86278b5](https://github.com/Cognis-Labs-HQ/Cognis/commit/86278b5fee14b63009fab1bb8e9c7248ce60f336)
- [a191f4d](https://github.com/Cognis-Labs-HQ/Cognis/commit/a191f4d1c0b28e935eaa977e66f482808a13c20c)
- [0bff356](https://github.com/Cognis-Labs-HQ/Cognis/commit/0bff3562c2eb9436f5f23cdc11578e3ba245208a)
- [e875208](https://github.com/Cognis-Labs-HQ/Cognis/commit/e875208a4e89410b821e5ae98975e60f7f864c06)
- [fbdcdee](https://github.com/Cognis-Labs-HQ/Cognis/commit/fbdcdee03f27cd29d230cdccca50e62058dac11f)
- [7f36cc6](https://github.com/Cognis-Labs-HQ/Cognis/commit/7f36cc6e5d98c31046977824e7b97638f20226af)
- [19d6da0](https://github.com/Cognis-Labs-HQ/Cognis/commit/19d6da03b4911c74389cc751088e6b01a7f29dee)
- [e6ed019](https://github.com/Cognis-Labs-HQ/Cognis/commit/e6ed0190149f213dbb0c9b779849ac3610a71ef7)
- [21b2e1f](https://github.com/Cognis-Labs-HQ/Cognis/commit/21b2e1f584db66a2362cfae8160e6801ab655822)
- [75b57ca](https://github.com/Cognis-Labs-HQ/Cognis/commit/75b57ca6ecc08599e6619887d988a0a88cbd462f)
- [83133bb](https://github.com/Cognis-Labs-HQ/Cognis/commit/83133bb1a0944771e701263c2eaaf23fc98d55cd)
- [0cbb0ed](https://github.com/Cognis-Labs-HQ/Cognis/commit/0cbb0edaf40a150b31ce36f6569a63585bccc1e1)
