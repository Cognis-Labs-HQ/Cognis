import type { LibraryService } from "../service/index.js";
import assert from "node:assert/strict";
import test from "node:test";
import {
    createAuthContext,
    RequestRecorder,
    ResponseRecorder,
} from "../../../../api/tests/reuse/route-test-helpers.js";
import { createLibraryRoutes } from "../routes/index.js";

const schemas = [
    {
        id: "mock-language",
        version: 1,
        language: "X-Mock",
        label: "Mock Language",
        layers: [],
    },
    { id: "german", version: 1, language: "de", label: "German", layers: [] },
    {
        id: "private-use",
        version: 1,
        language: "X-Test",
        label: "Test Language",
        layers: [],
    },
];

async function request(path: string, token = "learner") {
    const route = createLibraryRoutes(
        { listSchemas: () => schemas } as never,
        createAuthContext(
            new Map([["learner", { sub: "alice", role: "user" }]]),
        ) as never,
    );
    const response = new ResponseRecorder();
    await route(
        new RequestRecorder({ method: "GET", token }) as never,
        response as never,
        new URL(`http://localhost${path}`),
    );
    return {
        status: response.statusCode,
        body: JSON.parse(response.payload),
    };
}

test("schema route returns only the requested BCP-47 language", async () => {
    const result = await request(
        "/api/v1/study/library/schemas?language=X-Mock",
    );
    assert.equal(result.status, 200);
    assert.deepEqual(
        result.body.data.map((schema: { id: string }) => schema.id),
        ["mock-language"],
    );
});

test("schema route rejects malformed language codes", async () => {
    const result = await request(
        "/api/v1/study/library/schemas?language=not_a_language",
    );
    assert.equal(result.status, 400);
    assert.equal(result.body.error.code, "invalid_language");
});

test("schema route supports private-use BCP-47 languages", async () => {
    const result = await request(
        "/api/v1/study/library/schemas?language=x-test",
    );
    assert.equal(result.status, 200);
    assert.deepEqual(
        result.body.data.map((schema: { id: string }) => schema.id),
        ["private-use"],
    );
});

test("schema route rejects unauthorized requests", async () => {
    const result = await request(
        "/api/v1/study/library/schemas?language=x-mock",
        "",
    );
    assert.equal(result.status, 401);
    assert.equal(result.body.error.code, "unauthorized");
});

test("viewed-entry routes read and update the authenticated user's cache", async () => {
    const calls: Array<{ accountId: string; entryIds: readonly string[] }> = [];
    const route = createLibraryRoutes(
        {
            viewedEntryIds: async (
                ...[actor]: Parameters<LibraryService["viewedEntryIds"]>
            ) => (actor.accountId === "alice" ? ["entry-a"] : []),
            markEntriesViewed: async (
                ...[actor, entryIds]: Parameters<
                    LibraryService["markEntriesViewed"]
                >
            ) => {
                calls.push({ accountId: actor.accountId, entryIds });
            },
        } as never,
        createAuthContext(
            new Map([["learner", { sub: "alice", role: "user" }]]),
        ) as never,
    );
    const getResponse = new ResponseRecorder();
    await route(
        new RequestRecorder({ method: "GET", token: "learner" }) as never,
        getResponse as never,
        new URL("http://localhost/api/v1/study/library/viewed-entries"),
    );
    assert.deepEqual(JSON.parse(getResponse.payload).data, ["entry-a"]);

    const putResponse = new ResponseRecorder();
    await route(
        new RequestRecorder({
            method: "PUT",
            token: "learner",
            body: JSON.stringify({ entryIds: ["entry-b"] }),
        }) as never,
        putResponse as never,
        new URL("http://localhost/api/v1/study/library/viewed-entries"),
    );
    assert.equal(putResponse.statusCode, 200);
    assert.deepEqual(calls, [{ accountId: "alice", entryIds: ["entry-b"] }]);
});

