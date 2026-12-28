# モジュールの定期更新

**機能ブランチ:** fix-module-action-state

## 更新の確認と適用を個別に設定

管理者は確認と自動更新を個別に設定できます。除外したモジュールも手動で更新できます。 マーケットプレイスのツアーで両方のスケジュールと除外方法を説明します。操作時刻には個人の時刻設定が反映され、エラー時には再試行の手順が選択した言語で表示されます。

## モジュールの操作状況を確認

カードに状態と更新の方向を表示し、長いラベルは折り返します。すべての管理者が待機中と実行中の操作や最近の結果を確認できます。必須の依存関係でつながるモジュールの操作は順番に実行されます。無関係なモジュールは並行して処理できます。定期更新でモジュールが無効になると、開いているモジュールページでナビゲーションが更新され、対象モジュールの操作項目がブラウザーから消えます。モジュールのルートを更新している間も、モジュールページを再読み込みして操作の進捗を確認できます。最近の操作には手動・自動のカタログ更新が含まれ、1 ページに 10 件ずつ表示されます。カテゴリーでモジュールを絞り込み、6 行目以降はカタログ内をスクロールできます。絞り込み後も、カードとボタンの幅はモジュールが一列を埋めるときと同じです。マーケットプレイスでは各モジュールが提供するカテゴリーを使用します。作成者は一般的なカテゴリーを最大 2 つ指定できます。

アンインストールの待機中にモジュールが再び有効になると、コンテンツを削除する前に処理が停止します。モジュールを無効にしてから再試行してください。 ホワイトボードの更新中もナビゲーションに会議が表示されます。

モジュールの詳細から戻っても、リリースチャンネルの変更中はインジケーターが回転し、ラベルはカード内で折り返されます。

## オフラインストレージの制限

Cognis は任意の公開ファイルの保存量を制限し、オフライン用の権限情報を保存する領域を確保します。ブラウザーの空き容量がなくなってもオンラインページを利用できます。更新時にコピー用の空き容量が不足しても、利用が許可されたモジュールのファイルはオフラインで使用できます。

## 管理ログのページ移動

管理ログと最近の操作でキーリングのログと同じページ操作を使用できます。待機中と実行中の操作も完了・失敗した操作と同じ一覧に表示されます。モジュールの操作の開始日時と状態を別々の列に表示します。キーリングのキーとログも同じ表の形式で表示され、ページを個別に切り替えられます。新しいログが届いてもページ移動ボタンのフォーカスを維持します。最初と最後のページでは使用できる方向のボタンに移動します。キーやログのページをキーボードで切り替えても、フォーカスは操作中の表のページ移動ボタンに残ります。モジュールの操作状況が変わっても、キーボードで最近の操作のページを引き続き切り替えられます。

## すべての検索結果と履歴を表示

件数を明示的に指定しない限り、検索、ログ、通知、モジュールの履歴に一致するすべての結果が含まれます。ページサイズは一度に表示する件数を決めます。

## ログ履歴

使用中のファイルのログが 1 ページに 10 件ずつ表示されます。日付を選ぶと該当する保存済みのアーカイブも表示されます。 ログがある日のみ選択できます。1 日または期間の開始日と終了日を選びます。既定は Info です。デバッグログを表示するには「すべて」を選びます。 ログアーカイブの索引の作成または削除に失敗した場合、警告には設定済みのコンソール形式と、コンソールおよびファイルそれぞれの出力レベルが適用されます。現在のログは引き続き閲覧できます。

## ストレージと登録

クォータ — 全体または名前空間ごとにサイズと単位を選んで保存します。 ネイティブ登録または登録済みの SSO プロバイダーを有効な一覧に移動して保存します。SSO にはログイン用プロバイダーの有効化も必要です。 「登録方法」でネイティブ登録を有効にすると、「招待できるグループ」を編集できます。創設ユーザーや管理者をドラッグまたは Enter キーやスペースキーで一覧間で移動します。

## プロフィールのイニシャル

ヘッダー、参加者一覧、プロフィールプレビューでイニシャルと色を統一しました。確認済みのゲストはコミュニティに公開されたイニシャルを表示できます。閲覧できない場合は疑問符が表示されます。

## 管理とアカウントメニュー

カレンダーを開いてログの日付を選択し、更新を押します。カレンダーは開くまで閉じたままです。 アカウントメニューのイニシャルを中央に表示し、表示名の読み込み後に更新します。

## コミット

