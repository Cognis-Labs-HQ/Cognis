import test from "node:test";
import assert from "node:assert/strict";
import { workerFixture } from "./fixtures/offline-worker.js";

test("hashed production bundles are cache-first; private documents use the neutral offline shell", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    const count = fixture.requests.length;
    assert.equal(
        await (await fixture.request("/assets/entry-ABCDEFGH.js")).text(),
        "public asset",
    );
    assert.equal(fixture.requests.length, count);
    assert.equal(
        await (await fixture.request("/private", "navigate")).text(),
        "private document",
    );
    fixture.unavailable = true;
    assert.equal(
        await (await fixture.request("/private", "navigate")).text(),
        "public asset",
    );
    assert.equal(fixture.messages.at(-1).type, "COGNIS_OFFLINE");
    assert.equal(fixture.request("/api/v1/account"), undefined);
});

test("public UI templates in the build manifest work offline before their page is visited", async () => {
    const path = "/static/adapters/example/templates/sidebar.html";
    const fixture = workerFixture({ bootAssets: [path] });
    await fixture.lifecycle("install");
    assert.ok(
        fixture.writes.some(({ url }) => url.endsWith(path)),
        "The template is cached by installation before page navigation",
    );
    fixture.unavailable = true;
    assert.equal(await (await fixture.request(path)).text(), "public asset");
});

test("a missing component template does not prevent installing the offline shell", async () => {
    const unavailable = "/static/adapters/share/link/templates/sidebar.html";
    const available = "/static/adapters/share/link/ui/templates/sidebar.html";
    const fixture = workerFixture({ bootAssets: [unavailable, available] });
    fixture.serve((url) =>
        url.endsWith(unavailable)
            ? new Response("missing", { status: 404 })
            : new Response("public asset"),
    );
    await fixture.lifecycle("install");

    assert.ok(fixture.writes.some(({ url }) => url.endsWith(available)));
    assert.ok(!fixture.writes.some(({ url }) => url.endsWith(unavailable)));
});

test("a missing required boot bundle still prevents installation", async () => {
    const bundle = "/assets/entry-ABCDEFGH.js";
    const fixture = workerFixture({ bootAssets: [bundle] });
    fixture.serve((url) =>
        url.endsWith(bundle)
            ? new Response("missing", { status: 404 })
            : new Response("public asset"),
    );
    await assert.rejects(
        fixture.lifecycle("install"),
        /offline_boot_asset_unavailable: \/assets\/entry-ABCDEFGH\.js \(HTTP 404\)/,
    );
});

test("unvisited assets fail honestly and mutable assets refresh online", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    await fixture.request("/static/template.html");
    const count = fixture.requests.length;
    await fixture.request("/static/template.html");
    assert.equal(fixture.requests.length, count);
    fixture.advance(60_001);
    await fixture.request("/static/template.html");
    assert.equal(fixture.requests.length, count + 1);
    fixture.unavailable = true;
    assert.equal(
        await (await fixture.request("/static/template.html")).text(),
        "public asset",
    );
    await assert.rejects(
        fixture.request("/assets/unknown-ABCDEFGH.js"),
        /server_unreachable/,
    );
});

test("public module opt-in requires all assets and invalidation removes availability", async () => {
    const fixture = workerFixture();
    const scriptUrl = "/static/modules/demo/page.js?revision=1";
    const localeUrl = "/static/modules/demo/en.xml?revision=1";
    fixture.routes = [
        {
            id: "demo",
            public: true,
            scriptUrl,
            offline: { assets: [localeUrl] },
        },
    ];
    await fixture.lifecycle("install");
    assert.equal(
        (await fixture.message("COGNIS_OFFLINE_ROUTES")).result[0]
            .offlineAvailable,
        false,
    );
    await fixture.request(`${scriptUrl}&v=host-release`);
    await fixture.request(localeUrl);
    assert.equal(
        (await fixture.message("COGNIS_OFFLINE_ROUTES")).result[0]
            .offlineAvailable,
        true,
    );
    fixture.unavailable = true;
    assert.equal(
        await (await fixture.request(scriptUrl)).text(),
        "public asset",
    );
    await fixture.message("COGNIS_INVALIDATE_OFFLINE_ROUTES");
    assert.equal(
        (await fixture.message("COGNIS_OFFLINE_ROUTES")).result.length,
        0,
    );
    await assert.rejects(fixture.request(scriptUrl), /server_unreachable/);
});