test("visibility requests can be withdrawn by their submitter", async () => {
    let withdrawn = "";
    const route = createLibraryRoutes(
        {
            withdrawPush: async (
                ...[_actor, requestId]: Parameters<
                    LibraryService["withdrawPush"]
                >
            ) => {
                withdrawn = requestId;
                return { id: requestId, status: "withdrawn" };
            },
        } as never,
        createAuthContext(
            new Map([["learner", { sub: "alice", role: "user" }]]),
        ) as never,
    );
    const response = new ResponseRecorder();
    await route(
        new RequestRecorder({ method: "DELETE", token: "learner" }) as never,
        response as never,
        new URL(
            "http://localhost/api/v1/study/library/push-requests/request-1",
        ),
    );
    assert.equal(response.statusCode, 200);
    assert.equal(withdrawn, "request-1");
    assert.equal(JSON.parse(response.payload).data.status, "withdrawn");
});

test("push request dispatch accepts either body and prioritizes a proposed edit", async () => {
    const calls: unknown[][] = [];
    const route = createLibraryRoutes(
        {
            requestPush: async (
                ...args: Parameters<LibraryService["requestPush"]>
            ) => {
                calls.push(["push", ...args]);
                return { id: "promotion" };
            },
            requestUpdate: async (
                ...args: Parameters<LibraryService["requestUpdate"]>
            ) => {
                calls.push(["update", ...args]);
                return { id: "edit" };
            },
        } as never,
        createAuthContext(
            new Map([["learner", { sub: "alice", role: "user" }]]),
        ) as never,
    );
    const actor = { accountId: "alice", role: "user" };
    const entryId = "entry-a";
    const destination = { scope: "global" };
    const proposedEntry = {
        schemaId: "mock-language",
        layer: "words",
        label: "word",
    };
    for (const { body, expected } of [
        { body: { entryId, destination }, expected: "promotion" },
        { body: { entryId, proposedEntry }, expected: "edit" },
        { body: { entryId, destination, proposedEntry }, expected: "edit" },
    ]) {
        const response = new ResponseRecorder();
        await route(
            new RequestRecorder({
                method: "POST",
                token: "learner",
                body: JSON.stringify(body),
            }) as never,
            response as never,
            new URL("http://localhost/api/v1/study/library/push-requests"),
        );
        assert.equal(response.statusCode, 201);
        assert.equal(JSON.parse(response.payload).data.id, expected);
    }
    assert.deepEqual(calls, [
        ["push", actor, entryId, destination],
        ["update", actor, entryId, proposedEntry],
        ["update", actor, entryId, proposedEntry],
    ]);
});

test("entry deletion passes validated selections to the Library capability", async () => {
    let request:
        | {
              actor: { accountId: string; role: string };
              entryIds: readonly string[];
              blacklistContentHashes: boolean;
          }
        | undefined;
    const route = createLibraryRoutes(
        {
            deleteEntries: async (
                ...[actor, entryIds, blacklistContentHashes]: Parameters<
                    LibraryService["deleteEntries"]
                >
            ) => {
                request = { actor, entryIds, blacklistContentHashes };
                return [...entryIds, "dependent"];
            },
        } as never,
        createAuthContext(
            new Map([["admin", { sub: "ada", role: "admin" }]]),
        ) as never,
    );
    const response = new ResponseRecorder();
    await route(
        new RequestRecorder({
            method: "DELETE",
            token: "admin",
            body: JSON.stringify({
                entryIds: ["one", "two"],
                blacklistContentHashes: true,
            }),
        }) as never,
        response as never,
        new URL("http://localhost/api/v1/study/library/entries"),
    );

    assert.equal(response.statusCode, 200);
    assert.deepEqual(request, {
        actor: { accountId: "ada", role: "admin" },
        entryIds: ["one", "two"],
        blacklistContentHashes: true,
    });
    assert.deepEqual(JSON.parse(response.payload).data, {
        deleted: 3,
        entryIds: ["one", "two", "dependent"],
    });
});

