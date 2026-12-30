import test from "node:test";
import assert from "node:assert/strict";
import { uiCtx as host } from "../../../ui/reuse/ui-ctx.js";
import { createCapabilityRegistry } from "../../../ui/reuse/capabilities.js";
import { createDiagnosticFixture } from "../../../tooling/reuse/diagnostic-fixture.ts";
import { loadTestModule } from "../../../tooling/reuse/test-module.ts";
import { escapeHtml } from "../../../ui/reuse/escape-html.js";

function deferred() {
    let resolve;
    const promise = new Promise((done) => {
        resolve = done;
    });
    return { promise, resolve };
}
function fixture(
    testContext,
    {
        signedIn = false,
        liveSession = false,
        directAccess = false,
        liveAccountAdmission = directAccess && liveSession,
        liveGuestAdmission = false,
        pausePrompt = false,
        pauseActivation = false,
        requireResponse = false,
        completeRequirement = true,
        answers = ["fixture-password"],
    } = {},
) {
    const local = new Map(
        signedIn
            ? [
                  ["cognis_account", "account-owner"],
                  ["cognis_access_token", "account-token"],
                  ["cognis_display_name", "Account Owner"],
              ]
            : [],
    );
    const session = new Map();
    const storage = (values) => ({
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, String(value)),
        removeItem: (key) => values.delete(key),
    });
    const window = new EventTarget();
    window.location = {
        pathname: "/share/shr_fixture",
        search: "",
        href: "https://cognis.test/share/shr_fixture",
        origin: "https://cognis.test",
    };
    const calls = {
        prompts: 0,
        requirements: [],
        submittedRequirements: 0,
        providerLoads: [],
        requests: [],
        activations: 0,
        ends: 0,
        toasts: [],
        navigations: [],
        watches: 0,
    };
    const gate = deferred();
    const activationGate = deferred();
    let activationResult = true;
    let cancelNext = false;
    let needsResponse = requireResponse;
    const capabilities = createCapabilityRegistry();
    const hooks = [];
    const ctx = {
        ...host,
        capabilities,
        extendFlow: (flow, stage, meta, handler) => {
            host.extendFlow(flow, stage, meta, handler);
            hooks.push([flow, stage, meta.id]);
        },
    };
    testContext.after(() => {
        for (const args of hooks.reverse()) host.removeFlowHook(...args);
    });
    let unlocked = false;
    let revoke;
    let unavailable;
    capabilities.contribute("ui:ensureProvidersLoaded", async (options) => {
        calls.providerLoads.push(options);
    });
    capabilities.contribute("keyring:activateTemporary", async (accountId) => {
        calls.activations++;
        if (pauseActivation) await activationGate.promise;
        if (local.get("cognis_account") !== accountId)
            throw new DOMException("keyring_identity_changed", "AbortError");
        unlocked = activationResult;
        return activationResult;
    });
    capabilities.contribute("keyring:isUnlocked", () => unlocked);
    capabilities.contribute("keyring:endTemporary", () => {
        calls.ends++;
        unlocked = false;
    });
    capabilities.contribute("ui:navigate", async (path) => {
        calls.navigations.push(path);
        return true;
    });
    const globals = {
        window,
        document: { body: { dataset: {} } },
        localStorage: storage(local),
        sessionStorage: storage(session),
        Headers,
        Response,
        AbortController,
        AbortSignal,
        URL,
        Promise,
    };
    const request = async (path, options = {}) => {
        calls.requests.push({
            path,
            options,
            token: local.get("cognis_access_token"),
        });
        const password = new Headers(options.headers).get(
            "x-cognis-share-password",
        );
        if (
            needsResponse &&
            JSON.parse(options.body ?? "{}").requirementResponses?.[
                "fixture:requestCheck"
            ] !== "current"
        )
            return Response.json(
                {
                    data: {
                        requirements: [
                            {
                                id: "fixture:requestCheck",
                                challenge: { attempt: "current" },
                            },
                        ],
                    },
                },
                { status: 202 },
            );
        return password === "fixture-password"
            ? Response.json({
                  data: {
                      shareId: "share-fixture",
                      resourceType: "fixture",
                      resourceId: "item",
                      guestAccessToken: "guest-token",
                      guestProfile: { displayName: "Visitor" },
                      guestKeyring: {
                          accountId: "share:fixture",
                          passphrase: "fixture-secret",
                      },
                      directAccess,
                      page: {
                          liveSession,
                          liveAccountAdmission,
                          liveGuestAdmission,
                      },
                  },
              })
            : Response.json(
                  { error: { code: "password_required" } },
                  { status: 401 },
              );
    };
    ctx.extendFlow(
        "share:respondToContentRequirement",
        "respond",
        { id: "fixture:requestCheck" },
        ({ input: { requirement } }) => {
            if (requirement.id !== "fixture:requestCheck") return null;
            calls.requirements.push(requirement);
            return completeRequirement
                ? {
                      status: "ready",
                      response: requirement.challenge.attempt,
                      onSubmitted: () => calls.submittedRequirements++,
                  }
                : { status: "cancelled" };
        },
    );
    const requirements = loadTestModule(
        new URL("../ui/requirements.js", import.meta.url),
        { "/static/reuse/ui-ctx.js": { uiCtx: ctx } },
        globals,
    );
    const received = loadTestModule(
        new URL("../ui/received-share.js", import.meta.url),
        {
            "./requirements.js": requirements,
            "/static/reuse/capabilities.js": createDiagnosticFixture(),
            "/static/reuse/i18n.js": {
                createI18n: async () => ({ translate: (key) => key }),
            },
            "/static/reuse/api-client.js": { apiFetch: request },
            "/static/reuse/popup.js": {
                openPopup: async (options) => {
                    calls.prompts++;
                    const password =
                        answers.length > 1 ? answers.shift() : answers[0];
                    options.onOpen({
                        querySelector: (selector) =>
                            selector === "#share-unlock-password"
                                ? { value: password, focus() {} }
                                : null,
                    });
                    if (pausePrompt) await gate.promise;
                    if (cancelNext) {
                        cancelNext = false;
                        return "cancel";
                    }
                    return "unlock";
                },
            },
            "/static/reuse/escape-html.js": { escapeHtml },
            "/static/reuse/ui-ctx.js": { uiCtx: ctx },
            "/static/reuse/toast.js": {
                showToast: (...args) => calls.toasts.push(args),
            },
        },
        globals,
    );
    const identities = new Map([
        ["account-token", { sub: "account-owner", purpose: "session" }],
        ["guest-token", { sub: "share:fixture", purpose: "share" }],
    ]);
    capabilities.contribute("session:verifyIdentity", async (token) =>
        identities.get(token ?? local.get("cognis_access_token")),
    );
    capabilities.contribute("session:getVerifiedIdentity", () =>
        identities.get(local.get("cognis_access_token")),
    );
    ctx.extendFlow(
        "authenticate-session",
        "validate-stored-token",
        { id: "fixture:account" },
        () => ({
            valid: local.get("cognis_account") === "account-owner",
            accountId: "account-owner",
            purpose: "session",
            role: "user",
        }),
    );
    loadTestModule(
        new URL("../ui/session-flow-hooks.js", import.meta.url),
        {
            "/static/reuse/capabilities.js": createDiagnosticFixture(),
            "/static/reuse/page-flow-catalog.js": {},
            "/static/reuse/ui-ctx.js": { uiCtx: ctx },
            "./received-share.js": received,
            "/static/reuse/api-client.js": { apiFetch: request },
            "./reuse/share-button.js": {
                GUEST_SESSION_ACTIVE_STORAGE_KEY:
                    "cognis_share_guest_token_active",
                isViewingAsGuest: () =>
                    session.get("cognis_share_guest_token_active") === "1" ||
                    (local.get("cognis_account") ?? "").startsWith("share:"),
            },
            "./session-events.js": {
                listenForShareRevocation: (callback) => {
                    revoke = callback;
                },
                publishShareRevoked: () => assert.fail("Unexpected revocation"),
            },
            "./status-monitor.js": {
                stopShareStatusWatch() {},
                watchShareStatus(_shareId, onUnavailable) {
                    calls.watches++;
                    unavailable = onUnavailable;
                },
            },
        },
        globals,
    );
    return {
        calls,
        local,
        session,
        gate,
        activationGate,
        ctx,
        requireResponse: () => {
            needsResponse = true;
        },
        cancelNext: () => {
            cancelNext = true;
        },
        setActivationResult: (value) => {
            activationResult = value;
        },
        revoke: () => revoke("share-fixture"),
        reportUnavailable: (status) =>
            unavailable(new Response(null, { status })),
        run: async (path = "/share/shr_fixture", signal) =>
            (
                await host.runFlow("authenticate-session", {
                    routePath: path,
                    signal,
                })
            ).stageResults["apply-alternate-auth"][0],
    };
}

