import "./static-contracts.js";
import assert from "node:assert/strict";
import test from "node:test";
import { loadTestModule } from "../../../../tooling/reuse/test-module.ts";
const { createLoginClientLoaders } =
    await import("../../ui/login-page/client-loaders.js");

import { uiCtx } from "../../../../ui/reuse/ui-ctx.js";
import {
    createLoginContinuation,
    scopeLoginMount,
} from "../../ui/login-page/continuation.js";

const pending = {
    loginIntegrationId: "synthetic-assurance",
    loginUrl: "/login",
    loginAttemptId: "tfa_login_aaaaaaaaaaaaaaaaaaaaaaaa",
    methods: [{ id: "synthetic-email", challenge: { maxLength: 8 } }],
};
function deferred() {
    let resolve;
    const promise = new Promise((complete) => {
        resolve = complete;
    });
    return { promise, resolve };
}
function fixture(fetch) {
    const client = loadTestModule(
        new URL("../../ui/login-client.js", import.meta.url),
        {},
        { fetch, console },
    );
    const applied = [];
    const errors = [];
    const controller = new AbortController();
    let cancelled = 0;
    let expired = 0;
    const continuation = createLoginContinuation({
        ctx: uiCtx,
        signal: controller.signal,
        retrieveAttempt: client.getPendingLoginAttempt,
        cancelAttempt: client.cancelPendingLoginAttempt,
        apply: async (data) => applied.push(data),
        onError: (error) => errors.push(error),
        onCancelled: () => cancelled++,
        onExpired: () => expired++,
    });
    return {
        client,
        continuation,
        controller,
        applied,
        errors,
        cancelled: () => cancelled,
        expired: () => expired,
    };
}
function reply(data = pending) {
    return { ok: true, json: async () => ({ data }) };
}

test("Login flow registrations are released when the owner unmounts or fails to initialize", async () => {
    const flows = [
        "auth:loginContinuation:resume",
        "auth:loginContinuation:cancel",
    ];
    const assertRegistered = (registered) => {
        for (const flow of flows)
            assert.equal(uiCtx.flowExists(flow), registered, flow);
    };
    assertRegistered(false);
    const older = fixture(async () => reply());
    const newer = fixture(async () => reply());
    assertRegistered(true);
    older.controller.abort();
    assertRegistered(true);
    newer.controller.abort();
    assertRegistered(false);

    const error = new Error("synthetic_mount_failure");
    const mount = scopeLoginMount(async (_root, { signal }) => {
        createLoginContinuation({ ctx: uiCtx, signal });
        assertRegistered(true);
        throw error;
    });
    await assert.rejects(mount({}), error);
    assertRegistered(false);

    const remounted = fixture(async () => reply());
    await remounted.continuation.resume();
    assert.equal(remounted.applied.length, 1);
    remounted.controller.abort();
    assertRegistered(false);
});

test("login continuation retrieves once without delivery, storage or URL state and can cancel", async () => {
    const requests = [];
    const host = fixture(async (url, options) => {
        requests.push({ url, options });
        return reply();
    });
    await host.continuation.resume();
    assert.equal(host.applied.length, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(host.applied[0])), pending);
    await host.continuation.cancel();
    assert.equal(host.cancelled(), 1);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].url, "/api/v1/auth/login-attempt");
    assert.equal(requests[0].options.cache, "no-store");
    assert.equal(requests[1].options.method, "DELETE");
    assert.deepEqual(JSON.parse(requests[1].options.body), {
        loginAttemptId: pending.loginAttemptId,
    });
});

