import * as storeView from "../../app/modules/store-view.js";
import { createDiagnosticFixture } from "../../../tooling/reuse/diagnostic-fixture.ts";
import { guides, settingsSignal } from "../../app/modules/guides.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
    importTestModule,
    loadTestModule,
} from "../../../tooling/reuse/test-module.ts";
import * as filters from "../../app/modules/filters.js";
import * as presentation from "../../app/modules/presentation.js";
import * as detailRendering from "../../app/modules/detail-rendering.js";
import { escapeHtml } from "../../reuse/escape-html.js";
import { flowHost } from "../../reuse/tests/fixtures/flow-host.js";
import * as dependencies from "../../app/modules/dependencies.js";
import { replaceMountScope } from "../../reuse/mount-scope.js";

const missing = (key) =>
    Object.assign(new Error(`missing_translation:${key}`), {
        code: "missing_translation",
        key,
    });

async function fixture(
    context,
    {
        failTranslations = false,
        settings,
        sourceFailures = [],
        install,
        tasks = [],
    } = {},
) {
    const strings = new Map();
    for (const path of [
        "../../languages/en/strings.xml",
        "../../app/modules/languages/en/strings.xml",
    ])
        for (const [, key, value] of readFileSync(
            new URL(path, import.meta.url),
            "utf8",
        ).matchAll(/<string name="([^"]+)">([^<]*)<\/string>/g))
            strings.set(key, value);
    const i18n = {
        locale: "en",
        translate: (key) => {
            if (!strings.has(key)) throw missing(key);
            return strings.get(key);
        },
    };
    const lifecycle = [];
    let snapshotVersion = 0;
    let sourceList = [];
    const messages = [],
        errors = [],
        operations = [],
        handlers = new Map();
    const module = (id, version) => ({
        id,
        uuid: id,
        name: `module.${id.replaceAll("-", ".")}.name`,
        summary: `module.${id.replaceAll("-", ".")}.summary`,
        description: `module.${id.replaceAll("-", ".")}.description`,
        categories: [id === "elevenlabs-tts" ? "audio" : "education"],
        tags: [`module.${id.replaceAll("-", ".")}.tag`],
        ui: { stringsBaseUrl: `/catalog/${id}` },
        version,
        installedVersion: version,
        installed: true,
        status: "enabled",
        installedBranch: "master",
        defaultBranch: "master",
        branches: [
            {
                name: "master",
                version: id === "study-language-ja" ? "4.0.2" : version,
                commit: "new",
            },
        ],
    });
    const initial = [
        module("study-language-ja", "4.0.1"),
        module("elevenlabs-tts", "2.0.1"),
    ];
    if (settings) initial[0].status = "disabled";
    let translationFailure = failTranslations;
    let waitForStrings = () => Promise.resolve();
    const diagnostics = createDiagnosticFixture();
    const localized = loadTestModule(
        new URL("../../reuse/presentation.js", import.meta.url),
        {
            "./i18n.js": {
                extendI18n: async (_base, url) => {
                    await waitForStrings();
                    const id = url.split("/").at(-1);
                    if (
                        id === "elevenlabs-tts" &&
                        translationFailure === "bundle"
                    )
                        throw Object.assign(
                            new Error("Fixture bundle unavailable"),
                            {
                                code: "translation_bundle_unavailable",
                            },
                        );
                    const bundle = new Map([
                        [
                            `module.${id.replaceAll("-", ".")}.name`,
                            id === "elevenlabs-tts"
                                ? "ElevenLabs Speech"
                                : "Japanese",
                        ],
                        [
                            `module.${id.replaceAll("-", ".")}.summary`,
                            "Summary",
                        ],
                        [
                            `module.${id.replaceAll("-", ".")}.description`,
                            "Description",
                        ],
                        [`module.${id.replaceAll("-", ".")}.tag`, "Speech"],
                    ]);
                    if (
                        id === "elevenlabs-tts" &&
                        ["name", "tag"].includes(translationFailure)
                    )
                        bundle.delete(
                            `module.elevenlabs.tts.${translationFailure}`,
                        );
                    return {
                        translate: (key) => {
                            if (!bundle.has(key)) throw missing(key);
                            return bundle.get(key);
                        },
                    };
                },
            },
        },
    );
    const catalog = loadTestModule(
        new URL("../../app/modules/catalog.js", import.meta.url),
        {
            "../../reuse/capabilities.js": diagnostics,
            "./assets.js": {
                loadAuthenticatedModuleAssets: async (modules) =>
                    assert.ok(Array.isArray(modules)),
            },
            "../../reuse/presentation.js": localized,
        },
    );
    const window = new EventTarget();
    Object.assign(window, {
        scrollX: 0,
        scrollY: 0,
        setInterval: (callback, interval) => {
            handlers.set(interval === 2000 ? "tasks" : "poll", callback);
            return 1;
        },
        clearInterval: () => handlers.delete("poll"),
    });
    const root = {
        addEventListener: (name, callback) => handlers.set(name, callback),
        querySelector: (selector) =>
            selector === "[data-module-sidebar]" ? sidebar : null,
    };
    const sidebar = { outerHTML: "" };
    const floating = { innerHTML: "", hidden: false };
    let composerOptions;
    let storeMarkup;
    const render = () => {
        storeMarkup = composerOptions.elements[0].render();
        composerOptions.toolbar[0].render();
    };
    const unused = () => assert.fail("unexpected action");
    const api = {
        loadModuleTasks: async () => structuredClone(tasks),
        loadMarketplaceState: async (etag) => {
            operations.push("state-poll");
            const current = `"fixture-${snapshotVersion}"`;
            return etag === current
                ? null
                : {
                      etag: current,
                      sources: structuredClone(sourceList),
                      installed: structuredClone(initial),
                      cached: structuredClone(initial),
                  };
        },
        loadAvailableModules: async (sourceUuids, forceRefresh) => {
            operations.push("source-scan");
            handlers.set("last-scan", { sourceUuids, forceRefresh });
            return {
                modules: structuredClone(initial),
                sourceFailures,
            };
        },
        moduleMutationUncertainty: () => undefined,
        installModule: async (module, branch, enabled, { action }) => {
            operations.push([branch, enabled, action].join("/"));
            await install;
            operations.push(`installed:${module.id}`);
            return { version: "4.0.2", restartRequired: true };
        },
        setModuleEnabled: async (id, enabled) =>
            operations.push(`${enabled ? "enabled" : "disabled"}:${id}`),
        saveModuleReleaseChannel: unused,
        uninstallModule: unused,
        deleteModuleConfig: unused,
    };
    const activation = {
        mountConfigurationLinks() {},
        activateModule: unused,
        enableModuleWithIntegrityCheck: async () => {
            operations.push("reenabled");
            if (settings) await settings.enable;
            return true;
        },
        modulePreferenceLabels: () => ({ i18n }),
    };
    const host = flowHost();
    host.ctx.capabilities.contribute("ui:moduleTutorialTargets", {
        settingsSignal: () => settings?.signal,
    });
    const ownedOperations = loadTestModule(
        new URL("../../app/modules/operations.js", import.meta.url),
        {
            "../../reuse/escape-html.js": { escapeHtml },
            "../../reuse/popup.js": { openPopup: unused },
            "./api.js": api,
            "./activation.js": activation,
            "./preferences.js": {
                openModulePreferences: async (_module, _labels, options) => {
                    assert.ok(settings, "unexpected preferences opening");
                    assert.equal(options?.signal, settings.captured);
                    assert.equal(options.signal.aborted, true);
                    operations.push("cancelled-preferences");
                    return null;
                },
            },
            "./presentation.js": presentation,
            "./release-channels.js": { selectReleaseChannel: unused },
            "./uninstall.js": { confirmModuleUninstall: unused },
        },
    );
    const lifecycleModule = loadTestModule(
        new URL("../../app/modules/lifecycle.js", import.meta.url),
        {
            "../../reuse/ui-ctx.js": {
                uiCtx: host.ctx,
            },
            "./operations.js": ownedOperations,
            "./api.js": {
                loadMarketplaceState: unused,
                moduleMutationUncertainty: unused,
                setModuleEnabled: unused,
            },
            "./dependencies.js": {
                resolveModuleLifecycleErrorMessage: () => null,
            },
            "../../reuse/toast.js": {
                showToast: (message, options) =>
                    messages.push({ message, ...options }),
            },
        },
        { window, Event, CustomEvent },
    );
    const scope = new AbortController();
    context.after(() => scope.abort());
    const page = await importTestModule(
        new URL("../../app/modules/index.js", import.meta.url),
        {
            "../../reuse/capabilities.js": createDiagnosticFixture(),
            "./guides.js": { guides, settingsSignal },
            "./lifecycle.js": {
                ...lifecycleModule,
                dispatchModuleLifecycleRefresh: (
                    module,
                    action,
                    source,
                    refreshNavigation = true,
                ) =>
                    lifecycle.push([
                        module.id,
                        module.status,
                        action,
                        refreshNavigation,
                    ]),
            },
            "./activation.js": activation,
            "./catalog.js": catalog,
            "./filters.js": filters,
            "./store-view.js": storeView,
            "../../reuse/template-loader.js": {
                loadTemplate: async (name) =>
                    readFileSync(
                        new URL(
                            `../../public/templates/${name}.html`,
                            import.meta.url,
                        ),
                        "utf8",
                    ),
            },
            "../../reuse/i18n.js": {
                createI18n: async () => i18n,
                applyDocumentTitle: (i18n, key) => i18n.translate(key),
            },
            "../../reuse/page-composer/index.js": {
                createPageComposer: (_root, options) => {
                    composerOptions = options;
                    return {
                        init: async () => render(),
                        refreshElements: render,
                    };
                },
            },
            "../../reuse/page-composer/dom-position.js": {
                getFloatingSlot: () => floating,
                restoreWindowScrollPosition: () =>
                    assert.equal(window.scrollY, 0),
            },
            "../../reuse/escape-html.js": { escapeHtml },
            "../../reuse/popup.js": { openPopup: unused },
            "../../reuse/toast.js": {
                showToast: (message, options) =>
                    messages.push({ message, ...options }),
            },
            "../../reuse/markdown-renderer.js": { renderMarkdown: String },
            "../../reuse/button-loading.js": {
                beginButtonLoading: () => {
                    operations.push("loading");
                    return () => operations.push("finished");
                },
            },
            "../../reuse/page-entry.js": {
                beginPageLoading: () => () => operations.push("mounted"),
                mountWhenDirect: async (mount) =>
                    assert.equal(typeof mount, "function"),
            },
            "../../reuse/mount-scope.js": { replaceMountScope },
            "../../reuse/hamburger-menu.js": { openHamburgerMenu: unused },
            "../../reuse/ui-ctx.js": {
                uiCtx: host.ctx,
            },
            "./carousel.js": {
                initializeScreenshotCarousels: () => () =>
                    operations.push("carousel"),
                revealLoadedModulePictures: () => operations.push("pictures"),
                updateScreenshotCarousel: unused,
            },
            "./api.js": api,
            "./presentation.js": {
                ...presentation,
                ...localized,
                detailModuleUuid: () =>
                    failTranslations ? null : "study-language-ja",
            },
            "./preferences.js": {
                openModulePreferences: async (_module, _labels, options) => {
                    assert.ok(settings, "unexpected preferences opening");
                    assert.equal(options?.signal, settings.captured);
                    assert.equal(options.signal.aborted, true);
                    operations.push("cancelled-preferences");
                    return null;
                },
            },
            "./uninstall.js": { confirmModuleUninstall: unused },
            "./source-settings.js": {
                openMarketplaceSettings: async () =>
                    structuredClone(sourceList),
            },
            "./assets.js": {
                resolveModuleAssetUrl: () => "",
                loadAuthenticatedModuleAssets: async (modules) =>
                    assert.ok(Array.isArray(modules)),
            },
            "./dependencies.js": dependencies,
            "./release-channels.js": {
                releaseChannels: (module) => module.branches ?? [],
                selectReleaseChannel: unused,
            },
            "./polling.js": loadTestModule(
                new URL("../../app/modules/polling.js", import.meta.url),
                {},
                { window },
            ),
            "./detail-rendering.js": detailRendering,
        },
        {
            window,
            console: {
                error: (...args) => errors.push(args),
            },
            AbortController,
            CustomEvent: class extends Event {
                constructor(name, options) {
                    super(name);
                    this.detail = options.detail;
                }
            },
            Event,
        },
    );
    await page.mount(root, { signal: scope.signal });
    const published = () =>
        failTranslations
            ? storeMarkup.includes("data-module-uuid")
            : floating.innerHTML.includes("data-module-update");
    for (let pass = 0; pass < 20 && !published(); pass++)
        await new Promise(setImmediate);
    assert.ok(published(), "Marketplace published its initial catalog");
    return {
        get storeMarkup() {
            return storeMarkup;
        },
        repairTranslations: () => {
            translationFailure = false;
        },
        isRefreshPending: page.isMarketplaceRefreshPending,
        catalog,
        i18n,
        messages,
        diagnostics: diagnostics.entries,
        errors,
        operations,
        handlers,
        initial,
        lifecycle,
        localized,
        sidebar,
        reviseSnapshot: () => snapshotVersion++,
        stall: () => {
            snapshotVersion++;
            let release;
            const promise = new Promise((resolve) => {
                release = resolve;
            });
            waitForStrings = () => promise;
            return release;
        },
        changeSources: () => {
            sourceList = [{ uuid: "new-source" }];
            snapshotVersion++;
        },
        clickButton: async ({
            id = "",
            attribute,
            dataset = {},
            uuid = "study-language-ja",
        } = {}) => {
            const target = {
                dataset,
                id,
                hasAttribute: (name) => name === attribute,
                getAttribute: () => uuid,
                closest: (selector) => (selector === "button" ? target : null),
            };
            await handlers.get("click")({ target });
        },
    };
}

