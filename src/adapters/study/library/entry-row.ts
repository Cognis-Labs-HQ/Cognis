import type { LibraryEntry } from "./types.js";

export function mapEntry(row: Record<string, unknown>): LibraryEntry {
    return {
        id: String(row.id),
        ...(row.dictionary_key
            ? { dictionaryKey: String(row.dictionary_key) }
            : {}),
        sourceRecordId:
            row.source_record_id === null || row.source_record_id === undefined
                ? undefined
                : String(row.source_record_id),
        displayId:
            row.display_id === null || row.display_id === undefined
                ? undefined
                : Number(row.display_id),
        hidden: row.hidden === true || Number(row.hidden) === 1,
        alwaysShowDefinition:
            row.always_show_definition === true ||
            Number(row.always_show_definition) === 1,
        protected: row.protected === true || Number(row.protected) === 1,
        editable: row.editable !== false && Number(row.editable) !== 0,
        schemaId: String(row.schema_id),
        schemaVersion: Number(row.schema_version),
        layer: String(row.layer),
        language: String(row.language),
        label: String(row.label),
        class:
            row.class === null || row.class === undefined
                ? undefined
                : String(row.class),
        tags: JSON.parse(String(row.tags_json ?? "[]")),
        fields: JSON.parse(String(row.fields_json ?? "{}")),
        references: [],
        scope: String(row.scope) as LibraryEntry["scope"],
        scopeId: String(row.scope_id),
        createdBy: String(row.created_by),
        owners: JSON.parse(String(row.owners_json ?? "[]")),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
        relocatedAt: row.relocated_at ? String(row.relocated_at) : undefined,
    };
}