for (const interruption of ["abort", "new-login", "new-resume"]) {
    test(`delayed continuation retrieval is ignored after ${interruption}`, async () => {
        const response = deferred();
        let calls = 0;
        const host = fixture(() =>
            ++calls === 1
                ? response.promise
                : reply({
                      ...pending,
                      loginAttemptId: "tfa_login_bbbbbbbbbbbbbbbbbbbbbbbb",
                      methods: [
                          {
                              id: "synthetic-email",
                              challenge: { maxLength: 4 },
                          },
                      ],
                  }),
        );
        const old = host.continuation.resume();
        if (interruption === "abort") host.controller.abort();
        if (interruption === "new-login") host.continuation.begin();
        if (interruption === "new-resume") await host.continuation.resume();
        response.resolve(reply());
        await old;
        assert.equal(
            host.applied.length,
            interruption === "new-resume" ? 1 : 0,
        );
        if (host.applied.length) {
            assert.equal(
                host.applied[0].loginAttemptId,
                "tfa_login_bbbbbbbbbbbbbbbbbbbbbbbb",
            );
            assert.equal(host.applied[0].methods[0].challenge.maxLength, 4);
        }
        assert.equal(host.errors.length, 0);
    });
}

test("failed continuation retrieval reports an error and retry preserves the issued descriptor", async () => {
    let calls = 0;
    const host = fixture(async () => {
        if (++calls === 1) throw new Error("synthetic-network-failure");
        return reply();
    });
    await host.continuation.resume();
    assert.equal(host.errors.length, 1);
    assert.equal(host.applied.length, 0);
    await host.continuation.resume();
    assert.equal(host.applied[0].methods[0].challenge.maxLength, 8);
});

test("cancellation suppresses duplicate requests, blocks old view access, and can retry a failure", async () => {
    const response = deferred();
    let calls = 0;
    const host = fixture(async (_url, options) => {
        if (options.method !== "DELETE") return reply();
        calls++;
        return calls === 1 ? response.promise : { ok: true };
    });
    await host.continuation.resume();
    const first = host.continuation.cancel();
    await host.continuation.cancel();
    await host.continuation.resume();
    assert.equal(host.continuation.isCancelling(), true);
    assert.equal(calls, 1);
    assert.equal(
        host.continuation.isAttemptCurrent(pending.loginAttemptId),
        false,
    );
    response.resolve({ ok: false });
    await first;
    assert.equal(host.errors.length, 1);
    assert.equal(
        host.continuation.isAttemptCurrent(pending.loginAttemptId),
        true,
    );
    await host.continuation.cancel();
    assert.equal(host.cancelled(), 1);
});

for (const invalid of [
    undefined,
    { ...pending, token: "unexpected" },
    { ...pending, methods: [] },
    { ...pending, loginUrl: "https://elsewhere.invalid" },
]) {
    test(`continuation rejects malformed server data ${JSON.stringify(invalid)}`, async () => {
        const host = fixture(async () => ({
            ok: true,
            json: async () => ({ data: invalid }),
        }));
        await host.continuation.resume();
        assert.equal(host.errors.length, 1);
        assert.equal(host.applied.length, 0);
    });
}

test("expired or consumed continuation returns to ordinary login without an error", async () => {
    const host = fixture(async () => reply(null));
    await host.continuation.resume();
    assert.equal(host.applied.length, 0);
    assert.equal(host.errors.length, 0);
    assert.equal(host.expired(), 0);
    host.continuation.setAttempt(pending.loginAttemptId);
    await host.continuation.resume();
    assert.equal(host.expired(), 1);
    assert.equal(
        host.continuation.isAttemptCurrent(pending.loginAttemptId),
        false,
    );
    assert.equal(host.errors.length, 0);
});