test("a Japanese update can redraw safely while another module's catalog translations are pending", async (context) => {
    const state = await fixture(context);
    const release = state.stall();
    context.after(release);
    state.handlers.get("poll")();
    await new Promise(setImmediate);
    await state.clickButton({ attribute: "data-module-update" });
    assert.deepEqual(state.errors, []);
    assert.ok(
        state.messages.some(
            ({ variant, message }) =>
                variant === "success" && message === "Module upgraded.",
        ),
    );
    assert.equal(
        state.messages.some(({ variant }) => variant === "error"),
        false,
    );
    assert.match(state.sidebar.outerHTML, /Audio/);
    assert.deepEqual(
        state.operations.filter(
            (operation) =>
                operation.startsWith("disabled:") || operation === "reenabled",
        ),
        ["disabled:study-language-ja"],
    );
    assert.ok(
        state.messages.some(
            ({ message }) =>
                message ===
                state.i18n.translate("ui.app.modules.restart_required"),
        ),
    );
    release();
    await new Promise(setImmediate);
});

test("refresh reports a failed source and preserves its cached catalog", async (context) => {
    const state = await fixture(context, {
        sourceFailures: [
            { sourceName: "Fixture", code: "module_source_refresh_failed" },
        ],
    });
    await state.clickButton({ id: "module-source-refresh" });
    assert.deepEqual(state.messages, [
        {
            variant: "warning",
            message:
                "Could not refresh Fixture. Saved module information was kept.",
        },
    ]);
    assert.match(state.storeMarkup, /<h2>Japanese/);
    assert.equal(state.isRefreshPending(), false);
});

