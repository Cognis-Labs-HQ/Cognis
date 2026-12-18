import { uiCtx } from "../../reuse/ui-ctx.js";
import { subscribeDiagnostics } from "../../../tooling/reuse/diagnostic-fixture.ts";
import { createDiagnosticFixture } from "../../../tooling/reuse/diagnostic-fixture.ts";
import { loadTestModule } from "../../../tooling/reuse/test-module.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

test("runtime error popup renders branded header and supports previous-route fallback", () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/reuse/runtime-error-popup.js"),
        "utf8",
    );

    assert.match(source, /popup-error-report-brand/);
    assert.match(source, /\/static\/assets\/icons\/cognis-icon-384\.png/);
    assert.match(source, /navigateToPreviousRouteIfDifferent/);
    assert.match(source, /window\.history\.state\?\.previousRouterPage/);
    assert.match(source, /hasLoadedMainPageBoilerplate/);
    assert.match(source, /didReloadIntoCurrentDocument/);
    assert.match(source, /shouldNavigateToPreviousRouteOnClose/);
    assert.match(source, /ui\.reuse\.runtime_error_context_route_load/);
    assert.match(source, /ui\.reuse\.runtime_error_context_route_mount/);
    assert.match(source, /id:\s*["']copy["']/);
    assert.match(
        source,
        /import\s*\{\s*copyTextToClipboard\s*\}\s*from\s*["']\.\/clipboard\.js["'];/,
    );
    assert.match(
        source,
        /import\s*\{\s*applyTheme,\s*getStoredTheme\s*\}\s*from\s*["']\.\/theme-toggle\.js["'];/,
    );
    assert.match(source, /applyTheme\(getStoredTheme\(\)\);/);
    assert.match(
        source,
        /window\.location\.assign\(normalizedPreviousRoutePath\)/,
    );
    assert.match(
        source,
        /popupAction === null \|\| popupAction === (["'])close\1/,
    );
});

test("popup styles constrain dialog height and apply themed scrollbars", () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/styles/popup.css"),
        "utf8",
    );

    assert.match(
        source,
        /max-height:\s*calc\(\s*100dvh - max\(var\(--popup-viewport-gap\), env\(safe-area-inset-top\)\) -\s*max\(var\(--popup-viewport-gap\), env\(safe-area-inset-bottom\)\)\s*\);/,
    );
    assert.match(
        source,
        /\.popup-overlay,\s*[\s\S]*\.popup-overlay \*\s*\{\s*scrollbar-color:/m,
    );
    assert.match(source, /\.popup-error-report-brand\s*\{/);
    assert.match(source, /data-popup-action="copy"/);
    assert.match(source, /\/static\/assets\/reuse\/clipboard\.svg/);
});

test("popup caches the complete stylesheet before a service interruption", () => {
    const source = readFileSync(resolve(ROOT, "src/ui/reuse/popup.js"), "utf8");

    assert.match(source, /export function primePopupStylesheet/);
    assert.match(source, /stylesheetCache\.put\(\s*POPUP_STYLESHEET_URL/);
    assert.match(source, /stylesheetCache\?\.match\(POPUP_STYLESHEET_URL\)/);
    assert.match(source, /cachedStylesheet\.textContent = text/);
    const runtimeErrorSource = readFileSync(
        resolve(ROOT, "src/ui/reuse/runtime-error-popup.js"),
        "utf8",
    );
    assert.match(runtimeErrorSource, /void primePopupStylesheet\(\);/);
});

test("popup stylesheet priming reports cache refresh failures", async () => {
    const originalCaches = globalThis.caches;
    const originalConsoleError = console.error;
    const originalFetch = globalThis.fetch;
    const loggedErrors = [];
    const release = subscribeDiagnostics(async (entry) => {
        loggedErrors.push(entry);
        return true;
    });
    globalThis.caches = {
        async open() {
            return {
                async put() {
                    throw new Error("storage denied");
                },
            };
        },
    };
    globalThis.fetch = async () =>
        new Response(".popup { display: block; }", {
            headers: { "content-type": "text/css" },
        });
    console.error = () =>
        assert.fail("Stylesheet failures must use gateway diagnostics");

    try {
        const { primePopupStylesheet } = await import(
            `../../reuse/popup.js?cache-error-test=${Date.now()}`
        );
        await primePopupStylesheet();
    } finally {
        globalThis.caches = originalCaches;
        globalThis.fetch = originalFetch;
        console.error = originalConsoleError;
        release();
    }

    assert.equal(loggedErrors.length, 1);
    assert.equal(loggedErrors[0].message, "popup_stylesheet_cache_failed");
    assert.equal(loggedErrors[0].level, "error");
    assert.deepEqual(loggedErrors[0].meta, {
        component: "ui.popup",
        operation: "writeStylesheetCache",
        href: "/static/styles/popup.css",
        errorName: "Error",
    });
});

test("popup stylesheet priming stores the actual CSS response", async () => {
    const stylesheet = readFileSync(
        resolve(ROOT, "src/ui/styles/popup.css"),
        "utf8",
    );
    const originalCaches = globalThis.caches;
    const originalDocument = globalThis.document;
    const originalFetch = globalThis.fetch;
    const installedStylesheet = { textContent: "stale stylesheet" };
    let storedStylesheet = "";
    let storedUrl = "";
    globalThis.caches = {
        async open() {
            return {
                async put(url, response) {
                    assert.equal(response.headers.has("vary"), false);
                    storedUrl = url;
                    storedStylesheet = await response.text();
                },
            };
        },
    };
    globalThis.document = {
        querySelector() {
            return installedStylesheet;
        },
    };
    globalThis.fetch = async () =>
        new Response(stylesheet, {
            headers: { "content-type": "text/css", vary: "*" },
        });

    try {
        const { primePopupStylesheet } = await import(
            `../../reuse/popup.js?cache-test=${Date.now()}`
        );
        await primePopupStylesheet();
    } finally {
        globalThis.caches = originalCaches;
        globalThis.document = originalDocument;
        globalThis.fetch = originalFetch;
    }

    assert.equal(storedUrl, "/static/styles/popup.css");
    assert.equal(storedStylesheet, stylesheet);
    assert.equal(installedStylesheet.textContent, stylesheet);
});

test("release changelog popup checkbox follows the active color scheme", () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/styles/popup.css"),
        "utf8",
    );

    assert.match(
        source,
        /\.popup-summary-checkbox-row input\[type="checkbox"\]\s*\{[\s\S]*color-scheme:\s*dark;/,
    );
    assert.match(
        source,
        /body\[data-theme="light"\][\s\S]*\.popup-summary-checkbox-row[\s\S]*input\[type="checkbox"\]\s*\{[\s\S]*color-scheme:\s*light;/,
    );
});

test("router stores previous route in history state during SPA navigation", () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/reuse/app-router.js"),
        "utf8",
    );

    assert.match(source, /previousRouterPage/);
    assert.match(
        source,
        /history\.pushState\([\s\S]*\.\.\.state,[\s\S]*routerPage:\s*path,[\s\S]*previousRouterPage,[\s\S]*routerIndex:\s*routerState\.historyIndex/,
    );
});

test("runtime error popup suppresses crash dialogs for connection-interruption failures", async () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/reuse/runtime-error-popup.js"),
        "utf8",
    );

    const openPopupCalls = [];
    const context = {
        console,
        Date,
        applyTheme() {},
        getStoredTheme() {
            return "light";
        },
        openPopup(options) {
            openPopupCalls.push(options);
            return Promise.resolve("close");
        },
        shouldSuppressConnectionRecoveryPopup() {
            return true;
        },
        createI18n() {
            return Promise.resolve({
                t(key) {
                    return key;
                },
            });
        },
        escapeHtml(value) {
            return String(value ?? "");
        },
        getCurrentRoutePath() {
            return "/dashboard";
        },
        normalizeSameOriginRoutePath(routePath) {
            return String(routePath ?? "");
        },
        window: {
            location: {
                href: "https://example.com/dashboard",
            },
            history: {
                back() {},
                state: {},
            },
            addEventListener() {},
        },
        document: {
            referrer: "",
        },
    };
    context.globalThis = context;

    context.__testExports = loadTestModule(
        new URL("../../reuse/runtime-error-popup.js", import.meta.url),
        {
            "./capabilities.js": createDiagnosticFixture(),
            "./ui-ctx.js": { uiCtx },
            "./popup.js": context,
            "./api-client.js": context,
            "./i18n.js": context,
            "./escape-html.js": context,
            "./clipboard.js": context,
            "./theme-toggle.js": context,
            "./route-path.js": context,
        },
        context,
    );

    await context.__testExports.openRuntimeErrorPopup({
        error: new Error('HTTP 503 while loading "/api/v1/users"'),
        context: "Route load failed",
    });

    assert.equal(openPopupCalls.length, 0);
});

test("runtime error popup uses full navigation fallback after reload-origin failures when main boilerplate is missing", async () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/reuse/runtime-error-popup.js"),
        "utf8",
    );

    const locationAssignCalls = [];
    let historyBackCalls = 0;
    const context = {
        console,
        Date,
        applyTheme() {},
        getStoredTheme() {
            return "light";
        },
        openPopup() {
            return Promise.resolve("close");
        },
        shouldSuppressConnectionRecoveryPopup() {
            return false;
        },
        createI18n() {
            return Promise.resolve({
                t(key) {
                    return key;
                },
            });
        },
        escapeHtml(value) {
            return String(value ?? "");
        },
        getCurrentRoutePath() {
            return "/broken";
        },
        normalizeSameOriginRoutePath(routePath) {
            return String(routePath ?? "");
        },
        window: {
            location: {
                href: "https://example.com/broken",
                assign(routePath) {
                    locationAssignCalls.push(routePath);
                },
            },
            history: {
                back() {
                    historyBackCalls += 1;
                },
                state: {
                    previousRouterPage: "/dashboard",
                },
            },
            performance: {
                getEntriesByType() {
                    return [{ type: "reload" }];
                },
            },
            addEventListener() {},
        },
        document: {
            referrer: "",
            querySelector() {
                return null;
            },
        },
    };
    context.globalThis = context;

    context.__testExports = loadTestModule(
        new URL("../../reuse/runtime-error-popup.js", import.meta.url),
        {
            "./capabilities.js": createDiagnosticFixture(),
            "./ui-ctx.js": { uiCtx },
            "./popup.js": context,
            "./api-client.js": context,
            "./i18n.js": context,
            "./escape-html.js": context,
            "./clipboard.js": context,
            "./theme-toggle.js": context,
            "./route-path.js": context,
        },
        context,
    );

    await context.__testExports.openRuntimeErrorPopup({
        error: new Error("Route mount failed"),
        context: "Route mount failed",
    });

    assert.deepEqual(locationAssignCalls, ["/dashboard"]);
    assert.equal(historyBackCalls, 0);
});

