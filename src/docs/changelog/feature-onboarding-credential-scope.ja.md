# 制限された登録

**機能ブランチ:** feature-onboarding-credential-scope

## 制限されたオンボーディング

登録は通常のセッションではなく、宣言された本人向け操作に有効期限付きAuth権限を使用します。メール確認は新しいアカウントに限定され、通常のログインは引き続きTFAを適用します。

## 明示的な完了処理

完了、キャンセル、通常のログインで権限を失効させます。存続や保存の失敗時は追加アクセスを拒否しますが、完了済みの外部変更を一括で取り消すことはできません。

## 拡張機能の移行

完了処理の拡張機能は宣言された操作を使用します。Terms of Service 1.6.13と公開を調整し、実際の同意と文書バージョン確認を維持してください。

必須の完了処理、宣言、フォーム項目が利用できない場合、登録の送信を拒否します。操作の宣言は拡張機能の呼び出し前に固定され、確認画面を離れるとポップアップを閉じて資格情報を失効させます。

## Auth のステージで登録後処理を実行

Auth 2.2.21 は登録済みのオンボーディング処理を認可と実行の各ステージで処理します。失敗は安定した診断イベント ID で記録します。

## コンポーネントのバージョンを同期

Messages 2.7.60 では、メッセージの閲覧や送信、ルーム鍵の受け取りにログインとルームへの参加が必要です。Call は更新した検証済みバージョン上限を使用します。API Server 0.13.46 にはプロバイダーリクエストの処理変更が含まれます。

## 登録プロバイダーを分離

Auth は一時的な失効エラーの後に未確認アカウントの削除を再試行します。メール操作は Notify の契約を使用します。

## モジュール検証ツールを保持

本番環境ではロックファイルで指定された Prettier パーサーを保持し、インストール済みの旧版モジュールが有効化時の検証を実行できるようにします。

## メール機能を SMTP に移動

SMTP がアドレスストア、確認、ルート、ブラウザーのケイパビリティを ctx に登録します。SMTP がない場合も、Notify の他の通知経路と登録の手動招待は利用できます。必須のメール確認は引き続き必要です。

## コミット

- [2ca3f67](https://github.com/Cognis-Labs-HQ/Cognis/commit/2ca3f67183c56d0f93b9352c81e1ed9c4778b87b)
- [8170ba5](https://github.com/Cognis-Labs-HQ/Cognis/commit/8170ba5bc13dbef690068a13cfacad6522f62721)
- [06ec151](https://github.com/Cognis-Labs-HQ/Cognis/commit/06ec151368b8e0808fdf4ded19c3f1999476a7d7)
- [86f4743](https://github.com/Cognis-Labs-HQ/Cognis/commit/86f47434d355329e4113ef758978fb17d08b96f9)
- [9df735f](https://github.com/Cognis-Labs-HQ/Cognis/commit/9df735f958c290d30158fe5d7f76ca8955dc51e6)
- [612db92](https://github.com/Cognis-Labs-HQ/Cognis/commit/612db9227631428e35f975a3a623420b2a923833)
- [0c62e25](https://github.com/Cognis-Labs-HQ/Cognis/commit/0c62e254bdfdeaacaff401aa6ee316fa7f2f0f25)
- [4aab270](https://github.com/Cognis-Labs-HQ/Cognis/commit/4aab27044e8e7b82b66f26e1cf7b40b5d6605270)
- [716f12d](https://github.com/Cognis-Labs-HQ/Cognis/commit/716f12dff6b5998f12bdd8d41917b45ffadf9fbb)
