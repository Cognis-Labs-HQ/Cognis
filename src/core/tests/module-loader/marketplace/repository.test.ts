import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { MarketplaceRepository } from "../../../services/module-loader/marketplace/repository.js";
import type { ModuleSource } from "../../../services/module-loader/marketplace/index.js";
import type { ModuleManifest } from "../../../contracts/module-manifest.js";

class TestMarketplaceRepository extends MarketplaceRepository {
    channels(
        source: ModuleSource,
        releases: boolean,
    ): Promise<Array<{ name: string; commit: string }>> {
        return releases
            ? this.discoverReleases(source, "example/notes", {})
            : this.discoverBranches(source, "example/notes", {});
    }

    cacheAsset(
        source: ModuleSource,
        assetPath: string,
        headers: Record<string, string> = {},
    ): Promise<string | undefined> {
        return this.cacheRepositoryAsset(
            source,
            "example/notes",
            "feature/artwork",
            assetPath,
            headers,
        );
    }

    parse(raw: string): ModuleManifest {
        return this.parseManifest(raw);
    }

    cacheStrings(
        source: ModuleSource,
        projectPath: string,
        reference: string,
        assetPath: string,
    ): Promise<string | undefined> {
        return this.cacheRepositoryAsset(
            source,
            projectPath,
            reference,
            assetPath,
            {},
        );
    }
}

const validManifest = {
    uuid: "6931e77f-f740-4db7-9f7c-5809f44255ee",
    id: "notes",
    name: "Notes",
    version: "1.0.0",
    publisher: "Cognis",
    class: "extension",
    summary: "Notes module",
    description: "Creates notes.",
    repository: "https://example.com/notes",
    coreApiVersion: "1.0.0",
    capabilities: [],
    categories: ["productivity"],
    tags: ["notes"],
    entrypoints: { bootstrap: "api/index.js" },
    assets: { icon: "icon.svg", banner: "banner.svg" },
};

test("module manifests accept string dependency lists", () => {
    const repository = new TestMarketplaceRepository("sources.json", "modules");
    const manifest = repository.parse(
        JSON.stringify({
            ...validManifest,
            hardDependencies: ["calendar"],
            softDependencies: ["tasks"],
        }),
    );
    assert.deepEqual(manifest.hardDependencies, ["calendar"]);
    assert.deepEqual(manifest.softDependencies, ["tasks"]);
});

test("module manifests reject malformed dependency lists", () => {
    const repository = new TestMarketplaceRepository("sources.json", "modules");
    for (const hardDependencies of ["calendar", [""], [3]]) {
        assert.throws(
            () =>
                repository.parse(
                    JSON.stringify({ ...validManifest, hardDependencies }),
                ),
            /invalid_module_manifest/,
        );
    }
});

test("public GitHub strings use the raw content endpoint", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "cognis-strings-"));
    const repository = new TestMarketplaceRepository(
        path.join(root, "sources.json"),
        path.join(root, "modules"),
    );
    const originalFetch = globalThis.fetch;
    let requestedUrl = "";
    globalThis.fetch = async (input: string | URL | Request) => {
        requestedUrl = String(input);
        return new Response(
            '<resources><string name="module.notes.name">Notes</string></resources>',
        );
    };

    try {
        const assetId = await repository.cacheStrings(
            {
                uuid: "6931e77f-f740-4db7-9f7c-5809f44255ee",
                name: "Public modules",
                provider: "github",
                namespace: "example",
                baseUrl: "https://api.github.com",
            },
            "example/notes",
            "main",
            "ui/languages/en/strings.xml",
        );
        assert.equal(
            requestedUrl,
            "https://raw.githubusercontent.com/example/notes/main/ui/languages/en/strings.xml",
        );
        assert.match(assetId ?? "", /^[a-f0-9]{64}$/);
        assert.match(
            await readFile(
                path.join(root, "modules/.cache/assets", assetId ?? ""),
                "utf8",
            ),
            /module\.notes\.name/,
        );
    } finally {
        globalThis.fetch = originalFetch;
        await rm(root, { recursive: true, force: true });
    }
});

