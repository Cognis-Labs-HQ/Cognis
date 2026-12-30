import { validateReferenceImage } from "./image-store.js";
import {
    CONTENT_CLASS_PATTERN,
    CONTENT_RECORD_ID_PATTERN,
} from "./identifiers.js";
import { createHash } from "node:crypto";
import { validateGeneratedTransformations } from "./reuse/generated-transformations.js";
import { generatedTransformationCard } from "./ui/reuse/transformations.js";
import { readFile, readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import {
    validateFields,
    validateLibraryMetadataValue,
    validateLibrarySchema,
    validateReferences,
} from "./layers.js";
import type {
    LibraryContentPackManifest,
    LibraryContentPackPlan,
    LibraryContentRecord,
    LibraryEntry,
} from "./types.js";

const VERSION_PATTERN =
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const LICENSE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-.+]*$/;

export function canonicalJson(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
    if (value && typeof value === "object") {
        return `{${Object.entries(value as Record<string, unknown>)
            .sort(([left], [right]) => left.localeCompare(right))
            .map(
                ([key, item]) =>
                    `${JSON.stringify(key)}:${canonicalJson(item)}`,
            )
            .join(",")}}`;
    }
    return JSON.stringify(value);
}

function normalizedSequenceText(value: string): string {
    return value.normalize("NFC").replaceAll(/\s/gu, "");
}

async function readJson(file: string): Promise<unknown> {
    return JSON.parse(await readFile(file, "utf8"));
}