test("runtime error popup preserves SPA back navigation when main boilerplate is loaded", async () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/reuse/runtime-error-popup.js"),
        "utf8",
    );

    const locationAssignCalls = [];
    let historyBackCalls = 0;
    const context = {
        console,
        Date,
        applyTheme() {},
        getStoredTheme() {
            return "light";
        },
        openPopup() {
            return Promise.resolve("close");
        },
        shouldSuppressConnectionRecoveryPopup() {
            return false;
        },
        createI18n() {
            return Promise.resolve({
                t(key) {
                    return key;
                },
            });
        },
        escapeHtml(value) {
            return String(value ?? "");
        },
        getCurrentRoutePath() {
            return "/broken";
        },
        normalizeSameOriginRoutePath(routePath) {
            return String(routePath ?? "");
        },
        window: {
            location: {
                href: "https://example.com/broken",
                assign(routePath) {
                    locationAssignCalls.push(routePath);
                },
            },
            history: {
                back() {
                    historyBackCalls += 1;
                },
                state: {
                    previousRouterPage: "/dashboard",
                },
            },
            performance: {
                getEntriesByType() {
                    return [{ type: "reload" }];
                },
            },
            addEventListener() {},
        },
        document: {
            referrer: "",
            querySelector(selector) {
                if (selector === ".app-shell") return {};
                return null;
            },
        },
    };
    context.globalThis = context;

    context.__testExports = loadTestModule(
        new URL("../../reuse/runtime-error-popup.js", import.meta.url),
        {
            "./capabilities.js": createDiagnosticFixture(),
            "./ui-ctx.js": { uiCtx },
            "./popup.js": context,
            "./api-client.js": context,
            "./i18n.js": context,
            "./escape-html.js": context,
            "./clipboard.js": context,
            "./theme-toggle.js": context,
            "./route-path.js": context,
        },
        context,
    );

    await context.__testExports.openRuntimeErrorPopup({
        error: new Error("Route mount failed"),
        context: "Route mount failed",
    });

    assert.deepEqual(locationAssignCalls, []);
    assert.equal(historyBackCalls, 1);
});

