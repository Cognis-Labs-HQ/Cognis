# Typverträge für die Authentifizierung

**Feature-Zweig:** feature-auth-type-contracts

## Typisierte Authentifizierungsgrenzen

Auth 2.2.16 und TFA 1.3.16 veröffentlichen die aktualisierten Verträge. Die Deklarationen von Auth und TFA beschreiben die bestehenden Kontorollen, externen Identitätsfelder, Datenbankbefehle und Cookie-Sitzungsdaten. Die Prüfung des Sitzungslimits akzeptiert dieselben Zahlenwerte. Die Anmeldeabsicherung und einmalig verwendbare Faktorversuche bleiben unverändert.

## Vertragstreue Komponententests

Authentifizierungsfixtures verwenden den tatsächlichen strukturierten Datenbankvertrag und registrierte Ablaufstufen. HTTP-Routentests übergeben die vorgesehenen Anfragemetadaten und behalten Prüfungen für Ablehnung, Speicherung und Lebenszyklus bei. Die vollständige Typprüfung umfasst Produktions- und Testdateien.

## Core-Tests in isolierten Arbeitskopien ausführen

Die Tests der Dokumentationsrouten verwenden ein temporäres Archiv. Die Übersetzungstests für Auth und TFA stellen die Protokollierungsfunktion des Hosts bereit. Testbezeichner folgen den Namensregeln.

## Commits

- [111678d](https://github.com/Cognis-Labs-HQ/Cognis/commit/111678dc84dee7c6d9bfcfbe83583b4c68f19392)
- [c4f6ddf](https://github.com/Cognis-Labs-HQ/Cognis/commit/c4f6ddf9f21a744f7d9133292f614e98467d829f)
- [be83c1b](https://github.com/Cognis-Labs-HQ/Cognis/commit/be83c1b8857ed540915606f4477053f3f54b933a)
- [1993e06](https://github.com/Cognis-Labs-HQ/Cognis/commit/1993e06896d4f53db0c141931756b95a105ee7a5)
- [43cf7bb](https://github.com/Cognis-Labs-HQ/Cognis/commit/43cf7bbed59772483216ac8b8f6e37c7d9b341e2)