test("discovery prepares detached copies and isolates a missing translation", async (context) => {
    const state = await fixture(context);
    const published = await state.catalog.prepareInstalledCatalog(
        state.initial,
        [],
        state.i18n,
    );
    const before = structuredClone(published);
    const release = state.stall();
    const incoming = {
        ...state.initial[1],
        name: "module.elevenlabs.tts.missing",
    };
    const pending = state.catalog.prepareDiscoveredCatalog(
        published,
        [incoming],
        state.i18n,
    );
    await new Promise(setImmediate);
    assert.deepEqual(structuredClone(published), before);
    assert.equal(
        filters.formatModuleTag(
            "module.elevenlabs.tts.tag",
            published,
            state.i18n,
        ),
        "Speech",
    );
    release();
    const discovered = await pending;
    assert.equal(discovered[0].localizedPresentation.name, "Japanese");
    assert.equal(discovered[1].id, "elevenlabs-tts");
    assert.equal(discovered[1].presentationError, "missing_translation");
    assert.equal(state.diagnostics.at(-1)[2].translationKey, incoming.name);
    assert.deepEqual(structuredClone(published), before);
});

test("catalog metadata keeps its matching locale bundle when installed metadata has another namespace", async (context) => {
    const state = await fixture(context);
    const installed = {
        ...state.initial[0],
        name: "module.installed.name",
        summary: "module.installed.summary",
        ui: { stringsBaseUrl: "/installed/other" },
        status: "disabled",
    };
    const catalog = await state.catalog.prepareInstalledCatalog(
        state.initial,
        [installed],
        state.i18n,
    );
    assert.equal(catalog[0].localizedPresentation.name, "Japanese");
    assert.equal(catalog[0].name, "module.study.language.ja.name");
    assert.equal(catalog[0].status, "disabled");
    assert.equal(catalog[0].ui.stringsBaseUrl, "/installed/other");
    assert.equal(
        catalog[0].catalogPresentation.ui.stringsBaseUrl,
        "/catalog/study-language-ja",
    );
    assert.equal(state.initial[0].status, "enabled");
});