test("runtime error popup keeps users on loaded pages after post-load crashes", async () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/reuse/runtime-error-popup.js"),
        "utf8",
    );

    const locationAssignCalls = [];
    let historyBackCalls = 0;
    const context = {
        console,
        Date,
        applyTheme() {},
        getStoredTheme() {
            return "light";
        },
        openPopup() {
            return Promise.resolve("close");
        },
        shouldSuppressConnectionRecoveryPopup() {
            return false;
        },
        createI18n() {
            return Promise.resolve({
                t(key) {
                    return key;
                },
            });
        },
        escapeHtml(value) {
            return String(value ?? "");
        },
        getCurrentRoutePath() {
            return "/meetings/active";
        },
        normalizeSameOriginRoutePath(routePath) {
            return String(routePath ?? "");
        },
        window: {
            location: {
                href: "https://example.com/meetings/active",
                assign(routePath) {
                    locationAssignCalls.push(routePath);
                },
            },
            history: {
                back() {
                    historyBackCalls += 1;
                },
                state: {
                    previousRouterPage: "/meetings",
                },
            },
            addEventListener() {},
        },
        document: {
            referrer: "",
        },
    };
    context.globalThis = context;

    context.__testExports = loadTestModule(
        new URL("../../reuse/runtime-error-popup.js", import.meta.url),
        {
            "./capabilities.js": createDiagnosticFixture(),
            "./ui-ctx.js": { uiCtx },
            "./popup.js": context,
            "./api-client.js": context,
            "./i18n.js": context,
            "./escape-html.js": context,
            "./clipboard.js": context,
            "./theme-toggle.js": context,
            "./route-path.js": context,
        },
        context,
    );

    await context.__testExports.openRuntimeErrorPopup({
        error: new Error("Share button failed"),
        contextKey: "ui.reuse.runtime_error_context_window_runtime",
    });

    assert.deepEqual(locationAssignCalls, []);
    assert.equal(historyBackCalls, 0);
});

