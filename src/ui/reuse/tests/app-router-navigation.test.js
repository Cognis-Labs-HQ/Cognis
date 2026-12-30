import { documentPageLifecycle } from "../document-page-lifecycle.js";
import { installLiveViewRegistry } from "../offline-live-view.js";
import { createDiagnosticFixture } from "../../../tooling/reuse/diagnostic-fixture.ts";
import { reportClientError } from "../error-reporting.js";
import { uiCtx as flowEngine } from "../ui-ctx.js";
import { registerPageRedraw } from "../page-redraw.js";
import { loadTestModule } from "../../../tooling/reuse/test-module.ts";
import test from "node:test";
import { isMountSignal, replaceMountScope } from "../mount-scope.js";
import assert from "node:assert/strict";
import vm from "node:vm";

function createRouter({
    allowNavigation = true,
    routes,
    prepareStyles,
    onError,
    beginLoading,
    prepareProviders,
    runFlow,
    offline = false,
    allowOfflineRoute = async () => true,
    navigationItems = [],
    importRoute,
} = {}) {
    const flowPrefix = `test:${crypto.randomUUID()}:`;
    const listeners = new Map();
    const listenerCounts = new Map();
    const listen = (type, callback) => {
        listenerCounts.set(type, (listenerCounts.get(type) ?? 0) + 1);
        listeners.set(type, callback);
    };
    const capabilities = new Map();
    const assigned = [];
    const navigationEvents = [];
    const mounted = [];
    const root = { textContent: "Login" };
    const location = new URL("https://cognis.test/login?reason=expired");
    const window = {
        location: Object.assign(location, {
            assign: (path) => assigned.push(path),
        }),
        addEventListener: listen,
        dispatchEvent: (event) => {
            navigationEvents.push(event);
            return allowNavigation;
        },
    };
    const history = {
        state: null,
        replaceState(state) {
            this.state = state;
        },
        pushState(state, _title, path) {
            this.state = state;
            window.location.href = new URL(path, location).href;
        },
    };
    const sandbox = {
        window,
        history,
        URL,
        AbortController,
        performance,
        console,
        document: {
            querySelector: () => root,
            querySelectorAll: () => navigationItems,
            addEventListener: listen,
        },
        CustomEvent: class {
            constructor(type, options) {
                this.type = type;
                Object.assign(this, options);
            }
        },
        uiCtx: {
            registerFlow: (id, stages) =>
                flowEngine.registerFlow(flowPrefix + id, stages),
            extendFlow: (id, stage, hook, callback) =>
                flowEngine.extendFlow(flowPrefix + id, stage, hook, callback),
            runFlow: (id, input) =>
                id === "ui:redraw"
                    ? flowEngine.runFlow(flowPrefix + id, input)
                    : runFlow?.(id, input),
            capabilities: {
                contribute: (name, value) => capabilities.set(name, value),
                get: (name) => capabilities.get(name),
            },
        },
        adoptPageStylesheets() {},
        isMountSignal,
        preparePageStylesheets:
            prepareStyles ||
            (async () => Object.assign(() => {}, { cancel() {} })),
        beginPageLoading: beginLoading || (() => () => {}),
        ensureHostUiProviders: prepareProviders || (async () => {}),
        loadWithSpaImportGuard: (load) =>
            importRoute ? importRoute(location.pathname) : load(),
        getCurrentRoutePath: () =>
            `${location.pathname}${location.search}${location.hash}`,
        clearSpaRouteCache() {},
        loadSpaRoutes: async () =>
            routes || [
                {
                    pattern: /^\/terms-of-service$/,
                    base: "/terms-of-service",
                    public: true,
                    load: async () => ({
                        mount: async (target) => {
                            target.textContent = "Terms";
                            mounted.push("Terms");
                        },
                    }),
                },
            ],
        installRuntimeErrorHandlers() {},
        openRuntimeErrorPopup: async ({ error }) => {
            if (onError) return onError(error);
            throw error;
        },
        isGuestAllowedPath: () => false,
        installComponentPageBroker() {},
        isOffline: () => (typeof offline === "function" ? offline() : offline),
        offlineWorkerRequest: async () => [],
        createI18n: async () => ({ translate: (key) => key }),
        observePerformance() {},
        recordRouteMount() {},
    };
    vm.createContext(sandbox);
    const imports = {
        "./error-reporting.js": { reportClientError },
        "./page-redraw.js": { registerPageRedraw },
        "./offline-state.js": sandbox,
        "./offline-live-view.js": { installLiveViewRegistry },
        "./offline-route-assets.js": { prepareOfflineRouteAssets() {} },
        "./offline-unavailable.js": {
            showOfflineUnavailable: async () => {
                root.textContent = "Offline unavailable";
            },
        },
        "./offline-navigation.js": {
            allowOfflineRoute,
            recoverOfflineNavigation: async ({ restore, fallback }) => {
                const restored = await restore();
                if (!restored) await fallback?.();
                return restored;
            },
            offlineRouteAvailable: () => false,
        },
        "./page-styles.js": sandbox,
        "./mount-scope.js": sandbox,
        "./page-entry.js": sandbox,
        "./document-page-lifecycle.js": { documentPageLifecycle },
        "./route-path.js": loadTestModule(
            new URL("../route-path.js", import.meta.url),
            { "./capabilities.js": createDiagnosticFixture() },
            { window, URL },
        ),
        "./spa-route-registry.js": sandbox,
        "./runtime-error-popup.js": sandbox,
        "./guest-blocked-popup.js": sandbox,
        "./ui-ctx.js": sandbox,
        "./component-page-broker.js": sandbox,
        "./performance-telemetry.js": sandbox,
        "./page-flow-catalog.js": sandbox,
    };
    imports["./offline-navigation-controls.js"] = loadTestModule(
        new URL("../offline-navigation-controls.js", import.meta.url),
        {
            "./capabilities.js": createDiagnosticFixture(),
            "./offline-navigation.js": imports["./offline-navigation.js"],
            "./offline-state.js": sandbox,
            "./route-path.js": imports["./route-path.js"],
        },
        sandbox,
    );
    const reload = () =>
        loadTestModule(
            new URL("../app-router.js", import.meta.url),
            { ...imports, "./capabilities.js": createDiagnosticFixture() },
            sandbox,
        );
    sandbox.router = reload();
    sandbox.router.initializeRouter(root);
    return {
        ...sandbox.router,
        reload,
        listenerCounts,
        listeners,
        assigned,
        root,
        location,
        mounted,
        navigationEvents,
        capabilities,
    };
}

