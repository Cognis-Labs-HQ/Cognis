import type { AccessRole } from "@cognis/core";
import type {
    LibraryAsset,
    LibraryReferenceInput,
    LibraryContentPackPlan,
    LibraryContentPackReceipt,
    LibraryEntry,
    LibraryEntryInput,
    LibraryEntryFilters,
    LibraryFormContribution,
    LibraryLocation,
    DictionaryQuery,
    LibraryLookupProvider,
    LibraryLookupSuggestion,
    LibraryMetadata,
    LibraryPushRequest,
    LibraryResolutionProposal,
    LibrarySchema,
} from "./types.js";

export interface LibraryActor {
    accountId: string;
    role: AccessRole;
}

export interface LibraryClassAccess {
    canRead(
        classId: string,
        accountId: string,
        role: AccessRole,
    ): Promise<boolean>;
    canWrite(
        classId: string,
        accountId: string,
        role: AccessRole,
    ): Promise<boolean>;
    listReadable?(
        accountId: string,
        role: AccessRole,
        language?: string,
    ): Promise<string[]>;
    listWritable?(
        accountId: string,
        role: AccessRole,
        language?: string,
    ): Promise<string[]>;
}

export type LibraryContentNotifier = (input: {
    entryCount: number;
    language?: string;
}) => Promise<void>;

export type LibraryPracticeRecord = Pick<
    LibraryEntry,
    "id" | "label" | "fields" | "tags" | "class" | "hidden"
> & { schemaVersion?: number };

export interface LibraryPracticeContent {
    entries: LibraryEntry[];
    transformations: Record<
        string,
        Array<{
            setId: string;
            path: string[];
            value: string;
            pronunciation: string;
            state: string;
        }>
    >;
}

/** Public surface used by language modules during their bootstrap. */
export interface LibraryProviderCapability {
    readonly transformationModel: "generated";
    /** Resolve supplied base content against the registered canonical schema. */
    resolvePracticeForms(
        schemaId: string,
        records: readonly LibraryPracticeRecord[],
    ): LibraryPracticeContent["transformations"];
    /** Read current authorized Study records and generated forms for private practice. */
    readPracticeContent(
        actor: LibraryActor,
        schemaId: string,
    ): Promise<LibraryPracticeContent>;
    /** Validate a provider pack against the installed contract without mutating storage. */
    inspectContentPack(root: string): Promise<LibraryContentPackPlan>;
    ingestContentPack(root: string): Promise<LibraryContentPackReceipt>;
    /** Remove provider records and dependent cards transactionally during uninstall. */
    deleteContentPack(root: string): Promise<void>;
    registerConstructor(contribution: LibraryFormContribution): () => void;
    /** Register enrichment such as provider-sourced stroke patterns for a label. */
    registerLookupProvider(provider: LibraryLookupProvider): () => void;
}

