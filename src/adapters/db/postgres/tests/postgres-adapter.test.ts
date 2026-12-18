import test from "node:test";
import assert from "node:assert/strict";
import {
    PostgresDatabaseGateway,
    createDatabaseExecutor,
    readPostgresPoolSettings,
    type PostgresClient,
    type PostgresPool,
    type PostgresQueryResult,
} from "../index.js";

function createPool(
    options: {
        query?: (
            sql: string,
            params?: unknown[],
        ) => Promise<PostgresQueryResult>;
        connect?: PostgresPool["connect"];
        end?: PostgresPool["end"];
    } = {},
): PostgresPool {
    const query = async <Row>(sql: string, params?: unknown[]) => {
        const result = options.query
            ? await options.query(sql, params)
            : { rows: [], rowCount: 0 };
        // SQL selects the fixture dataset; the caller supplies its row projection.
        return { rows: result.rows as Row[], rowCount: result.rowCount };
    };
    return {
        query,
        connect:
            options.connect ??
            (async () => createClient(query, () => undefined)),
        end: options.end ?? (async () => undefined),
    };
}

function createClient(
    query: PostgresClient["query"],
    release: () => void,
): PostgresClient {
    return { query, release };
}

test("postgres adapter executes concurrent ordinary queries through the pool", async () => {
    const activeStatements = new Set<string>();
    let maximumConcurrency = 0;
    const pool = createPool({
        query: async (statement: string) => {
            activeStatements.add(statement);
            maximumConcurrency = Math.max(
                maximumConcurrency,
                activeStatements.size,
            );
            await new Promise((resolve) => setTimeout(resolve, 5));
            activeStatements.delete(statement);
            return { rows: [{ statement }], rowCount: 1 };
        },
    });
    const gateway = new PostgresDatabaseGateway(pool);

    const results = await Promise.all([
        gateway.query("SELECT 1"),
        gateway.query("SELECT 2"),
    ]);

    assert.equal(maximumConcurrency, 2);
    assert.deepEqual(
        results.map((result) => result.rows[0]),
        [{ statement: "SELECT 1" }, { statement: "SELECT 2" }],
    );
});

test("postgres transaction keeps every statement on its acquired client", async () => {
    const poolStatements: string[] = [];
    const clientStatements: string[] = [];
    let releases = 0;
    const client = createClient(
        async (statement: string) => {
            clientStatements.push(statement);
            return { rows: [], rowCount: 0 };
        },
        () => {
            releases += 1;
        },
    );
    const pool = createPool({
        query: async (statement: string) => {
            poolStatements.push(statement);
            return { rows: [], rowCount: 0 };
        },
        connect: async () => client,
    });

    await new PostgresDatabaseGateway(pool).transaction(async (transaction) => {
        await transaction.query("SELECT transaction_value");
        await transaction.execute("UPDATE transaction_value");
    });

    assert.deepEqual(clientStatements, [
        "BEGIN",
        "SELECT transaction_value",
        "UPDATE transaction_value",
        "COMMIT",
    ]);
    assert.deepEqual(poolStatements, []);
    assert.equal(releases, 1);
});

test("postgres pool recovers after an ordinary query connection failure", async () => {
    let attempts = 0;
    const pool = createPool({
        query: async () => {
            attempts += 1;
            if (attempts === 1) throw new Error("connection unavailable");
            return { rows: [{ recovered: true }], rowCount: 1 };
        },
    });
    const gateway = new PostgresDatabaseGateway(pool);

    await assert.rejects(gateway.query("SELECT 1"), /connection unavailable/);
    const result = await gateway.query<{ recovered: boolean }>("SELECT 1");

    assert.equal(result.rows[0]?.recovered, true);
    assert.equal(attempts, 2);
});

test("postgres transaction rolls back and releases its client after failure", async () => {
    const statements: string[] = [];
    let releases = 0;
    const pool = createPool({
        connect: async () =>
            createClient(
                async (statement: string) => {
                    statements.push(statement);
                    return { rows: [], rowCount: 0 };
                },
                () => {
                    releases += 1;
                },
            ),
    });

    await assert.rejects(
        new PostgresDatabaseGateway(pool).transaction(async () => {
            throw new Error("transaction failed");
        }),
        /transaction failed/,
    );

    assert.deepEqual(statements, ["BEGIN", "ROLLBACK"]);
    assert.equal(releases, 1);
});

test("postgres adapter registers pool shutdown with the lifecycle capability", async () => {
    let shutdown: (() => Promise<void>) | undefined;
    let endCalls = 0;
    const pool = createPool({
        end: async () => {
            endCalls += 1;
        },
    });

    await createDatabaseExecutor({
        databaseUrl: "postgresql://unused",
        pool,
        lifecycle: {
            registerShutdown(handler) {
                shutdown = handler;
            },
        },
    });
    assert.ok(shutdown);
    await shutdown();

    assert.equal(endCalls, 1);
});

