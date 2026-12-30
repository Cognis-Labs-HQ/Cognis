import * as localePolicy from "../locale-policy.js";
import { createDiagnosticFixture } from "../../../tooling/reuse/diagnostic-fixture.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { loadTestModule } from "../../../tooling/reuse/test-module.ts";
import { createOfflineClientFixture } from "../../../tooling/reuse/offline-client-fixture.js";
import { registerPageRedraw } from "../page-redraw.js";
import { installI18nEnvironment } from "../../../tooling/reuse/i18n-environment.js";

function languageState() {
    const values = new Map([
        ["cognis_account", "learner"],
        ["cognis_access_token", "session"],
        [
            "cognis_ui_preferences",
            JSON.stringify({ languagePriority: ["en", "de", "ja"] }),
        ],
    ]);
    const globals = {
        localStorage: { getItem: (key) => values.get(key) ?? null },
        console,
    };
    return {
        values,
        state: loadTestModule(
            new URL("../ui-language-state.js", import.meta.url),
            {
                "./locale-policy.js": localePolicy,
                "./capabilities.js": createDiagnosticFixture(),
            },
            globals,
        ),
    };
}

test("active locale selection preserves configured membership and order and is isolated by account/session", () => {
    const { values, state } = languageState();
    const before = values.get("cognis_ui_preferences");
    const rollback = state.selectUiLanguage("de");
    assert.equal(state.activeUiLanguage(), "de");
    assert.equal(values.get("cognis_ui_preferences"), before);
    assert.throws(
        () => state.selectUiLanguage("id"),
        /ui_language_not_enabled/,
    );
    rollback();
    assert.equal(state.activeUiLanguage(), undefined);
    state.selectUiLanguage("ja");
    values.set("cognis_access_token", "another-session");
    assert.equal(state.activeUiLanguage(), undefined);
    values.set("cognis_account", "another-account");
    assert.equal(state.activeUiLanguage(), undefined);
    assert.equal(
        state.uiLanguageMembershipChanged(
            { languagePriority: ["en", "de"] },
            { languagePriority: ["de", "en"] },
        ),
        false,
    );
    assert.equal(
        state.uiLanguageMembershipChanged(
            { languagePriority: ["en", "de"] },
            { languagePriority: ["en", "ja"] },
        ),
        true,
    );
});

test("guarded redraw defers locale preparation for unsaved edits, keeps history unchanged and rolls back a failed mount", async (context) => {
    const host = createOfflineClientFixture(() =>
        assert.fail("no HTTP needed"),
    );
    context.after(() => host.controller.abort());
    let path = "/dashboard",
        confirmed = false,
        resume,
        prepared = 0,
        mounts = 0,
        rolledBack = 0;
    registerPageRedraw(host.ctx, {
        currentPath: () => path,
        resolveRoute: async () => ({ id: "dashboard" }),
        allowOfflineRoute: async () => true,
        requestNavigation: (_path, callback) => {
            resume = callback;
            return confirmed;
        },
        mount: async (route) => {
            assert.equal(route, path);
            mounts++;
            return mounts < 2;
        },
    });
    const redraw = host.ctx.capabilities.get("ui:redraw");
    assert.equal(
        await redraw({
            prepare: () => {
                prepared++;
                return () => rolledBack++;
            },
        }),
        false,
    );
    assert.equal(prepared, 0);
    confirmed = true;
    resume();
    await new Promise(setImmediate);
    assert.equal(prepared, 1);
    assert.equal(mounts, 1);
    assert.equal(path, "/dashboard");
    assert.equal(await redraw({ prepare: () => () => rolledBack++ }), false);
    assert.equal(rolledBack, 1);
    path = "/study";
    assert.equal(
        await redraw({
            path: "/dashboard",
            prepare: () => assert.fail("stale redraw"),
        }),
        false,
    );
});