test("asset route keeps authenticated package bytes out of shared caches", async () => {
    const route = createLibraryRoutes(
        {
            readContentPackAsset: async () => ({
                mediaType: "image/svg+xml",
                data: Buffer.from("<svg/>"),
            }),
        } as never,
        createAuthContext(
            new Map([["learner", { sub: "alice", role: "user" }]]),
        ) as never,
    );
    const response = new ResponseRecorder();
    await route(
        new RequestRecorder({ method: "GET", token: "learner" }) as never,
        response as never,
        new URL(
            "http://localhost/api/v1/study/library/assets/Publisher/pack/1.0.0/strokes/a.svg",
        ),
    );

    assert.equal(response.statusCode, 200);
    assert.equal(response.headers["content-type"], "image/svg+xml");
    assert.equal(response.headers["cache-control"], "private, no-store");
    assert.equal(response.headers["content-length"], "6");
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.equal(
        response.headers["content-security-policy"],
        "sandbox; default-src 'none'",
    );
    assert.equal(response.payload, "<svg/>");
});

test("Library browser resolves labels from localized schema metadata", async () => {
    const { readFile } = await import("node:fs/promises");
    const source = await readFile(
        new URL("../ui/app/layer-cards.js", import.meta.url),
        "utf8",
    );
    const presentationSource = await readFile(
        new URL("../ui/app/presentation.js", import.meta.url),
        "utf8",
    );
    assert.match(
        source,
        /localizedLabel\(\s*schema\.metadata,\s*schema\.language,?\s*\)/,
    );
    assert.match(
        source,
        /localizedLabel\(\s*layer\.metadata,\s*schema\.language,?\s*\)/,
    );
    assert.match(presentationSource, /parseLanguageCode\(language\)/);
    assert.match(
        presentationSource,
        /import \{ parseLanguageCode \} from "\/static\/gateways\/study\/language\.js"/,
    );
});

test("packaged audio remains behind authenticated entry access", async () => {
    let requestedEntry = "";
    let requestedField = "";
    const route = createLibraryRoutes(
        {
            readAudio: async (
                ...[_actor, entryId, fieldId]: Parameters<
                    LibraryService["readAudio"]
                >
            ) => {
                requestedEntry = entryId;
                requestedField = fieldId;
                return { mediaType: "audio/mpeg", data: Buffer.from("audio") };
            },
        } as never,
        createAuthContext(
            new Map([["learner", { sub: "alice", role: "user" }]]),
        ) as never,
    );
    const response = new ResponseRecorder();
    await route(
        new RequestRecorder({ method: "GET", token: "learner" }) as never,
        response as never,
        new URL(
            "http://localhost/api/v1/study/library/entries/character-a/audio/audio",
        ),
    );
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers["content-type"], "audio/mpeg");
    assert.equal(response.headers["cache-control"], "private, no-cache");
    assert.equal(response.headers["content-length"], "5");
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.equal(response.headers["content-security-policy"], undefined);
    assert.equal(response.payload, "audio");
    assert.equal(requestedEntry, "character-a");
    assert.equal(requestedField, "audio");
});

test("entry update delegates validated identity to the Library capability", async () => {
    let updatedId = "";
    const entry = {
        schemaId: "mock-language",
        schemaVersion: 1,
        layer: "words",
        label: "updated",
        fields: { reading: "spoken" },
        references: [],
    };
    const route = createLibraryRoutes(
        {
            update: async (
                ...[_actor, entryId, input]: Parameters<
                    LibraryService["update"]
                >
            ) => {
                updatedId = entryId;
                return { id: entryId, ...input };
            },
        } as never,
        createAuthContext(
            new Map([["admin", { sub: "ada", role: "admin" }]]),
        ) as never,
    );
    const response = new ResponseRecorder();
    await route(
        new RequestRecorder({
            method: "PUT",
            token: "admin",
            body: JSON.stringify({ entry }),
        }) as never,
        response as never,
        new URL("http://localhost/api/v1/study/library/entries/entry-1"),
    );
    assert.equal(response.statusCode, 200);
    assert.equal(updatedId, "entry-1");
    assert.equal(JSON.parse(response.payload).data.label, "updated");
});

