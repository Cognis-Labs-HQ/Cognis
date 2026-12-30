# Technical Reference

The public interfaces and operational rules of Database.

## Interfaces

### DatabaseGateway interface

The `DatabaseGateway` interface in `src/gateways/db/gateway.ts` is the contract that all DB adapter classes implement:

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

## Configuration

| Variable       | Default      | Description                                               |
| -------------- | ------------ | --------------------------------------------------------- |
| `DB_TYPE`      | `postgresql` | Database backend: `postgresql` or `mariadb`               |
| `DATABASE_URL` | —            | Connection string; required for `postgresql` or `mariadb` |

## Behavior

### Database Gateway

Reward snapshots retain participant revision checks and use a base fragment plus engagement_participant_parts. A commit checks and advances the revision and replaces all fragments in one transaction. Reads join the base and ordered fragments in one statement so revisions and payloads cannot come from different commits. Each fragment is at most 60,000 UTF-8 bytes. Failure rolls back the revision and bytes; conflicting writers receive engagement_state_conflict. Tests enforce the physical text budget rather than accepting unbounded strings.

### Overview

The Database Gateway is the single point of access for all database operations in Cognis. It provides a uniform executor interface that hides the differences between PostgreSQL and MariaDB so that the rest of the application never needs to know which database is running. The gateway reads `DB_TYPE` from the environment, creates the appropriate executor, initialises the schema, and contributes the executor and dialect helpers to the capability store.

No component outside the database gateway tree — no route handler, no gateway bootstrap, no module — should obtain a database connection or call a driver directly. All database access goes through the `db:executor` capability or through the higher-level store abstractions in `src/adapters/db/reuse/`.

The gateway also contributes a `DatabaseDialectHelper` as the `db:dialect` capability. The dialect helper exposes `upsert` and `insertIgnore` operations that automatically emit the correct SQL variant for the active database provider, eliminating per-dialect branching from application code.

### Responsibilities

- Read `DB_TYPE` and create the correct `DatabaseExecutor` instance at bootstrap.
- Initialise the database schema by running SQL init and migration scripts from the active adapter's `sql/` directory.
- Contribute `db:executor`, `db:type`, and `db:dialect` to the capability store.
- Seed the `modules` table with the `cognis-core` module record.
- Register the `db` gateway in the gateway registry.

Not responsible for: defining application-level schemas (those live in adapter SQL files), caching query results, or managing connection pools beyond what the underlying driver provides.

### DatabaseExecutor and createDatabaseExecutor

The internal `DatabaseExecutor` abstraction in `src/gateways/db/reuse/db-executor.ts` is used by the gateway's store layer and by the auth gateway. The factory function `createDatabaseExecutor(dbType)` in `src/gateways/db/executor.ts` selects and instantiates the right executor based on `DB_TYPE`:

- `postgresql` — `PostgresExecutor` using the `pg` driver; connection from `DATABASE_URL`.
- `mariadb` — `MariadbExecutor` using `mysql2/promise`; connection from `DATABASE_URL`.

### DatabaseDialectHelper

`DatabaseDialectHelper` contributed as `db:dialect` provides two methods:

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

`upsert` emits `ON CONFLICT ... DO UPDATE SET` (PostgreSQL) or `ON DUPLICATE KEY UPDATE` (MariaDB). `insertIgnore` emits `ON CONFLICT DO NOTHING` (PostgreSQL) or `INSERT IGNORE` (MariaDB).

### Schema initialisation

`initializeDatabaseSchema` in `src/gateways/db/init.ts` scans the active adapter's `sql/init/` and `sql/migrate/` directories and executes the SQL files in order. This runs at every startup; init scripts use `CREATE TABLE IF NOT EXISTS` so they are safe to run repeatedly.

Key source locations:

| Path                                   | Purpose                                                         |
| -------------------------------------- | --------------------------------------------------------------- |
| `src/gateways/db/gateway.ts`           | `DatabaseGateway` interface                                     |
| `src/gateways/db/executor.ts`          | `createDatabaseExecutor`, `PostgresExecutor`, `MariadbExecutor` |
| `src/gateways/db/init.ts`              | `initializeDatabaseSchema`                                      |
| `src/gateways/db/bootstrap.ts`         | Bootstrap entry point; `DatabaseDialectHelper`                  |
| `src/gateways/db/reuse/db-executor.ts` | Abstract `DatabaseExecutor` interface                           |

### Administration

Administration marks only the adapter selected by `DB_TYPE` as active. Every database adapter is locked because its state is managed by the selected Docker Compose driver profile rather than an in-app toggle. The database gateway heading displays this ownership in an information tooltip.

### Durable Practice Rewards

The Database gateway provides `engagement:store` for participant reward receipts, booster redemptions and invalidations. Structured commands enforce atomic revision checks so concurrent writers cannot silently overwrite another worker’s rewards. The core engine receives this storage through ctx rather than importing database implementations.

Account erasure deletes both the participant snapshot and every continuation chunk within one transaction. Failure rolls back the complete deletion; unrelated participant rows remain unchanged.

Schema initialization creates declared tables and adds missing columns and indexes. It does not replace existing primary or unique keys. The structured storage contract does not express large text fields: MariaDB TEXT is limited to 65,535 bytes, and multibyte composite keys are subject to InnoDB’s key-size limit. Study payload sizes and schema changes must be assessed against those provider limits.

Adapter contract registration follows [the shared gateway bootstrap contract](/docs/gateways).

### Executor boundaries

Applications use structured commands through `db:executor`. Raw SQL execution remains inside the database gateway and its adapters. Raw transactions retain that capability for schema work, and schema initialization requires only raw execution. The optional `renamedFrom` column field describes the existing source column to preserve its data.

## Security

The executor is an infrastructure capability, not a user authorization boundary. Callers must authorize operations before structured commands; database credentials and backups remain deployment-managed.

## Reference

- [src/gateways/db/manifest.json](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/gateways/db/manifest.json)
- [src/gateways/db/bootstrap.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/gateways/db/bootstrap.ts)
- [src/gateways/db/gateway.ts](https://github.com/Cognis-Labs-HQ/Cognis/blob/HEAD/src/gateways/db/gateway.ts)
