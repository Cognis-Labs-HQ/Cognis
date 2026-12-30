# アカウントメニューの翻訳

**機能ブランチ:** fix-live-menu-translations

## 操作項目の翻訳

言語を変更すると、空き状況と共有の表示がすぐに切り替わります。検索やダイアログのラベルも翻訳しました。単語だけのラベルや読み上げ用のテキストも自動検査の対象になりました。

## 言語設定の共通化

画面、サービス、通知で既定の言語を統一しました。検索フィルターは表示名が変わっても同じ識別子を使用します。ページタイトル、ゲストの表示名、エラーメッセージは表示言語に従います。Core 0.6.15 では、アダプターから既定の言語と対応言語の一覧を取得できます。

## 読み込み中も選択した言語で表示

サーバーの応答を待たずに、読み込み中のメッセージ、ダイアログのボタン、読み上げ用ラベルを選択した言語で表示します。翻訳の取得中や取得に失敗した場合でも、Markdown のコードをコピーできます。各言語の strings.xml から同じディレクトリに strings.json を生成します。

## 拡張機能向けの翻訳 API

拡張機能でラベルを取得するときは `i18n.translate(key)` を使用してください。メソッドの呼び出しと宣言で、名前が 1 文字の場合に命名チェックで検出するようになりました。

## コミット

- [33d2564](https://github.com/Cognis-Labs-HQ/Cognis/commit/33d25641d3d64093e52d16dcecdbfbfe84d8730c)
- [a19bfc8](https://github.com/Cognis-Labs-HQ/Cognis/commit/a19bfc89c44c41df276432811644dc9666e578de)
- [9bff233](https://github.com/Cognis-Labs-HQ/Cognis/commit/9bff233bff37a7ea328523f39e88849efdf27737)
- [84c5e62](https://github.com/Cognis-Labs-HQ/Cognis/commit/84c5e6241c71950a56da3810be890511487fafa0)
- [01af62d](https://github.com/Cognis-Labs-HQ/Cognis/commit/01af62de536e4f6d22a83530f1404085774499bb)
- [aa49842](https://github.com/Cognis-Labs-HQ/Cognis/commit/aa4984210b0d5ca040e984ec2877956ec479316f)
- [8bf5654](https://github.com/Cognis-Labs-HQ/Cognis/commit/8bf5654d5e6823b02a2f64842ea609d71b18240d)
- [7db297d](https://github.com/Cognis-Labs-HQ/Cognis/commit/7db297d18ee550a88728d074ef31b657b07f8532)
- [e228acf](https://github.com/Cognis-Labs-HQ/Cognis/commit/e228acfe3dc455af15ba3bc50e7b8c3663c81df5)
- [601dcf6](https://github.com/Cognis-Labs-HQ/Cognis/commit/601dcf6647bfb616f31a3171757f6b7047e8f803)
- [341e93c](https://github.com/Cognis-Labs-HQ/Cognis/commit/341e93ce279064a9c3532d579f66bcc34c068cd9)