async function resolveInside(root: string, relative: string): Promise<string> {
    if (
        !relative ||
        path.isAbsolute(relative) ||
        relative.includes("\\") ||
        relative.split("/").some((segment) => segment === ".." || !segment)
    )
        throw new Error("pack_path_must_be_relative");
    const resolved = await realpath(path.resolve(root, relative));
    if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`))
        throw new Error("pack_path_outside_root");
    return resolved;
}

function validateManifest(value: unknown): LibraryContentPackManifest {
    const manifest = value as LibraryContentPackManifest;
    if (
        !manifest ||
        !CONTENT_RECORD_ID_PATTERN.test(manifest.id) ||
        !manifest.publisher?.trim() ||
        !VERSION_PATTERN.test(manifest.version) ||
        !manifest.contentRevision?.trim() ||
        !manifest.schema?.trim() ||
        !manifest.content?.trim() ||
        !CONTENT_RECORD_ID_PATTERN.test(manifest.namespace) ||
        !LICENSE_PATTERN.test(manifest.license?.id ?? "")
    ) {
        throw new Error("invalid_content_pack_manifest");
    }
    if (manifest.license.url) {
        const licenseUrl = new URL(manifest.license.url);
        if (licenseUrl.protocol !== "https:")
            throw new Error("invalid_license_url");
    }
    if (
        manifest.pruneOmittedRecords !== undefined &&
        typeof manifest.pruneOmittedRecords !== "boolean"
    ) {
        throw new Error("invalid_content_pack_manifest");
    }
    if (
        manifest.protected !== undefined &&
        typeof manifest.protected !== "boolean"
    )
        throw new Error("invalid_content_pack_manifest");
    if (manifest.metadata !== undefined) {
        if (
            !manifest.metadata ||
            typeof manifest.metadata !== "object" ||
            Array.isArray(manifest.metadata)
        )
            throw new Error("invalid_content_pack_manifest");
        validateLibraryMetadataValue(manifest.metadata);
    }
    return manifest;
}

function parseRecords(value: unknown): LibraryContentRecord[] {
    const records = Array.isArray(value)
        ? value
        : (value as { records?: unknown })?.records;
    if (!Array.isArray(records)) throw new Error("invalid_content_file");
    return records as LibraryContentRecord[];
}

function externalKey(
    manifest: LibraryContentPackManifest,
    recordId: string,
): string {
    return `${manifest.publisher}:${manifest.id}:${recordId}`;
}

export function contentEntryId(
    manifest: LibraryContentPackManifest,
    recordId: string,
): string {
    return createHash("sha256")
        .update(externalKey(manifest, recordId))
        .digest("hex");
}

export function contentRecordHash(
    manifest: LibraryContentPackManifest,
    schema: LibraryContentPackPlan["schema"],
    record: LibraryContentPackPlan["records"][number],
): string {
    return createHash("sha256")
        .update(
            canonicalJson({
                publisher: manifest.publisher,
                packId: manifest.id,
                schemaId: schema.id,
                schemaVersion: schema.version,
                language: schema.language,
                layer: record.layer,
                label: record.label.trim(),
                ...(record.class ? { class: record.class } : {}),
                tags: record.tags ?? [],
                ...(record.editable === false ? { editable: false } : {}),
                ...(record.hidden === true ? { hidden: true } : {}),
                ...(manifest.protected === true ? { protected: true } : {}),
                fields: record.fields ?? {},
                references: record.references ?? [],
                referenceGroups: record.referenceGroups ?? {},
            }),
        )
        .digest("hex");
}

export async function inspectContentPack(
    inputRoot: string,
): Promise<LibraryContentPackPlan> {
    const root = await realpath(inputRoot);
    const manifest = validateManifest(
        await readJson(await resolveInside(root, "manifest.json")),
    );
    const schemaFile = await resolveInside(root, manifest.schema);
    const contentRoot = await resolveInside(root, manifest.content);
    const schema = validateLibrarySchema((await readJson(schemaFile)) as never);
    if (schema.namespace !== manifest.namespace)
        throw new Error("schema_namespace_not_owned");
    const assetsRoot = manifest.assets
        ? await resolveInside(root, manifest.assets)
        : undefined;
    const layerIds = new Set(schema.layers.map(({ id }) => id));
    const records: LibraryContentPackPlan["records"] = [];
    const assets: LibraryContentPackPlan["assets"] = [];
    const digest = createHash("sha256");
    digest.update(canonicalJson(manifest));
    digest.update(canonicalJson(schema));
    for (const layer of (await readdir(contentRoot, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .sort((left, right) => left.name.localeCompare(right.name))) {
        if (!layerIds.has(layer.name)) throw new Error("unknown_content_layer");
        const layerRoot = await resolveInside(contentRoot, layer.name);
        const files = (await readdir(layerRoot, { withFileTypes: true }))
            .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
            .sort((left, right) => left.name.localeCompare(right.name));
        for (const file of files) {
            const raw = await readFile(
                await resolveInside(layerRoot, file.name),
                "utf8",
            );
            digest
                .update(layer.name)
                .update(file.name)
                .update(canonicalJson(JSON.parse(raw)));
            for (const record of parseRecords(JSON.parse(raw))) {
                records.push({ ...record, layer: layer.name });
            }
        }
    }
    await validateContentRecords(
        manifest,
        schema,
        records,
        assets,
        digest,
        assetsRoot,
    );
    validateGeneratedTransformations(schema, records);
    return {
        root,
        manifest,
        schema,
        records,
        assets,
        digest: digest.digest("hex"),
    };
}

async function validateContentRecords(
    manifest: LibraryContentPackManifest,
    schema: LibraryContentPackPlan["schema"],
    records: LibraryContentPackPlan["records"],
    assets: LibraryContentPackPlan["assets"],
    digest: ReturnType<typeof createHash>,
    assetsRoot?: string,
): Promise<void> {
    const recordsById = new Map(records.map((record) => [record.id, record]));
    for (const layer of schema.layers) {
        for (const itemId of layer.grid?.items ?? []) {
            if (itemId === null || typeof itemId === "object") continue;
            const record =
                typeof itemId === "number"
                    ? records.find(
                          (candidate) => candidate.displayId === itemId,
                      )
                    : recordsById.get(itemId);
            if (!record || record.layer !== layer.id) {
                throw new Error("layer_grid_item_not_found");
            }
        }
    }
    const entries = new Map<string, LibraryEntry>();
    for (const record of records) {
        if (
            !CONTENT_RECORD_ID_PATTERN.test(record.id) ||
            !record.id.startsWith(`${manifest.namespace}:`) ||
            !record.label?.trim()
        )
            throw new Error("invalid_content_record");
        if (
            record.class !== undefined &&
            !CONTENT_CLASS_PATTERN.test(record.class)
        )
            throw new Error("invalid_content_class");
        if (
            record.tags !== undefined &&
            (!Array.isArray(record.tags) ||
                record.tags.length > 25 ||
                record.tags.some(
                    (tag) =>
                        typeof tag !== "string" ||
                        !tag.trim() ||
                        tag.length > 100,
                ))
        )
            throw new Error("invalid_content_tags");
        if (
            record.editable !== undefined &&
            typeof record.editable !== "boolean"
        )
            throw new Error("invalid_content_editable");
        if (
            record.displayId !== undefined &&
            (!Number.isSafeInteger(record.displayId) || record.displayId < 0)
        )
            throw new Error("invalid_content_display_id");
        if (record.hidden !== undefined && typeof record.hidden !== "boolean")
            throw new Error("invalid_content_hidden");
        const id = contentEntryId(manifest, record.id);
        if (entries.has(id)) throw new Error("duplicate_content_record");
        validateFields(schema, record.layer, record.fields ?? {});
        const layer = schema.layers.find(({ id }) => id === record.layer)!;
        if (layer.semanticRole === "definition") {
            record.class = "definition";
            record.hidden = true;
        } else if (layer.semanticRole === "orderedLexicalSequence") {
            record.class = layer.id;
        } else if (layer.semanticRole === "particle") {
            record.editable = false;
            record.class ??= "particle";
        }
        for (const field of layer.fields ?? []) {
            const value = record.fields?.[field.id];
            if (
                ![
                    "asset",
                    "assetList",
                    "audio",
                    "audioList",
                    "imageList",
                ].includes(field.type) ||
                value === undefined
            )
                continue;
            const references = Array.isArray(value) ? value : [value];
            if (!references.every((reference) => typeof reference === "string"))
                throw new Error("invalid_asset_reference");
            for (const value of references as string[]) {
                if (!assetsRoot) throw new Error("invalid_asset_reference");
                const asset = await resolveInside(assetsRoot, value);
                if (!(await stat(asset)).isFile())
                    throw new Error("asset_not_file");
                const data = await readFile(asset);
                const extension = path.extname(value).toLowerCase();
                const mediaType =
                    field.type === "audio" || field.type === "audioList"
                        ? (
                              {
                                  ".mp3": "audio/mpeg",
                                  ".ogg": "audio/ogg",
                                  ".wav": "audio/wav",
                                  ".webm": "audio/webm",
                                  ".m4a": "audio/mp4",
                              } as const
                          )[extension]
                        : field.type === "imageList"
                          ? (
                                {
                                    ".png": "image/png",
                                    ".jpg": "image/jpeg",
                                    ".jpeg": "image/jpeg",
                                    ".webp": "image/webp",
                                    ".gif": "image/gif",
                                } as const
                            )[extension]
                          : value.endsWith(".svg")
                            ? "image/svg+xml"
                            : value.endsWith(".json")
                              ? "application/json"
                              : undefined;
                if (!mediaType) throw new Error("unsupported_asset_type");
                if (field.type === "imageList")
                    validateReferenceImage(mediaType, data);
                if (!assets.some(({ path }) => path === value)) {
                    assets.push({
                        path: value,
                        mediaType,
                        data: data.toString("base64"),
                    });
                }
                digest
                    .update(record.id)
                    .update(field.id)
                    .update(value)
                    .update(data);
            }
        }
        entries.set(id, {
            ...record,
            id,
            schemaId: schema.id,
            schemaVersion: schema.version,
            language: schema.language,
            layer: record.layer,
            scope: "global",
            scopeId: "global",
            createdBy: `content-pack:${manifest.id}`,
            protected: manifest.protected === true,
            createdAt: "",
            updatedAt: "",
            references: [],
        });
    }
    for (const record of records) {
        const references = (record.references ?? []).map((reference) => ({
            ...reference,
            entryId: contentEntryId(manifest, reference.entryId),
        }));
        const referenceGroups = Object.fromEntries(
            Object.entries(record.referenceGroups ?? {}).map(
                ([relation, groups]) => [
                    relation,
                    groups.map((group) =>
                        group.map((reference) => ({
                            ...reference,
                            relation,
                            entryId: contentEntryId(
                                manifest,
                                reference.entryId,
                            ),
                        })),
                    ),
                ],
            ),
        );
        validateReferences(
            schema,
            record.layer,
            references,
            entries,
            referenceGroups,
            record.fields,
        );
        const layer = schema.layers.find(({ id }) => id === record.layer)!;
        if (layer.semanticRole === "orderedLexicalSequence") {
            const constituentRelationships = new Set(
                (layer.relationships ?? [])
                    .filter((relationship) => {
                        const target = schema.layers.find(
                            ({ id }) => id === relationship.targetLayer,
                        );
                        return (
                            (target?.semanticRole === "lexicalUnit" ||
                                target?.semanticRole === "particle") &&
                            (relationship.presentationRole === undefined ||
                                relationship.presentationRole === "composition")
                        );
                    })
                    .map(({ id }) => id),
            );
            const constituents = references
                .map((reference) => ({
                    reference,
                    target: entries.get(reference.entryId),
                }))
                .filter(
                    ({ reference, target }) =>
                        target &&
                        constituentRelationships.has(reference.relation),
                )
                .sort(
                    (left, right) =>
                        left.reference.position! - right.reference.position!,
                );
            if (
                !constituents.length ||
                constituents.some(
                    ({ reference }, index) => reference.position !== index,
                ) ||
                normalizedSequenceText(
                    constituents
                        .map(({ reference, target }) =>
                            reference.transformation
                                ? generatedTransformationCard(
                                      target!,
                                      schema,
                                      reference.transformation,
                                  ).label
                                : target!.label,
                        )
                        .join(""),
                ) !== normalizedSequenceText(record.label)
            ) {
                throw new Error("ordered_sequence_content_unresolved");
            }
        }
        if (layer.displayDefinition) {
            const definitionRelations = new Set(
                (layer.relationships ?? [])
                    .filter((relationship) => {
                        const target = schema.layers.find(
                            ({ id }) => id === relationship.targetLayer,
                        );
                        return (
                            target?.semanticRole === "definition" ||
                            target?.semanticRole === "meaning"
                        );
                    })
                    .map(({ id }) => id),
            );
            if (
                !references.some(({ relation }) =>
                    definitionRelations.has(relation),
                )
            )
                throw new Error("display_definition_reference_required");
        }
    }
}