test("activation carries prior public assets forward before retiring storage and preserves unrelated caches", async () => {
    const fixture = workerFixture();
    await fixture.caches.open("popup-styles");
    const earlier = await fixture.caches.open("cognis-offline-earlier-build");
    await earlier.put(
        "/static/lazy-styles.css",
        new Response("outdated styles"),
    );
    const prior = await fixture.caches.open("cognis-offline-previous-build");
    await prior.put("/static/lazy-styles.css", new Response("retained styles"));
    await prior.put("/manifest.webmanifest", new Response("retained manifest"));
    await fixture.lifecycle("install");
    fixture.failWrites(true);
    await assert.rejects(fixture.lifecycle("activate"), /quota_exceeded/);
    assert.equal(
        await (await prior.match("/static/lazy-styles.css")).text(),
        "retained styles",
    );
    fixture.failWrites(false);
    await fixture.lifecycle("activate");
    fixture.unavailable = true;
    assert.equal(
        await (await fixture.request("/static/lazy-styles.css")).text(),
        "retained styles",
    );
    assert.equal(
        await (await fixture.request("/manifest.webmanifest")).text(),
        "public asset",
    );
    assert.ok((await fixture.caches.keys()).includes("popup-styles"));
});

test("disabled offline behavior uses the network and never serves cached documents or assets", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    await fixture.message("COGNIS_OFFLINE_PREFERENCE", { enabled: false });
    fixture.unavailable = true;
    await assert.rejects(fixture.request("/private", "navigate"));
    await assert.rejects(fixture.request("/assets/entry-ABCDEFGH.js"));
    assert.equal(
        (await fixture.message("COGNIS_OFFLINE_ROUTES")).result.length,
        0,
    );
    assert.equal(fixture.messages.length, 0);
});

test("required legal guards deny cached fallback until a current access receipt is supplied", async () => {
    const fixture = workerFixture();
    fixture.guards = ["terms-of-service"];
    await fixture.lifecycle("install");
    assert.deepEqual(
        Array.from(
            (await fixture.message("COGNIS_OFFLINE_REQUIREMENTS")).result,
        ),
        ["terms-of-service"],
    );
    fixture.unavailable = true;
    await assert.rejects(
        fixture.request("/private", "navigate"),
        /server_unreachable/,
    );
    await fixture.message("COGNIS_OFFLINE_ACCESS", { allowed: true });
    assert.equal(
        await (await fixture.request("/private", "navigate")).text(),
        "public asset",
    );
    await fixture.message("COGNIS_OFFLINE_ACCESS", { allowed: false });
    assert.equal(
        await (await fixture.request("/assets/entry-ABCDEFGH.js")).text(),
        "public asset",
    );
    await assert.rejects(
        fixture.request("/private", "navigate"),
        /server_unreachable/,
    );
});

test("worker policy and catalog acknowledgements remain responsive while asset cleanup is blocked", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    const release = fixture.pauseAssetMaintenance();
    try {
        const refresh = fixture.beginMessage("COGNIS_REFRESH_OFFLINE_ROUTES");
        assert.ok(Array.isArray((await refresh.response).result));
        const access = await fixture.message("COGNIS_OFFLINE_ACCESS", {
            allowed: false,
        });
        assert.equal(access.result, null);
        const invalidation = fixture.beginMessage(
            "COGNIS_INVALIDATE_OFFLINE_ROUTES",
        );
        assert.equal((await invalidation.response).result.length, 0);
        release();
        await Promise.all([refresh.finished, invalidation.finished]);
    } finally {
        release();
    }
});