const githubSource: ModuleSource = {
    uuid: "6931e77f-f740-4db7-9f7c-5809f44255ee",
    name: "Modules",
    provider: "github",
    namespace: "example",
    baseUrl: "https://api.github.com",
};

for (const privateRepository of [false, true]) {
    test(`large GitHub artwork is cached from raw bytes (private: ${privateRepository})`, async (context) => {
        const root = await mkdtemp(path.join(os.tmpdir(), "cognis-artwork-"));
        context.after(() => rm(root, { recursive: true, force: true }));
        const repository = new TestMarketplaceRepository("sources.json", root);
        const body = Buffer.alloc(1300000, 42);
        context.mock.method(
            globalThis,
            "fetch",
            async (input: string | URL | Request, init?: RequestInit) => {
                const url = String(input);
                if (privateRepository) {
                    const endpoint = new URL(url);
                    assert.equal(endpoint.origin, "https://api.github.com");
                    assert.equal(
                        endpoint.pathname,
                        "/repos/example/notes/contents/assets/banner.png",
                    );
                    assert.equal(
                        new Headers(init?.headers).get("authorization"),
                        "Bearer test-token",
                    );
                    assert.equal(
                        new Headers(init?.headers).get("accept"),
                        "application/vnd.github.raw+json",
                    );
                } else {
                    assert.equal(
                        url,
                        "https://raw.githubusercontent.com/example/notes/feature%2Fartwork/assets/banner.png",
                    );
                    assert.equal(
                        new Headers(init?.headers).get("authorization"),
                        null,
                    );
                }
                return new Response(body, {
                    headers: { "content-type": "application/octet-stream" },
                });
            },
        );
        const assetId = await repository.cacheAsset(
            { ...githubSource, scanPrivateRepos: privateRepository },
            "assets/banner.png",
            {
                Authorization: "Bearer test-token",
                accept: "application/vnd.github+json",
            },
        );
        assert.match(assetId ?? "", /^[a-f0-9]{64}$/);
        assert.deepEqual(
            await readFile(path.join(root, ".cache/assets", assetId!)),
            body,
        );
        assert.deepEqual(
            JSON.parse(
                await readFile(
                    path.join(root, ".cache/assets", `${assetId}.json`),
                    "utf8",
                ),
            ),
            { contentType: "image/png" },
        );
    });
}

for (const failure of ["http", "empty", "size", "network"] as const) {
    test(`asset retrieval reports ${failure} failures without caching invalid content`, async (context) => {
        const logs: Array<Record<string, unknown>> = [];
        const repository = new TestMarketplaceRepository(
            "sources.json",
            "/unused",
            (_level, _message, metadata) => logs.push(metadata ?? {}),
        );
        context.mock.method(globalThis, "fetch", async () => {
            if (failure === "network") throw new Error("network_unreachable");
            if (failure === "http") return new Response("", { status: 404 });
            if (failure === "size")
                return new Response(Buffer.alloc(10 * 1024 * 1024 + 1));
            return new Response("");
        });
        assert.equal(
            await repository.cacheAsset(githubSource, "assets/banner.png"),
            undefined,
        );
        assert.equal(logs.length, 1);
        assert.equal(logs[0].assetPath, "assets/banner.png");
        assert.equal(
            logs[0].reason,
            {
                http: "asset_http_error",
                empty: "asset_empty",
                size: "asset_too_large",
                network: "network_unreachable",
            }[failure],
        );
        if (failure === "http") assert.equal(logs[0].status, 404);
    });
}

