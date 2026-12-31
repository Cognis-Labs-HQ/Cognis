# Technische Referenz

Dieser Index erfasst ausgelieferte Komponentenversionen und erklärt getestete Abhängigkeitsgrenzen sowie die Auswahl der Dokumentversion.

## Schnittstellen

### API

| Komponente | Pfad       | Version   |
| ---------- | ---------- | --------- |
| API Server | `src/api/` | `0.13.48` |

## Konfiguration

Manifeste und package.json enthalten Versionen. Cognis-Abhängigkeiten nutzen getestete Obergrenzen wie <=1.2.3; das ist eine Warngrenze, keine Gleichwertigkeit aller älteren Funktionen.

## Verhalten

### Überblick

Dieses Verzeichnis listet die aktuellen Komponentenversionen zum Vergleich mit bereitgestellten Instanzen. Eine Komponente deklariert ihre Version in `manifest.json`, `package.json` oder beiden Dateien. Die Versionsangaben stimmen überein, wenn beide Dateien vorhanden sind. Änderungen an Implementierung, Datenbankschema, öffentlicher API und Konfigurationsformat folgen [Semantic Versioning](https://semver.org/). Veröffentlichungshinweise stehen in `src/docs/changelog/`.

### Abhängigkeitsregel

Interne Cognis-Komponentenabhängigkeiten verwenden Bereiche der Form `<=<tested-version>`. Dadurch wird die neueste getestete Abhängigkeitsversion festgehalten, während die Administrations-Lebenszyklusansicht warnen kann, wenn eine neuere installierte Abhängigkeit möglicherweise nicht verifiziert ist.

### Adapter

| Komponente            | Pfad                                | Version  |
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
| Lernkartenadapter     | `src/adapters/study/flashcards/`    | `1.5.41` |
| Progress (Study)      | `src/adapters/study/progress/`      | `1.3.8`  |
| Leaderboard (Study)   | `src/adapters/study/leaderboard/`   | `1.2.16` |
| Console Logging       | `src/adapters/logging/console/`     | `1.1.4`  |
| File Logging          | `src/adapters/logging/file/`        | `1.1.6`  |

### Gateways

| Komponente            | Pfad                          | Version  |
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

### Kernverträge

| Komponente   | Pfad        | Version  |
| ------------ | ----------- | -------- |
| Core Package | `src/core/` | `0.6.15` |

### Werkzeuge

| Komponente | Pfad               | Version |
| ---------- | ------------------ | ------- |
| Cognis CLI | `src/tooling/cli/` | `0.4.8` |

[c]: https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/core/package.json
[a]: https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/api/package.json
[m]: https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/messages/package.json
[p]: https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/adapters/social/profile/package.json

## Sicherheit

Version und getestete Grenze erlauben keine Aktivierung. Integrität, Abhängigkeiten und Hostschutz gelten auch beim Aktualisieren.

## Referenz

### Versionierungsregel

Erhöhungen erfolgen nach [Semantic Versioning](https://semver.org/):

- **Patch** (`0.1.x`): Fehlerbehebungen, nicht brechende interne Änderungen.
- **Minor** (`0.x.0`): neue rückwärtskompatible Funktionen oder API-Erweiterungen.
- **Major** (`x.0.0`): brechende Änderungen an öffentlicher API oder Schema der Komponente.
