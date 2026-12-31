# 技術リファレンス

チュートリアルホストはページに紐付くガイドを検出し、所有する対象を解決して、認証済みアカウントの完了状態を保存します。

## インターフェース

各機能はブラウザーの ctx から `ui:tutorials` を取得します。ホストが installTutorials で導入し、操作は `ui:tutorial:*` フローを実行します。Page Composer が画面別のガイドを登録します。

### プロバイダー登録

バージョン 1 では所有スコープとライフサイクルシグナルが必要です。所有元は翻訳カタログを提供し、意味的な対象とガイドを登録し、終了時に解除します。登録時はガイド公開前に翻訳文字列を解決します。

```ts
export async function mountProvider(ctx) {
    const tutorials = ctx.capabilities.get("ui:tutorials");
    if (tutorials?.version !== 1)
        throw new Error("tutorial_contract_unavailable");
    const owner = tutorials.owner("module.example", {
        signal: ctx.signal,
        stringsBaseUrls: ["/static/modules/example/languages"],
    });
    try {
        const target = await owner.target("primary", {
            root: () => document.querySelector(".example-panel"),
            resolve: () =>
                document.querySelector(".example-panel [data-example-primary]"),
        });
        const play = await owner.register({
            version: 1,
            page: "/example",
            id: "introduction",
            titleKey: "module.example.tutorial.title",
            steps: [
                {
                    id: "primary",
                    highlightNext: false,
                    target: target.id,
                    titleKey: "module.example.tutorial.primary.title",
                    bodyKey: "module.example.tutorial.primary.body",
                    effects: { callout: true, arrow: true, spotlight: true },
                    interaction: "target",
                    advance: { event: "click" },
                },
            ],
        });
        ctx.capabilities.contribute("example:tutorial", play);
        return owner.dispose;
    } catch (error) {
        owner.dispose();
        throw error;
    }
}
```

## 設定

所有元・ガイド・ステップの固定 ID、翻訳、対象画面、表示対象、highlightNext を宣言します。任意の分岐には targetAvailable と開始操作のシグナルを使い、言語ガイドには登録が必要です。

## 動作

開いたポップオーバーの外側にある祖先要素は強調表示を切り取りません。ビューポートとポップオーバー内のスクロール領域の制限は引き続き適用されます。

アカウントの完了状態を取得してから自動案内を判定します。再生しても完了は消えず、戻る・再開は同じ例を使います。中止や画面終了で処理を解放し、保存成功後に完了を確定します。

## セキュリティ

表示と条件はロールと現在の権限に従います。完了の読み取り失敗を未完了として扱わず、状態は認証したアカウントごとに保存します。

## リファレンス

- [src/ui/reuse/tutorials/index.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/tutorials/index.js)
- [src/ui/reuse/tutorials/runtime.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/ui/reuse/tutorials/runtime.js)
