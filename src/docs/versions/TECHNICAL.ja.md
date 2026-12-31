# 技術リファレンス

この索引は配布されるコンポーネントの版を記録し、依存関係の検証済み上限と文書バージョンの選択を説明します。

## インターフェース

### コア契約

| コンポーネント | パス        | バージョン |
| -------------- | ----------- | ---------- |
| Core Package   | `src/core/` | `0.6.15`   |

### API

| コンポーネント | パス       | バージョン |
| -------------- | ---------- | ---------- |
| API Server     | `src/api/` | `0.13.48`  |

## 設定

版は宣言と package.json に記録します。<=1.2.3 のような検証上限は警告の境界であり、古い全機能の同等性を保証しません。

## 動作

### 概要

この索引には、デプロイ済みインスタンスとの比較に使う現在のコンポーネントバージョンを掲載します。バージョンは `manifest.json`、`package.json`、または両方で宣言します。両方に宣言する場合は同じ値を使います。リリースノートは `src/docs/changelog/` に掲載します。

### バージョニング規則

[Semantic Versioning](https://semver.org/) に従って増分します:

- **Patch** (`0.1.x`): バグ修正、破壊的でない内部変更。
- **Minor** (`0.x.0`): 後方互換性のある新機能または API 追加。
- **Major** (`x.0.0`): コンポーネントの公開 API またはスキーマに対する破壊的変更。

### 依存関係ルール

Cognis 内部コンポーネントの依存関係は `<=<tested-version>` の範囲を使用します。これにより、そのコンポーネントでテスト済みの最新依存バージョンを記録しつつ、より新しい未検証の依存関係がインストールされている場合に Administration のライフサイクル表示で警告できます。

### アダプター

| コンポーネント             | パス                                | バージョン |
| -------------------------- | ----------------------------------- | ---------- |
| SMTP Notification          | `src/adapters/notify/smtp/`         | `0.5.20`   |
| Internal Notification      | `src/adapters/notify/internal/`     | `0.5.44`   |
| Local File Storage         | `src/adapters/file/local/`          | `0.1.30`   |
| File Quota                 | `src/adapters/file/quota/`          | `1.0.28`   |
| Local Auth                 | `src/adapters/auth/local/`          | `0.4.6`    |
| User Keyring               | `src/adapters/auth/keyring/`        | `2.1.18`   |
| LDAP Auth                  | `src/adapters/auth/ldap/`           | `0.5.43`   |
| OIDC Auth                  | `src/adapters/auth/oidc/`           | `0.1.27`   |
| SAML Auth                  | `src/adapters/auth/saml/`           | `0.1.27`   |
| Admin Code TFA             | `src/adapters/tfa/admin-code/`      | `1.0.0`    |
| SMTP TFA                   | `src/adapters/tfa/smtp/`            | `1.1.15`   |
| TOTP TFA                   | `src/adapters/tfa/totp/`            | `1.0.32`   |
| PostgreSQL Database        | `src/adapters/db/postgres/`         | `0.5.32`   |
| MariaDB Database           | `src/adapters/db/mariadb/`          | `0.5.37`   |
| SQLite Database            | `src/adapters/db/sqlite/`           | `0.3.32`   |
| Memory Database            | `src/adapters/db/memory/`           | `0.1.27`   |
| Registration Token         | `src/adapters/registration/token/`  | `0.1.47`   |
| Public Registration        | `src/adapters/registration/public/` | `0.1.28`   |
| Profile (Social)           | `src/adapters/social/profile/`      | `3.0.32`   |
| Messages (Social)          | `src/adapters/social/messages/`     | `2.7.70`   |
| Calls (Social)             | `src/adapters/social/call/`         | `0.5.42`   |
| Link Share                 | `src/adapters/share/link/`          | `1.1.50`   |
| User Share                 | `src/adapters/share/user/`          | `1.1.23`   |
| Classes (Study)            | `src/adapters/study/classes/`       | `1.4.18`   |
| Library (Study)            | `src/adapters/study/library/`       | `4.1.43`   |
| Drawing (Study)            | `src/adapters/study/drawing/`       | `1.1.5`    |
| フラッシュカードアダプター | `src/adapters/study/flashcards/`    | `1.5.41`   |
| Progress (Study)           | `src/adapters/study/progress/`      | `1.3.8`    |
| Leaderboard (Study)        | `src/adapters/study/leaderboard/`   | `1.2.16`   |
| Console Logging            | `src/adapters/logging/console/`     | `1.1.4`    |
| File Logging               | `src/adapters/logging/file/`        | `1.1.6`    |

### ゲートウェイ

| コンポーネント        | パス                          | バージョン |
| --------------------- | ----------------------------- | ---------- |
| Database (db)         | `src/gateways/db/`            | `1.4.7`    |
| Authentication (auth) | `src/gateways/auth/`          | `2.2.49`   |
| Share                 | `src/gateways/share/`         | `1.9.37`   |
| Two-Factor (tfa)      | `src/gateways/tfa/`           | `1.3.32`   |
| Notification (notify) | `src/gateways/notify/`        | `2.2.30`   |
| Social                | `src/gateways/social/`        | `1.4.11`   |
| File Storage (files)  | `src/gateways/files/`         | `2.3.14`   |
| Registration          | `src/gateways/registration/`  | `1.2.30`   |
| Logging               | `src/gateways/logging/`       | `1.5.36`   |
| Observability         | `src/gateways/observability/` | `1.0.10`   |
| Study                 | `src/gateways/study/`         | `2.6.32`   |
| Calendar              | `src/gateways/calendar/`      | `1.7.43`   |

### ツール

| コンポーネント | パス               | バージョン |
| -------------- | ------------------ | ---------- |
| Cognis CLI     | `src/tooling/cli/` | `0.4.8`    |

[c]: https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/core/package.json
[a]: https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/package.json
[m]: https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/package.json
[p]: https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/profile/package.json

## セキュリティ

版や検証上限で有効化が許可されるわけではありません。更新時も整合性、依存関係、ホスト保護を確認します。

## リファレンス

- [src/tooling/reuse/component-files.js](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/tooling/reuse/component-files.js)
- [package.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/package.json)