test("malformed lookup is rejected before calling the provider", async () => {
    let invoked = false;
    const route = createLibraryRoutes(
        {
            lookup: async () => {
                invoked = true;
            },
        } as never,
        createAuthContext(
            new Map([["admin", { sub: "admin", role: "admin" }]]),
        ) as never,
    );
    const response = new ResponseRecorder();
    await route(
        new RequestRecorder({
            method: "POST",
            token: "admin",
            body: "{}",
        }) as never,
        response as never,
        new URL("http://localhost/api/v1/study/library/lookup"),
    );
    assert.equal(response.statusCode, 400);
    assert.equal(
        JSON.parse(response.payload).error.code,
        "invalid_lookup_request",
    );
    assert.equal(invoked, false);
});

test("unexpected persistence failures return a generic server error", async () => {
    const route = createLibraryRoutes(
        {
            lookup: async () => {
                throw new Error(
                    'duplicate key value violates unique constraint "private_index"',
                );
            },
        } as never,
        createAuthContext(
            new Map([["admin", { sub: "admin", role: "admin" }]]),
        ) as never,
    );
    const response = new ResponseRecorder();
    await route(
        new RequestRecorder({
            method: "POST",
            token: "admin",
            body: JSON.stringify({
                providerId: "dictionary",
                entry: { schemaId: "test", layer: "words", label: "word" },
            }),
        }) as never,
        response as never,
        new URL("http://localhost/api/v1/study/library/lookup"),
    );
    assert.equal(response.statusCode, 500);
    assert.equal(JSON.parse(response.payload).error.code, "request_failed");
    assert.equal(response.payload.includes("private_index"), false);
});

for (const role of ["admin", "user"] as const) {
    test(`merge route returns the ${role === "admin" ? "immediate result" : "review request"} from its owning service`, async () => {
        let merged: unknown;
        const input = {
            schemaId: "mock-language",
            layer: "words",
            label: "年",
        };
        const route = createLibraryRoutes(
            {
                merge: async (
                    actor: unknown,
                    id: string,
                    proposal: unknown,
                ) => {
                    merged = { actor, id, proposal };
                    return {
                        entry: { id: "canonical" },
                        ...(role === "user"
                            ? { request: { id: "request", status: "pending" } }
                            : {}),
                    };
                },
            } as never,
            createAuthContext(
                new Map([["token", { sub: "account", role }]]),
            ) as never,
        );
        const response = new ResponseRecorder();
        await route(
            new RequestRecorder({
                method: "POST",
                token: "token",
                body: JSON.stringify(input),
            }) as never,
            response as never,
            new URL(
                "http://localhost/api/v1/study/library/entries/canonical/merge",
            ),
        );
        assert.equal(response.statusCode, role === "admin" ? 200 : 201);
        assert.deepEqual(merged, {
            actor: { accountId: "account", role },
            id: "canonical",
            proposal: input,
        });
        assert.equal(JSON.parse(response.payload).data.entry.id, "canonical");
    });
}

test("transformed audio requests keep descriptors in an authenticated POST body", async () => {
    const descriptor = { setId: "noun", path: ["plural"] };
    let received: unknown;
    const route = createLibraryRoutes(
        {
            readAudio: async (
                ...[actor, entryId, fieldId, transformation]: Parameters<
                    LibraryService["readAudio"]
                >
            ) => {
                received = { actor, entryId, fieldId, transformation };
                return { mediaType: "audio/mpeg", data: Buffer.from("audio") };
            },
        } as never,
        createAuthContext(
            new Map([["learner", { sub: "alice", role: "user" }]]),
        ) as never,
    );
    const response = new ResponseRecorder();
    await route(
        new RequestRecorder({
            method: "POST",
            token: "learner",
            body: JSON.stringify({ transformation: descriptor }),
        }) as never,
        response as never,
        new URL(
            "http://localhost/api/v1/study/library/entries/dog/audio/audio",
        ),
    );
    assert.equal(response.statusCode, 200);
    assert.deepEqual(received, {
        actor: { accountId: "alice", role: "user" },
        entryId: "dog",
        fieldId: "audio",
        transformation: descriptor,
    });
});

