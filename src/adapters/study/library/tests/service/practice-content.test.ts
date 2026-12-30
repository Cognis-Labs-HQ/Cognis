import assert from "node:assert/strict";
import test from "node:test";
import {
    readPracticeContent,
    resolvePracticeForms,
} from "../../service/practice-content.js";
import { LibraryService } from "../../service/index.js";
import type {
    LibraryEntry,
    LibraryLocation,
    LibrarySchema,
} from "../../types.js";
import {
    mockCharacter,
    mockLanguageSchema,
} from "../fixtures/mock-language.js";

const schema: LibrarySchema = {
    ...mockLanguageSchema,
    transformSets: [
        {
            id: "plural",
            flag: "transform:noun",
            matchTags: ["noun"],
            baseState: "base",
            metadata: { labels: { en: "Noun" } },
            rules: [
                {
                    id: "plural",
                    fromState: "base",
                    toState: "plural",
                    removeSuffix: "",
                    append: "s",
                    metadata: { labels: { en: "Plural" } },
                },
            ],
        },
    ],
};

function record(
    id: string,
    scope: LibraryEntry["scope"],
    scopeId: string,
    label: string,
): LibraryEntry {
    return {
        ...mockCharacter(id, label),
        scope,
        scopeId,
        tags: ["noun", "transform:noun"],
        fields: { pronunciation: [label] },
    };
}

test("practice resolves only authorized scopes, reads live changes, and uses canonical suffix forms", async () => {
    let member = true;
    let revokeOnRead = false;
    const records = [
        record("global", "global", "global", "book"),
        record("mine", "user", "alice", "dog"),
        record("other", "user", "bob", "secret"),
        record("class", "class", "class-one", "tree"),
        record("unrelated", "class", "class-two", "private"),
    ];
    const locations: LibraryLocation[] = [];
    const library = new LibraryService(
        {
            saveSchema: async () => {},
            list: async (location: LibraryLocation) => {
                locations.push(location);
                if (revokeOnRead && location.scope === "class") member = false;
                return records.filter(
                    (entry) =>
                        entry.scope === location.scope &&
                        entry.scopeId === location.scopeId,
                );
            },
        } as never,
        {
            canRead: async (id, accountId) =>
                id === "class-one" && accountId === "alice" && member,
            canWrite: async () => false,
            listReadable: async (accountId, _role, language) => {
                assert.equal(language, schema.language);
                return accountId === "alice" && member ? ["class-one"] : [];
            },
        },
    );
    await library.registerSchema(schema);
    const actor = { accountId: "alice", role: "user" as const };
    const first = await readPracticeContent(actor, schema.id, library);
    const supplied = resolvePracticeForms(
        schema.id,
        [{ id: "bundled", label: "stone", tags: ["noun", "transform:noun"] }],
        library,
    );
    assert.equal(supplied.bundled[0].value, "stones");
    assert.deepEqual(
        first.entries.map((entry) => entry.id),
        ["global", "mine", "class"],
    );
    assert.equal(first.transformations.mine[0].value, "dogs");
    assert.equal(first.transformations.class[0].value, "trees");
    assert.equal(first.transformations.other, undefined);
    records[1].label = "bird";
    assert.equal(
        (await readPracticeContent(actor, schema.id, library)).transformations
            .mine[0].value,
        "birds",
    );
    const second = await readPracticeContent(
        { accountId: "bob", role: "user" },
        schema.id,
        library,
    );
    assert.deepEqual(
        second.entries.map((entry) => entry.id),
        ["global", "other"],
    );
    revokeOnRead = true;
    const revoked = await readPracticeContent(actor, schema.id, library);
    assert.deepEqual(
        revoked.entries.map((entry) => entry.id),
        ["global", "mine"],
    );
    assert.equal(revoked.transformations.class, undefined);
    assert.ok(!locations.some((location) => location.scopeId === "class-two"));
    await assert.rejects(
        readPracticeContent(
            { accountId: "", role: "user" },
            schema.id,
            library,
        ),
        /invalid_practice_actor/,
    );
});