test("runtime error popup caches main boilerplate lookup across recovery actions", async () => {
    let queries = 0;
    let backs = 0;
    let now = 10000;
    const context = {
        console,
        Date: { now: () => now },
        Error,
        applyTheme() {},
        getStoredTheme: () => "light",
        shouldSuppressConnectionRecoveryPopup: () => false,
        createI18n: async () => ({ t: (key) => key }),
        escapeHtml: String,
        getCurrentRoutePath: () => "/broken",
        normalizeSameOriginRoutePath: (value) => value,
        openPopup: async () => "close",
        document: {
            referrer: "",
            querySelector: (selector) => {
                assert.equal(selector, ".app-shell");
                queries++;
                return {};
            },
        },
        window: {
            location: {
                href: "https://example.com/broken",
                assign: () => assert.fail("shell navigation must use history"),
            },
            history: { state: {}, back: () => backs++ },
            performance: { getEntriesByType: () => [{ type: "reload" }] },
        },
    };
    const module = loadTestModule(
        new URL("../../reuse/runtime-error-popup.js", import.meta.url),
        {
            "./capabilities.js": createDiagnosticFixture(),
            "./ui-ctx.js": { uiCtx },
            "./popup.js": context,
            "./api-client.js": context,
            "./i18n.js": context,
            "./escape-html.js": context,
            "./clipboard.js": context,
            "./theme-toggle.js": context,
            "./route-path.js": context,
        },
        context,
    );
    await module.openRuntimeErrorPopup({
        error: new Error("first"),
        previousRoute: "/home",
        contextKey: "ui.reuse.runtime_error_context_route_mount",
    });
    now += 2000;
    await module.openRuntimeErrorPopup({
        error: new Error("second"),
        previousRoute: "/home",
        contextKey: "ui.reuse.runtime_error_context_route_mount",
    });
    assert.equal(queries, 1);
    assert.equal(backs, 2);
});