test("the SPA passes a cancelled alternate authentication to the destination mount", async () => {
    let authSignal;
    let received;
    const router = createRouter({
        routes: [
            {
                base: "/share",
                pattern: /^\/share\/fixture$/,
                load: async () => ({
                    mount(_root, options) {
                        received = options;
                    },
                }),
            },
        ],
        runFlow(id, input) {
            assert.equal(id, "authenticate-session");
            assert.equal(input.routePath, "/share/fixture");
            authSignal = input.signal;
            return {
                stageResults: {
                    "resolve-session": [
                        {
                            authenticated: true,
                            shareAttempted: true,
                            failureReason: "share_requirements_pending",
                        },
                    ],
                },
            };
        },
    });
    await router.navigateTo("/share/fixture");
    assert.ok(received);
    assert.equal(received.shareContext, null);
    assert.equal(received.sessionResolution.authenticated, true);
    assert.equal(
        received.sessionResolution.failureReason,
        "share_requirements_pending",
    );
    assert.ok(authSignal instanceof AbortSignal);
    assert.equal(authSignal.aborted, false);
});

function click(target = "", modifiers = {}) {
    return {
        button: 0,
        target: {
            closest: () => ({
                target,
                hasAttribute: () => false,
                getAttribute: () => "/terms-of-service",
            }),
        },
        defaultPrevented: false,
        preventDefault() {
            this.defaultPrevented = true;
        },
        ...modifiers,
    };
}

test("Back to the server-rendered login route loads its document including search", async () => {
    const router = createRouter();
    await router.navigateTo("/terms-of-service");
    assert.equal(router.root.textContent, "Terms");
    router.location.href = "https://cognis.test/login?reason=expired";
    await router.listeners.get("popstate")({ state: { routerIndex: 0 } });
    assert.deepEqual(router.assigned, ["/login?reason=expired"]);
});

