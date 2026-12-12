# 選択した学習言語を開く

**機能ブランチ:** feature-study-selected-entry

## Explore に直接移動

`/study` または `/study/` を開くと、選択した利用可能な言語の Explore が直接表示されます。アクティブな言語ボタンは、ページに読み込まれた言語を示します。Study はその言語を `/study` 用のブラウザー Cookie `cognis_study_language` に保存します。どちらの入口 URL でも、提供元が利用可能なら学習登録の有無にかかわらず保存済みの言語を開きます。Cookie が存在しないか無効な場合、または提供元が利用できない場合は、学習登録した利用可能な言語の先頭を開きます。有効な選択も学習登録もない場合は、オンラインで言語設定に進みます。カタログや Explore の提供元が利用できない場合は既存の利用不可ページを表示します。オフラインのメタデータがない場合は Page Composer の空の Study ページを表示します。

## ナビゲーションとガイド

`study:navigation:enter` フローは `resolve` と `navigate` の段階で構成されます。共通の Study ナビゲーションモデルと提供元のスキーマを使い、解決した言語と履歴置換を指定して `ui:navigate` を呼び出します。コンテンツ、デッキ、Library、その他の Study ページへの直接リンクは維持します。ページの置換、中止、提供元の破棄によって待機中の解決を無効にし、学習登録や提供元の変更時は再解決します。アクセス拒否を隠さず、ルーターによる中止を尊重し、待機中に言語一覧を表示しません。

旧言語一覧専用のチュートリアル対象 `modules` は削除します。外部のガイドは廃止した一覧ではなく、現在のナビゲーションまたは自身のコンテンツを対象にしてください。

## コミット

- [cc25a65](https://github.com/Cognis-Labs-HQ/Cognis/commit/cc25a6568920324c31a1812c02e3790c7d12e791)
- [2de2715](https://github.com/Cognis-Labs-HQ/Cognis/commit/2de2715bf0f046d950eed9f294e3dfd6f815f043)
- [bf407ef](https://github.com/Cognis-Labs-HQ/Cognis/commit/bf407ef2b0a68e6bdaa05c3e8ace44f544cb0488)
- [aea21af](https://github.com/Cognis-Labs-HQ/Cognis/commit/aea21af67ac61ff988b27fd636091a77a5998c5c)
- [5d3175b](https://github.com/Cognis-Labs-HQ/Cognis/commit/5d3175bcd4e9000853c361b1386182e699a37315)
- [4b53634](https://github.com/Cognis-Labs-HQ/Cognis/commit/4b53634921bb84725f3cfc4aefa40cadc7d441dc)
- [e6cc723](https://github.com/Cognis-Labs-HQ/Cognis/commit/e6cc723681e816fe2b769418740fd607e36becec)
- [f414fbb](https://github.com/Cognis-Labs-HQ/Cognis/commit/f414fbbe1b8c6097ca9c0958afb86c4a2b881af1)
- [045bd72](https://github.com/Cognis-Labs-HQ/Cognis/commit/045bd7224d4312fd0ed7696cc45ea4c39142b9db)