test("public static assets warmed with a build query are available through their canonical URL offline", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    await fixture.request("/static/example.svg?v=development");
    fixture.unavailable = true;
    assert.equal(
        await (await fixture.request("/static/example.svg")).text(),
        "public asset",
    );
    assert.equal(
        await (
            await fixture.request(
                "/static/assets/icons/cognis-icon-384.png?v=development",
            )
        ).text(),
        "public asset",
    );
});

test("cold scripts and styles reach the page without waiting for asset cache writes", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    const release = fixture.pauseAssetWrites();
    const assets = ["/assets/cold-ABCDEFGH.js", "/assets/style-ABCDEFGH.css"];
    const pending = assets.map((path) => fixture.beginRequest(path));
    try {
        const responses = await Promise.all(
            pending.map((request) => request.response),
        );
        assert.deepEqual(
            await Promise.all(responses.map((response) => response.text())),
            ["public asset", "public asset"],
        );
        assert.equal(
            (await fixture.message("COGNIS_OFFLINE_ACCESS", { allowed: true }))
                .result,
            null,
        );
    } finally {
        release();
        await Promise.all(pending.map((request) => request.finished()));
    }
    fixture.unavailable = true;
    for (const asset of assets)
        assert.equal(
            await (await fixture.request(asset)).text(),
            "public asset",
        );
});

test("mutable public assets return cached bytes immediately, coalesce refreshes and pick up changes on demand", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    const path = "/static/styles/reuse/toast.css";
    await fixture.request(path);
    fixture.advance(60_001);
    let release;
    let calls = 0;
    fixture.serve(async (_url, options) => {
        calls++;
        assert.equal(options.cache, "no-cache");
        assert.equal(options.credentials, "omit");
        await new Promise((resolve) => {
            release = resolve;
        });
        return new Response("updated toast styles");
    });
    const first = fixture.beginRequest(path);
    assert.equal(await (await first.response).text(), "public asset");
    const concurrent = fixture.beginRequest(path);
    assert.equal(await (await concurrent.response).text(), "public asset");
    assert.equal(calls, 1);
    release();
    await first.finished();
    await concurrent.finished();
    assert.equal(
        await (await fixture.request(path)).text(),
        "updated toast styles",
    );
    assert.equal(calls, 1);
    fixture.advance(60_001);
    fixture.unavailable = true;
    assert.equal(
        await (await fixture.request(path)).text(),
        "updated toast styles",
    );
    assert.deepEqual(
        fixture.messages.map((entry) => entry.type),
        ["COGNIS_LOG"],
    );
    assert.equal(
        fixture.messages[0].entry.message,
        "cached_public_asset_retained",
    );
});

test("an authoritative public asset denial replaces cached access with the current server response", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    const path = "/static/styles/reuse/toast.css";
    assert.equal((await fixture.request(path)).status, 200);
    fixture.serve(() => new Response("denied", { status: 403 }));
    fixture.advance(60_001);
    assert.equal((await fixture.request(path)).status, 200);
    assert.equal((await fixture.request(path)).status, 403);
});

test("unchanged and unavailable replacements retain a complete cached file until a changed response commits", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    const path = "/static/lazy.js";
    await fixture.request(path);
    const writes = () =>
        fixture.writes.filter((entry) => entry.url.endsWith(path)).length;
    const originalWrites = writes();
    fixture.advance(60_001);
    await fixture.request(path);
    assert.equal(writes(), originalWrites);
    fixture.advance(60_001);
    fixture.serve(() => new Response("missing", { status: 404 }));
    await fixture.request(path);
    assert.equal(await (await fixture.request(path)).text(), "public asset");
    fixture.advance(60_001);
    fixture.serve(() => new Response("new complete file"));
    fixture.failWrites(true);
    await fixture.request(path);
    assert.equal(await (await fixture.request(path)).text(), "public asset");
    fixture.advance(60_001);
    fixture.failWrites(false);
    await fixture.request(path);
    assert.equal(
        await (await fixture.request(path)).text(),
        "new complete file",
    );
    assert.equal(writes(), originalWrites + 1);
});