test("direct live account shares preserve the account and leave seat lifetime to the resource", async (context) => {
    const account = fixture(context, {
        signedIn: true,
        liveSession: true,
        directAccess: true,
    });
    const result = await account.run();
    assert.equal(result.authenticated, true);
    assert.equal(result.isGuestSession, false);
    assert.equal(account.local.get("cognis_access_token"), "account-token");
    assert.equal(account.calls.activations, 0);
    assert.equal(account.calls.watches, 0);
    account.revoke();
    assert.deepEqual(account.calls.navigations, []);
});

test("admission-only live guest shares leave seat authorization to the resource", async (context) => {
    const guest = fixture(context, {
        liveSession: true,
        liveGuestAdmission: true,
    });
    const result = await guest.run();
    assert.equal(result.isGuestSession, true);
    assert.equal(guest.calls.watches, 1);
    await guest.reportUnavailable(401);
    await guest.reportUnavailable(403);
    await guest.reportUnavailable(404);
    guest.revoke();
    assert.deepEqual(guest.calls.navigations, []);
    assert.equal(guest.calls.ends, 0);
    await guest.run("/dashboard");
    assert.equal(guest.calls.ends, 1);
});

test("closed live shares end the temporary guest session and route to the account prompt", async (context) => {
    const host = fixture(context, { liveSession: true });
    assert.equal((await host.run()).isGuestSession, true);
    await host.reportUnavailable(410);
    assert.deepEqual(host.calls.navigations, ["/share/shr_fixture"]);
    assert.equal(host.calls.ends, 1);
    const result = await host.run();
    assert.equal(result.authenticated, false);
    assert.equal(result.reason, "share_live_session_closed");
});