test("an unchanged mounted marketplace performs only its state poll without redrawing", async (context) => {
    const state = await fixture(context);
    state.handlers.get("poll")();
    await new Promise(setImmediate);
    const pictures = state.operations.filter(
        (operation) => operation === "pictures",
    ).length;
    const reads = state.operations.filter(
        (operation) => operation === "state-poll",
    ).length;
    for (let interval = 0; interval < 10; interval++) {
        state.handlers.get("poll")();
        await new Promise(setImmediate);
    }
    assert.equal(
        state.operations.filter((operation) => operation === "state-poll")
            .length,
        reads + 10,
    );
    assert.equal(
        state.operations.filter((operation) => operation === "pictures").length,
        pictures,
    );
    assert.deepEqual(state.errors, []);
});

test("saving source settings still triggers discovery after the visible source list has changed", async (context) => {
    const state = await fixture(context);
    state.handlers.get("poll")();
    await new Promise(setImmediate);
    const scans = state.operations.filter(
        (operation) => operation === "source-scan",
    ).length;
    state.changeSources();
    await state.clickButton({ id: "module-marketplace-settings" });
    await state.clickButton({ attribute: "data-module-update" });
    await new Promise(setImmediate);
    state.handlers.get("poll")();
    await new Promise(setImmediate);
    assert.equal(
        state.operations.filter((operation) => operation === "source-scan")
            .length,
        scans + 1,
    );
    assert.deepEqual(state.errors, []);
});

