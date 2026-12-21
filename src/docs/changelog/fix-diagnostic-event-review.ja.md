# エラーログのハードコードを検査

**機能ブランチ:** fix-diagnostic-event-review

## プルリクエストで新しいエラーログを検査

自動検査で、文章を直接記述した新しいエラーおよび致命的エラーのログを検出します。診断には安定したイベント ID と構造化されたメタデータを使用します。

## スコープと Git 履歴の欠落に対応

メッセージとロガーの別名は、使用箇所のスコープで解決します。Git やチェックアウトの履歴が利用できない場合は、CI が比較を省略したことを通知し、ビルドを続行します。

## 定数に保存された条件付きメッセージを検査

定数を通じて参照される条件付きエラーメッセージは、両方の分岐を検査します。

## 追加のエラーメッセージ形式を検査

論理演算子のフォールバック、TypeScript の型アサーション、ブラウザーのログゲートウェイが出力する追加の文字列を検査します。

## ホストのロガー取得を認識

ホストのロガー機能の取得に対応し、実行時のメッセージに句読点や空白だけを加えた場合は許可します。

## 入れ子のメッセージとブラウザーのログを検査

テンプレートや文字列連結内の分岐と、ブラウザーの構造化診断ログに直接記述された文章を検査します。

## コミット

- [4727a7f](https://github.com/Cognis-Labs-HQ/Cognis/commit/4727a7fdb8d91ef82c1985f3d35efa4ecd698d00)
- [bf02cf4](https://github.com/Cognis-Labs-HQ/Cognis/commit/bf02cf49f252219217ca4d6cba101ea3cf898e18)
- [d003cd5](https://github.com/Cognis-Labs-HQ/Cognis/commit/d003cd5b17425b39c2317fb5839010bd8f035cb8)
- [b0e4dd0](https://github.com/Cognis-Labs-HQ/Cognis/commit/b0e4dd01ef104f5f3e8193000e31c4d6d73d3fa2)
- [c95fd74](https://github.com/Cognis-Labs-HQ/Cognis/commit/c95fd74545e11494edd322b0c01bd0a6e3ec0281)
- [34758fd](https://github.com/Cognis-Labs-HQ/Cognis/commit/34758fd22934c42c810e765a8669cfcc7a798892)
- [ec34b3f](https://github.com/Cognis-Labs-HQ/Cognis/commit/ec34b3f0e86a5d0017aef193c44411442f8d9e1b)