test("an unavailable stateless share keeps its missing-link behavior", async (context) => {
    const host = fixture(context);
    assert.equal((await host.run()).isGuestSession, true);
    await host.reportUnavailable(404);
    assert.deepEqual(host.calls.navigations, ["/error?code=404"]);
});

test("repeated protected share authentication preserves one guest session and the original account", async (testContext) => {
    const shareSession = fixture(testContext, { signedIn: true });
    assert.equal((await shareSession.run()).authenticated, true);
    assert.equal((await shareSession.run()).authenticated, true);
    assert.equal(shareSession.calls.prompts, 1);
    assert.equal(shareSession.calls.activations, 1);
    assert.equal(shareSession.calls.requests.length, 2);
    await shareSession.run("/dashboard");
    assert.equal(shareSession.local.get("cognis_account"), "account-owner");
    assert.equal(
        shareSession.local.get("cognis_access_token"),
        "account-token",
    );
});

test("concurrent protected share authentication coalesces the password prompt and guest activation", async (testContext) => {
    const shareSession = fixture(testContext, { pausePrompt: true });
    const first = shareSession.run();
    const second = shareSession.run();
    await new Promise(setImmediate);
    assert.equal(shareSession.calls.prompts, 1);
    shareSession.gate.resolve();
    const result = await Promise.all([first, second]);
    assert.ok(result.every((session) => session.authenticated));
    assert.equal(shareSession.calls.activations, 1);
    assert.equal(shareSession.calls.requests.length, 2);
});

