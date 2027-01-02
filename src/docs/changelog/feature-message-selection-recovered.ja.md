# メッセージ本文の選択を維持

**機能ブランチ:** feature-message-selection-recovered

## 会話が更新されてもテキストの選択を維持

新しいメッセージが届いたり、リアクションやプロフィール写真が変わったりしても、選択したテキストはそのまま強調表示されます。複数のメッセージにまたがって選択することもできます。選択したテキストが編集または削除された場合は、ブラウザーの仕様に従って選択範囲が変わります。

## 読んでいる位置を保ったまま履歴を表示

「以前を読み込む」を選ぶと、今読んでいる位置を保ったまま過去のメッセージを読み込めます。次の更新までに多くのメッセージが届いた場合は、まだ読み込んでいない分を補ってから最新のメッセージを表示します。会話の末尾付近では、新着メッセージまで自動的にスクロールします。

## 確認済みのリアクションを保持

更新に失敗しても、確認済みのリアクションは表示されたままで、テキストの選択も維持されます。更新が遅れても、送信済みのメッセージが再び送信待ちと表示されることはありません。

## リアクションと文書の統一

リアクションの集約と描画を共通化し、重複する絵文字の形式やリアクションを付けたユーザー名を一貫して扱います。メッセージの文書は利用手順と開発者向けの仕様を分けています。リポジトリの指針と検証により、簡潔で最新の仕様、重複しない節見出し、新たなコード説明コメントの禁止を徹底します。

## 代表的なメンテナーレビュー

簡潔な開発者向け指示に、再利用、テストの完全性、ライフサイクル、CLI の責務など、出典付きのメンテナーレビュー例を残します。

## 追加の適合性と既読者の識別

残りの具体的な貢献ルールを保持し、言語別のコメント例外と文書役割診断をテストします。変更された既読者アバターだけを再取得し、変更のないメッセージや他のアバターを維持します。

## 文書の読者別規則の正確な検証

リスト項目の続きの文章は通常の文章として扱い、リスト内のコード例にも最上位の例と同じ読者別の規則を適用します。

## 外部モジュールの依存関係契約

コア、必須外部、任意外部、ケイパビリティの各依存関係フィールドを区別し、任意の提供側がなくても利用側を使用できることを明記します。

## 開発ガイドラインとブラウザーテスト

所有元、チュートリアルのライフタイム、リクエストの分離、UI ガイドの保守に関する具体的な要件をコントリビューター向け指示と開発者仕様に保持します。実際のブラウザーテストでライブ更新時の既読者アバターの更新と選択範囲の保持を検証します。

## 主題別のソースパス

スレッドと再利用可能なリアクションのモジュールを主題別のディレクトリにまとめます。呼び出し元、ブラウザーテストのフィクスチャ、技術リファレンスは同じパスを使用します。コントリビューター向け指示では、繰り返しのファイル名プレフィックスではなく主題別ディレクトリを明示的に要求します。

## コミット

- [824a144](https://github.com/Cognis-Labs-HQ/Cognis/commit/824a14447cc7203615fb313d9e6c815f9922f32f)
- [6c1d286](https://github.com/Cognis-Labs-HQ/Cognis/commit/6c1d2860cb1025cdc1e86044e25bfc2e2923ff94)
- [1598e28](https://github.com/Cognis-Labs-HQ/Cognis/commit/1598e287716926b5be1c51322ba4d867efc062cd)
- [b6e4419](https://github.com/Cognis-Labs-HQ/Cognis/commit/b6e44191aa50ca039d5605b355eaa52bb18c9f8b)
- [36f4153](https://github.com/Cognis-Labs-HQ/Cognis/commit/36f41533dcfe199ffb988facbc4c61d74ad77177)
- [e3e303c](https://github.com/Cognis-Labs-HQ/Cognis/commit/e3e303cd71a6f1d55c1f9313e5f5b7d20a717089)
- [9fc6260](https://github.com/Cognis-Labs-HQ/Cognis/commit/9fc62600da1b0e0d94292cbe247af98b1f5a2a72)
- [862a187](https://github.com/Cognis-Labs-HQ/Cognis/commit/862a1879aa1e38f3488d97e64ec1e1dbcdd30169)
- [13a985c](https://github.com/Cognis-Labs-HQ/Cognis/commit/13a985cdb125273849ae191b14de0825fc7cf948)
- [76692ae](https://github.com/Cognis-Labs-HQ/Cognis/commit/76692ae8f8d01c009f5f0a328ba822bb464f7364)

- [0890b25](https://github.com/Cognis-Labs-HQ/Cognis/commit/0890b2571aec776413e34f165ef90a5f562eb435)
- [df2bf1c](https://github.com/Cognis-Labs-HQ/Cognis/commit/df2bf1c40feb6dcbf438f61d12521bd261edf232)
- [5e3090c](https://github.com/Cognis-Labs-HQ/Cognis/commit/5e3090c340f588eadfe86a78b10c1c31cfd72d3d)
- [9f895d2](https://github.com/Cognis-Labs-HQ/Cognis/commit/9f895d2da721c2809b5f050b4ba06fd8c24ac0a4)