test("a truncated replacement cannot overwrite complete cached bytes", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    const path = "/static/complete.css";
    await fixture.request(path);
    fixture.advance(60_001);
    fixture.serve(
        () =>
            new Response(
                new ReadableStream({
                    start(controller) {
                        controller.error(new Error("truncated_transfer"));
                    },
                }),
            ),
    );
    assert.equal(await (await fixture.request(path)).text(), "public asset");
    assert.equal(await (await fixture.request(path)).text(), "public asset");
});

test("an older server representation cannot replace a newer cached file", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    const path = "/static/versioned.css";
    fixture.serve(
        () =>
            new Response("current", {
                headers: { "last-modified": "Tue, 27 Oct 2026 00:00:00 GMT" },
            }),
    );
    await fixture.request(path);
    fixture.advance(60_001);
    fixture.serve(
        () =>
            new Response("older", {
                headers: { "last-modified": "Mon, 26 Oct 2026 00:00:00 GMT" },
            }),
    );
    await fixture.request(path);
    assert.equal(await (await fixture.request(path)).text(), "current");
    fixture.advance(60_001);
    fixture.serve(
        () =>
            new Response("newer", {
                headers: { "last-modified": "Wed, 28 Oct 2026 00:00:00 GMT" },
            }),
    );
    await fixture.request(path);
    assert.equal(await (await fixture.request(path)).text(), "newer");
});

test("a cached public manifest remains available before legal acceptance without allowing private navigation", async () => {
    const fixture = workerFixture();
    fixture.guards = ["terms-of-service"];
    await fixture.lifecycle("install");
    fixture.unavailable = true;
    assert.equal(
        await (await fixture.request("/manifest.webmanifest")).text(),
        "public asset",
    );
    await assert.rejects(
        fixture.request("/private", "navigate"),
        /server_unreachable/,
    );
});

test("an unavailable individual resource cannot declare a healthy server offline", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    fixture.serve(
        (url) =>
            new Response("temporary", {
                status: url.endsWith("/missing.css") ? 503 : 200,
            }),
    );
    await assert.rejects(
        fixture.request("/static/missing.css"),
        /server_unavailable/,
    );
    assert.equal(fixture.messages.length, 0);
    assert.ok(
        fixture.requests.some(({ url }) =>
            url.endsWith("/api/v1/system/healthcheck"),
        ),
    );
});

test("worker resource misses do not repeat connectivity probes after a confirmed outage", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    fixture.unavailable = true;
    await assert.rejects(fixture.request("/static/missing-one.css"));
    await assert.rejects(fixture.request("/static/missing-two.css"));
    assert.equal(
        fixture.requests.filter(({ url }) =>
            url.endsWith("/api/v1/system/healthcheck"),
        ).length,
        1,
    );
});

test("worker installation reuses complete content-hashed assets from prior generations without downloading them", async () => {
    const fixture = workerFixture();
    const prior = await fixture.caches.open("cognis-offline-previous");
    await prior.put(
        "/assets/entry-ABCDEFGH.js",
        new Response("retained immutable code"),
    );
    await prior.put(
        "/manifest.webmanifest",
        new Response("stale mutable manifest"),
    );
    await fixture.lifecycle("install");
    assert.equal(
        fixture.requests.filter(({ url }) =>
            url.endsWith("/assets/entry-ABCDEFGH.js"),
        ).length,
        0,
    );
    assert.equal(
        await (await fixture.request("/assets/entry-ABCDEFGH.js")).text(),
        "retained immutable code",
    );
    assert.ok(
        fixture.requests.some(({ url }) =>
            url.endsWith("/manifest.webmanifest"),
        ),
    );
});

