# 技術リファレンス

同期パスフレーズ機能は、暗号学的乱数で独立した単語を選び、単語数と書式の設定を検証します。

## インターフェース

reuse:generatePassphrase は文字列を返す同期 ctx 機能です。数や長さの不正は RangeError、型や表記方式の不正は TypeError です。

### ソースと連携例

連携側はスコープ付きケイパビリティレジストリから生成機能を取得します。保存と認可は生成機能ではなく利用側が担当します。

```js
const generatePassphrase = ctx.capabilities.require("reuse:generatePassphrase");
const passphrase = generatePassphrase({
    words: 6,
    separator: "-",
    capitalization: "titlecase",
});
```

## 設定

words は 1～128 の安全な整数です。separator は既定がハイフンで十六文字まで、capitalization は lowercase（既定）、uppercase、titlecase です。

## 動作

### パスフレーズ機能

API ランタイムは `ctx` を通じて `reuse:generatePassphrase` を提供し、Jitsi Meet などのモジュールが API 内部をインポートせずに読みやすい秘密情報を生成できるようにします。

## セキュリティ

各単語を Node の crypto.randomInt で選びます。生成は保存や承認を行わず、呼び出し元が保護し、結果をログに残してはいけません。

## リファレンス

- [src/api/reuse/passphrase.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/reuse/passphrase.ts)