test("new tabs and modified clicks retain browser navigation; ordinary clicks mount", async () => {
    const router = createRouter();
    const onClick = router.listeners.get("click");
    for (const event of [
        click("_blank"),
        click("", { ctrlKey: true }),
        click("", { metaKey: true }),
        click("", { button: 1 }),
    ]) {
        await onClick(event);
        assert.equal(event.defaultPrevented, false);
    }
    assert.equal(router.mounted.length, 0);
    const event = click();
    await onClick(event);
    assert.equal(event.defaultPrevented, true);
    assert.equal(router.root.textContent, "Terms");
});

test("missing share renderers decline navigation without leaving the current page", async () => {
    const router = createRouter();
    assert.equal(
        await router.navigateTo("/disabled-provider/shared-content"),
        false,
    );
    assert.deepEqual(router.assigned, []);
    assert.equal(router.root.textContent, "Login");
    assert.equal(router.location.pathname, "/login");
});

function deferred() {
    let resolve;
    const promise = new Promise((done) => {
        resolve = done;
    });
    return { promise, resolve };
}

function routeFixture(path, mount) {
    return {
        pattern: new RegExp(`^${path}$`),
        base: path,
        public: true,
        stylesheets: [path + ".css"],
        load: async () => ({ mount }),
    };
}

test("route style commit waits for destination readiness and superseded mounts cannot commit", async () => {
    const entered = deferred();
    const release = deferred();
    const committed = [];
    const canceled = [];
    const router = createRouter({
        routes: [
            routeFixture("/first", async (root) => {
                root.textContent = "First";
            }),
            routeFixture("/delayed", async (root, { signal }) => {
                entered.resolve();
                await release.promise;
                if (!signal.aborted) root.textContent = "Delayed";
            }),
            routeFixture("/last", async (root) => {
                root.textContent = "Last";
            }),
        ],
        prepareStyles: async (hrefs) =>
            Object.assign(() => committed.push(hrefs[0]), {
                cancel: () => canceled.push(hrefs[0]),
            }),
    });
    await router.navigateTo("/first");
    const delayed = router.navigateTo("/delayed");
    await entered.promise;
    assert.equal(router.root.textContent, "First");
    assert.deepEqual(committed, ["/first.css"]);
    await router.navigateTo("/last");
    release.resolve();
    assert.equal(await delayed, false);
    assert.equal(router.root.textContent, "Last");
    assert.deepEqual(committed, ["/first.css", "/last.css"]);
    assert.ok(canceled.includes("/delayed.css"));
});

test("failed destination keeps outgoing styles and reports the mount failure", async () => {
    const committed = [];
    const errors = [];
    const router = createRouter({
        routes: [
            routeFixture("/first", async (root) => {
                root.textContent = "First";
            }),
            routeFixture("/failure", async () => {
                throw new Error("fixture_mount_failure");
            }),
        ],
        prepareStyles: async (hrefs) =>
            Object.assign(() => committed.push(hrefs[0]), { cancel() {} }),
        onError: (error) => errors.push(error.message),
    });
    await router.navigateTo("/first");
    assert.equal(await router.navigateTo("/failure"), false);
    assert.equal(router.root.textContent, "First");
    assert.deepEqual(committed, ["/first.css"]);
    assert.deepEqual(errors, ["fixture_mount_failure"]);
});

test("content commit accepts only the active route root and signal lineage before DOM replacement", async () => {
    const committed = [];
    let previousSignal;
    const router = createRouter({
        routes: [
            routeFixture("/first", async (root, { signal }) => {
                previousSignal = signal;
                root.textContent = "First";
            }),
            routeFixture("/next", async (root, { signal }) => {
                const commit = router.capabilities.get("navigation:commitPage");
                assert.equal(commit(root, previousSignal), false);
                assert.equal(commit({}, signal), false);
                assert.equal(commit(root), false);
                assert.deepEqual(committed, ["/first.css"]);
                const child = replaceMountScope(null, signal);
                assert.equal(commit(root, child.signal), true);
                assert.equal(root.textContent, "First");
                assert.deepEqual(committed, ["/first.css", "/next.css"]);
                root.textContent = "Next";
            }),
        ],
        prepareStyles: async (hrefs) =>
            Object.assign(() => committed.push(hrefs[0]), { cancel() {} }),
    });
    await router.navigateTo("/first");
    assert.equal(await router.navigateTo("/next"), true);
    assert.equal(
        router.capabilities.get("navigation:commitPage")(
            router.root,
            previousSignal,
        ),
        false,
    );
    assert.deepEqual(committed, ["/first.css", "/next.css"]);
});