test("concurrent first-use public assets share a download until its complete cache write settles", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    let complete;
    let calls = 0;
    fixture.serve(() => {
        calls++;
        return new Promise((resolve) => {
            complete = resolve;
        });
    });
    const releaseWrites = fixture.pauseAssetWrites();
    const first = fixture.beginRequest("/static/cold.svg?v=one");
    const second = fixture.beginRequest("/static/cold.svg?v=two");
    await new Promise(setImmediate);
    assert.equal(calls, 1);
    complete(new Response("shared asset"));
    assert.equal(await (await first.response).text(), "shared asset");
    assert.equal(await (await second.response).text(), "shared asset");
    const duringWrite = fixture.beginRequest("/static/cold.svg");
    assert.equal(await (await duringWrite.response).text(), "shared asset");
    assert.equal(calls, 1);
    releaseWrites();
    await Promise.all([
        first.finished(),
        second.finished(),
        duringWrite.finished(),
    ]);
    fixture.unavailable = true;
    assert.equal(
        await (await fixture.request("/static/cold.svg")).text(),
        "shared asset",
    );
});

test("partial transfers bypass full-file caches and cannot replace a complete public snapshot", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    const path = "/static/complete.css";
    await fixture.request(path);
    const writes = fixture.writes.length;
    fixture.serve(
        () =>
            new Response("part", {
                status: 206,
                headers: { "content-range": "bytes 0-3/12" },
            }),
    );
    const partial = await fixture.request(path, undefined, {
        headers: new Headers({ range: "bytes=0-3" }),
    });
    assert.equal(partial.status, 206);
    assert.equal(await partial.text(), "part");
    assert.equal(fixture.requests.at(-1).options.cache, "no-store");
    assert.equal(fixture.writes.length, writes);
    fixture.advance(60_001);
    assert.equal(await (await fixture.request(path)).text(), "public asset");
    assert.equal(fixture.writes.length, writes);
    fixture.unavailable = true;
    assert.equal(await (await fixture.request(path)).text(), "public asset");
});

test("content-hashed fonts survive worker upgrades and do not revalidate unchanged bytes", async () => {
    const path = "/assets/media/orbitron-ABCDEFGH.ttf";
    const fixture = workerFixture({ bootAssets: [path] });
    await (
        await fixture.caches.open("cognis-offline-previous")
    ).put(path, new Response("font bytes"));
    await fixture.lifecycle("install");
    const requests = fixture.requests.length;
    fixture.advance(60_001);
    assert.equal(await (await fixture.request(path)).text(), "font bytes");
    assert.equal(fixture.requests.length, requests);
    assert.equal(
        fixture.requests.some(({ url }) => url.endsWith(".ttf")),
        false,
    );
});

for (const cache of ["reload", "no-cache"]) {
    test(`explicit ${cache} reads obtain current translations after restart while keeping offline fallback`, async () => {
        const fixture = workerFixture();
        await fixture.lifecycle("install");
        const path = "/static/languages/en/strings.xml";
        fixture.serve(() => new Response("Before restart"));
        await fixture.request(path);
        fixture.serve(() => new Response("After restart"));
        assert.equal(
            await (await fixture.request(path, undefined, { cache })).text(),
            "After restart",
        );
        fixture.unavailable = true;
        assert.equal(
            await (await fixture.request(path, undefined, { cache })).text(),
            "After restart",
        );
    });
}

test("upgrades retire old hashed bundles and retain current assets", async () => {
    const fixture = workerFixture();
    const prior = await fixture.caches.open("cognis-offline-previous");
    const retired = "/assets/chunks/page-XXXXXXXX.js";
    await prior.put(retired, new Response("retired"));
    await fixture.lifecycle("install");
    await fixture.lifecycle("activate");
    fixture.unavailable = true;
    await assert.rejects(fixture.request(retired), /server_unreachable/);
    assert.equal(
        await (await fixture.request("/assets/entry-ABCDEFGH.js")).text(),
        "public asset",
    );
});

