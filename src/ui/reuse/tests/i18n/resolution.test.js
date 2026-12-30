import test from "node:test";
import assert from "node:assert/strict";
import { subscribeDiagnostics } from "../../../../tooling/reuse/diagnostic-fixture.ts";
import { installI18nEnvironment } from "../../../../tooling/reuse/i18n-environment.js";

const xml = (strings) =>
    new Response(
        `<resources>${Object.entries(strings)
            .map(([key, value]) => `<string name="${key}">${value}</string>`)
            .join("")}</resources>`,
    );

async function resolver({ core = {}, component = {}, module = {} } = {}) {
    const environment = installI18nEnvironment((path) => {
        if (path.startsWith("/static/languages/"))
            return xml(core[path.includes("/de/") ? "de" : "en"] ?? {});
        if (path.startsWith("/modules/example/"))
            return xml(module[path.endsWith("/de.xml") ? "de" : "en"] ?? {});
        return xml(component[path.includes("/de/") ? "de" : "en"] ?? {});
    });
    const i18n = await import(`../../i18n.js?fixture=${crypto.randomUUID()}`);
    return { ...i18n, ...environment };
}

test("core keys fall back to English per key even when only German was requested", async () => {
    const host = await resolver({
        core: {
            de: { greeting: "Hallo", empty: " " },
            en: {
                greeting: "Hello",
                empty: "English",
                englishOnly: "Available",
            },
        },
    });
    const i18n = await host.createI18n({ preferredLanguages: ["de"] });
    assert.equal(i18n.locale, "de");
    assert.equal(i18n.translate("greeting"), "Hallo");
    assert.equal(i18n.translate("empty"), "English");
    assert.equal(i18n.translate("englishOnly"), "Available");
    assert.equal(document.documentElement.lang, "de");
    assert.deepEqual(JSON.parse(host.storage.get("cognis_language_priority")), [
        "de",
        "en",
    ]);
    assert.throws(() => i18n.translate("absent"), {
        code: "missing_translation",
        key: "absent",
    });
});

test("module and component bundles merge nonempty preferred values over English keys", async () => {
    const host = await resolver({
        core: { de: { core: "Kern" }, en: { core: "Core" } },
        component: {
            de: { title: "Titel", fallback: "" },
            en: { title: "Title", fallback: "Fallback" },
        },
        module: {
            de: { "module.example.name": "Beispiel" },
            en: {
                "module.example.name": "Example",
                "module.example.help": "Help",
                foreign: "Hidden",
            },
        },
    });
    const i18n = await host.createI18n({
        preferredLanguages: ["de"],
        moduleIds: ["example"],
        componentStringBaseUrls: ["/component"],
    });
    assert.equal(i18n.translate("title"), "Titel");
    assert.equal(i18n.translate("fallback"), "Fallback");
    assert.equal(i18n.translate("module.example.name"), "Beispiel");
    assert.equal(i18n.translate("module.example.help"), "Help");
    assert.throws(() => i18n.translate("foreign"), {
        code: "missing_translation",
    });
});

test("extending a resolver handles missing and empty keys without mutating preferences", async () => {
    const host = await resolver({
        component: {
            de: { title: "Titel", fallback: "" },
            en: { title: "Title", fallback: "Fallback", empty: " " },
        },
    });
    host.storage.set("cognis_language_priority", '["de"]');
    const i18n = await host.extendI18n(
        { locale: "de", translate: (key) => (key === "base" ? "Basis" : "") },
        "/component",
    );
    assert.equal(i18n.translate("title"), "Titel");
    assert.equal(i18n.translate("fallback"), "Fallback");
    assert.equal(i18n.translate("base"), "Basis");
    for (const key of ["absent", "empty"])
        assert.throws(() => i18n.translate(key), {
            code: "missing_translation",
            key,
        });
    assert.equal(host.storage.get("cognis_language_priority"), '["de"]');
    assert.equal(document.documentElement.lang, "de");
});

test("missing English keys in core, module and component resolvers reject empty values", async () => {
    const host = await resolver({
        core: { de: { good: "Gut", empty: " " }, en: { empty: "" } },
        module: { en: { "module.example.empty": " " } },
        component: { en: { componentEmpty: "" } },
    });
    const i18n = await host.createI18n({
        preferredLanguages: ["de"],
        moduleIds: ["example"],
        componentStringBaseUrls: ["/component"],
    });
    for (const key of [
        "absent",
        "empty",
        "module.example.empty",
        "componentEmpty",
    ])
        assert.throws(() => i18n.translate(key), {
            code: "missing_translation",
            key,
        });
});

test("unavailable locale bundles log diagnostics and English fallback still resolves", async (context) => {
    const failures = [];
    const release = subscribeDiagnostics(async (entry) => {
        failures.push(entry);
        return true;
    });
    context.after(release);
    context.mock.method(console, "error", () =>
        assert.fail("Translations must use the logging gateway"),
    );
    installI18nEnvironment((path) =>
        path.includes("/de/")
            ? new Response("", { status: 404 })
            : xml({ title: "English title" }),
    );
    const { extendI18n } = await import(
        `../../i18n.js?fixture=${crypto.randomUUID()}`
    );
    const i18n = await extendI18n(
        { locale: "de", translate: () => "" },
        "/missing-locale",
    );
    assert.equal(i18n.translate("title"), "English title");
    const failure = failures.find(
        (entry) => entry.meta.path === "/missing-locale/de/strings.xml",
    );
    assert.equal(failure.level, "error");
    assert.equal(failure.message, "translation_bundle_load_failed");
    assert.deepEqual(failure.meta, {
        component: "core",
        operation: "loadTranslationBundle",
        locale: "de",
        path: "/missing-locale/de/strings.xml",
        status: 404,
        errorName: "Error",
    });
});