test("loading covers provider, entry and fresh-auth stages and releases immediately on supersession", async () => {
    const providers = deferred();
    const entry = deferred();
    const entered = deferred();
    const auth = deferred();
    const authenticating = deferred();
    let active = 0;
    const router = createRouter({
        beginLoading() {
            active++;
            let finished = false;
            return () => {
                if (!finished) {
                    finished = true;
                    active--;
                }
            };
        },
        prepareProviders: () => providers.promise,
        async runFlow(name) {
            assert.equal(name, "authenticate-session");
            authenticating.resolve();
            return auth.promise;
        },
        routes: [
            {
                ...routeFixture("/slow", async () => {}),
                public: false,
                async load() {
                    entered.resolve();
                    await entry.promise;
                    return {
                        mount() {
                            assert.fail("superseded mount");
                        },
                    };
                },
            },
            routeFixture("/last", async (root) => {
                root.textContent = "Last";
            }),
        ],
    });
    const slow = router.navigateTo("/slow");
    await new Promise(setImmediate);
    assert.equal(active, 1);
    providers.resolve();
    await entered.promise;
    assert.equal(active, 1);
    entry.resolve();
    await authenticating.promise;
    assert.equal(active, 1);
    assert.equal(await router.navigateTo("/last"), true);
    assert.equal(active, 0);
    auth.resolve({ stageResults: { "resolve-session": [{}] } });
    assert.equal(await slow, false);
    assert.equal(router.root.textContent, "Last");
    assert.equal(active, 0);
});

test("entry failure releases loading before presenting its error popup", async () => {
    let active = false;
    const router = createRouter({
        beginLoading() {
            active = true;
            return () => {
                active = false;
            };
        },
        routes: [
            {
                ...routeFixture("/broken", async () => {}),
                load: async () => {
                    throw new Error("entry failed");
                },
            },
        ],
        onError(error) {
            assert.equal(error.message, "entry failed");
            assert.equal(active, false);
        },
    });
    assert.equal(await router.navigateTo("/broken"), false);
    assert.equal(active, false);
});

test("absolute same-origin links stay in the SPA when offline", async () => {
    const router = createRouter({
        offline: true,
        prepareProviders: () =>
            assert.fail("offline navigation must not fetch providers"),
    });
    let prevented = false;
    const link = {
        hasAttribute: () => false,
        target: "",
        getAttribute: (name) =>
            name === "href" ? "https://cognis.test/terms-of-service" : null,
    };
    await router.listeners.get("click")({
        defaultPrevented: false,
        button: 0,
        target: { closest: () => link },
        preventDefault() {
            prevented = true;
        },
    });
    assert.equal(prevented, true);
    assert.equal(router.root.textContent, "Terms");
    assert.deepEqual(router.assigned, []);
});

for (const previousAvailable of [true, false]) {
    test(`sudden offline transition stops an unsupported page and recovers gracefully (previous available: ${previousAvailable})`, async () => {
        let offline = false;
        let stopped = false;
        const router = createRouter({
            offline: () => offline,
            allowOfflineRoute: async (route) =>
                !offline || route?.base === "/usable",
            routes: [
                routeFixture("/usable", async (root) => {
                    root.textContent = "Usable";
                }),
                routeFixture("/unsupported", async (root, { signal }) => {
                    root.textContent = "Unsupported";
                    signal.addEventListener("abort", () => {
                        stopped = true;
                    });
                }),
            ],
        });
        if (previousAvailable) await router.navigateTo("/usable");
        await router.navigateTo("/unsupported");
        offline = true;
        router.listeners.get("cognis:connectivity-changed")();
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(stopped, true);
        assert.equal(
            router.root.textContent,
            previousAvailable ? "Usable" : "Offline unavailable",
        );
        assert.ok(
            router.navigationEvents.some(
                (event) => event.type === "cognis:route-will-change",
            ),
        );
    });
}