for (const provider of ["github", "gitlab"] as const) {
    for (const releases of [false, true]) {
        test(`${provider} ${releases ? "tags" : "branches"} reject malformed records after pagination`, async (context) => {
            const repository = new TestMarketplaceRepository(
                "unused",
                "unused",
            );
            const source: ModuleSource = {
                uuid: "6931e77f-f740-4db7-9f7c-5809f44255ee",
                name: "Example",
                provider,
                namespace: "example",
                baseUrl: "https://example.test",
            };
            let malformed: unknown;
            context.mock.method(
                globalThis,
                "fetch",
                async (input: string | URL | Request) => {
                    const url = new URL(String(input));
                    if (url.searchParams.get("page") === "2")
                        return Response.json([malformed]);
                    const next = new URL(url);
                    next.searchParams.set("page", "2");
                    return Response.json(
                        [
                            {
                                name: "main",
                                commit: {
                                    [provider === "github" ? "sha" : "id"]:
                                        "a".repeat(40),
                                },
                            },
                        ],
                        {
                            headers:
                                provider === "github"
                                    ? { link: `<${next}>; rel="next"` }
                                    : { "x-next-page": "2" },
                        },
                    );
                },
            );
            for (malformed of [
                null,
                [],
                42,
                { name: "preview" },
                { name: "preview", commit: {} },
                { name: "preview", commit: "hash" },
                { commit: { sha: "b".repeat(40) } },
                { name: 42, commit: { sha: "b".repeat(40) } },
                { name: "preview", commit: { sha: 42 } },
                { name: "preview", commit: { sha: "main" } },
                { name: "preview", commit: { id: "preview" } },
            ]) {
                await assert.rejects(
                    repository.channels(source, releases),
                    /invalid_module_channel_listing/,
                );
            }
            for (const length of [0, 6, 7, 8, 12, 39, 41, 63, 65]) {
                malformed = {
                    name: "preview",
                    commit: {
                        [provider === "github" ? "sha" : "id"]: "b".repeat(
                            length,
                        ),
                    },
                };
                await assert.rejects(
                    repository.channels(source, releases),
                    /invalid_module_channel_listing/,
                );
            }
            for (const length of [40, 64]) {
                malformed = {
                    name: "preview",
                    commit: {
                        [provider === "github" ? "sha" : "id"]: "b".repeat(
                            length,
                        ),
                    },
                };
                assert.deepEqual(await repository.channels(source, releases), [
                    { name: "main", commit: "a".repeat(40) },
                    { name: "preview", commit: "b".repeat(length) },
                ]);
            }
        });
    }
}

for (const releases of [false, true]) {
    test(`GitHub numeric pagination stays on the configured ${releases ? "tags" : "branches"} endpoint`, async (context) => {
        const repository = new TestMarketplaceRepository(
            "sources.json",
            "modules",
        );
        const collection = releases ? "tags" : "branches";
        const requests: string[] = [];
        const second = { name: "later", commit: { sha: "c".repeat(40) } };
        let next = `https://api.github.com/repositories/1247167614/${collection}?per_page=100&page=2`;
        context.mock.method(globalThis, "fetch", async (input: string) => {
            requests.push(String(input));
            return new URL(input).searchParams.has("page")
                ? Response.json([second])
                : Response.json([], {
                      headers: { link: `<${next}>; rel="next"` },
                  });
        });
        assert.deepEqual(await repository.channels(githubSource, releases), [
            { name: "later", commit: second.commit.sha },
        ]);
        const original = `https://api.github.com/repos/example/notes/${collection}?per_page=100`;
        assert.deepEqual(requests, [original, original + "&page=2"]);
        for (next of [
            `https://other.test/repositories/1247167614/${collection}?page=2`,
            "https://api.github.com/repositories/1247167614/contents?page=2",
            `https://api.github.com/repositories/1247167614/${collection}?page=2&page=3`,
        ]) {
            requests.length = 0;
            await assert.rejects(
                repository.channels(githubSource, releases),
                /module_source_pagination_invalid/,
            );
            assert.deepEqual(requests, [original]);
        }
    });
}

test("marketplace manifests require one or two distinct category strings", () => {
    const repository = new TestMarketplaceRepository("sources.json", "modules");
    const parse = (categories: unknown) =>
        repository.parse(JSON.stringify({ ...validManifest, categories }));
    for (const invalid of [
        [],
        [" "],
        [4],
        ["Audio", " audio "],
        ["education", "audio", "legal"],
    ])
        assert.throws(() => parse(invalid), /invalid_module_manifest/);
    assert.deepEqual(
        parse(["module.notes.category.education", "productivity"]).categories,
        ["module.notes.category.education", "productivity"],
    );
});