test("guest keyring requests reuse an unlocked guest vault", async (testContext) => {
    const shareSession = fixture(testContext);
    await shareSession.run();
    const ensure = shareSession.ctx.capabilities.get(
        "session:ensureGuestKeyring",
    );
    assert.equal(await ensure(), true);
    assert.equal(await ensure(), true);
    assert.equal(shareSession.calls.activations, 1);
});

test("authentication begun during guest keyring activation reuses the pending session", async (testContext) => {
    const shareSession = fixture(testContext, {
        signedIn: true,
        pauseActivation: true,
    });
    const first = shareSession.run();
    await new Promise(setImmediate);
    const second = shareSession.run();
    await new Promise(setImmediate);
    assert.equal(shareSession.calls.prompts, 1);
    assert.equal(shareSession.calls.activations, 1);
    shareSession.activationGate.resolve();
    assert.ok(
        (await Promise.all([first, second])).every(
            (result) => result.authenticated,
        ),
    );
});

test("navigation away invalidates pending share authentication before guest credentials are installed", async (testContext) => {
    const shareSession = fixture(testContext, {
        signedIn: true,
        pausePrompt: true,
    });
    const pending = shareSession.run();
    await new Promise(setImmediate);
    await shareSession.run("/dashboard");
    shareSession.gate.resolve();
    assert.equal((await pending).authenticated, false);
    assert.equal(shareSession.local.get("cognis_account"), "account-owner");
    assert.equal(shareSession.calls.activations, 0);
});

test("aborting a pending guest keyring activation immediately restores the previous account", async (context) => {
    const share = fixture(context, { signedIn: true, pauseActivation: true });
    const controller = new AbortController();
    const pending = share.run(undefined, controller.signal);
    await new Promise(setImmediate);
    assert.equal(share.calls.activations, 1);
    assert.equal(share.local.get("cognis_access_token"), "guest-token");
    controller.abort();
    assert.equal(share.local.get("cognis_access_token"), "account-token");
    assert.equal(share.local.get("cognis_account"), "account-owner");
    assert.equal(share.local.get("cognis_display_name"), "Account Owner");
    assert.equal(share.session.has("cognis_share_guest_token_active"), false);
    assert.equal(share.calls.ends, 1);
    share.activationGate.resolve();
    assert.equal((await pending).reason, "share_resolution_cancelled");
    assert.equal(share.calls.ends, 1);
    assert.equal((await share.run()).isGuestSession, true);
});

test("aborting guest activation cannot restore credentials over a newer account", async (context) => {
    const share = fixture(context, { signedIn: true, pauseActivation: true });
    const controller = new AbortController();
    const pending = share.run(undefined, controller.signal);
    await new Promise(setImmediate);
    assert.equal(share.calls.activations, 1);
    share.local.set("cognis_account", "new-account");
    share.local.set("cognis_access_token", "new-token");
    controller.abort();
    share.activationGate.resolve();
    assert.equal((await pending).reason, "share_resolution_cancelled");
    assert.equal(share.local.get("cognis_account"), "new-account");
    assert.equal(share.local.get("cognis_access_token"), "new-token");
    assert.equal(share.calls.ends, 0);
});

test("pending Share authentication does not reuse a previous account identity", async (testContext) => {
    const shareSession = fixture(testContext, {
        signedIn: true,
        pausePrompt: true,
    });
    const prior = shareSession.run();
    await new Promise(setImmediate);
    shareSession.local.set("cognis_account", "another-account");
    shareSession.local.set("cognis_access_token", "another-token");
    const current = shareSession.run();
    await new Promise(setImmediate);
    shareSession.gate.resolve();
    assert.equal((await prior).authenticated, false);
    assert.equal((await current).authenticated, true);
    assert.equal(shareSession.calls.activations, 1);
    await shareSession.run("/dashboard");
    assert.equal(shareSession.local.get("cognis_account"), "another-account");
});