export interface LibraryCapability {
    stagePush(
        actor: LibraryActor,
        requestId: string,
        entry: LibraryEntryInput,
    ): Promise<LibraryPushRequest>;
    readonly images: {
        discard(
            actor: LibraryActor,
            value: string,
        ): Promise<{ discarded: boolean }>;
        upload(
            actor: LibraryActor,
            mediaType: string,
            data: Uint8Array,
        ): Promise<{ value: string }>;
        read(
            actor: LibraryActor,
            entryId: string,
            fieldId: string,
            index: number,
            staged?: boolean,
        ): Promise<{ mediaType: string; data: Buffer }>;
    };
    registerSchema(schema: LibrarySchema): Promise<void>;
    registerLookupProvider(provider: LibraryLookupProvider): () => void;
    listLookupProviders(input: {
        schemaId: string;
        schemaVersion?: number;
        layer: string;
    }): Array<{ id: string; metadata: LibraryMetadata; searchable?: boolean }>;
    searchableProviders(language?: string): Array<{
        id: string;
        metadata: LibraryMetadata;
        schemaId: string;
        layers: string[];
    }>;
    searchDictionary(
        input: DictionaryQuery,
        actor?: LibraryActor,
    ): Promise<{
        query: string;
        cached: boolean;
        cachedAt: string;
        results: import("./service/dictionary.js").LibraryDictionaryResult[];
    }>;
    registerFormContribution(contribution: LibraryFormContribution): () => void;
    listFormContributions(): LibraryFormContribution[];
    listSchemas(): LibrarySchema[];
    locations(
        actor: LibraryActor,
        language?: string,
    ): Promise<{
        readable: LibraryLocation[];
        writable: LibraryLocation[];
    }>;
    getSchema(id: string, version?: number): LibrarySchema | null;
    inspectContentPack(root: string): Promise<LibraryContentPackPlan>;
    ingestContentPack(root: string): Promise<LibraryContentPackReceipt>;
    /** Remove provider records and dependent cards transactionally during uninstall. */
    deleteContentPack(root: string): Promise<void>;
    readContentPackAsset(
        publisher: string,
        packId: string,
        version: string,
        assetPath: string,
    ): Promise<LibraryAsset | null>;
    list(
        actor: LibraryActor,
        location: LibraryLocation,
        filters?: LibraryEntryFilters,
    ): Promise<LibraryEntry[]>;
    importEntries(
        actor: LibraryActor,
        location: LibraryLocation,
        document: unknown,
    ): Promise<{ entries: LibraryEntry[]; ids: Record<string, string> }>;
    read(actor: LibraryActor, entryId: string): Promise<LibraryEntry | null>;
    viewedEntryIds(actor: LibraryActor): Promise<string[]>;
    markEntriesViewed(
        actor: LibraryActor,
        entryIds: readonly string[],
    ): Promise<void>;
    uploadAudio(
        actor: LibraryActor,
        mediaType: string,
        data: Uint8Array,
    ): Promise<{ value: string }>;
    readAudio(
        actor: LibraryActor,
        entryId: string,
        fieldId: string,
        transformation?: LibraryReferenceInput["transformation"],
        refresh?: boolean,
    ): Promise<{ mediaType: string; data: Buffer }>;
    create(
        actor: LibraryActor,
        location: LibraryLocation,
        input: LibraryEntryInput,
    ): Promise<LibraryEntry>;
    update(
        actor: LibraryActor,
        entryId: string,
        input: LibraryEntryInput,
    ): Promise<LibraryEntry>;
    planDeletion(
        actor: LibraryActor,
        entryIds: readonly string[],
    ): Promise<{
        entryIds: readonly string[];
        entries: readonly { id: string; label: string }[];
    }>;
    deleteEntries(
        actor: LibraryActor,
        entryIds: readonly string[],
        blacklistContentHashes: boolean,
    ): Promise<readonly string[]>;
    resolve(
        actor: LibraryActor,
        location: LibraryLocation,
        input: Pick<
            LibraryEntryInput,
            "schemaId" | "schemaVersion" | "layer" | "label"
        >,
    ): Promise<LibraryResolutionProposal[]>;
    localizeDefinition(
        request: import("./types.js").LibraryDefinitionLocalizationRequest,
    ): Promise<{
        translations: Record<string, string>;
        missingLanguages: string[];
    }>;
    lookup(
        providerId: string,
        input: Pick<
            LibraryEntryInput,
            "schemaId" | "schemaVersion" | "layer" | "label"
        >,
    ): Promise<LibraryLookupSuggestion[]>;
    trace(
        actor: LibraryActor,
        entryId: string,
    ): Promise<{
        entry: LibraryEntry;
        references: LibraryEntry[];
        usedBy: LibraryEntry[];
    }>;
    requestPush(
        actor: LibraryActor,
        entryId: string,
        destination: LibraryLocation,
    ): Promise<LibraryPushRequest>;
    merge(
        actor: LibraryActor,
        entryId: string,
        input: LibraryEntryInput,
    ): Promise<{ entry: LibraryEntry; request?: LibraryPushRequest }>;
    requestUpdate(
        actor: LibraryActor,
        entryId: string,
        proposedEntry: LibraryEntryInput,
    ): Promise<LibraryPushRequest>;
    listPushRequests(
        actor: LibraryActor,
        status?: LibraryPushRequest["status"],
    ): Promise<LibraryPushRequest[]>;
    reviewPush(
        actor: LibraryActor,
        requestId: string,
        decision: "approved" | "rejected",
    ): Promise<LibraryPushRequest>;
    withdrawPush(
        actor: LibraryActor,
        requestId: string,
    ): Promise<LibraryPushRequest>;
    moveToPersonal(
        actor: LibraryActor,
        entryId: string,
    ): Promise<LibraryPushRequest>;
    relocate(
        actor: LibraryActor,
        entryId: string,
        destination: LibraryLocation,
    ): Promise<{ entry: LibraryEntry } | { request: LibraryPushRequest }>;
}
