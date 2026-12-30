import { guides } from "../ui/app/guides.js";
import { importTestModule } from "../../../../tooling/reuse/test-module.ts";
import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";

test("a directly opened Explore card path opens the requested preview without history state", async () => {
    const schema = { id: "ja", language: "ja" };
    const layer = { id: "words", navigationSlug: "vocabulary" };
    const entry = { id: "requested-card", schemaId: "ja", layer: "words" };
    const opened = [];
    const redirects = [];
    const fetched = [];
    const navigationSlot = {
        id: "study-subnav",
        render: () => "Study navigation",
    };
    const navigationModels = [];
    const context = vm.createContext({
        window: {
            location: {
                pathname: "/study/explore/ja/vocabulary/requested-card",
            },
        },
        navigateTo: async (path) => redirects.push(path),
        history: { state: null },
        document: { documentElement: { lang: "en" } },
        createI18n: async () => ({ translate: (key) => key }),
        loadStudyNestedNavigationModel: async () => ({
            selectedLanguageCode: "ja",
        }),
        loadLibrary: async () => ({ schemas: [schema], entries: [] }),
        exploreLayers: () => [{ schema, layer }],
        localizedLabel: () => "Vocabulary",
        createSideMenu: () => ({ render: () => "", mount() {} }),
        loadLibraryRequests: async () => [],
        fetchLibraryForms: async () => [],
        canCreateLayerEntries: () => false,
        applyDocumentTitle() {},
        createStudyNestedNavigationSlot: (model) => {
            navigationModels.push(model);
            return navigationSlot;
        },
        createPageComposer: (_root, options) => {
            assert.equal(options.subNavigation[0], navigationSlot);
            return { init: async () => {} };
        },
        librarySelectionFloatingMenu: () => [],
        bindStudyNestedNavigation() {},
        bindLibraryInteractions() {},
        fetchLibraryEntry: async (id) => {
            fetched.push(id);
            return { entry };
        },
        openEntryPopup: async (...args) => opened.push(args),
        mountWhenDirect: async () => {},
    });
    const workspace = await importTestModule(
        new URL("../ui/app/layer/workspace.js", import.meta.url),
        {
            "../layer-cards.js": { renderBrowser: context.renderBrowser },
        },
        context,
    );
    context.mountLayer = (
        await importTestModule(
            new URL("../ui/app/layer/index.js", import.meta.url),
            {
                "../guides.js": { guides },
                "/static/gateways/study/offline-content.js": {
                    readStudySnapshot: (load) => load(),
                    showOfflineContentNotice: () =>
                        assert.fail("cached entry must open"),
                },
                "/static/gateways/study/reuse/explore.js": {
                    exploreLayers: context.exploreLayers,
                },
                "../entry-popup.js": { openEntryPopup: context.openEntryPopup },
                "/static/gateways/study/library-client.js": {
                    fetchLibraryEntry: context.fetchLibraryEntry,
                    fetchLibraryForms: context.fetchLibraryForms,
                },
                "/static/reuse/side-menu.js": {
                    createSideMenu: context.createSideMenu,
                },
                "/static/reuse/app-router.js": {
                    navigateTo: context.navigateTo,
                },
                "/static/reuse/i18n.js": {
                    createI18n: context.createI18n,
                    applyDocumentTitle: context.applyDocumentTitle,
                },
                "/static/reuse/page-composer/index.js": {
                    createPageComposer: context.createPageComposer,
                },
                "/static/reuse/page-entry.js": {
                    mountWhenDirect: context.mountWhenDirect,
                },
                "/static/gateways/study/sub-navigation.js": {
                    bindStudyNestedNavigation:
                        context.bindStudyNestedNavigation,
                    loadStudyNestedNavigationModel:
                        context.loadStudyNestedNavigationModel,
                    readSelectedStudyLanguageCode:
                        context.readSelectedStudyLanguageCode,
                    createStudyNestedNavigationSlot:
                        context.createStudyNestedNavigationSlot,
                },
                "../data.js": { loadLibrary: context.loadLibrary },
                "./workspace.js": workspace,
                "../filters.js": {
                    refreshLibraryFilterResults:
                        context.refreshLibraryFilterResults,
                },
                "../interactions.js": {
                    bindLibraryInteractions: context.bindLibraryInteractions,
                },
                "../presentation.js": {
                    localizedLabel: context.localizedLabel,
                },
                "../selection.js": {
                    librarySelectionFloatingMenu:
                        context.librarySelectionFloatingMenu,
                },
                "../create-entry/index.js": {
                    chooseCreateLayer: context.chooseCreateLayer,
                    openCreateEntryPopup: context.openCreateEntryPopup,
                },
                "/static/reuse/ui-ctx.js": { uiCtx: context.uiCtx },
                "../requests.js": {
                    loadLibraryRequests: context.loadLibraryRequests,
                },
                "../editability.js": {
                    canCreateLayerEntries: context.canCreateLayerEntries,
                },
            },
            context,
        )
    ).mount;
    await context.mountLayer({ querySelectorAll: () => [] });
    assert.equal(navigationModels[0].selectedLanguageCode, "ja");
    assert.deepEqual(fetched, [entry.id]);
    assert.equal(opened[0][1], entry);
    assert.equal(opened[0][5], "ja");
    context.window.location.pathname =
        "/study/explore/fi/vocabulary/other-card";
    await context.mountLayer({});
    assert.deepEqual(redirects, ["/study/settings"]);
    assert.deepEqual(fetched, [entry.id]);
});