test("postgres adapter executes structured commands", async () => {
    const calls: Array<{ sql: string; params?: unknown[] }> = [];
    const pool = createPool({
        query: async (sql: string, params?: unknown[]) => {
            calls.push({ sql, params: params });
            return { rows: [{ id: 3 }], rowCount: 1 };
        },
    });

    const result = await new PostgresDatabaseGateway(pool).executeCommand({
        option: "DELETE",
        table: "profiles",
        where: [{ column: "id", value: 3 }],
    });

    assert.equal(calls[0]?.sql, "DELETE FROM profiles WHERE id = $1");
    assert.deepEqual(calls[0]?.params, [3]);
    assert.equal(result.rowCount, 1);
});

test("postgres pool environment settings are bounded", () => {
    const previousMaximum = process.env.POSTGRES_POOL_MAX;
    process.env.POSTGRES_POOL_MAX = "101";
    assert.throws(readPostgresPoolSettings, /between 1 and 100/);
    if (previousMaximum === undefined) delete process.env.POSTGRES_POOL_MAX;
    else process.env.POSTGRES_POOL_MAX = previousMaximum;
});

test("postgres queries have a finite default statement timeout", () => {
    assert.equal(readPostgresPoolSettings().statement_timeout, 30_000);
});

test("postgres preserves foreign keys while healing missing columns", async () => {
    const statements: string[] = [];
    const executor = await createDatabaseExecutor({
        databaseUrl: "postgresql://unused",
        pool: createPool({
            query: async (sql: string) => {
                statements.push(sql);
                return { rows: [], rowCount: 0 };
            },
        }),
    });

    await executor.ensureTable({
        name: "auth_identities",
        columns: [
            { name: "id", type: "text", textLength: 320, primaryKey: true },
            {
                name: "account_id",
                type: "text",
                notNull: true,
                references: {
                    table: "accounts",
                    column: "id",
                    onDelete: "CASCADE",
                },
            },
        ],
        indexes: [{ columns: ["account_id"] }],
    });

    assert.match(
        statements.find((sql) => sql.startsWith("CREATE TABLE")) ?? "",
        /account_id TEXT NOT NULL REFERENCES accounts\(id\) ON DELETE CASCADE/,
    );
    assert.match(
        statements.find((sql) =>
            sql.includes("ADD COLUMN IF NOT EXISTS account_id"),
        ) ?? "",
        /REFERENCES accounts\(id\) ON DELETE CASCADE/,
    );
    assert.match(
        statements.find((sql) => sql.startsWith("CREATE TABLE")) ?? "",
        /id VARCHAR\(320\) NOT NULL PRIMARY KEY/,
    );
});

test("postgres renames legacy columns without losing their values", async () => {
    const statements: string[] = [];
    const executor = await createDatabaseExecutor({
        databaseUrl: "postgresql://unused",
        pool: createPool({
            query: async (sql: string) => {
                statements.push(sql);
                if (sql.includes("information_schema.columns")) {
                    return { rows: [{ column_name: "read" }], rowCount: 1 };
                }
                return { rows: [], rowCount: 0 };
            },
        }),
    });

    await executor.ensureTable({
        name: "internal_notifications",
        columns: [
            {
                name: "is_read",
                type: "integer",
                notNull: true,
                default: 0,
                renamedFrom: "read",
            },
        ],
    });

    assert.ok(
        statements.includes(
            "ALTER TABLE internal_notifications RENAME COLUMN read TO is_read",
        ),
    );
});

test("postgres normalizes command counts without changing rows or numeric counts", async () => {
    const pool = createPool({
        query: async (sql) => ({
            rows: sql === "SELECT value" ? [{ value: 7 }] : [],
            rowCount: sql === "SELECT value" ? 1 : null,
        }),
    });
    const gateway = new PostgresDatabaseGateway(pool);
    assert.deepEqual(await gateway.query("BEGIN"), { rows: [], rowCount: 0 });
    assert.deepEqual(await gateway.query("SELECT value"), {
        rows: [{ value: 7 }],
        rowCount: 1,
    });
    assert.deepEqual(await gateway.execute("BEGIN"), { affectedRows: 0 });
    assert.deepEqual(
        await gateway.executeCommand({ option: "DELETE", table: "records" }),
        {
            rows: [],
            rowCount: 0,
        },
    );
    const executor = await createDatabaseExecutor({
        databaseUrl: "postgresql://unused",
        pool,
    });
    assert.deepEqual(await executor.execute("BEGIN"), {
        rows: [],
        rowCount: 0,
    });
});
