import assert from "node:assert/strict";
import test from "node:test";
import type {
    StructuredDatabaseSelectCommand,
    StructuredDatabaseDeleteCommand,
} from "../../../../../gateways/db/reuse/db-command.js";
import { LibraryStore } from "../../store.js";
import type { DatabaseExecutor } from "../../../../../gateways/db/reuse/db-executor.js";

test("listing cards hydrates ordered and grouped references with one batch per edge kind", async () => {
    const commands: object[] = [];
    const database: DatabaseExecutor = {
        ensureTable: async () => {},
        transaction: async (operation) => operation(database),
        executeCommand: async (command) => {
            commands.push(command);
            if (command.table === "study_library_entries")
                return {
                    rows: Array.from({ length: 100 }, (_, index) => ({
                        id: `card-${index}`,
                        fields_json: "{}",
                        tags_json: "[]",
                    })),
                };
            return {
                rows: [
                    {
                        source_entry_id: "card-0",
                        target_entry_id: "first",
                        relation: "reading",
                        group_index: 0,
                        position: 0,
                    },
                    {
                        source_entry_id: "card-0",
                        target_entry_id: "second",
                        relation: "reading",
                        group_index: 0,
                        position: 1,
                    },
                    {
                        source_entry_id: "card-1",
                        target_entry_id: "word",
                        relation: "spelling",
                        group_index: -1,
                        position: 0,
                        transformation_json: '{"form":"polite"}',
                    },
                ].filter(
                    (row) =>
                        row.group_index >= 0 ===
                        (command.table === "study_library_reference_groups"),
                ),
            };
        },
    };
    const entries = await new LibraryStore(database).list({
        scope: "global",
        scopeId: "global",
    });
    assert.equal(commands.length, 3);
    assert.equal(entries.length, 100);
    assert.deepEqual(
        entries[0].referenceGroups?.reading[0].map((value) => value.entryId),
        ["first", "second"],
    );
    assert.deepEqual(entries[1].references?.[0].transformation, {
        form: "polite",
    });
    await new LibraryStore(database).list(
        { scope: "global", scopeId: "global" },
        { entryIds: ["card-0", "card-1"] },
    );
    assert.deepEqual((commands[3] as { where: object[] }).where.at(-1), {
        column: "id",
        operator: "IN",
        value: ["card-0", "card-1"],
    });
});

test("saving dictionary results removes expired cache rows before upserting", async () => {
    const commands: object[] = [];
    const database: DatabaseExecutor = {
        ensureTable: async () => {},
        transaction: async (operation) => operation(database),
        executeCommand: async (command) => {
            commands.push(command);
            return { rows: [] };
        },
    };
    await new LibraryStore(database).saveDictionaryCache("query", {
        value: [],
        probedAt: Date.now(),
        publishedAt: Date.now(),
        expiresAt: Date.now() + 86400000,
    });
    const cleanup = commands[0] as {
        option: string;
        table: string;
        where: { column: string; operator: string; value: string }[];
    };
    assert.equal(cleanup.option, "DELETE");
    assert.equal(cleanup.table, "study_library_dictionary_cache");
    assert.equal(cleanup.where[0].column, "expires_at");
    assert.equal(cleanup.where[0].operator, "<=");
    assert.ok(Number.isFinite(Date.parse(cleanup.where[0].value)));
});

test("dictionary cache evicts the oldest expiring rows in bounded batches", async () => {
    const commands: Parameters<DatabaseExecutor["executeCommand"]>[0][] = [];
    const evicted = Array.from({ length: 128 }, (_, index) => `old-${index}`);
    const database: DatabaseExecutor = {
        ensureTable: async () => {},
        transaction: async (operation) => operation(database),
        executeCommand: async (command) => {
            commands.push(command);
            if (command.option === "SELECT" && command.count)
                return { rows: [{ cnt: 1153 }] };
            if (command.option === "SELECT" && command.limit === 128)
                return { rows: evicted.map((key) => ({ cache_key: key })) };
            if (command.option === "SELECT" && command.limit === 1)
                return { rows: [{ cache_key: "old-final" }] };
            return { rows: [] };
        },
    };
    const now = Date.now();
    await new LibraryStore(database).saveDictionaryCache("current", {
        value: [],
        probedAt: now,
        publishedAt: now,
        expiresAt: now + 86400000,
    });
    const evictionReads = commands.filter(
        (command): command is StructuredDatabaseSelectCommand =>
            command.option === "SELECT" && command.limit !== undefined,
    );
    assert.deepEqual(
        evictionReads.map(({ limit }) => limit),
        [128, 1],
    );
    assert.deepEqual(evictionReads[0].where, [
        { column: "cache_key", operator: "!=", value: "current" },
    ]);
    assert.deepEqual(evictionReads[0].orderBy, [
        { column: "expires_at", direction: "ASC" },
        { column: "cache_key", direction: "ASC" },
    ]);
    const evictionWrites = commands.filter(
        (command): command is StructuredDatabaseDeleteCommand =>
            command.option === "DELETE" && command.where?.[0].operator === "IN",
    );
    assert.deepEqual(
        evictionWrites.map((command) => command.where?.[0].value),
        [evicted, ["old-final"]],
    );
});

test("dictionary cache writes stay ordered after a rejected write", async () => {
    const firstTransactionStarted = Promise.withResolvers<void>();
    const firstTransactionReleased = Promise.withResolvers<void>();
    const writeFailure = new Error("dictionary cache write failed");
    const transactionOrder: string[] = [];
    let transactionCount = 0;
    const database: DatabaseExecutor = {
        ensureTable: async () => {},
        transaction: async (operation) => {
            if (++transactionCount === 1) {
                transactionOrder.push("first started");
                firstTransactionStarted.resolve();
                await firstTransactionReleased.promise;
                transactionOrder.push("first rejected");
                throw writeFailure;
            }
            transactionOrder.push("second started");
            return operation(database);
        },
        executeCommand: async () => ({ rows: [] }),
    };
    const store = new LibraryStore(database);
    const timestamp = Date.UTC(2026, 11, 3);
    const snapshot = {
        value: [],
        probedAt: timestamp,
        publishedAt: timestamp,
        expiresAt: timestamp + 60_000,
    };
    const firstWrite = assert.rejects(
        store.saveDictionaryCache("first", snapshot),
        writeFailure,
    );
    await firstTransactionStarted.promise;
    const secondWrite = store.saveDictionaryCache("second", snapshot);
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.deepEqual(transactionOrder, ["first started"]);
    firstTransactionReleased.resolve();
    await Promise.all([firstWrite, secondWrite]);
    assert.deepEqual(transactionOrder, [
        "first started",
        "first rejected",
        "second started",
    ]);
});