for (const failTranslations of ["name", "tag", "bundle"]) {
    test(`one module's ${failTranslations} failure keeps the catalog visible and refresh can recover it`, async (context) => {
        const state = await fixture(context, { failTranslations });
        assert.match(state.storeMarkup, /<h3>Japanese/);
        assert.match(state.storeMarkup, /<h3>elevenlabs-tts/);
        assert.match(
            state.storeMarkup,
            failTranslations === "bundle"
                ? /Module details are unavailable/
                : /A required module translation is missing/,
        );
        assert.match(
            state.sidebar.outerHTML,
            /data-store-category="education"/,
        );
        assert.doesNotMatch(
            state.sidebar.outerHTML,
            /module.elevenlabs.tts.tag/,
        );
        assert.deepEqual(state.messages, []);
        assert.deepEqual(state.errors, []);
        assert.equal(
            state.diagnostics[0][1],
            failTranslations === "bundle"
                ? "module_marketplace_presentation_unavailable"
                : "module_marketplace_translation_missing",
        );
        assert.equal(state.diagnostics[0][2].moduleId, "elevenlabs-tts");
        if (failTranslations !== "bundle")
            assert.equal(
                state.diagnostics[0][2].translationKey,
                `module.elevenlabs.tts.${failTranslations}`,
            );

        const countScans = () =>
            state.operations.filter((operation) => operation === "source-scan")
                .length;
        const scansBeforeRefresh = countScans();
        state.repairTranslations();
        await state.clickButton({ id: "module-source-refresh" });
        assert.equal(countScans(), scansBeforeRefresh + 1);
        assert.deepEqual(state.handlers.get("last-scan"), {
            sourceUuids: undefined,
            forceRefresh: true,
        });
        assert.equal(state.isRefreshPending(), false);
        assert.match(state.storeMarkup, /<h3>Japanese/);
        assert.match(state.storeMarkup, /<h3>ElevenLabs Speech/);
        assert.match(state.sidebar.outerHTML, /data-store-category="audio"/);
    });
}

