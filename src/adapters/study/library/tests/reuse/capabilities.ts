import { randomUUID } from "node:crypto";
import type { NamespaceFileClient, StudyAudioCapability } from "@cognis/core";
import type { DatabaseExecutor } from "../../../../../gateways/db/reuse/db-executor.js";

export function createFiles(
    overrides: Partial<NamespaceFileClient> = {},
): NamespaceFileClient {
    const files: NamespaceFileClient = {
        async put() {
            throw new Error("unexpected_file_write");
        },
        async store(actor, data, options) {
            return files.put(actor, randomUUID(), data, options);
        },
        async get() {
            throw new Error("unexpected_file_read");
        },
        async delete() {
            throw new Error("unexpected_file_delete");
        },
        async list() {
            throw new Error("unexpected_file_list");
        },
        ...overrides,
    };
    return files;
}

type MemoryFileOptions = Partial<NamespaceFileClient> & {
    objects?: Map<string, Uint8Array>;
    beforePut?: (...args: Parameters<NamespaceFileClient["put"]>) => void;
};

export function createMemoryFiles({
    objects = new Map<string, Uint8Array>(),
    beforePut,
    ...overrides
}: MemoryFileOptions = {}): NamespaceFileClient {
    return createFiles({
        async get(_actor, key) {
            return objects.get(key) ?? null;
        },
        async put(actor, key, data, options) {
            beforePut?.(actor, key, data, options);
            objects.set(key, data);
            return { key, size: data.byteLength, lastModified: new Date(0) };
        },
        ...overrides,
    });
}

export function createAudioProvider(
    overrides: Pick<
        StudyAudioCapability,
        "supports" | "cacheKey" | "fetchAudio"
    > &
        Partial<StudyAudioCapability>,
): StudyAudioCapability {
    return {
        registerLanguage() {
            throw new Error("unexpected_language_registration");
        },
        registerProvider() {
            throw new Error("unexpected_provider_registration");
        },
        ...overrides,
    };
}

export function createDatabase(
    overrides: Partial<DatabaseExecutor> = {},
): DatabaseExecutor {
    const database: DatabaseExecutor = {
        async ensureTable() {
            throw new Error("unexpected_schema_creation");
        },
        async executeCommand() {
            throw new Error("unexpected_database_command");
        },
        async transaction(operation) {
            return operation(database);
        },
        ...overrides,
    };
    return database;
}