test("Library rejects oversized JSON before invoking a mutation", async () => {
    let writes = 0;
    const route = createLibraryRoutes(
        {
            create: async () => {
                writes++;
            },
        } as never,
        createAuthContext(
            new Map([["learner", { sub: "alice", role: "user" }]]),
        ) as never,
    );
    const response = new ResponseRecorder();
    await route(
        new RequestRecorder({
            method: "POST",
            token: "learner",
            body: JSON.stringify({ label: "a".repeat(5 * 1024 * 1024) }),
        }) as never,
        response as never,
        new URL("http://localhost/api/v1/study/library/entries"),
    );
    assert.equal(response.statusCode, 413);
    assert.equal(
        JSON.parse(response.payload).error.code,
        "request_body_too_large",
    );
    assert.equal(writes, 0);
});

test("Library list and direct links check current language enrollment even for admins", async () => {
    const entries = [
        { language: "ja", id: "a" },
        { language: "fi", id: "b" },
    ];
    const languages = ["JA"];
    const route = createLibraryRoutes(
        {
            list: async () => entries,
            read: async (_: unknown, id: string) =>
                entries.find((entry) => entry.id === id),
        } as never,
        createAuthContext(
            new Map([["token", { sub: "alice", role: "admin" }]]),
        ) as never,
        undefined,
        async (account) => {
            assert.equal(account, "alice");
            return languages;
        },
    );
    async function get(path = "") {
        const response = new ResponseRecorder();
        await route(
            new RequestRecorder({ method: "GET", token: "token" }) as never,
            response as never,
            new URL("http://localhost/api/v1/study/library/entries" + path),
        );
        return {
            status: response.statusCode,
            data: JSON.parse(response.payload).data,
        };
    }
    assert.deepEqual((await get()).data, [entries[0]]);
    assert.equal((await get("/b")).status, 404);
    assert.equal((await get("/a")).status, 200);
    languages.pop();
    assert.equal((await get("/a")).status, 404);
    assert.deepEqual((await get()).data, []);
});

test("entry and staged request images preserve access context and isolated media headers", async () => {
    const calls: unknown[][] = [];
    const bytes = Buffer.from("画像");
    const route = createLibraryRoutes(
        {
            images: {
                read: async (...args: unknown[]) => {
                    calls.push(args);
                    return { mediaType: "image/png", data: bytes };
                },
            },
        } as never,
        createAuthContext(
            new Map([["learner", { sub: "alice", role: "user" }]]),
        ) as never,
    );
    for (const surface of ["entries", "push-requests"]) {
        const url = new URL(
            `http://localhost/api/v1/study/library/${surface}/item%2Did/images/field%2Did/2`,
        );
        const denied = new ResponseRecorder();
        await route(
            new RequestRecorder({ method: "GET" }) as never,
            denied as never,
            url,
        );
        assert.equal(denied.statusCode, 401);
        const response = new ResponseRecorder();
        await route(
            new RequestRecorder({ method: "GET", token: "learner" }) as never,
            response as never,
            url,
        );
        assert.equal(response.statusCode, 200);
        assert.deepEqual(response.headers, {
            "content-type": "image/png",
            "content-length": String(bytes.byteLength),
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
            "content-security-policy": "sandbox; default-src 'none'",
        });
        assert.equal(response.payload, bytes.toString());
    }
    assert.deepEqual(calls, [
        [{ accountId: "alice", role: "user" }, "item-id", "field-id", 2, false],
        [{ accountId: "alice", role: "user" }, "item-id", "field-id", 2, true],
    ]);
});

