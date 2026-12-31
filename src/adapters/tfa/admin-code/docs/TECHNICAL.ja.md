# 技術リファレンス

管理者コードの公開インターフェースと動作規則です。

## インターフェース

アダプターはTFA方式の契約を通じてgetLoginState(accountId)、generateLoginCode(accountId)、revokeLoginCode(accountId)、verifyLoginを提供します。getLoginStateは有効なコードの有効期限またはnullを返します。発行時にはコードと有効期限を返します。ユーザーによる設定はありません。

## 設定

初期状態では有効です。ゲートウェイ管理者は無効にできます。追加の設定項目はありません。

## 動作

コードは暗号学的に安全な128ビットの乱数です。発行時にアカウントの単一のSHA-256ハッシュと発行から24時間後のUTC有効期限を置き換えます。認証は区切りの有無を問わず16進数表現を受け付け、一致する有効な記録を不可分に削除します。無効化中は発行と検証ができません。再有効化時には期限内のコードが再び利用可能になります。リセットは無効化中でもコードを取り消します。

## セキュリティ

コードは現在のAuthアカウントインスタンスに紐づき、有効な一次認証済みのログイン試行が必要です。平文は発行時のみ返され、保存されません。期限切れまたは中止済みの試行は拒否されます。ゲートウェイは発行前に対象への権限を確認します。

## リファレンス

- [src/adapters/tfa/admin-code/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/admin-code/manifest.json)
- [src/adapters/tfa/admin-code/package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/admin-code/package.json)
- [src/adapters/tfa/admin-code/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/tfa/admin-code/index.ts)