test("offline recovery retains only the explicitly registered active live view", async () => {
    let offline = false;
    let stopped = false;
    let held = 0;
    const router = createRouter({
        offline: () => offline,
        allowOfflineRoute: async () => !offline,
        routes: [
            routeFixture("/live", async (root, { signal }) => {
                root.textContent = "Live";
                signal.addEventListener("abort", () => {
                    stopped = true;
                });
            }),
        ],
    });
    await router.navigateTo("/live");
    router.capabilities.set("offline:holdLiveView", (root, path) => {
        assert.equal(root, router.root);
        assert.equal(path, "/live");
        held++;
        return true;
    });
    offline = true;
    router.listeners.get("cognis:connectivity-changed")();
    await new Promise(setImmediate);
    assert.equal(held, 1);
    assert.equal(stopped, false);
    assert.equal(router.root.textContent, "Live");
    assert.equal(await router.navigateTo("/unavailable"), false);
});

test("disabled menu destinations ignore activation before resolving or loading routes", async () => {
    for (const href of [
        "/terms-of-service",
        "/administration/modules",
        "/study/library",
    ]) {
        const router = createRouter({
            allowOfflineRoute: () =>
                assert.fail("disabled link must not start recovery"),
        });
        const event = click();
        event.target.closest = () => ({
            target: "",
            hasAttribute: () => false,
            getAttribute: (name) => (name === "aria-disabled" ? "true" : href),
        });
        await router.listeners.get("click")(event);
        assert.equal(event.defaultPrevented, true);
        assert.deepEqual(router.mounted, []);
        assert.deepEqual(router.assigned, []);
        assert.deepEqual(router.navigationEvents, []);
    }
});

test("online-only Logout stays visible, disables on cold or sudden disconnection and re-enables on recovery", async () => {
    for (const initiallyOffline of [false, true]) {
        let offline = initiallyOffline;
        const attributes = new Map([["data-online-only", ""]]);
        const logout = {
            tagName: "BUTTON",
            dataset: {},
            disabled: false,
            hidden: false,
            hasAttribute: (name) => attributes.has(name),
            getAttribute: (name) => attributes.get(name) ?? null,
            setAttribute: (name, value) => attributes.set(name, value),
            removeAttribute: (name) => attributes.delete(name),
        };
        const router = createRouter({
            offline: () => offline,
            navigationItems: [logout],
        });
        await new Promise(setImmediate);
        assert.equal(logout.disabled, initiallyOffline);
        assert.equal(
            attributes.get("aria-disabled"),
            initiallyOffline ? "true" : undefined,
        );
        offline = true;
        router.listeners.get("cognis:connectivity-changed")();
        await new Promise(setImmediate);
        assert.equal(logout.disabled, true);
        assert.equal(logout.hidden, false);
        assert.equal(attributes.get("aria-disabled"), "true");
        offline = false;
        router.listeners.get("cognis:connectivity-changed")();
        await new Promise(setImmediate);
        assert.equal(logout.disabled, false);
        assert.equal(attributes.has("aria-disabled"), false);
        assert.equal(logout.dataset.offlineDisabled, undefined);
    }
});

test("bundled and directly served router copies share one document binding and cancel superseded mounts", async () => {
    const entered = deferred(),
        release = deferred();
    const router = createRouter({
        routes: [
            routeFixture("/delayed-screen", async (root, { signal }) => {
                entered.resolve();
                await release.promise;
                if (!signal.aborted) root.textContent = "Settings";
            }),
            routeFixture("/final-screen", async (root) => {
                root.textContent = "Dashboard";
            }),
        ],
    });
    const other = router.reload();
    other.initializeRouter(router.root);
    assert.equal(router.listenerCounts.get("click"), 1);
    assert.equal(router.listenerCounts.get("popstate"), 1);
    const stale = router.navigateTo("/delayed-screen");
    await entered.promise;
    await other.navigateTo("/final-screen");
    release.resolve();
    await stale;
    assert.equal(router.root.textContent, "Dashboard");
    assert.equal(router.location.pathname, "/final-screen");
    assert.equal(router.assigned.length, 0);
});

