import type {
    LibraryActor,
    LibraryCapability,
    LibraryPracticeContent,
    LibraryPracticeRecord,
} from "../contracts.js";
import { transformationPathways } from "../ui/reuse/transformations.js";

/** Resolve only records in the requested schema and ordinary Library ACL. */
export async function readPracticeContent(
    actor: LibraryActor,
    schemaId: string,
    library: Pick<LibraryCapability, "locations" | "list" | "getSchema">,
): Promise<LibraryPracticeContent> {
    if (
        !actor ||
        typeof actor.accountId !== "string" ||
        !actor.accountId.trim() ||
        !["user", "teacher", "moderator", "admin", "owner"].includes(
            actor.role,
        ) ||
        typeof schemaId !== "string" ||
        !schemaId.trim()
    )
        throw new Error("invalid_practice_actor");
    const schema = library.getSchema(schemaId);
    if (!schema) throw new Error("schema_not_found");
    const { readable } = await library.locations(actor, schema.language);
    const entries = (
        await Promise.all(
            readable.map((location) =>
                library.list(actor, location, { schemaId }),
            ),
        )
    ).flat();
    // A class may be revoked during the read. Never return its snapshot after
    // the authorization boundary changes.
    const current = await library.locations(actor, schema.language);
    const allowed = new Set(
        current.readable.map((location) => JSON.stringify(location)),
    );
    const visible = entries.filter((entry) =>
        allowed.has(
            JSON.stringify({ scope: entry.scope, scopeId: entry.scopeId }),
        ),
    );
    return {
        entries: visible,
        transformations: resolvePracticeForms(schemaId, visible, library),
    };
}

/** Use the same host resolver for bundled public content and live practice. */
export function resolvePracticeForms(
    schemaId: string,
    records: readonly LibraryPracticeRecord[],
    library: Pick<LibraryCapability, "getSchema">,
): LibraryPracticeContent["transformations"] {
    if (
        !Array.isArray(records) ||
        records.some(
            (entry) =>
                !entry ||
                typeof entry.id !== "string" ||
                typeof entry.label !== "string",
        )
    )
        throw new Error("invalid_practice_records");
    const schema = library.getSchema(schemaId);
    if (!schema) throw new Error("schema_not_found");
    const versions = new Map([[schema.version, schema]]);
    const transformations: LibraryPracticeContent["transformations"] =
        Object.create(null);
    for (const entry of records) {
        if (entry.hidden) continue;
        const schemaVersion = entry.schemaVersion ?? schema.version;
        if (!versions.has(schemaVersion)) {
            const registered = library.getSchema(schemaId, schemaVersion);
            if (registered) versions.set(schemaVersion, registered);
        }
        const version = versions.get(schemaVersion);
        if (!version) continue;
        const generated = transformationPathways(entry, version).flatMap(
            ({ set, nodes }) =>
                nodes
                    .filter((node) => node.depth > 0)
                    .map((node) => ({
                        setId: set.id,
                        path: node.path,
                        value: node.value,
                        pronunciation: node.pronunciation,
                        state: node.state,
                    })),
        );
        if (generated.length) transformations[entry.id] = generated;
    }
    return transformations;
}