test("scoped assurance client cannot mutate a superseded attempt after its asynchronous preparation", async () => {
    const preparation = deferred();
    const elements = new Map([["#login-assurance-fields", { rendered: null }]]);
    const form = {
        querySelector: (selector) => elements.get(selector) ?? null,
    };
    let attemptId = "first";
    const loaders = createLoginClientLoaders({
        root: { querySelector: () => form },
        i18n: {},
        getAttemptId: () => attemptId,
        isAttemptCurrent: (id) => id === attemptId,
        loadClient: async (_id, create) =>
            create({
                createLoginAssuranceClient: async ({ root }) => ({
                    async showChallenge(data) {
                        await preparation.promise;
                        const fields = root.querySelector(
                            "#login-assurance-fields",
                        );
                        if (fields) fields.rendered = data.loginAttemptId;
                    },
                }),
            }),
    });
    const first = await loaders.loadAssuranceClient("synthetic-assurance");
    const oldRender = first.showChallenge({ loginAttemptId: "first" });
    attemptId = "second";
    const second = await loaders.loadAssuranceClient("synthetic-assurance");
    preparation.resolve();
    await oldRender;
    assert.equal(elements.get("#login-assurance-fields").rendered, null);
    await second.showChallenge({ loginAttemptId: "second" });
    assert.equal(elements.get("#login-assurance-fields").rendered, "second");
});

test("failed integration loading is evicted and repeated page renders receive their own query scope", async () => {
    let calls = 0;
    let form = { querySelector: () => "old-form" };
    const loaders = createLoginClientLoaders({
        root: { querySelector: () => form },
        i18n: {},
        loadClient: async (_id, create) => {
            if (++calls === 1) throw new Error("synthetic-import-failure");
            return create({ createLoginAssuranceClient: ({ root }) => root });
        },
    });
    await assert.rejects(loaders.loadAssuranceClient("synthetic-assurance"));
    const oldClient = await loaders.loadAssuranceClient("synthetic-assurance");
    assert.equal(oldClient.querySelector("#control"), "old-form");
    form = { querySelector: () => "new-form" };
    const currentClient = await loaders.loadAssuranceClient(
        "synthetic-assurance",
    );
    assert.equal(oldClient.querySelector("#control"), null);
    assert.equal(currentClient.querySelector("#control"), "new-form");
});

for (const ending of ["dispose", "page-abort", "new-attempt", "new-form"]) {
    test(`TFA client lifetime ends before pending construction completes on ${ending}`, async () => {
        const controller = new AbortController();
        const preparation = deferred();
        const scopes = [];
        let attempt = "first";
        let form = { querySelector: () => "first-control" };
        const loaders = createLoginClientLoaders({
            signal: controller.signal,
            root: { querySelector: () => form },
            getAttemptId: () => attempt,
            isAttemptCurrent: (id) => id === attempt,
            loadClient: async (_id, create) =>
                create({
                    loginLifecycleVersion: 1,
                    async createLoginAssuranceClient(options) {
                        scopes.push(options);
                        if (scopes.length === 1) await preparation.promise;
                        return {
                            ...options,
                            lifecycle: { version: 1, signal: options.signal },
                            refreshPrompt: () =>
                                Boolean(options.root.querySelector("#control")),
                        };
                    },
                }),
        });
        const oldClient = loaders.loadAssuranceClient("synthetic-assurance");
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(scopes[0].signal.aborted, false);
        if (ending === "page-abort") controller.abort();
        if (ending === "dispose") loaders.disposeAssuranceClient();
        if (ending === "new-attempt") attempt = "second";
        if (ending === "new-form")
            form = { querySelector: () => "next-control" };
        let nextClient;
        if (ending !== "page-abort")
            nextClient = await loaders.loadAssuranceClient(
                "synthetic-assurance",
            );
        assert.equal(scopes[0].signal.aborted, true);
        assert.equal(scopes[0].root.querySelector("#control"), null);
        preparation.resolve();
        await oldClient;
        if (ending === "page-abort") {
            assert.equal(
                await loaders.loadAssuranceClient("synthetic-assurance"),
                null,
            );
            assert.equal(scopes.length, 1);
        } else {
            assert.equal(nextClient.signal.aborted, false);
            assert.equal(
                await loaders.loadAssuranceClient("synthetic-assurance"),
                nextClient,
            );
            controller.abort();
            assert.equal(nextClient.signal.aborted, true);
        }
    });
}