test("cancellation and failed keyring activation release pending Share authentication for retry", async (testContext) => {
    const shareSession = fixture(testContext, { signedIn: true });
    shareSession.cancelNext();
    assert.equal((await shareSession.run()).authenticated, false);
    shareSession.setActivationResult(false);
    assert.equal((await shareSession.run()).authenticated, false);
    assert.equal(
        shareSession.local.get("cognis_access_token"),
        "account-token",
    );
    shareSession.setActivationResult(true);
    assert.equal((await shareSession.run()).authenticated, true);
});

test("revocation invalidates a resolved share without repeating password prompts", async (testContext) => {
    const shareSession = fixture(testContext, { signedIn: true });
    await shareSession.run();
    shareSession.revoke();
    assert.equal((await shareSession.run()).authenticated, false);
    assert.equal(shareSession.calls.prompts, 1);
    assert.equal(shareSession.calls.activations, 1);
    assert.equal(
        shareSession.local.get("cognis_access_token"),
        "account-token",
    );
});

test("an incorrect password still permits a deliberate retry", async (testContext) => {
    const shareSession = fixture(testContext, {
        answers: ["wrong", "fixture-password"],
    });
    assert.equal((await shareSession.run()).authenticated, true);
    assert.equal(shareSession.calls.prompts, 2);
    assert.equal(shareSession.calls.activations, 1);
    assert.equal(shareSession.calls.toasts.length, 1);
});

for (const completeRequirement of [true, false]) {
    test(`protected share requires a successful loading step before activation (${completeRequirement})`, async (testContext) => {
        const shareSession = fixture(testContext, {
            requireResponse: true,
            completeRequirement,
        });
        const result = await shareSession.run();
        assert.equal(
            shareSession.calls.submittedRequirements,
            completeRequirement ? 1 : 0,
        );
        assert.equal(shareSession.calls.providerLoads[0].force, true);
        assert.equal(result.authenticated, completeRequirement);
        assert.equal(shareSession.calls.prompts, completeRequirement ? 1 : 0);
        assert.equal(shareSession.calls.requirements.length, 1);
        assert.equal(
            shareSession.calls.requirements[0].challenge.attempt,
            "current",
        );
        assert.equal(
            shareSession.calls.requests.length,
            completeRequirement ? 3 : 1,
        );
        if (completeRequirement) {
            const beforePassword = shareSession.calls.requests[1].options;
            assert.equal(beforePassword.method, "POST");
            assert.equal(
                new Headers(beforePassword.headers).get(
                    "x-cognis-share-password",
                ),
                null,
            );
            const { options } = shareSession.calls.requests.at(-1);
            assert.equal(options.method, "POST");
            assert.deepEqual(JSON.parse(options.body), {
                requirementResponses: { "fixture:requestCheck": "current" },
            });
            assert.equal(
                new Headers(options.headers).get("x-cognis-share-password"),
                "fixture-password",
            );
            assert.equal(shareSession.calls.activations, 1);
        } else {
            assert.equal(result.reason, "share_requirements_pending");
            assert.equal(shareSession.calls.activations, 0);
            assert.equal(shareSession.local.has("cognis_access_token"), false);
        }
    });
}

test("a second link rechecks consent with fresh providers and no credential from the first guest", async (context) => {
    const share = fixture(context);
    assert.equal((await share.run()).isGuestSession, true);
    assert.equal(share.calls.submittedRequirements, 0);
    share.requireResponse();
    const result = await share.run("/share/shr_second");
    assert.equal(result.isGuestSession, true);
    const nextRequests = share.calls.requests.filter(({ path }) =>
        path.endsWith("shr_second"),
    );
    assert.equal(nextRequests.length, 3);
    assert.ok(nextRequests.every(({ token }) => token === undefined));
    assert.equal(share.calls.ends, 1);
    assert.equal(share.calls.submittedRequirements, 1);
    assert.equal(share.calls.providerLoads.length, 1);
});
