# 使用例

UI の実践的な操作手順です。

## 前提条件

設定の保存にはログインします。

## 使用例

選択を保存して別の画面に移動し、幅を変えて二重矢印でサイドバーを開きます。

### 詳細設定の編集

詳細設定 → 設定では、サーバー上のユーザープロフィールに保存される一度だけの安全確認に同意すると、UI 設定の全文書を JSON として編集できます。有効な変更は通常の設定システムを通じて保存、適用されます。リリースノートの確認記録は、この文書の妨げにならないよう別に保存されます。

### 管理画面の操作

管理 → コンポーネントでは、状態ラベル、ヘルス表示、電源スイッチが内容に応じた幅を使います。幅の狭い行では名前を操作部の上に配置し、詳細を開く操作部をその横に保ちます。操作部は利用可能な幅に合わせて折り返されます。長い名前、状態ラベル、バージョン情報も読めます。

### 新しい文字列の追加

1. `src/ui/languages/<locale>/strings.xml` の各言語パックにキー/値を追加します。まず `en` から始めます。

    ```xml
    <string name="ui.app.mypage.my_label">My label</string>
    ```

2. 複数ページで使うラベルには `ui.reuse.*` キーを、ページ固有の文言には `ui.app.<page>.*` を使用します。

3. JS では `i18n.translate()` で値を取得します。

    ```js
    const i18n = await createI18n();
    element.textContent = i18n.translate("ui.app.mypage.my_label");
    ```

4. 静的 HTML テンプレートでは `data-i18n` 属性を追加し、描画後に `applyStaticTranslations(i18n)` を一度呼び出します。

    ```html
    <span data-i18n="ui.app.mypage.my_label"></span>
    ```

    ```js
    applyStaticTranslations(i18n, root);
    ```

    `placeholder` 属性には `data-i18n-placeholder`、`aria-label` 属性には `data-i18n-aria-label` を使用します。

## 期待される結果

共通画面は選択を反映し、幅に合わせて移動操作を調整します。

## 問題の解決

再読み込み前に保存の確認を待ってください。フォント読込後は選択サイズを変えずに折り返しが変わる場合があります。