function limitStorage(fixture, full) {
    const open = fixture.caches.open;
    let attempts = 0;
    fixture.caches.open = async (name) => {
        const cache = await open(name);
        const put = cache.put;
        cache.put = async (request, response) => {
            attempts++;
            if (await full())
                throw new DOMException("full", "QuotaExceededError");
            await put(request, response);
        };
        return cache;
    };
    return () => attempts;
}

for (const persistent of [false, true]) {
    test(`upgrade keeps authorized route assets offline under ${persistent ? "persistent" : "transient"} quota pressure`, async () => {
        const fixture = workerFixture();
        const scriptUrl = "/static/modules/demo/page.js?revision=2";
        const stale = "/static/modules/demo/page.js?revision=1";
        fixture.routes = [
            { id: "demo", public: true, scriptUrl, offline: { assets: [] } },
        ];
        const name = "cognis-offline-v15";
        const prior = await fixture.caches.open(name);
        await prior.put(stale, new Response("obsolete"));
        await prior.put(scriptUrl, new Response("current"));
        await fixture.lifecycle("install");
        let full = true;
        const attempts = limitStorage(fixture, () => {
            const fail = full;
            full = persistent;
            return fail;
        });
        await fixture.lifecycle("activate");
        assert.equal(attempts(), 2);
        assert.equal((await fixture.caches.keys()).includes(name), persistent);
        if (persistent) assert.equal(await prior.match(stale), undefined);
        fixture.unavailable = true;
        assert.equal(
            (await fixture.message("COGNIS_OFFLINE_ROUTES")).result[0]
                .offlineAvailable,
            true,
        );
        assert.equal(
            await (await fixture.request(scriptUrl)).text(),
            "current",
        );
        await fixture.message("COGNIS_INVALIDATE_OFFLINE_ROUTES");
        await assert.rejects(fixture.request(scriptUrl), /server_unreachable/);
        assert.ok(!(await fixture.caches.keys()).includes(name));
    });
}

test("unchanged controls need no free space and revocation works at quota", async () => {
    const fixture = workerFixture();
    fixture.guards = ["guard"];
    await fixture.lifecycle("install");
    await fixture.message("COGNIS_OFFLINE_ACCESS", { allowed: true });
    await fixture.message("COGNIS_OFFLINE_PREFERENCE", { enabled: true });
    const attempts = limitStorage(fixture, () => true);
    await fixture.message("COGNIS_REFRESH_OFFLINE_ROUTES");
    await fixture.message("COGNIS_OFFLINE_ACCESS", { allowed: true });
    await fixture.message("COGNIS_OFFLINE_PREFERENCE", { enabled: true });
    await fixture.message("COGNIS_OFFLINE_ACCESS", { allowed: false });
    assert.equal(attempts(), 0);
    assert.equal(fixture.messages.length, 0);
    fixture.unavailable = true;
    await assert.rejects(
        fixture.request("/private", "navigate"),
        /server_unreachable/,
    );
});

test("catalogue quota recovery reclaims obsolete module revisions before retrying", async () => {
    const fixture = workerFixture();
    const route = (revision) => ({
        public: true,
        scriptUrl: "/static/modules/demo/page.js?revision=" + revision,
        offline: { assets: [] },
    });
    fixture.routes = [route(1), route(2)];
    await fixture.lifecycle("install");
    await fixture.request(route(1).scriptUrl);
    await fixture.request(route(2).scriptUrl);
    const cache = await fixture.caches.open(
        (await fixture.caches.keys()).find(
            (name) => !name.endsWith("-control"),
        ),
    );
    assert.ok(await cache.match(route(1).scriptUrl));
    const attempts = limitStorage(
        fixture,
        async () => !!(await cache.match(route(1).scriptUrl)),
    );
    fixture.routes = [route(2)];
    assert.equal(
        (await fixture.message("COGNIS_REFRESH_OFFLINE_ROUTES")).result.length,
        1,
    );
    assert.equal(attempts(), 2);
    assert.ok(await cache.match(route(2).scriptUrl));
    assert.equal(fixture.messages.length, 0);
});