test("background translation completion cannot overwrite a newer locale selection", async () => {
    const pendingEnglish = Promise.withResolvers();
    const { storage } = installI18nEnvironment((path) =>
        path.includes("/en/")
            ? pendingEnglish.promise
            : xml({ title: "Deutsch" }),
    );
    const host = await import(`../../i18n.js?fixture=${crypto.randomUUID()}`);
    document.documentElement.lang = "en";
    host.setPreferredLanguages(["en"], { mode: "manual" });
    const loadingCopy = host.createI18n({
        preferredLanguages: ["en"],
        persistLocale: false,
    });
    host.setPreferredLanguages(["de"], { mode: "manual" });
    document.documentElement.lang = "de";
    const currentPreferences = [...storage];
    const currentCookie = document.cookie;
    pendingEnglish.resolve(xml({ title: "English" }));
    const i18n = await loadingCopy;
    assert.equal(i18n.locale, "en");
    assert.equal(i18n.translate("title"), "English");
    assert.deepEqual([...storage], currentPreferences);
    assert.equal(document.cookie, currentCookie);
    assert.equal(document.documentElement.lang, "de");
});

test("read-only translation fallback does not prune saved locale preferences", async (context) => {
    context.mock.method(console, "error", () => {});
    const { storage } = installI18nEnvironment((path) =>
        path.includes("/de/")
            ? new Response("", { status: 404 })
            : xml({ title: "English fallback" }),
    );
    const host = await import(`../../i18n.js?fixture=${crypto.randomUUID()}`);
    host.setPreferredLanguages(["de"], { mode: "manual" });
    const currentPreferences = [...storage];
    const currentCookie = document.cookie;
    const i18n = await host.createI18n({
        preferredLanguages: ["de"],
        persistLocale: false,
    });
    assert.equal(i18n.locale, "en");
    assert.equal(i18n.translate("title"), "English fallback");
    assert.deepEqual([...storage], currentPreferences);
    assert.equal(document.cookie, currentCookie);
    assert.equal(document.documentElement.lang, "de");
});

test("warmed public component translations remain usable without network", async () => {
    const host = await resolver({
        component: { en: { title: "Cached title" } },
    });
    const base = { locale: "en", translate: (key) => key };
    const first = await host.extendI18n(
        base,
        "/static/modules/example/languages",
    );
    assert.equal(first.translate("title"), "Cached title");
    const requests = host.requests.length;
    globalThis.fetch = async () => {
        throw new TypeError("network unavailable");
    };
    const offline = await host.extendI18n(
        base,
        "/static/modules/example/languages",
    );
    assert.equal(offline.translate("title"), "Cached title");
    assert.equal(host.requests.length, requests);
});

test("hyphenated module IDs load period-delimited translation namespaces without changing their routes", async () => {
    const environment = installI18nEnvironment((path) => {
        if (path.startsWith("/modules/study-language-en/"))
            return xml({
                "module.study.language.en.name": "English Study",
                "module.study.language.en.tutorial.title": "Learn English",
                "module.another.name": "Another owner",
            });
        return xml({});
    });
    const { createI18n } = await import(
        `../../i18n.js?fixture=${crypto.randomUUID()}`
    );
    const i18n = await createI18n({
        preferredLanguages: ["en"],
        moduleIds: ["study-language-en"],
        persistLocale: false,
    });
    assert.equal(
        i18n.translate("module.study.language.en.name"),
        "English Study",
    );
    assert.equal(
        i18n.translate("module.study.language.en.tutorial.title"),
        "Learn English",
    );
    assert.throws(() => i18n.translate("module.another.name"), {
        code: "missing_translation",
    });
    assert.ok(
        environment.requests.some(
            ({ path }) => path === "/modules/study-language-en/strings/en.xml",
        ),
    );
});

test("required bundles distinguish unavailable catalogs from missing keys", async () => {
    installI18nEnvironment((path) =>
        path.startsWith("/available/")
            ? xml(path.includes("/en/") ? { title: "English title" } : {})
            : new Response("", { status: 404 }),
    );
    const { extendI18n } = await import(
        `../../i18n.js?fixture=${crypto.randomUUID()}`
    );
    const base = { locale: "de", translate: () => "" };
    const options = { requireAvailableBundle: true };
    await assert.rejects(extendI18n(base, "/unavailable", options), {
        code: "translation_bundle_unavailable",
    });
    const i18n = await extendI18n(base, "/available", options);
    assert.equal(i18n.translate("title"), "English title");
    assert.throws(() => i18n.translate("absent"), {
        code: "missing_translation",
        key: "absent",
    });
});