- [6b1d64b](https://github.com/Cognis-Labs-HQ/Cognis/commit/6b1d64b244036bef7187fdce311e009f993ad55f)
- [015287e](https://github.com/Cognis-Labs-HQ/Cognis/commit/015287ecd09ca013799f9356a13bc3670fb39dbb)
- [f1558a7](https://github.com/Cognis-Labs-HQ/Cognis/commit/f1558a74771a5a5e7b3cd50b3678cc89179ba378)
- [cd29510](https://github.com/Cognis-Labs-HQ/Cognis/commit/cd29510512450c7bbce99184137af4b8ba2a66de)
- [dd16a5b](https://github.com/Cognis-Labs-HQ/Cognis/commit/dd16a5b6420ff1272cd21decb4e520510def143e)
- [b9a590f](https://github.com/Cognis-Labs-HQ/Cognis/commit/b9a590ff739ed60e0f666b77af62c8673ff18ecf)
- [6b41a32](https://github.com/Cognis-Labs-HQ/Cognis/commit/6b41a3257a3cf6885e8bd3380f5365c32dc04f08)
- [73e9886](https://github.com/Cognis-Labs-HQ/Cognis/commit/73e98867128d3886b519c5a70b436a374f73a027)
- [0f246c0](https://github.com/Cognis-Labs-HQ/Cognis/commit/0f246c0d6030a6d32f6cfe024f16720a7510b134)
- [a826641](https://github.com/Cognis-Labs-HQ/Cognis/commit/a826641c9e9e069af0147db1bae935a73a3068f6)
- [3ad4441](https://github.com/Cognis-Labs-HQ/Cognis/commit/3ad44412ea36d7e0ad6cc6ec8ca8ab208b65ddbd)
- [c831624](https://github.com/Cognis-Labs-HQ/Cognis/commit/c8316241c06dea2482fdf47df815b75a1a0aa8a7)
- [1c4b697](https://github.com/Cognis-Labs-HQ/Cognis/commit/1c4b697b46e78a06503d058f26cb8c3d82a49064)
- [1f66750](https://github.com/Cognis-Labs-HQ/Cognis/commit/1f66750f5b55b4f42e68b140f4f7de787e888cc4)
- [0bb99eb](https://github.com/Cognis-Labs-HQ/Cognis/commit/0bb99ebaf5d4489d71b4d60c377d70681f2e21c1)
- [5fd7d06](https://github.com/Cognis-Labs-HQ/Cognis/commit/5fd7d0680a10ae8a99434fe5b29a525516fbaeee)
- [841d514](https://github.com/Cognis-Labs-HQ/Cognis/commit/841d51496d08a487e8e51deaa0ec4d40d9fc8ba1)
- [5b93525](https://github.com/Cognis-Labs-HQ/Cognis/commit/5b935259c166be6c37e79f88794fd1a22609e6ad)
- [58f8ef2](https://github.com/Cognis-Labs-HQ/Cognis/commit/58f8ef2368ed7e55e5eea38499aeed2d6f83ac4a)
- [770d54c](https://github.com/Cognis-Labs-HQ/Cognis/commit/770d54caa3fd2064d4c629ecda3cee4e9d86f365)
- [c719812](https://github.com/Cognis-Labs-HQ/Cognis/commit/c7198126f5981580a2b75728a65cdf34aee73f27)
- [05081f0](https://github.com/Cognis-Labs-HQ/Cognis/commit/05081f0ab3e984ac1e775285a25d9e67b629bdd1)
- [ed4726d](https://github.com/Cognis-Labs-HQ/Cognis/commit/ed4726dfffbcf46093dea3c070f63ec2e1be725f)
- [2064f79](https://github.com/Cognis-Labs-HQ/Cognis/commit/2064f79d8820e3e1b3f6e616b2e5b286ee056b6f)
- [b9b293d](https://github.com/Cognis-Labs-HQ/Cognis/commit/b9b293d6b043fd7502f3551cfa62931cb679ef32)
- [f9b41f9](https://github.com/Cognis-Labs-HQ/Cognis/commit/f9b41f9d37cee1de50c9b9918a10543fe83bfca1)
- [07cf7d6](https://github.com/Cognis-Labs-HQ/Cognis/commit/07cf7d632d71770fa965a0d817fd77878a2bd236)
- [8f66e99](https://github.com/Cognis-Labs-HQ/Cognis/commit/8f66e990461dcd95e5f860568028223039fc16a1)