test("runtime error popup copy action writes full crash detail text", async () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/reuse/runtime-error-popup.js"),
        "utf8",
    );

    const copiedValues = [];
    const context = {
        console,
        Date,
        applyTheme() {},
        getStoredTheme() {
            return "light";
        },
        openPopup(options) {
            return Promise.resolve()
                .then(() => options.onAction("copy"))
                .then(() => "close");
        },
        shouldSuppressConnectionRecoveryPopup() {
            return false;
        },
        createI18n() {
            return Promise.resolve({
                t(key) {
                    return key;
                },
            });
        },
        escapeHtml(value) {
            return String(value ?? "");
        },
        getCurrentRoutePath() {
            return "/broken";
        },
        normalizeSameOriginRoutePath(routePath) {
            return String(routePath ?? "");
        },
        async copyTextToClipboard(value) {
            try {
                await context.navigator.clipboard.writeText(value);
                return true;
            } catch {
                return false;
            }
        },
        navigator: {
            clipboard: {
                writeText(value) {
                    copiedValues.push(value);
                    return Promise.resolve();
                },
            },
        },
        window: {
            location: {
                href: "https://example.com/broken",
                assign() {},
            },
            history: {
                back() {},
                state: {
                    previousRouterPage: "/dashboard",
                },
            },
            performance: {
                getEntriesByType() {
                    return [{ type: "reload" }];
                },
            },
            addEventListener() {},
        },
        document: {
            referrer: "",
            querySelector() {
                return {};
            },
        },
    };
    context.globalThis = context;

    context.__testExports = loadTestModule(
        new URL("../../reuse/runtime-error-popup.js", import.meta.url),
        {
            "./capabilities.js": createDiagnosticFixture(),
            "./ui-ctx.js": { uiCtx },
            "./popup.js": context,
            "./api-client.js": context,
            "./i18n.js": context,
            "./escape-html.js": context,
            "./clipboard.js": context,
            "./theme-toggle.js": context,
            "./route-path.js": context,
        },
        context,
    );

    await context.__testExports.openRuntimeErrorPopup({
        error: new Error("Route mount failed"),
        context: "Route mount failed",
        consoleEntries: [
            {
                timestamp: "2026-05-27T00:00:00.000Z",
                level: "error",
                message: "Example console entry",
            },
        ],
    });

    assert.equal(copiedValues.length, 1);
    assert.match(copiedValues[0], /ui\.reuse\.runtime_error_popup_summary/);
    assert.match(copiedValues[0], /Route mount failed/);
    assert.match(copiedValues[0], /https:\/\/example\.com\/broken/);
    assert.match(copiedValues[0], /Example console entry/);
});

test("runtime error popup copy action adds and removes copied class on success", async () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/reuse/runtime-error-popup.js"),
        "utf8",
    );

    const addedClasses = [];
    const removedClasses = [];
    const timeouts = [];
    const copyButton = {
        classList: {
            add(...classNames) {
                addedClasses.push(...classNames);
            },
            remove(...classNames) {
                removedClasses.push(...classNames);
            },
        },
    };
    const overlay = {
        querySelector(selector) {
            if (selector === '[data-popup-action="copy"]') return copyButton;
            return null;
        },
    };

    const context = {
        console,
        Date,
        applyTheme() {},
        getStoredTheme() {
            return "light";
        },
        openPopup(options) {
            return Promise.resolve()
                .then(() => options.onAction("copy", overlay))
                .then(() => "close");
        },
        shouldSuppressConnectionRecoveryPopup() {
            return false;
        },
        createI18n() {
            return Promise.resolve({
                t(key) {
                    return key;
                },
            });
        },
        escapeHtml(value) {
            return String(value ?? "");
        },
        getCurrentRoutePath() {
            return "/broken";
        },
        normalizeSameOriginRoutePath(routePath) {
            return String(routePath ?? "");
        },
        setTimeout(callback, ms) {
            timeouts.push({ fn: callback, ms: ms });
        },
        async copyTextToClipboard(value) {
            try {
                await context.navigator.clipboard.writeText(value);
                return true;
            } catch {
                return false;
            }
        },
        navigator: {
            clipboard: {
                writeText() {
                    return Promise.resolve();
                },
            },
        },
        window: {
            location: { href: "https://example.com/broken", assign() {} },
            history: { back() {}, state: {} },
            addEventListener() {},
        },
        document: {
            referrer: "",
            querySelector() {
                return {};
            },
        },
    };
    context.globalThis = context;

    context.__testExports = loadTestModule(
        new URL("../../reuse/runtime-error-popup.js", import.meta.url),
        {
            "./capabilities.js": createDiagnosticFixture(),
            "./ui-ctx.js": { uiCtx },
            "./popup.js": context,
            "./api-client.js": context,
            "./i18n.js": context,
            "./escape-html.js": context,
            "./clipboard.js": context,
            "./theme-toggle.js": context,
            "./route-path.js": context,
        },
        context,
    );

    await context.__testExports.openRuntimeErrorPopup({
        error: new Error("Boom"),
        context: "test",
    });

    assert.deepEqual(addedClasses, ["popup-action-btn--copied"]);
    assert.equal(timeouts.length, 1);
    assert.equal(timeouts[0].ms, 1500);

    // Simulate timeout firing
    timeouts[0].fn();
    assert.deepEqual(removedClasses, ["popup-action-btn--copied"]);
});