test("Settings and other core pages navigate through the same SPA host without document requests", async () => {
    const mounted = [];
    const router = createRouter({
        routes: ["/profile", "/calendar", "/messages", "/study"].map((path) =>
            routeFixture(path, async (root) => {
                root.textContent = path;
            }),
        ),
        runFlow: async () => ({
            stageResults: { "resolve-session": [{ authenticated: true }] },
        }),
        importRoute: async (path) => ({
            mount: async (root) => {
                root.textContent = path;
                mounted.push(path);
            },
        }),
    });
    for (const path of [
        "/settings",
        "/dashboard",
        "/users",
        "/administration",
        "/administration/modules",
        "/profile",
        "/docs",
        "/settings",
        "/dashboard",
    ]) {
        assert.equal(await router.navigateTo(path), true, path);
        assert.equal(router.root.textContent, path);
    }
    assert.equal(mounted.length, 9);
    assert.equal(router.assigned.length, 0);
});

for (const offline of [false, true]) {
    test(`standalone document links honor navigation cancellation and recheck connectivity on resume (offline=${offline})`, async () => {
        let available = !offline;
        const router = createRouter({
            allowNavigation: false,
            offline,
            allowOfflineRoute: async () => available,
        });
        const event = click();
        event.target.closest = () => ({
            target: "",
            hasAttribute: () => false,
            getAttribute: () => "/server-page",
        });
        await router.listeners.get("click")(event);
        assert.equal(event.defaultPrevented, true);
        assert.deepEqual(router.assigned, []);
        if (!offline) {
            const decision = router.navigationEvents.find(
                (event) => event.type === "cognis:route-before-navigate",
            );
            assert.ok(decision);
            available = false;
            assert.equal(await decision.detail.resume(), false);
            assert.deepEqual(router.assigned, []);
            available = true;
            assert.equal(await decision.detail.resume(), true);
            assert.deepEqual(router.assigned, ["/server-page"]);
        }
    });
}

test("SPA restoration interrupts a pending mount and remounts the current route once", async () => {
    const firstMount = Promise.withResolvers();
    const mounted = Promise.withResolvers();
    const signals = [];
    const router = createRouter({
        routes: [
            {
                pattern: /^\/restorable$/,
                base: "/restorable",
                public: true,
                load: async () => ({
                    mount: async (_root, { signal }) => {
                        signals.push(signal);
                        if (signals.length === 1) {
                            firstMount.resolve();
                            await new Promise((resolve) =>
                                signal.addEventListener("abort", resolve, {
                                    once: true,
                                }),
                            );
                        } else {
                            mounted.resolve();
                        }
                    },
                }),
            },
        ],
    });
    const interrupted = router.navigateTo("/restorable");
    await firstMount.promise;
    router.listeners.get("pagehide")({ persisted: true });
    assert.equal(await interrupted, false);
    await router.listeners.get("pageshow")({ persisted: true });
    await mounted.promise;
    await router.listeners.get("pageshow")({ persisted: true });
    assert.equal(signals.length, 2);
    assert.equal(signals[0].aborted, true);
    assert.equal(signals[1].aborted, false);
    assert.equal(router.location.pathname, "/restorable");
});

test("a navigation waiting for authorization cannot resume across document suspension", async () => {
    const requested = Promise.withResolvers();
    const authorization = Promise.withResolvers();
    const router = createRouter({
        allowOfflineRoute: () => {
            requested.resolve();
            return authorization.promise;
        },
    });
    const navigation = router.navigateTo("/terms-of-service");
    await requested.promise;
    router.listeners.get("pagehide")({ persisted: true });
    await router.listeners.get("pageshow")({ persisted: true });
    authorization.resolve(true);
    assert.equal(await navigation, false);
    assert.equal(router.location.pathname, "/login");
    assert.deepEqual(router.mounted, []);
});
