import { createDiagnosticFixture } from "../../../tooling/reuse/diagnostic-fixture.ts";
import { loadTestModule } from "../../../tooling/reuse/test-module.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const apiClientSource = readFileSync(
    resolve(ROOT, "src/ui/reuse/api-client.js"),
    "utf8",
);

test("API requests receive a finite default browser timeout", () => {
    assert.match(apiClientSource, /API_REQUEST_TIMEOUT_MS = 30_000/);
    assert.match(apiClientSource, /AbortSignal\?\.timeout\?\.\(timeoutMs\)/);
    assert.match(apiClientSource, /AbortSignal\?\.any\?\.\(/);
});

function loadApiClientForTests({
    token = "test-token",
    offlineEnabled = false,
    fetchImpl = async () => ({ ok: true, status: 200 }),
    now = () => Date.now(),
    origin = "https://example.com",
} = {}) {
    const showToastCalls = [];
    const dispatchedEvents = [];
    const timers = [];
    const delays = [];
    let reloadCount = 0;
    const context = {
        showToast(message, options) {
            const call = { dismissed: false, message, options };
            showToastCalls.push(call);
            return () => {
                call.dismissed = true;
            };
        },
        setTimeout(callback, delay) {
            delays.push(delay);
            timers.push(callback);
            return timers.length;
        },
        localStorage: {
            getItem(key) {
                if (key === "cognis_access_token") return token;
                if (key === "cognis_ui_preferences")
                    return JSON.stringify({ offlineEnabled });
                return null;
            },
        },
        fetch: fetchImpl,
        Headers,
        URL,
        Date: {
            now,
        },
        window: {
            location: {
                origin,
                reload() {
                    reloadCount += 1;
                },
            },
            dispatchEvent(event) {
                dispatchedEvents.push(event);
            },
        },
        CustomEvent: class CustomEvent {
            constructor(type, options) {
                this.type = type;
                this.detail = options?.detail;
            }
        },
    };
    context.globalThis = context;

    vm.createContext(context);
    const offlineState = loadTestModule(
        new URL("../offline-state.js", import.meta.url),
        { "./capabilities.js": createDiagnosticFixture() },
        context,
    );
    const apiClient = loadTestModule(
        new URL("../api-client.js", import.meta.url),
        {
            "./capabilities.js": createDiagnosticFixture(),
            "./toast.js": context,
            "./offline-state.js": offlineState,
        },
        context,
    );

    return {
        apiClient,
        offlineState,
        dispatchedEvents,
        delays,
        getReloadCount: () => reloadCount,
        runNextTimer: async () => {
            const callback = timers.shift();
            callback?.();
            await new Promise((resolve) => setImmediate(resolve));
        },
        showToastCalls,
    };
}

for (const status of [401, 403]) {
    test(`apiFetch announces ${status} API access denial to active share sessions`, async () => {
        const { apiClient, dispatchedEvents } = loadApiClientForTests({
            fetchImpl: async () => ({ ok: false, status }),
        });

        await apiClient.apiFetch("/api/v1/modules/example/resource");

        assert.equal(dispatchedEvents.length, 1);
        assert.equal(dispatchedEvents[0].type, "cognis:api-access-denied");
        assert.equal(
            dispatchedEvents[0].detail.path,
            "/api/v1/modules/example/resource",
        );
        assert.equal(dispatchedEvents[0].detail.status, status);
    });
}

test("apiFetch suppresses expected share-password access-denied events", async () => {
    const { apiClient, dispatchedEvents } = loadApiClientForTests({
        fetchImpl: async () => ({ ok: false, status: 401 }),
    });

    await apiClient.apiFetch("/api/v1/share/resolve/token", {
        suppressAccessDeniedEvent: true,
    });

    assert.equal(dispatchedEvents.length, 0);
});

test("apiFetch preserves Headers input while attaching account authorization", async () => {
    let requestOptions = null;
    const { apiClient } = loadApiClientForTests({
        fetchImpl: async (_path, options) => {
            requestOptions = options;
            return { ok: true, status: 200 };
        },
    });
    const headers = new Headers({ "x-cognis-share-password": "secret" });

    await apiClient.apiFetch("/api/v1/share/resolve/token", { headers });

    assert.equal(
        requestOptions.headers.get("x-cognis-share-password"),
        "secret",
    );
    assert.equal(
        requestOptions.headers.get("authorization"),
        "Bearer test-token",
    );
});

test("apiFetch shows one permanent warning toast for repeated API network failures", async () => {
    assert.match(
        apiClientSource,
        /Symbol\.for\([\s\S]*?"cognis\.connectionRecoveryStates"/,
    );
    const networkError = new Error("network down");
    networkError.name = "TypeError";
    const { apiClient, showToastCalls } = loadApiClientForTests({
        fetchImpl: async () => {
            throw networkError;
        },
    });
    apiClient.configureConnectionRecoveryPrompt("Connection interrupted.");

    await assert.rejects(
        apiClient.apiFetch("/api/v1/notify/inbox"),
        networkError,
    );
    await assert.rejects(
        apiClient.apiFetch("/api/v1/notify/inbox"),
        networkError,
    );

    assert.equal(showToastCalls.length, 1);
    assert.equal(showToastCalls[0].message, "Connection interrupted.");
    assert.equal(showToastCalls[0].options.variant, "warning");
    assert.equal(showToastCalls[0].options.permanent, true);
});

test("apiFetch confirms failures and ignores unrelated HTTP errors", async () => {
    let requestCount = 0;
    const { apiClient, showToastCalls } = loadApiClientForTests({
        fetchImpl: async () => {
            requestCount += 1;
            return requestCount === 1
                ? { ok: false, status: 503 }
                : { ok: true, status: 200 };
        },
    });
    apiClient.configureConnectionRecoveryPrompt("Connection interrupted.");

    await apiClient.apiFetch("/api/v1/users");
    await apiClient.apiFetch("/api/v1/missing");

    assert.equal(showToastCalls.length, 0);
});

test("apiFetch does not treat another Cognis origin as the current API", async () => {
    const { apiClient, showToastCalls } = loadApiClientForTests({
        fetchImpl: async () => ({ ok: false, status: 503 }),
    });
    apiClient.configureConnectionRecoveryPrompt("Connection interrupted.");

    await apiClient.apiFetch("https://cognis.study/api/v1/users");

    assert.equal(showToastCalls.length, 0);
});

test("connection recovery keeps its warning and reloads only when the restored info toast expires", async () => {
    let online = false;
    const { apiClient, getReloadCount, runNextTimer, showToastCalls } =
        loadApiClientForTests({
            fetchImpl: async () => {
                if (!online) throw new TypeError("Failed to fetch");
                return { ok: true, status: 200 };
            },
        });
    apiClient.configureConnectionRecoveryPrompt(
        "Connection interrupted.",
        "Connection restored. Refreshing the page.",
    );

    await assert.rejects(apiClient.apiFetch("/api/v1/users"));
    online = true;
    await runNextTimer();

    assert.equal(showToastCalls.length, 2);
    assert.equal(showToastCalls[0].dismissed, false);
    assert.equal(showToastCalls[1].options.variant, "info");
    assert.equal(getReloadCount(), 0);
    assert.equal(showToastCalls[1].options.onDismiss, undefined);
    showToastCalls[1].options.onExpire();
    assert.equal(getReloadCount(), 1);
});

test("apiFetch does not show connection toast when there is no authenticated session", async () => {
    const networkError = new Error("network down");
    networkError.name = "TypeError";
    const { apiClient, showToastCalls } = loadApiClientForTests({
        token: null,
        fetchImpl: async () => {
            throw networkError;
        },
    });
    apiClient.configureConnectionRecoveryPrompt("Connection interrupted.");

    await assert.rejects(apiClient.apiFetch("/api/v1/users"), networkError);
    assert.equal(showToastCalls.length, 0);
});

test("apiFetch ignores aborted requests for connection recovery toasts", async () => {
    const abortError = new Error("aborted");
    abortError.name = "AbortError";
    const { apiClient, showToastCalls } = loadApiClientForTests({
        fetchImpl: async () => {
            throw abortError;
        },
    });
    apiClient.configureConnectionRecoveryPrompt("Connection interrupted.");

    await assert.rejects(apiClient.apiFetch("/api/v1/users"), abortError);
    assert.equal(showToastCalls.length, 0);
});

test("apiFetch shows a permanent warning toast for retryable API server responses", async () => {
    const { apiClient, showToastCalls } = loadApiClientForTests({
        fetchImpl: async () => ({ ok: false, status: 503 }),
    });
    apiClient.configureConnectionRecoveryPrompt("Connection interrupted.");

    const response = await apiClient.apiFetch("/api/v1/users");

    assert.equal(response.status, 503);
    assert.equal(showToastCalls.length, 1);
    assert.equal(showToastCalls[0].message, "Connection interrupted.");
    assert.equal(showToastCalls[0].options.variant, "warning");
    assert.equal(showToastCalls[0].options.permanent, true);
});

test("apiFetch allows suppressing connection recovery toasts per request", async () => {
    const networkError = new Error("network down");
    networkError.name = "TypeError";
    const { apiClient, showToastCalls } = loadApiClientForTests({
        fetchImpl: async () => {
            throw networkError;
        },
    });
    apiClient.configureConnectionRecoveryPrompt("Connection interrupted.");

    await assert.rejects(
        apiClient.apiFetch("/api/v1/modules/jitsi-meet/ping", {
            suppressConnectionRecoveryToast: true,
        }),
        networkError,
    );

    assert.equal(showToastCalls.length, 0);
});

test("apiFetch marks toast-triggering network failures for crash popup suppression", async () => {
    const networkError = new Error("Failed to fetch");
    networkError.name = "TypeError";
    const { apiClient } = loadApiClientForTests({
        fetchImpl: async () => {
            throw networkError;
        },
        now: () => 1_000,
    });
    apiClient.configureConnectionRecoveryPrompt("Connection interrupted.");

    await assert.rejects(apiClient.apiFetch("/api/v1/users"), networkError);

    assert.equal(
        apiClient.shouldSuppressConnectionRecoveryPopup(networkError),
        true,
    );
});

test("api client suppresses crash popups for retryable HTTP errors right after the connection toast", async () => {
    let now = 1_000;
    const { apiClient } = loadApiClientForTests({
        fetchImpl: async () => ({ ok: false, status: 503 }),
        now: () => now,
    });
    apiClient.configureConnectionRecoveryPrompt("Connection interrupted.");

    await apiClient.apiFetch("/api/v1/users");

    assert.equal(
        apiClient.shouldSuppressConnectionRecoveryPopup(
            new Error('HTTP 503 while loading "/api/v1/users"'),
        ),
        true,
    );
    now = 7_000;
    assert.equal(
        apiClient.shouldSuppressConnectionRecoveryPopup(
            new Error('HTTP 503 while loading "/api/v1/users"'),
        ),
        false,
    );
});

test("api client suppresses marked connection failures across deep cause chains", async () => {
    let now = 1_000;
    const networkError = new Error("Failed to fetch");
    networkError.name = "TypeError";
    const { apiClient } = loadApiClientForTests({
        fetchImpl: async () => {
            throw networkError;
        },
        now: () => now,
    });
    apiClient.configureConnectionRecoveryPrompt("Connection interrupted.");

    await assert.rejects(apiClient.apiFetch("/api/v1/users"), networkError);

    const wrappedError = new Error("Route mount failed");
    let currentError = wrappedError;
    const errorChainDepth = 20_000;
    for (let index = 0; index < errorChainDepth; index += 1) {
        const nextError =
            index === errorChainDepth - 1
                ? networkError
                : new Error(`Wrapped error ${index}`);
        currentError.cause = nextError;
        currentError = nextError;
    }

    assert.equal(
        apiClient.shouldSuppressConnectionRecoveryPopup(wrappedError),
        true,
    );
});

for (const failure of [
    new TypeError("Failed to fetch"),
    { ok: false, status: 503 },
]) {
    test("enabled offline fallback enters quietly on the first failure", async () => {
        const state = loadApiClientForTests({
            offlineEnabled: true,
            fetchImpl: async () => {
                if (failure instanceof Error) throw failure;
                return failure;
            },
        });
        state.apiClient.configureConnectionRecoveryPrompt(
            "Connection interrupted.",
        );
        if (failure instanceof Error)
            await assert.rejects(state.apiClient.apiFetch("/api/v1/users"));
        else await state.apiClient.apiFetch("/api/v1/users");
        assert.equal(state.offlineState.isOffline(), true);
        assert.equal(state.showToastCalls.length, 0);
        assert.equal(
            state.apiClient.shouldSuppressConnectionRecoveryPopup(failure),
            true,
        );
        assert.equal(
            state.apiClient.shouldSuppressConnectionRecoveryPopup(
                new Error("unrelated"),
            ),
            false,
        );
    });
}

test("connection recovery backs off after repeated failures", async () => {
    const state = loadApiClientForTests({
        fetchImpl: async () => {
            throw new TypeError("Failed to fetch");
        },
    });
    state.apiClient.configureConnectionRecoveryPrompt(
        "Connection interrupted.",
    );
    await assert.rejects(state.apiClient.apiFetch("/api/v1/users"));
    assert.equal(state.delays.at(-1), 5000);
    await state.runNextTimer();
    assert.equal(state.delays.at(-1), 10000);
    await state.runNextTimer();
    assert.equal(state.delays.at(-1), 20000);
});

test("apiFetch passes an explicit limit once and leaves unlimited requests unchanged", async () => {
    const paths = [];
    const { apiClient } = loadApiClientForTests({
        fetchImpl: async (path, options) => {
            paths.push(path);
            assert.equal("limit" in options, false);
            return { ok: true, status: 200 };
        },
    });
    const path = "/api/v1/search?q=note";
    await apiClient.apiFetch(path);
    await apiClient.apiFetch(path, { limit: 12001 });
    await assert.rejects(
        apiClient.apiFetch(path, { limit: 0 }),
        /invalid_result_limit/,
    );
    await assert.rejects(
        apiClient.apiFetch(path + "&limit=2", { limit: 3 }),
        /invalid_result_limit/,
    );
    assert.deepEqual(paths, [path, path + "&limit=12001"]);
});