test("an unresolved translation key fails explicitly and literal tags remain usable", () => {
    const i18n = {
        translate: (key) => {
            throw missing(key);
        },
    };
    assert.throws(
        () => filters.formatModuleTag("module.example.speech-tools", [], i18n),
        { code: "missing_translation", key: "module.example.speech-tools" },
    );
    assert.equal(
        filters.formatModuleTag("speech-tools", [], i18n),
        "Speech Tools",
    );
});

test("settings capture branch ownership before enabling a disabled module and restore its state on cancellation", async (context) => {
    const branch = new AbortController();
    let finishEnable;
    const settings = {
        signal: branch.signal,
        captured: branch.signal,
        enable: new Promise((resolve) => {
            finishEnable = resolve;
        }),
    };
    const state = await fixture(context, { settings });
    const opening = state.clickButton({
        dataset: { modulePreferences: "study-language-ja" },
    });
    await new Promise(setImmediate);
    assert.ok(state.operations.includes("reenabled"));
    branch.abort();
    settings.signal = undefined;
    finishEnable();
    await opening;
    assert.ok(state.operations.includes("cancelled-preferences"));
    assert.ok(state.operations.includes("disabled:study-language-ja"));
    assert.deepEqual(state.errors, []);
});

test("a click reserves its module immediately while other actions and shared status remain usable", async (context) => {
    const { promise, resolve } = Promise.withResolvers();
    const tasks = [];
    const state = await fixture(context, { install: promise, tasks });
    const update = () => state.clickButton({ attribute: "data-module-update" });
    assert.match(state.storeMarkup, /Enabled · Upgrade/);
    const first = update();
    await new Promise(setImmediate);
    assert.match(state.storeMarkup, /Japanese · Upgrade[\s\S]*Queued/);
    await update();
    const second = state.clickButton({
        attribute: "data-module-disable",
        uuid: "elevenlabs-tts",
    });
    assert.ok(!state.operations.includes("disabled:elevenlabs-tts"));
    assert.equal(
        state.operations.filter((entry) => entry === "master/true/upgrade")
            .length,
        1,
    );
    tasks.push({
        moduleUuid: "study-language-ja",
        action: "upgrade",
        status: "running",
        jobId: "test",
    });
    state.handlers.get("tasks")();
    await new Promise(setImmediate);
    assert.match(
        state.storeMarkup,
        /module-detail[\s\S]*Recent operations[\s\S]*Running/,
    );
    assert.equal(state.storeMarkup.match(/Japanese · Upgrade/g)?.length, 1);
    assert.match(state.storeMarkup, /pagination-controls[\s\S]*Page 1 of 1/);
    resolve();
    await Promise.all([first, second]);
    assert.ok(state.operations.includes("disabled:elevenlabs-tts"));
    tasks[0].status = "completed";
    state.handlers.get("tasks")();
    await new Promise(setImmediate);
    assert.match(state.storeMarkup, /Recent operations[\s\S]*Completed/);
});

test("a scheduled replacement invalidates the module and disabled dependents once", async (context) => {
    const tasks = [];
    const state = await fixture(context, { tasks });
    const [updated, dependent] = state.initial;
    assert.deepEqual(state.lifecycle, []);
    tasks.push({
        moduleUuid: updated.uuid,
        action: "update",
        scheduled: true,
        status: "running",
        jobId: "auto",
    });
    state.handlers.get("tasks")();
    await new Promise(setImmediate);
    assert.deepEqual(state.lifecycle, []);
    Object.assign(updated, {
        status: "disabled",
        restartRequired: true,
        version: "4.0.2",
    });
    dependent.status = "disabled";
    tasks[0].status = "completed";
    state.reviseSnapshot();
    state.handlers.get("tasks")();
    await new Promise(setImmediate);
    assert.deepEqual(state.lifecycle, [
        [updated.id, "disabled", "update", false],
        [dependent.id, "disabled", "disable", true],
    ]);
    state.reviseSnapshot();
    state.handlers.get("poll")();
    await new Promise(setImmediate);
    assert.equal(state.lifecycle.length, 2);
});
