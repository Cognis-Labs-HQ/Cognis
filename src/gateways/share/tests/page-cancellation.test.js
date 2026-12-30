import { createDiagnosticFixture } from "../../../tooling/reuse/diagnostic-fixture.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { importTestModule } from "../../../tooling/reuse/test-module.ts";

for (const [reason, key, prompt] of [
    ["share_requirements_pending", "share.requirements.pending", false],
    ["share_live_session_closed", "share.session.closed.message", true],
]) {
    test(`an SPA share failure renders ${reason} without another authentication`, async () => {
        let state;
        const prompts = [];
        const page = await importTestModule(
            new URL("../ui/app/index.js", import.meta.url),
            {
                "/static/reuse/capabilities.js": createDiagnosticFixture(),
                "../session-flow-hooks.js": {},
                "/static/reuse/i18n.js": {
                    createI18n: async () => ({ translate: (key) => key }),
                    extendI18n: () => assert.fail(),
                    applyDocumentTitle() {},
                },
                "/static/reuse/page-composer/index.js": {
                    createPageComposer: () => ({
                        async init() {},
                        refresh([element]) {
                            state = element.render();
                        },
                    }),
                },
                "/static/reuse/page-entry.js": {
                    mountWhenDirect: async () => false,
                },
                "/static/reuse/escape-html.js": { escapeHtml: String },
                "/static/reuse/ui-ctx.js": {
                    uiCtx: {
                        runFlow: () =>
                            assert.fail("Authentication already completed"),
                    },
                },
                "/static/reuse/page-styles.js": {
                    ensurePageStylesheet: () => assert.fail(),
                },
                "/static/reuse/guest-blocked-popup.js": {
                    installGuestNavigationGuard() {},
                    openGuestBlockedPopup: async (options) =>
                        prompts.push(options),
                },
                "/static/reuse/app-router.js": {
                    navigateTo: () =>
                        assert.fail(
                            "Cancellation should stay on the share page",
                        ),
                },
            },
            { HTMLElement: class {} },
        );
        await page.mount(
            { querySelector: () => null },
            {
                sessionResolution: {
                    authenticated: false,
                    shareAttempted: true,
                    failureReason: reason,
                },
            },
        );
        assert.ok(state.includes(key));
        assert.ok(!state.includes("share-spinner"));
        assert.equal(prompts.length, prompt ? 1 : 0);
        if (prompt) {
            assert.equal(prompts[0].message, key);
            assert.equal(prompts[0].allowBackNavigation, false);
            assert.equal(prompts[0].mandatory, true);
        }
    });
}

for (const [blocked, liveAccount] of [
    ["i18n", false],
    ["composer", false],
    ["providers", false],
    ["strings", false],
    ["styles", false],
    ["strings", true],
]) {
    test(`a cancelled ${liveAccount ? "direct live account" : "share"} page stops after pending ${blocked} work`, async () => {
        const entered = Promise.withResolvers();
        const release = Promise.withResolvers();
        const calls = [];
        const controller = new AbortController();
        const i18n = { translate: (key) => key };
        let options;
        const step = async (name, result) => {
            calls.push(name);
            if (name === blocked) {
                entered.resolve();
                await release.promise;
            }
            return result;
        };
        const page = await importTestModule(
            new URL("../ui/app/index.js", import.meta.url),
            {
                "/static/reuse/capabilities.js": createDiagnosticFixture(),
                "../session-flow-hooks.js": {},
                "/static/reuse/i18n.js": {
                    createI18n: () => step("i18n", i18n),
                    extendI18n: () => step("strings", i18n),
                    applyDocumentTitle: () => calls.push("title"),
                },
                "/static/reuse/page-composer/index.js": {
                    createPageComposer: (_root, input) => {
                        options = input;
                        return {
                            init: () => step("composer"),
                            refresh: () => calls.push("refresh"),
                        };
                    },
                },
                "/static/reuse/page-entry.js": {
                    mountWhenDirect: async () => false,
                },
                "/static/reuse/escape-html.js": { escapeHtml: String },
                "/static/reuse/ui-ctx.js": {
                    uiCtx: {
                        capabilities: {
                            get: (name) =>
                                name === "ui:ensureProvidersLoaded"
                                    ? () => step("providers")
                                    : undefined,
                        },
                        runFlow: () =>
                            assert.fail(
                                "The router already resolved this share.",
                            ),
                    },
                },
                "/static/reuse/page-styles.js": {
                    ensurePageStylesheet: () => step("styles"),
                },
                "/static/reuse/guest-blocked-popup.js": {
                    installGuestNavigationGuard: () => calls.push("guard"),
                    openGuestBlockedPopup: () =>
                        assert.fail("A cancelled share must not open a popup."),
                },
                "/static/reuse/app-router.js": {
                    navigateTo: () =>
                        assert.fail("A cancelled share must not navigate."),
                },
            },
            { console },
        );
        const pending = page.mount(
            { querySelector: () => null },
            {
                signal: controller.signal,
                shareContext: {
                    resourceType: "fixture",
                    payload: {},
                    ...(liveAccount && {
                        contentUrl: "/games",
                        directAccess: true,
                    }),
                    page: {
                        ...(liveAccount && {
                            liveSession: true,
                            liveAccountAdmission: true,
                        }),
                        mountScriptUrl: "/fixture/share-page.js",
                        stringsBaseUrl: "/fixture/languages",
                        stylesheetUrls: ["/fixture.css"],
                    },
                },
            },
        );
        await entered.promise;
        controller.abort();
        const stoppedAt = [...calls];
        release.resolve();
        await pending;
        assert.deepEqual(calls, stoppedAt);
        if (options) assert.equal(options.signal, controller.signal);
    });
}
