import assert from "node:assert/strict";
import test from "node:test";
import { importTestModule } from "../../../../tooling/reuse/test-module.ts";

test("Library notification links recheck enrollment before loading content or opening Explore", async () => {
    const redirects = [];
    let admin = true;
    let selectedLanguageCode = "fi";
    const location = { search: "?language=ja" };
    const { mount } = await importTestModule(
        new URL("../ui/app/index.js", import.meta.url),
        {
            "/static/reuse/i18n.js": {
                createI18n: async () => ({}),
                applyDocumentTitle() {},
            },
            "/static/reuse/page-composer/index.js": {
                createPageComposer: null,
            },
            "/static/reuse/page-entry.js": { mountWhenDirect() {} },
            "/static/reuse/app-router.js": {
                navigateTo: (path) => redirects.push(path),
            },
            "/static/reuse/side-menu.js": { createSideMenu: null },
            "/static/reuse/escape-html.js": { escapeHtml: null },
            "./data.js": {
                loadLibrary: () => assert.fail("unexpected Library read"),
            },
            "/static/gateways/study/sub-navigation.js": {
                bindStudyNestedNavigation: null,
                createStudyNestedNavigationSlot: null,
                readSelectedStudyLanguageCode: () => "ja",
                loadStudyNestedNavigationModel: async ({
                    fallbackLanguageCode,
                }) => {
                    assert.equal(fallbackLanguageCode, "ja");
                    return {
                        selectedLanguageCode,
                        explorePageUrl: "/study/explore/ja/words",
                    };
                },
            },
            "/static/gateways/study/language.js": { isAdminScope: () => admin },
            "./admin-browser.js": {
                adminLayerGroups: null,
                renderAdminBrowser: null,
            },
            "./admin-interactions/index.js": {
                bindAdminLibraryInteractions: null,
            },
            "./filters.js": { refreshLibraryFilterResults: null },
            "./interactions.js": { bindLibraryInteractions: null },
            "./selection.js": {
                librarySelectionFloatingMenu: null,
                setSelectionMode: null,
            },
            "./requests.js": { loadLibraryRequests: null },
        },
        { window: { location }, URLSearchParams },
    );
    await mount({});
    location.search = "";
    selectedLanguageCode = undefined;
    await mount({});
    admin = false;
    location.search = "?language=ja";
    selectedLanguageCode = "ja";
    await mount({});
    assert.deepEqual(redirects, [
        "/study/settings",
        "/study/settings",
        "/study/explore/ja/words",
    ]);
});