test("persistent quota failures back off, acknowledge every request and recover", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    let full = true;
    const attempts = limitStorage(fixture, () => full);
    fixture.guards = ["guard"];
    for (let i = 0; i < 10; i++)
        assert.equal(
            (await fixture.message("COGNIS_REFRESH_OFFLINE_ROUTES")).error,
            "offline_catalog_unavailable",
        );
    assert.equal(attempts(), 1);
    assert.equal(
        fixture.messages.filter(
            (message) =>
                message.entry?.message === "offline_catalog_operation_failed",
        ).length,
        1,
    );
    fixture.unavailable = true;
    await assert.rejects(
        fixture.request("/private", "navigate"),
        /server_unreachable/,
    );
    fixture.unavailable = false;
    full = false;
    fixture.advance(60_001);
    assert.ok((await fixture.message("COGNIS_REFRESH_OFFLINE_ROUTES")).result);
    assert.equal(attempts(), 2);
});

test("opting out at quota survives a catalogue refresh and blocks cached assets", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    const attempts = limitStorage(fixture, () => true);
    assert.equal(
        (await fixture.message("COGNIS_OFFLINE_PREFERENCE", { enabled: false }))
            .result,
        null,
    );
    await fixture.message("COGNIS_REFRESH_OFFLINE_ROUTES");
    assert.equal(attempts(), 0);
    fixture.unavailable = true;
    await assert.rejects(
        fixture.request("/assets/entry-ABCDEFGH.js"),
        /server_unreachable/,
    );
});

test("full asset storage keeps serving online resources and resumes caching later", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    let full = true;
    const attempts = limitStorage(fixture, () => full);
    for (const path of ["/static/a.css", "/static/b.css"])
        assert.equal(
            await (await fixture.request(path)).text(),
            "public asset",
        );
    assert.equal(attempts(), 1);
    full = false;
    fixture.advance(60_001);
    await fixture.request("/static/b.css");
    assert.equal(attempts(), 2);
    fixture.unavailable = true;
    assert.equal(
        await (await fixture.request("/static/b.css")).text(),
        "public asset",
    );
});

test("policy writes can reclaim optional files while keeping route assets, the shell and unrelated storage", async () => {
    const fixture = workerFixture();
    fixture.guards = ["guard"];
    fixture.routes = [
        {
            public: true,
            scriptUrl: "/static/lesson.js",
            offline: { assets: [] },
        },
    ];
    await fixture.lifecycle("install");
    const unrelated = await fixture.caches.open("other");
    await unrelated.put("/static/user.css", new Response("unrelated"));
    await fixture.request("/static/lazy.css");
    await fixture.request("/static/lesson.js");
    const runtime = await fixture.caches.open(
        (await fixture.caches.keys()).find((name) => name.endsWith("-runtime")),
    );
    const attempts = limitStorage(fixture, async () =>
        Boolean(await runtime.match("/static/lazy.css")),
    );
    assert.equal(
        (await fixture.message("COGNIS_OFFLINE_ACCESS", { allowed: true }))
            .result,
        null,
    );
    assert.equal(attempts(), 2);
    assert.ok(await unrelated.match("/static/user.css"));
    assert.equal(
        (await fixture.message("COGNIS_OFFLINE_ROUTES")).result[0]
            .offlineAvailable,
        true,
    );
    fixture.unavailable = true;
    assert.equal((await fixture.request("/private", "navigate")).status, 200);
    assert.equal(
        (await fixture.request("/assets/entry-ABCDEFGH.js")).status,
        200,
    );
});

