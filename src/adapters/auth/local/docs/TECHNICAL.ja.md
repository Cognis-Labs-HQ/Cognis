# 技術リファレンス

ローカルアカウント の公開インターフェースと運用規則を説明します。

## インターフェース

### アーキテクチャ

`src/adapters/auth/local/store.ts` の `DatabaseLocalAccountStore` がローカルユーザーアカウントの唯一の永続化レイヤーです。

## 設定

設定可能なフィールドなし。認証情報の管理は `user:*` CLIコマンドまたは登録/ログインAPIルートを通じてのみ行います。

外部識別情報のクリーンアップでは、プロバイダー所有のソース接頭辞に基づいて識別情報を削除できます。再認証時には、新しい識別情報を関連付ける前に、保持された外部アカウントのメール、表示名、ロール、有効状態を更新します。

## 動作

### 概要

ローカル認証アダプターは、Cognisの組み込みの認証情報ストアです。外部のアイデンティティプロバイダーを必要とせず、プラットフォーム自身のデータベースでユーザー名とハッシュ化されたパスワードを管理します。ローカルアダプターは常に有効で、無効にすることはできません。

### 責務

- `crypto.scrypt` を使用してローカル管理の認証情報を保存・検証する。
- アカウント作成に使用される `register()` を提供する。
- 最終ログイン時刻のトラッキング用に `updateLastLogin()` を提供する。
- `LocalAccountStore` 実装として `DatabaseLocalAccountStore` を提供する。

### パスワードハッシュ化

パスワードはNode.jsの `crypto.scrypt` と16バイトのランダムソルトを使用してハッシュ化されます。保存形式:

```
scrypt:<hex-salt>:<hex-derived-key>
```

### CLI管理

ローカルアカウントは `user:*` コマンドnamespaceを使用して `cognisctl` CLIで管理します:

| コマンド            | 説明                             |
| ------------------- | -------------------------------- |
| `user:create`       | 新しいローカルアカウントを作成   |
| `user:role`         | アカウントにロールを割り当て     |
| `user:set-password` | アカウントのパスワードを変更     |
| `user:disable`      | アカウントを無効化               |
| `user:enable`       | 無効化されたアカウントを再有効化 |
| `user:delete`       | アカウントを削除                 |

### 型契約

アカウント詳細の戻り値の型には、保存されたロールとプロバイダーが含まれます。パスワード検証は、宣言されたテキスト列の形に従ってnull許容のロール列を読み取り、既存のロール優先順位を維持します。

## セキュリティ

ローカルのパスワードはランダムソルトと scrypt、時間差に配慮した照合を使います。管理は Auth の承認を必要とし、アダプターはセッション発行や登録入力による管理者付与を行いません。

## リファレンス

- [src/adapters/auth/local/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/auth/local/manifest.json)
- [src/adapters/auth/local/package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/auth/local/package.json)
- [src/adapters/auth/local/index.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/auth/local/index.ts)
