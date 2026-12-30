import test from "node:test";
import assert from "node:assert/strict";
import { installI18nEnvironment } from "../../../../tooling/reuse/i18n-environment.js";

test("component strings use authenticated API requests for protected catalogs", async () => {
    const authorizations = [];
    const { storage } = installI18nEnvironment(async (_path, options) => {
        authorizations.push(options.headers.get("authorization"));
        return new Response(
            '<resources><string name="module.example.name">Example</string></resources>',
            { status: 200 },
        );
    });
    storage.set("cognis_access_token", "catalog-token");
    const { extendI18n } = await import("../../i18n.js");
    const i18n = await extendI18n(
        { locale: "en", translate: (key) => key },
        "https://cognis.test/api/v1/modules/catalog/strings/f055f2e5-227a-5fb4-b934-5397ec32cf2d",
    );
    assert.equal(i18n.translate("module.example.name"), "Example");
    storage.set("cognis_access_token", "another-user-token");
    await extendI18n(
        { locale: "en", translate: (key) => key },
        "https://cognis.test/api/v1/modules/catalog/strings/f055f2e5-227a-5fb4-b934-5397ec32cf2d",
    );
    assert.deepEqual(authorizations, [
        "Bearer catalog-token",
        "Bearer another-user-token",
    ]);
});

async function versionedHost(respond) {
    const environment = installI18nEnvironment(respond);
    environment.storage.set("cognis_account", "administrator");
    environment.storage.set("cognis_access_token", "first-session");
    const importI18n = () =>
        import(`../../i18n.js?fixture=${crypto.randomUUID()}`);
    let { extendI18n } = await importI18n();
    return {
        ...environment,
        async newDocument() {
            ({ extendI18n } = await importI18n());
        },
        load: (revision = "first") =>
            extendI18n(
                {
                    locale: "en",
                    translate(key) {
                        throw Object.assign(
                            new Error(`missing_translation:${key}`),
                            { code: "missing_translation" },
                        );
                    },
                },
                "/api/v1/modules/catalog/strings/example",
                { revision },
            ),
    };
}

const xmlResponse = (name) =>
    new Response(
        `<resources><string name="module.example.name">${name}</string></resources>`,
    );

test("unchanged catalog translations are reused; a changed content revision fetches fresh strings", async () => {
    let name = "Original";
    const host = await versionedHost(async () => xmlResponse(name));
    const resolvers = await Promise.all(
        Array.from({ length: 20 }, () => host.load()),
    );
    assert.ok(
        resolvers.every(
            (resolver) =>
                resolver.translate("module.example.name") === "Original",
        ),
    );
    assert.equal(host.requests.length, 1);
    for (let refresh = 0; refresh < 10; refresh++) await host.load();
    assert.equal(host.requests.length, 1);
    name = "Updated";
    assert.equal(
        (await host.load("second")).translate("module.example.name"),
        "Updated",
    );
    assert.equal(host.requests.length, 2);
    assert.equal(host.requests[1].options.cache, "reload");
});

test("versioned private translations cannot be reused by a changed account or session", async () => {
    const host = await versionedHost(async (_path, options) =>
        xmlResponse(options.headers.get("authorization")),
    );
    assert.equal(
        (await host.load()).translate("module.example.name"),
        "Bearer first-session",
    );
    host.storage.set("cognis_access_token", "second-session");
    assert.equal(
        (await host.load()).translate("module.example.name"),
        "Bearer second-session",
    );
    host.storage.set("cognis_account", "another-administrator");
    await host.load();
    assert.equal(host.requests.length, 3);
});

test("failed translation loads are evicted so the same revision can be retried", async () => {
    let available = false;
    const host = await versionedHost(async () =>
        available
            ? xmlResponse("Recovered")
            : new Response(null, { status: 404 }),
    );
    const missing = await host.load();
    assert.throws(() => missing.translate("module.example.name"), {
        code: "missing_translation",
    });
    available = true;
    assert.equal(
        (await host.load()).translate("module.example.name"),
        "Recovered",
    );
    assert.equal(host.requests.length, 2);
});

test("a late response from an earlier session cannot overwrite current private translations", async () => {
    let finish;
    const pending = new Promise((resolve) => {
        finish = resolve;
    });
    const host = await versionedHost(async (_path, options) =>
        options.headers.get("authorization") === "Bearer first-session"
            ? pending
            : xmlResponse("Current Session"),
    );
    const earlier = host.load();
    await new Promise(setImmediate);
    host.storage.set("cognis_access_token", "current-session");
    assert.equal(
        (await host.load()).translate("module.example.name"),
        "Current Session",
    );
    finish(xmlResponse("Earlier Session"));
    const stale = await earlier;
    assert.throws(() => stale.translate("module.example.name"), {
        code: "missing_translation",
    });
    assert.equal(
        (await host.load()).translate("module.example.name"),
        "Current Session",
    );
    assert.equal(host.requests.length, 2);
});

for (const reset of ["document", "lifecycle"]) {
    test(`versioned private translations bypass fresh HTTP-cache entries after a ${reset} reset`, async () => {
        let published =
            '<resources><string name="module.example.name">Original</string></resources>';
        const httpCache = new Map();
        const host = await versionedHost(async (path, options) => {
            const key = JSON.stringify([
                path,
                options.headers.get("authorization"),
            ]);
            if (options.cache !== "reload" && httpCache.has(key))
                return httpCache.get(key).clone();
            const response = new Response(published, {
                headers: { "cache-control": "private, max-age=3600" },
            });
            httpCache.set(key, response.clone());
            return response;
        });
        assert.equal(
            (await host.load()).translate("module.example.name"),
            "Original",
        );
        published =
            '<resources><string name="module.example.name">Updated</string><string name="module.example.new">New Label</string></resources>';
        if (reset === "document") await host.newDocument();
        else window.dispatchEvent(new Event("cognis:module-lifecycle-changed"));
        const resolvers = await Promise.all(
            Array.from({ length: 20 }, () => host.load("second")),
        );
        for (const resolver of resolvers) {
            assert.equal(resolver.translate("module.example.name"), "Updated");
            assert.equal(resolver.translate("module.example.new"), "New Label");
        }
        assert.equal(host.requests.length, 2);
        assert.equal(host.requests.at(-1).options.cache, "reload");
        assert.equal(
            (await host.load("second")).translate("module.example.new"),
            "New Label",
        );
        assert.equal(host.requests.length, 2);
    });
}
