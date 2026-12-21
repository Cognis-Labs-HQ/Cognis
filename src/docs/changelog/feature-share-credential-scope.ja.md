# 共有アクセスの範囲

**機能ブランチ:** feature-share-credential-scope

## アカウントとゲストの境界

通常のアカウント認証では、検証済みのセッション用認証情報のみを受け入れます。ゲスト対応リソースは現在の Share 許可を明示的に検証し、リソースと操作の権限を適用します。共有カレンダーの予定、委任されたチャット、ゲストの Keyring、読み取り専用 Flashcards は制限付きアクセスを維持します。

## 検証済みセッション識別

ブラウザーの Auth と Share は、アカウント名の接頭辞や保存マーカーではなく検証済み認証情報を判別します。個人の学習活動、プロフィールの在席状態、オフライン配信では、接頭辞付きの正規アカウントを維持し、既存のゲスト制限を保ちます。遅れて完了した認証処理が新しいセッションを置き換えることはありません。

Auth は本人確認サービスの障害時にも検証済みのオフラインセッションを維持します。Share は拒否されたゲスト認証情報を Auth が処理する前に保存済みアカウントを復元し、Messages はルームの読み取りを認可した後に保存済み送信者のゲスト表示情報を取得します。

## Share のエラーイベント ID を安定化

Share は本人確認の失敗を安定した診断イベント ID で記録し、既存のエラーメタデータを保持します。

## モジュール依存関係のアイコンを見やすく表示

インストールと有効化のアイコンは、保存済みのテーマが適用される前も、各テーマのボタン色を使用します。モジュール依存関係ダイアログと Flashcards のエクスポートで同じダウンロードアイコンを使用します。

## Share テーブルの操作アイコンを整列

Share テーブルの操作アイコンを中央に配置し、ダークテーマでは白、ライトテーマではテーマの文字色を使用します。

## コミット

- [d4ce81f](https://github.com/Cognis-Labs-HQ/Cognis/commit/d4ce81f358beccf5b559295be48b4f0ee0cc2408)
- [1a2d25e](https://github.com/Cognis-Labs-HQ/Cognis/commit/1a2d25e7dc0ef6f19225f5e6cd5ccc65fcb74897)
- [0deea17](https://github.com/Cognis-Labs-HQ/Cognis/commit/0deea1701af7b4b1ca9da660a6ab299200125d0c)
- [5b5406b](https://github.com/Cognis-Labs-HQ/Cognis/commit/5b5406b24da755fa937a949fc918057376d2fa9f)
- [89ab6bb](https://github.com/Cognis-Labs-HQ/Cognis/commit/89ab6bb215b66c5ad16028e646d395d9b8b4a5ca)
- [71e116f](https://github.com/Cognis-Labs-HQ/Cognis/commit/71e116f479df0be455711ad9a75d1a7183bd94ba)
- [048f135](https://github.com/Cognis-Labs-HQ/Cognis/commit/048f135da5a66c05e95c1bab35debcdc4f76ddc0)
- [e08db0b](https://github.com/Cognis-Labs-HQ/Cognis/commit/e08db0b00a11ed25c1917b08257a2fa5c3e87542)