test("quota cannot grant access and recovery is acknowledged after backoff", async () => {
    const fixture = workerFixture();
    fixture.guards = ["guard"];
    await fixture.lifecycle("install");
    let full = true;
    const attempts = limitStorage(fixture, () => full);
    for (let index = 0; index < 4; index++) {
        const reply = await fixture.message("COGNIS_OFFLINE_ACCESS", {
            allowed: true,
        });
        assert.equal(reply.storagePressure, true);
    }
    assert.equal(attempts(), 1);
    fixture.advance(60_001);
    await fixture.message("COGNIS_OFFLINE_ACCESS", { allowed: true });
    assert.equal(attempts(), 2);
    assert.deepEqual(
        fixture.messages.map((message) => message.entry.level),
        ["warn"],
    );
    fixture.unavailable = true;
    await assert.rejects(
        fixture.request("/private", "navigate"),
        /server_unreachable/,
    );
    full = false;
    fixture.advance(60_001);
    assert.equal(
        (await fixture.message("COGNIS_OFFLINE_ACCESS", { allowed: true }))
            .result,
        null,
    );
    assert.equal((await fixture.request("/private", "navigate")).status, 200);
});

test("low headroom pauses optional writes before quota and leaves controls writable", async () => {
    let usage = 9_000_000;
    const fixture = workerFixture({
        estimate: async () => ({ usage, quota: 10_000_000 }),
    });
    await fixture.lifecycle("install");
    const attempts = limitStorage(fixture, () => false);
    assert.equal((await fixture.request("/static/one.css")).status, 200);
    assert.equal(attempts(), 0);
    await fixture.message("COGNIS_OFFLINE_ACCESS", { allowed: true });
    assert.equal(attempts(), 1);
    usage = 1_000;
    fixture.advance(60_001);
    await fixture.request("/static/two.css");
    assert.equal(attempts(), 2);
});

test("optional asset storage limits decoded sizes and concurrent insertions", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    fixture.serve(() => new Response(new Uint8Array(1024 * 1024 + 1)));
    assert.equal((await fixture.request("/static/large.svg")).status, 200);
    fixture.serve(() => new Response("small"));
    await Promise.all(
        Array.from({ length: 130 }, (_, index) =>
            fixture.request("/static/image-" + index + ".svg"),
        ),
    );
    const runtime = await fixture.caches.open(
        (await fixture.caches.keys()).find((name) => name.endsWith("-runtime")),
    );
    assert.equal((await runtime.keys()).length, 128);
    assert.equal(
        fixture.writes.filter((write) => write.url.endsWith("large.svg"))
            .length,
        0,
    );
    assert.ok(await runtime.match("/static/image-129.svg"));
});

test("a failed boot install releases partial storage without deleting the active build", async () => {
    const fixture = workerFixture();
    const active = await fixture.caches.open("cognis-offline-active");
    await active.put("/static/pages/offline.html", new Response("previous"));
    let count = 0;
    limitStorage(fixture, () => ++count > 2);
    await assert.rejects(fixture.lifecycle("install"), {
        name: "QuotaExceededError",
    });
    assert.deepEqual(await fixture.caches.keys(), ["cognis-offline-active"]);
    assert.equal(
        await (await active.match("/static/pages/offline.html")).text(),
        "previous",
    );
});

test("delayed revalidation of an evicted runtime file still respects the entry limit", async () => {
    const fixture = workerFixture();
    await fixture.lifecycle("install");
    fixture.serve(() => new Response("old"));
    for (let index = 0; index < 128; index++)
        await fixture.request("/static/image-" + index + ".svg");
    fixture.advance(60_001);
    const runtime = await fixture.caches.open(
        (await fixture.caches.keys()).find((name) => name.endsWith("-runtime")),
    );
    const oldest = "/static/image-0.svg";
    const delayed = Promise.withResolvers();
    fixture.serve((url) =>
        url.endsWith(oldest) ? delayed.promise : new Response("new"),
    );
    const refresh = fixture.beginRequest(oldest);
    assert.equal(await (await refresh.response).text(), "old");
    await fixture.request("/static/new.svg");
    assert.equal(await runtime.match(oldest), undefined);
    delayed.resolve(new Response("changed"));
    await refresh.finished();
    assert.equal((await runtime.keys()).length, 128);
    assert.equal(await (await runtime.match(oldest)).text(), "changed");
    assert.ok(await runtime.match("/static/new.svg"));
});
