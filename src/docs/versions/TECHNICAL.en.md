# Technical Reference

This index records shipped component versions and explains tested dependency ceilings and documentation-version selection.

## Interfaces

### Core contracts

| Component    | Path        | Version  |
| ------------ | ----------- | -------- |
| Core Package | `src/core/` | `0.6.15` |

### API

| Component  | Path       | Version   |
| ---------- | ---------- | --------- |
| API Server | `src/api/` | `0.13.48` |

## Configuration

Manifests and package.json carry component versions. Cognis dependencies use tested ceilings such as <=1.2.3; this is a compatibility warning boundary, not a claim that every older feature is equivalent.

## Behavior

### Overview

This index lists current component versions for comparison with deployed instances. A component declares its version in `manifest.json`, `package.json`, or both. Paired declarations use the same version. Release notes are published in `src/docs/changelog/`. Component implementation, database schema, public API and configuration changes use [Semantic Versioning](https://semver.org/).

### Dependency rule

Internal Cognis component dependencies use `<=<tested-version>` ranges. This records the latest dependency version the component was tested against while allowing the administration lifecycle view to warn when a newer installed dependency may be unverified.

### Adapters

| Component             | Path                                | Version  |
| --------------------- | ----------------------------------- | -------- |
| SMTP Notification     | `src/adapters/notify/smtp/`         | `0.5.20` |
| Internal Notification | `src/adapters/notify/internal/`     | `0.5.44` |
| Local File Storage    | `src/adapters/file/local/`          | `0.1.30` |
| File Quota            | `src/adapters/file/quota/`          | `1.0.28` |
| Local Auth            | `src/adapters/auth/local/`          | `0.4.6`  |
| User Keyring          | `src/adapters/auth/keyring/`        | `2.1.18` |
| LDAP Auth             | `src/adapters/auth/ldap/`           | `0.5.43` |
| OIDC Auth             | `src/adapters/auth/oidc/`           | `0.1.27` |
| SAML Auth             | `src/adapters/auth/saml/`           | `0.1.27` |
| Admin Code TFA        | `src/adapters/tfa/admin-code/`      | `1.0.0`  |
| SMTP TFA              | `src/adapters/tfa/smtp/`            | `1.1.15` |
| TOTP TFA              | `src/adapters/tfa/totp/`            | `1.0.32` |
| PostgreSQL Database   | `src/adapters/db/postgres/`         | `0.5.32` |
| MariaDB Database      | `src/adapters/db/mariadb/`          | `0.5.37` |
| SQLite Database       | `src/adapters/db/sqlite/`           | `0.3.32` |
| Memory Database       | `src/adapters/db/memory/`           | `0.1.27` |
| Registration Token    | `src/adapters/registration/token/`  | `0.1.47` |
| Public Registration   | `src/adapters/registration/public/` | `0.1.28` |
| Profile (Social)      | `src/adapters/social/profile/`      | `3.0.32` |
| Messages (Social)     | `src/adapters/social/messages/`     | `2.7.70` |
| Calls (Social)        | `src/adapters/social/call/`         | `0.5.42` |
| Link Share            | `src/adapters/share/link/`          | `1.1.50` |
| User Share            | `src/adapters/share/user/`          | `1.1.23` |
| Classes (Study)       | `src/adapters/study/classes/`       | `1.4.18` |
| Library (Study)       | `src/adapters/study/library/`       | `4.1.43` |
| Drawing (Study)       | `src/adapters/study/drawing/`       | `1.1.5`  |
| Flashcards Adapter    | `src/adapters/study/flashcards/`    | `1.5.41` |
| Progress (Study)      | `src/adapters/study/progress/`      | `1.3.8`  |
| Leaderboard (Study)   | `src/adapters/study/leaderboard/`   | `1.2.16` |
| Console Logging       | `src/adapters/logging/console/`     | `1.1.4`  |
| File Logging          | `src/adapters/logging/file/`        | `1.1.6`  |

### Gateways

| Component             | Path                          | Version  |
| --------------------- | ----------------------------- | -------- |
| Database (db)         | `src/gateways/db/`            | `1.4.7`  |
| Authentication (auth) | `src/gateways/auth/`          | `2.2.49` |
| Share                 | `src/gateways/share/`         | `1.9.37` |
| Two-Factor (tfa)      | `src/gateways/tfa/`           | `1.3.32` |
| Notification (notify) | `src/gateways/notify/`        | `2.2.30` |
| Social                | `src/gateways/social/`        | `1.4.11` |
| File Storage (files)  | `src/gateways/files/`         | `2.3.14` |
| Registration          | `src/gateways/registration/`  | `1.2.30` |
| Logging               | `src/gateways/logging/`       | `1.5.36` |
| Observability         | `src/gateways/observability/` | `1.0.10` |
| Study                 | `src/gateways/study/`         | `2.6.32` |
| Calendar              | `src/gateways/calendar/`      | `1.7.43` |

### Tooling

| Component  | Path               | Version |
| ---------- | ------------------ | ------- |
| Cognis CLI | `src/tooling/cli/` | `0.4.8` |

[c]: https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/core/package.json
[a]: https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/package.json
[m]: https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/package.json
[p]: https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/profile/package.json

## Security

An installed version or tested ceiling is not authorization to enable a component. Package integrity, dependencies and required-host protections still apply during upgrades.

## Reference

### Versioning rule

Increment using [Semantic Versioning](https://semver.org/):

- **Patch** (`0.1.x`): bug fixes, non-breaking internal changes.
- **Minor** (`0.x.0`): new backwards-compatible features or API additions.
- **Major** (`x.0.0`): breaking changes to the component's public API or schema.