test("runtime error popup copy action skips class toggle when overlay is not an HTMLElement", async () => {
    const source = readFileSync(
        resolve(ROOT, "src/ui/reuse/runtime-error-popup.js"),
        "utf8",
    );

    const timeouts = [];
    const context = {
        console,
        Date,
        applyTheme() {},
        getStoredTheme() {
            return "light";
        },
        openPopup(options) {
            return Promise.resolve()
                .then(() => options.onAction("copy", null))
                .then(() => "close");
        },
        shouldSuppressConnectionRecoveryPopup() {
            return false;
        },
        createI18n() {
            return Promise.resolve({
                t(key) {
                    return key;
                },
            });
        },
        escapeHtml(value) {
            return String(value ?? "");
        },
        getCurrentRoutePath() {
            return "/broken";
        },
        normalizeSameOriginRoutePath(routePath) {
            return String(routePath ?? "");
        },
        setTimeout(callback, ms) {
            timeouts.push({ fn: callback, ms: ms });
        },
        async copyTextToClipboard(value) {
            try {
                await context.navigator.clipboard.writeText(value);
                return true;
            } catch {
                return false;
            }
        },
        navigator: {
            clipboard: {
                writeText() {
                    return Promise.resolve();
                },
            },
        },
        window: {
            location: { href: "https://example.com/broken", assign() {} },
            history: { back() {}, state: {} },
            addEventListener() {},
        },
        document: {
            referrer: "",
            querySelector() {
                return {};
            },
        },
    };
    context.globalThis = context;

    context.__testExports = loadTestModule(
        new URL("../../reuse/runtime-error-popup.js", import.meta.url),
        {
            "./capabilities.js": createDiagnosticFixture(),
            "./ui-ctx.js": { uiCtx },
            "./popup.js": context,
            "./api-client.js": context,
            "./i18n.js": context,
            "./escape-html.js": context,
            "./clipboard.js": context,
            "./theme-toggle.js": context,
            "./route-path.js": context,
        },
        context,
    );

    await context.__testExports.openRuntimeErrorPopup({
        error: new Error("Boom"),
        context: "test",
    });

    assert.equal(timeouts.length, 0);
});

test("popup styling survives storage denial and ignores incomplete or non-CSS responses", async (context) => {
    const installed = { textContent: "previous" };
    const writes = [];
    const diagnostics = [];
    context.after(subscribeDiagnostics((entry) => diagnostics.push(entry)));
    for (const key of ["document", "caches", "fetch"]) {
        const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
        context.after(() => {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else delete globalThis[key];
        });
    }
    globalThis.document = { querySelector: () => installed };
    globalThis.caches = {
        open: async () => ({
            async put(url, response) {
                writes.push(await response.text());
                throw new DOMException("quota", "QuotaExceededError");
            },
        }),
    };
    const responses = [
        new Response("<html>offline</html>", {
            headers: { "content-type": "text/html" },
        }),
        new Response("partial", {
            status: 206,
            headers: { "content-type": "text/css" },
        }),
        new Response(" ", { headers: { "content-type": "text/css" } }),
        new Response(".popup {display:block}", {
            headers: { "content-type": "text/css" },
        }),
    ];
    globalThis.fetch = async () => responses.shift();
    const { primePopupStylesheet } =
        await import("../../reuse/popup.js?cache-denied");
    for (let attempt = 0; attempt < 3; attempt++) {
        await primePopupStylesheet();
        assert.equal(installed.textContent, "previous");
        assert.deepEqual(writes, []);
    }
    await primePopupStylesheet();
    assert.deepEqual(writes, [".popup {display:block}"]);
    assert.equal(installed.textContent, writes[0]);
    assert.equal(diagnostics.length, 1);
    assert.equal(diagnostics[0].level, "warn");
    assert.equal(diagnostics[0].meta.operation, "writeStylesheetCache");
});