test("entry selection routes reject non-string arrays without invoking domain mutations", async () => {
    let invoked = false;
    const fail = async () => {
        invoked = true;
        throw new Error("unexpected");
    };
    const route = createLibraryRoutes(
        {
            markEntriesViewed: fail,
            planDeletion: fail,
            deleteEntries: fail,
        } as never,
        createAuthContext(
            new Map([["learner", { sub: "alice", role: "user" }]]),
        ) as never,
    );
    for (const [method, path, code] of [
        ["PUT", "/viewed-entries", "invalid_entry_selection"],
        ["POST", "/entries/deletion-plan", "invalid_delete_request"],
        ["DELETE", "/entries", "invalid_delete_request"],
    ]) {
        for (const entryIds of [null, "one", ["one", 2], { id: "one" }]) {
            const response = new ResponseRecorder();
            await route(
                new RequestRecorder({
                    method,
                    token: "learner",
                    body: JSON.stringify({
                        entryIds,
                        blacklistContentHashes: true,
                    }),
                }) as never,
                response as never,
                new URL(`http://localhost/api/v1/study/library${path}`),
            );
            assert.equal(response.statusCode, 400);
            assert.equal(JSON.parse(response.payload).error.code, code);
        }
    }
    const response = new ResponseRecorder();
    await route(
        new RequestRecorder({
            method: "DELETE",
            token: "learner",
            body: JSON.stringify({
                entryIds: ["one"],
                blacklistContentHashes: "true",
            }),
        }) as never,
        response as never,
        new URL("http://localhost/api/v1/study/library/entries"),
    );
    assert.equal(response.statusCode, 400);
    assert.equal(
        JSON.parse(response.payload).error.code,
        "invalid_delete_request",
    );
    assert.equal(invoked, false);
});

test("media uploads retain the selected owner, MIME type and authenticated actor", async () => {
    const calls: unknown[] = [];
    const upload =
        (kind: string) =>
        async (actor: unknown, mediaType: string, bytes: Buffer) => {
            calls.push({ kind, actor, mediaType, bytes: bytes.toString() });
            return { value: kind };
        };
    const route = createLibraryRoutes(
        {
            images: { upload: upload("image") },
            uploadAudio: upload("audio"),
        } as never,
        createAuthContext(
            new Map([["learner", { sub: "alice", role: "user" }]]),
        ) as never,
    );
    for (const [surface, kind, mediaType] of [
        ["images", "image", "image/png"],
        ["audio", "audio", "audio/mpeg"],
    ]) {
        const url = new URL(`http://localhost/api/v1/study/library/${surface}`);
        const denied = new ResponseRecorder();
        await route(
            new RequestRecorder({ method: "PUT", body: "media" }) as never,
            denied as never,
            url,
        );
        assert.equal(denied.statusCode, 401);
        const response = new ResponseRecorder();
        await route(
            new RequestRecorder({
                method: "PUT",
                token: "learner",
                body: "media",
                headers: { "content-type": `${mediaType}; param=ignored` },
            }) as never,
            response as never,
            url,
        );
        assert.equal(response.statusCode, 201);
        assert.deepEqual(JSON.parse(response.payload), {
            data: { value: kind },
        });
        const oversized = new ResponseRecorder();
        await route(
            new RequestRecorder({
                method: "PUT",
                token: "learner",
                body: "x".repeat(5 * 1024 * 1024 + 1),
                headers: { "content-type": mediaType },
            }) as never,
            oversized as never,
            url,
        );
        assert.equal(oversized.statusCode, 413);
        assert.equal(
            JSON.parse(oversized.payload).error.code,
            "request_body_too_large",
        );
    }
    assert.deepEqual(calls, [
        {
            kind: "image",
            actor: { accountId: "alice", role: "user" },
            mediaType: "image/png",
            bytes: "media",
        },
        {
            kind: "audio",
            actor: { accountId: "alice", role: "user" },
            mediaType: "audio/mpeg",
            bytes: "media",
        },
    ]);
});
