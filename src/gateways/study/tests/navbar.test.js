import { loadTestModule } from "../../../tooling/reuse/test-module.ts";
import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { uiCtx } from "../../../ui/reuse/ui-ctx.js";
import { createProviderLifecycle } from "../../../ui/reuse/provider-lifecycle.js";

async function fixture(
    testContext,
    { languages = [], searchFails = false, responseOk = true } = {},
) {
    const links = new Map();
    let searchRegistered = false;
    let loads = 0;
    let renders = 0;
    const navbar = {
        render() {
            renders++;
        },
        contribute(id, link) {
            assert.equal(links.has(id), false);
            links.set(id, link);
            return () => links.delete(id);
        },
    };
    uiCtx.capabilities.contribute("ui:navbarLinks", navbar);
    testContext.after(() =>
        uiCtx.capabilities.remove("ui:navbarLinks", navbar),
    );
    const context = vm.createContext({
        window: new EventTarget(),
        apiFetch: async (url, { signal }) => {
            assert.equal(url, "/api/v1/study/registered-languages");
            assert.equal(signal.aborted, false);
            loads++;
            return { ok: responseOk, json: async () => ({ data: languages }) };
        },
        createI18n: async () => ({
            translate: (key) =>
                ({
                    "ui.reuse.study": "Lernen",
                    "gateway.study.no_languages": "Keine Sprachen",
                })[key],
        }),
        registerSearchIndexing: () => {
            if (searchFails) throw new Error("search_registration_failed");
            searchRegistered = true;
            return () => {
                searchRegistered = false;
            };
        },
    });
    Object.assign(
        context,
        loadTestModule(
            new URL("../ui/navbar.js", import.meta.url),
            {
                "/static/reuse/api-client.js": context,
                "/static/reuse/i18n.js": context,
                "./search/index.js": context,
                "./navigation-client.js": {
                    fetchStudyLanguages: async ({ signal }) => {
                        const response = await context.apiFetch(
                            "/api/v1/study/registered-languages",
                            { signal },
                        );
                        if (!response.ok)
                            throw new Error(
                                "study_navigation_languages_unavailable",
                            );
                        return (await response.json()).data;
                    },
                    fetchStudyPreferences: async () => ({}),
                },
            },
            context,
        ),
    );
    const lifecycle = createProviderLifecycle({
        uiCtx,
        importProvider: async () => ({ mountProvider: context.mountProvider }),
    });
    testContext.after(() => lifecycle.reconcile([]));
    return {
        links,
        context,
        lifecycle,
        loads: () => loads,
        renders: () => renders,
        searchRegistered: () => searchRegistered,
    };
}

for (const languages of [[], [{ code: "ja" }]]) {
    test(`Study navigation uses a localized host contribution with ${languages.length} languages and releases it on disable`, async (testContext) => {
        const state = await fixture(testContext, { languages });
        const providers = [{ scriptUrl: "/study/navbar.js" }];
        await state.lifecycle.reconcile(providers);
        assert.equal(state.loads(), 1);
        assert.equal(state.links.get("study").label, "Lernen");
        assert.equal(state.links.get("study").href, "/study");
        assert.equal(state.links.get("study").disabled, languages.length === 0);
        assert.equal(
            state.links.get("study").title,
            languages.length ? "" : "Keine Sprachen",
        );
        assert.equal(state.searchRegistered(), true);
        assert.equal(state.context.__studyGatewayAvailable, true);
        await state.lifecycle.reconcile(providers);
        assert.equal(state.loads(), 1);
        await state.lifecycle.reconcile([]);
        assert.equal(state.links.size, 0);
        assert.equal(state.searchRegistered(), false);
        assert.equal(state.context.__studyGatewayAvailable, false);
        await state.lifecycle.reconcile(providers);
        assert.equal(state.loads(), 2);
        assert.equal(state.links.size, 1);
    });
}

test("failed Study navigation initialization rolls back its contributed link", async (testContext) => {
    const state = await fixture(testContext, { searchFails: true });
    await assert.rejects(
        state.lifecycle.reconcile([{ scriptUrl: "/study/navbar.js" }]),
        /search_registration_failed/,
    );
    assert.equal(state.links.size, 0);
    assert.equal(state.searchRegistered(), false);
});

test("a failed registered-language read refuses to publish a misleading navigation state", async (testContext) => {
    const state = await fixture(testContext, { responseOk: false });
    await assert.rejects(
        state.lifecycle.reconcile([{ scriptUrl: "/study/navbar.js" }]),
        /study_navigation_languages_unavailable/,
    );
    assert.equal(state.links.size, 0);
});

test("Study updates the mounted link when the first language starts or the last stops", async (testContext) => {
    const languages = [];
    const state = await fixture(testContext, { languages });
    await state.lifecycle.reconcile([{ scriptUrl: "/study/navbar.js" }]);
    const link = state.links.get("study");
    const refresh = async () => {
        state.context.window.dispatchEvent(
            new Event("cognis:module-lifecycle-changed"),
        );
        await new Promise(setImmediate);
    };
    assert.equal(link.disabled, true);
    languages.push({ code: "ja" });
    await refresh();
    assert.equal(link.disabled, false);
    assert.equal(link.title, "");
    languages.pop();
    await refresh();
    assert.equal(link.disabled, true);
    assert.equal(link.title, "Keine Sprachen");
    await state.lifecycle.reconcile([]);
    await refresh();
    assert.equal(state.renders(), 2);
    assert.equal(state.loads(), 3);
});

test("a failed lifecycle refresh reports the operation without replacing the last Study state", async (context) => {
    const logs = [];
    const log = (...args) => logs.push(args);
    uiCtx.capabilities.contribute("ui:log", log);
    context.after(() => uiCtx.capabilities.remove("ui:log", log));
    const state = await fixture(context, { languages: [{ code: "ja" }] });
    await state.lifecycle.reconcile([{ scriptUrl: "/study/navbar.js" }]);
    for (const name of ["TimeoutError", "AbortError"]) {
        state.context.apiFetch = async () => {
            throw new DOMException("private", name);
        };
        state.context.window.dispatchEvent(
            new Event("cognis:module-lifecycle-changed"),
        );
        await new Promise(setImmediate);
    }
    assert.equal(state.links.get("study").disabled, false);
    assert.deepEqual(JSON.parse(JSON.stringify(logs)), [
        [
            "error",
            "study_navbar_refresh_failed",
            {
                component: "study-gateway",
                operation: "refreshNavigation",
                errorName: "TimeoutError",
            },
        ],
    ]);
});
