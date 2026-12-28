# ランキングの共通化とモジュールの報酬

**機能ブランチ:** engagement-scoped-summaries

## 提供元ごとに順位と報酬を管理

外部モジュールは提供元ごとに機能を利用します。ホストが提供元を指定し、証拠とバッジの ID に接頭辞を付けます。`engagement:recordActivity` は保存済みの記録を返し、`engagement:ledger.summary(participantId)` で自分のモジュールの有効な経験値と実績を確認できます。起動時に登録した定義は削除時に解除され、獲得済みの実績は残ります。

`engagement:leaderboards` は証拠、権限判定、表示名、保存先を指定して独立したランキングを作成します。Study は練習記録とクラスの権限を提供し、過去のシーズンを含む study_leaderboard_state のデータを復元します。

## 獲得バッジの表示とゲストの参加確認

プロフィールと投稿 の実践的な操作手順です。 プロフィール編集で獲得済みのバッジを最大3個選べます。プロフィール全体を閲覧できる人にだけ表示されます。

対話型リソースでは resourceType、resourceId、requiredCapability を指定して `share:liveGuest(request, target)` を呼びます。subject と matches はサーバーで保持し、操作ごとに参加資格を確認します。退席時に検証関数を破棄します。招待を無効にした後も参加者には有効な認証情報が必要です。

## 同時プレイ時のランキング証拠を保護

同時送信でも同じ定義と評価基準で証拠が二重計上されません。無効化の保存に失敗した場合は、再試行が成功するまで確認済みランキングを維持します。

## 短時間の接続切れでライブセッションを保持

登録済みのライブページをセッションを破棄せずに一時停止できます。回復完了までは非表示かつ操作不能にし、オフライン遷移やアクセス制御は変更しません。

## ログイン中の参加者をゲスト扱いせず入室させる

公開ライブリンクでもログイン中の参加者はアカウントを保持します。共有は短時間有効なアカウント単位の参加許可を検証し、匿名の参加者には引き続き限定されたゲスト認証情報を使います。

## アカウント削除時に報酬を消去

アカウント削除が確定するとホストのエンゲージメント記録とメモリ上の報酬を消去します。置き換わったアカウントが削除済みの経験値、実績、ブースターを引き継ぐことはありません。実行中の書き込みが終わった後に、分割データを原子的に削除します。

## コミット

- [a2462d5](https://github.com/Cognis-Labs-HQ/Cognis/commit/a2462d577f5f69abb882b8a91df541d30e67201a)
- [7a4ced5](https://github.com/Cognis-Labs-HQ/Cognis/commit/7a4ced5c800ca16c5ce8c33cfaa17d533a710b08)
- [bb00c46](https://github.com/Cognis-Labs-HQ/Cognis/commit/bb00c468737c86e0d9223f861d35b402329f93a8)
- [17db918](https://github.com/Cognis-Labs-HQ/Cognis/commit/17db91892c2ed5df8c68ecae5d097882f092988c)
- [1dd6a86](https://github.com/Cognis-Labs-HQ/Cognis/commit/1dd6a8676c0c1c9a7223d8670b64546972a28a9f)
- [8cd3790](https://github.com/Cognis-Labs-HQ/Cognis/commit/8cd37907e26f42ff8fa36ed893dfb80d641cff26)
