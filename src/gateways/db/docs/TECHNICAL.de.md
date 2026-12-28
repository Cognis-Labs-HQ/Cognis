# Technische Referenz

Öffentliche Schnittstellen und Betriebsregeln von Datenbank.

## Schnittstellen

### DatabaseGateway-Schnittstelle

```ts
export interface DatabaseGateway {
    query<Row = Record<string, unknown>>(
        statement: string,
        params?: unknown[],
    ): Promise<QueryResult<Row>>;
    execute(
        statement: string,
        params?: unknown[],
    ): Promise<{ affectedRows: number }>;
    transaction<T>(callback: (db: DatabaseGateway) => Promise<T>): Promise<T>;
}
```

## Konfiguration

| Variable       | Standard     | Beschreibung                                                          |
| -------------- | ------------ | --------------------------------------------------------------------- |
| `DB_TYPE`      | `postgresql` | Datenbank-Backend: `postgresql` oder `mariadb`                        |
| `DATABASE_URL` | —            | Verbindungszeichenkette; erforderlich für `postgresql` oder `mariadb` |

## Verhalten

### Datenbank-Gateway

Belohnungszustände behalten die Revisionsprüfung pro Teilnehmer und verwenden ein Basisfragment mit engagement_participant_parts. Ein Commit prüft und erhöht die Revision und ersetzt sämtliche Fragmente in einer Transaktion. Ein einzelner verbundener Lesezugriff liest Basis und geordnete Fragmente, sodass Revision und Inhalt nicht aus verschiedenen Commits stammen können. Jedes Fragment umfasst höchstens 60.000 UTF-8-Bytes. Fehler rollen Revision und Bytes zurück; konkurrierende Schreibvorgänge erhalten engagement_state_conflict. Tests erzwingen das physische Textbudget statt unbegrenzter Zeichenfolgen.

### Überblick

Das Datenbank-Gateway ist der einzige Zugangspunkt für alle Datenbankoperationen in Cognis. Es stellt eine einheitliche Executor-Schnittstelle bereit, die die Unterschiede zwischen PostgreSQL und MariaDB verbirgt. Das Gateway liest `DB_TYPE` aus der Umgebung, erstellt den entsprechenden Executor, initialisiert das Schema und trägt Executor und Dialekt-Helfer zum Capability-Store bei.

Kein Komponente außerhalb des Datenbank-Gateway-Baums — kein Route-Handler, kein Gateway-Bootstrap, kein Modul — sollte eine Datenbankverbindung direkt herstellen oder einen Treiber aufrufen. Alle Datenbankzugriffe erfolgen über die `db:executor`-Capability oder die höherstufigen Store-Abstraktionen in `src/adapters/db/reuse/`.

### Verantwortlichkeiten

- `DB_TYPE` lesen und beim Bootstrap die korrekte `DatabaseExecutor`-Instanz erstellen.
- Das Datenbankschema initialisieren durch Ausführen der SQL-Init- und Migrationsskripts.
- `db:executor`, `db:type` und `db:dialect` zum Capability-Store beitragen.
- Die `modules`-Tabelle mit dem `cognis-core`-Modulrekord befüllen.

### DatabaseDialectHelper

Der `DatabaseDialectHelper`, beigetragen als `db:dialect`, stellt zwei Methoden bereit:

```ts
export interface DatabaseDialectHelper {
    upsert(
        table: string,
        keyCol: string,
        keyVal: unknown,
        extraData: Record<string, unknown>,
    ): Promise<void>;
    insertIgnore(table: string, data: Record<string, unknown>): Promise<void>;
}
```

| Pfad                           | Zweck                                             |
| ------------------------------ | ------------------------------------------------- |
| `src/gateways/db/gateway.ts`   | `DatabaseGateway`-Schnittstelle                   |
| `src/gateways/db/executor.ts`  | `createDatabaseExecutor`                          |
| `src/gateways/db/init.ts`      | `initializeDatabaseSchema`                        |
| `src/gateways/db/bootstrap.ts` | Bootstrap-Einstiegspunkt; `DatabaseDialectHelper` |

### Administration

Die Administration markiert nur den durch `DB_TYPE` ausgewählten Adapter als aktiv. Jeder Datenbankadapter ist gesperrt, da sein Zustand durch das ausgewählte Docker-Compose-Treiberprofil statt durch einen Schalter in der Anwendung verwaltet wird. Die Überschrift des Datenbank-Gateways zeigt diese Zuständigkeit in einem Informationstooltip an.

### Dauerhafte Übungsbelohnungen

Das Datenbank-Gateway stellt `engagement:store` für Belohnungsbelege, Booster-Einlösungen und Entwertungen bereit. Strukturierte Befehle prüfen Revisionen atomar, damit konkurrierende Prozesse keine fremden Belohnungen unbemerkt überschreiben. Die Kern-Engine erhält die Speicherung über ctx statt durch direkte Importe der Datenbankimplementierung.

Die Kontolöschung entfernt den Teilnehmer-Snapshot und alle Fortsetzungsblöcke in einer Transaktion. Ein Fehler macht die vollständige Löschung rückgängig; andere Teilnehmer bleiben unverändert.

Die Schemainitialisierung erstellt deklarierte Tabellen und ergänzt fehlende Spalten und Indizes. Bestehende Primärschlüssel oder eindeutige Schlüssel werden nicht ersetzt. Der strukturierte Speichervertrag beschreibt keine großen Textfelder: MariaDB-TEXT ist auf 65.535 Byte begrenzt, und mehrbytekodierte zusammengesetzte Schlüssel unterliegen der InnoDB-Schlüsselgrenze. Study-Nutzdaten und Schemaänderungen müssen gegen diese Anbietergrenzen geprüft werden.

Die Vertragsregistrierung von Adaptern folgt dem [gemeinsamen Gateway-Bootstrap-Vertrag](/docs/gateways).

### Executor-Grenzen

Anwendungen verwenden strukturierte Befehle über `db:executor`. Direkte SQL-Ausführung bleibt im Datenbank-Gateway und seinen Adaptern. Direkte Transaktionen behalten diese Fähigkeit für Schemaoperationen; die Schemainitialisierung benötigt nur direkte Ausführung. Das optionale Spaltenfeld `renamedFrom` bezeichnet die vorhandene Quellspalte, deren Daten erhalten bleiben.

## Sicherheit

Der Executor ist Infrastruktur und keine Benutzerberechtigung. Aufrufer prüfen Rechte vor strukturierten Befehlen; Zugangsdaten und Sicherungen verwaltet die Bereitstellung.

## Referenz

- [src/gateways/db/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/gateways/db/manifest.json)
- [src/gateways/db/bootstrap.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/gateways/db/bootstrap.ts)
- [src/gateways/db/gateway.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/gateways/db/gateway.ts)