test("enabled component strings are warmed and active-language redraw resolves locally with English fallback", async () => {
    let disconnected = false;
    const host = installI18nEnvironment((path) => {
        assert.equal(disconnected, false, `offline request: ${path}`);
        const german = path.includes("/de/");
        const component = path.startsWith("/static/component/");
        return new Response(
            `<resources><string name="${component ? "title" : "core"}">${german ? "Deutsch" : "English"}</string>${german ? "" : '<string name="fallback">English fallback</string>'}</resources>`,
        );
    });
    host.storage.set("cognis_account", "language-test");
    host.storage.set(
        "cognis_ui_preferences",
        JSON.stringify({ languagePriority: ["en", "de"] }),
    );
    const i18n = await import(`../i18n.js?test=${crypto.randomUUID()}`);
    const state = await import("../ui-language-state.js");
    await i18n.prepareUiLanguages();
    const before = await i18n.createI18n({
        componentStringBaseUrls: ["/static/component/languages"],
        persistLocale: false,
        preferredLanguages: ["en"],
    });
    assert.equal(before.translate("title"), "English");
    const requests = host.requests.length;
    disconnected = true;
    state.selectUiLanguage("de");
    assert.deepEqual(i18n.readDisplayLanguages(["en", "de"]), ["de", "en"]);
    const background = await i18n.createI18n({ persistLocale: false });
    assert.equal(background.locale, "de");
    const after = await i18n.createI18n({
        componentStringBaseUrls: ["/static/component/languages"],
    });
    assert.equal(after.locale, "de");
    assert.equal(after.translate("title"), "Deutsch");
    assert.equal(after.translate("fallback"), "English fallback");
    assert.throws(() => after.translate("missing"), {
        code: "missing_translation",
        key: "missing",
    });
    assert.equal(host.requests.length, requests);
});

test("language shortcut commits after two seconds, coalesces clicks and releases replaced bindings", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const handlers = new Map();
    const toggle = {
        hidden: false,
        replaceChildren() {},
        append() {},
        setAttribute() {},
        addEventListener(name, callback, { signal }) {
            handlers.set(name, callback);
            signal.addEventListener(
                "abort",
                () => {
                    if (handlers.get(name) === callback) handlers.delete(name);
                },
                { once: true },
            );
        },
    };
    const selected = [];
    const globals = {
        localStorage: { getItem: () => "opaque-session" },
        document: { querySelector: () => toggle, createElement: () => ({}) },
        window: new EventTarget(),
        AbortController,
        setTimeout,
        clearTimeout,
        console,
    };
    const client = loadTestModule(
        new URL("../language-toggle.js", import.meta.url),
        {
            "./capabilities.js": createDiagnosticFixture(),
            "./ui-language-catalog.js": {
                loadUiLanguageCatalog: async () =>
                    ["en", "de", "ja"].map((iso_code) => ({
                        iso_code,
                        name: iso_code,
                        flag: `/static/assets/flags/${iso_code}.svg`,
                    })),
                changeUiLanguage: async (code) => {
                    selected.push(code);
                    return true;
                },
            },
            "./ui-language-state.js": { activeUiLanguage: () => "en" },
            "./i18n.js": { readPreferredLanguages: () => ["en", "de", "ja"] },
            "./ui-preferences.js": {
                loadUiPreferences: () =>
                    assert.fail("supplied preferences must be reused"),
            },
        },
        globals,
    );
    const options = {
        i18n: { locale: "en", translate: (key) => key },
        preferences: { languagePriority: ["en", "de", "ja"] },
        showToast: () => assert.fail("no error toast"),
        navigateTo: () => {},
    };
    await client.bindLanguageToggle(options);
    handlers.get("click")();
    context.mock.timers.tick(1999);
    assert.deepEqual(selected, []);
    handlers.get("click")();
    context.mock.timers.tick(1999);
    assert.deepEqual(selected, []);
    context.mock.timers.tick(1);
    await Promise.resolve();
    assert.deepEqual(selected, ["ja"]);
    handlers.get("click")();
    await client.bindLanguageToggle(options);
    context.mock.timers.tick(2000);
    assert.deepEqual(selected, ["ja"]);
});
