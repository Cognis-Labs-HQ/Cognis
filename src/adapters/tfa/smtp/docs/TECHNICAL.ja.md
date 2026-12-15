# 技術リファレンス

メールによる認証 の公開インターフェースと運用規則を説明します。

## インターフェース

メールコードによる二要素認証は `notify:registerEmailPurpose` で設定用とログイン用の用途を個別に登録し、`notify:emailDeliveryPolicy` で配信設定を取得して `notify:sendEmail` でコードを送信します。

## 設定

- 通知ゲートウェイのSMTP送信アダプターが設定済みで、有効になっている必要があります。
- SMTPの提供元は、`notify:emailDeliveryPolicy` バージョン1、メールの可用性、配送機能をctx経由で提供する必要があります。提供元が存在しない場合、無効な場合、または未設定の場合、新しいチャレンジは明示的に失敗します。
- ユーザーアカウントに確認済みの主メールアドレスが必要です。

[SMTP 通知アダプター](/docs/adapters/notify/smtp/technical) が**コード長**（4～10 桁、既定値 6）を保存します。メールコードによる二要素認証は ctx からこの値を取得します。

## 動作

再送したコードは配信成功時に有効になります。配信に失敗した場合や再送が拒否された場合は、元のコードを有効期限まで使用できます。

コード長と再送間隔は、発行時の `notify:emailDeliveryPolicy` から取得します。共通の確認ヘルパーが暗号学的に安全な乱数で数字を生成します。保存したコード長の変更は、再送時の置き換えコードを含む、その後のチャレンジに適用されます。発行済みの設定・ログイン用コードは使用・置き換え・有効期限切れまで元の長さを保持し、設定変更で解釈が変わることはありません。入力長のメタデータは、後から変更されたポリシーではなく、発行済みのチャレンジを表します。

チャレンジコードはプロセスメモリに保存します。アプリの再起動や方式の無効化で、保留中の設定・ログイン用コードは無効になります。複数インスタンス構成では、チャレンジの有効期間を通してリクエストを同じインスタンスに固定する必要があります。

### 登録とライフサイクル

アダプターはブートストラップ中に `notify:registerEmailPurpose` でコード通知アクションを登録し、`notify:sendEmail` で送信します。登録、通知内容、チャレンジの状態を管理し、TFAゲートウェイは共通のアダプターライフサイクル用フックを提供します。ゲートウェイの無効化でSMTPキューと保留中のチャレンジを取り消します。再有効化では新しい登録を作成し、古いチャレンジは復元しません。ログイン表示と言語リソースはこの方式が所有します。

## セキュリティ

確認済みの主メールと配信機能が必要です。コードはプロセス内のみで再起動時に無効になります。コードや秘密情報をオフラインキューに入れてはいけません。

## リファレンス

- [src/adapters/tfa/smtp/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/smtp/manifest.json)
- [src/adapters/tfa/smtp/package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/smtp/package.json)
- [src/adapters/tfa/smtp/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/smtp/index.ts)
