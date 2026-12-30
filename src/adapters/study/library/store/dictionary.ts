import type { LibraryStore } from "../store.js";
import type { DatabaseExecutor } from "../../../../gateways/db/reuse/db-executor.js";
import type { LibraryDictionaryResult } from "../service/dictionary.js";
import type { LibraryEntryInput, LibraryLocation } from "../types.js";

export async function findDictionaryMatches(
    db: DatabaseExecutor,
    schemaId: string,
    locations: LibraryLocation[],
    results: LibraryDictionaryResult[],
) {
    const requested = new Map(
        results.map((result) => [result.dictionarySource?.resultKey, result]),
    );
    const matches = new Map<string, string>();
    for (const { scope, scopeId } of locations) {
        const keys = [...requested.keys()].filter((key): key is string =>
            Boolean(key && !matches.has(key)),
        );
        if (!keys.length) break;
        const { rows } = await db.executeCommand({
            option: "SELECT",
            table: "study_library_entries",
            columns: ["id", "dictionary_key", "layer", "label", "hidden"],
            where: [
                { column: "scope", value: scope },
                { column: "scope_id", value: scopeId ?? scope },
                { column: "schema_id", value: schemaId },
                { column: "dictionary_key", operator: "IN", value: keys },
            ],
        });
        for (const row of rows ?? []) {
            const key = String(row.dictionary_key);
            const result = requested.get(key);
            if (
                result &&
                !Number(row.hidden) &&
                row.layer === result.layer &&
                String(row.label).normalize("NFKC").trim() ===
                    result.label?.normalize("NFKC").trim()
            )
                matches.set(key, String(row.id));
        }
    }
    return matches;
}

export async function verifiedDictionaryKey(
    store: Pick<LibraryStore, "dictionaryCache">,
    input: LibraryEntryInput,
) {
    const source = input.dictionarySource;
    if (!source) return null;
    const valid = (key: string) =>
        typeof key === "string" && /^[a-f0-9]{64}$/.test(key);
    if (!valid(source.cacheKey) || !valid(source.resultKey)) return null;
    const cached = await store.dictionaryCache(source.cacheKey);
    return cached?.value.some(
        (result) =>
            result.dictionarySource?.resultKey === source.resultKey &&
            result.schemaId === input.schemaId &&
            result.layer === input.layer &&
            result.label?.normalize("NFKC").trim() ===
                input.label.normalize("NFKC").trim(),
    )
        ? source.resultKey
        : null;
}
