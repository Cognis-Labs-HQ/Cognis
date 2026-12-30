import * as credentialFields from "../../ui/login-page/credential-fields.js";
import "./static-contracts.js";
import * as countdown from "../../../../ui/reuse/button-countdown.js";
import assert from "node:assert/strict";
import test from "node:test";
import { createDiagnosticFixture } from "../../../../tooling/reuse/diagnostic-fixture.ts";
import { importTestModule } from "../../../../tooling/reuse/test-module.ts";
import * as continuationControls from "../../ui/login-page/continuation.js";
import { uiCtx } from "../../../../ui/reuse/ui-ctx.js";
import { loginContinuationGuide } from "../../ui/guides.js";

const { createLoginClientLoaders } =
    await import("../../ui/login-page/client-loaders.js");

async function exerciseMountedLogin({
    passwordRecovery,
    navigateDuringInitialization,
} = {}) {
    const gates = [];
    let newestState;
    let composerOptions;
    const data = {
        loginIntegrationId: "synthetic-assurance",
        loginUrl: "/login",
        loginAttemptId: "tfa_login_aaaaaaaaaaaaaaaaaaaaaaaa",
        methods: [{ id: "email" }],
    };
    class Element {
        constructor() {
            this.hidden = false;
            this.handlers = new Map();
        }
        addEventListener(name, handler) {
            this.handlers.set(name, handler);
        }
        querySelector() {
            return null;
        }
        replaceChildren() {}
        closest(selector) {
            return selector === "#login-request-link" ? this : null;
        }
    }
    class Input extends Element {}
    let form = new Element();
    const controls = new Map([
        ["#login-continuation-cancel", new Element()],
        ["#login-continuation-retry", new Element()],
        ["#sso-buttons", new Element()],
        ["#login-form-submit", new Element()],
        ["#login-credential-fields", new Element()],
    ]);
    const view = new EventTarget();
    const root = {
        ownerDocument: { defaultView: view },
        querySelector: (name) =>
            name === "#login-form" ? form : (controls.get(name) ?? null),
    };
    const i18n = { translate: (key) => key };
    const ignoreFixtureCallback = () => {};
    const imports = {
        "/static/reuse/button-countdown.js": countdown,
        "/static/reuse/capabilities.js": createDiagnosticFixture(),
        "./continuation.js": continuationControls,
        "../guides.js": { loginContinuationGuide },
        "./submit.js": {
            logResetFailure: ignoreFixtureCallback,
            showResetLinkOutcome: ignoreFixtureCallback,
            createLoginSubmitHandler: (options) => {
                newestState = options.getState;
                return ignoreFixtureCallback;
            },
        },
        "/static/reuse/in-page-callout.js": {
            renderInPageCallout: () => "",
        },
        "/static/reuse/auth-footer.js": {
            loadAuthFooterPlugins: async () => {},
            mountAuthFooter: ignoreFixtureCallback,
            renderAuthFooter: () => "",
        },
        "/static/reuse/i18n.js": {
            applyDocumentTitle: ignoreFixtureCallback,
            createI18n: async () => i18n,
        },
        "/static/reuse/page-composer/index.js": {
            createPageComposer: (_root, options) => {
                composerOptions = options;
                return {
                    init: async () => {
                        if (navigateDuringInitialization) {
                            await Promise.resolve();
                            view.dispatchEvent(
                                new Event("cognis:route-will-change"),
                            );
                            return;
                        }
                        options.elements[0].onRender();
                    },
                };
            },
        },
        "/static/reuse/page-entry.js": {
            beginPageLoading: () => ignoreFixtureCallback,
            mountWhenDirect: async () => {},
        },
        "/static/reuse/escape-html.js": { escapeHtml: String },
        "/static/reuse/form-builder.js": {
            createFormBuilder: () => ({ render: () => "" }),
        },
        "/static/reuse/toast.js": { showToast: ignoreFixtureCallback },
        "/static/reuse/popup.js": { openPopup: async () => {} },
        "/static/reuse/auth-typing.js": {
            loadAuthTypingSamples: async () => [],
            runTypingShowcase: ignoreFixtureCallback,
        },
        "/static/reuse/auth-layout.js": {
            renderAuthBrandline: () => "",
            renderAuthLayout: () => "",
        },
        "./navigation.js": { navigateAfterLogin: async () => {} },
        "/static/reuse/ui-ctx.js": {
            uiCtx: {
                ...uiCtx,
                capabilities: { get: ignoreFixtureCallback },
            },
        },
        "./provider-layout.js": { observeProviderLayout() {} },
        "./integrations.js": {
            createLoginIntegrationLoader: () => ({
                loadConfig: async () => ({ methods: [] }),
                loadClient: async (_id, create) =>
                    create({
                        createLoginAssuranceClient: async ({ root }) => ({
                            async showChallenge(payload) {
                                let release;
                                const waiting = new Promise((done) => {
                                    release = done;
                                });
                                gates.push(release);
                                await waiting;
                                root.querySelector("#login-assurance-fields");
                                return payload.loginAttemptId;
                            },
                        }),
                    }),
            }),
        },
        "/static/reuse/error-reporting.js": {
            reportClientError: ignoreFixtureCallback,
        },
        "./sso-buttons.js": {
            beginSsoLogin: async () => {},
            createSsoLoginButton: ignoreFixtureCallback,
            isStyledSsoMethod: () => false,
        },
        "/static/gateways/auth/login-client.js": {
            persistLoginSession: ignoreFixtureCallback,
        },
        "./session.js": { clearLoginSession: ignoreFixtureCallback },
        "./credential-fields.js": credentialFields,
        "./client-loaders.js": {
            createLoginClientLoaders,
            createLoginReasonNotifier: () => ignoreFixtureCallback,
            createRouteScopedToast: () => ignoreFixtureCallback,
            isPublicRegistrationEnabled: async () => false,
        },
        "/static/reuse/flow-registry.js": {},
        "/static/adapters/auth/keyring/keyring.js": {},
    };
    const lifecycle = new AbortController();
    const oldFetch = globalThis.fetch;
    let finishResume;
    let finishRecoveryStatus;
    globalThis.fetch = async (url) => {
        if (passwordRecovery && url === "/api/v1/auth/login-link-status")
            return new Promise((resolve) => {
                finishRecoveryStatus = resolve;
            });
        if (passwordRecovery && url === "/api/v1/auth/login-attempt")
            return new Promise((resolve) => {
                finishResume = resolve;
            });
        return { ok: true, json: async () => ({ data }) };
    };
    try {
        const { mount } = await importTestModule(
            new URL("../../ui/login-page/index.js", import.meta.url),
            imports,
            {
                URL,
                fetch: globalThis.fetch,
                console,
                Element,
                HTMLElement: Element,
                HTMLInputElement: Input,
                document: {
                    querySelector: root.querySelector,
                    querySelectorAll: () => [],
                },
                window: {
                    location: { href: "https://cognis.test/login" },
                },
                localStorage: { getItem: () => null },
            },
        );
        await mount(root, { signal: lifecycle.signal });
        if (navigateDuringInitialization) {
            assert.equal(composerOptions.signal?.aborted, true);
            assert.equal(lifecycle.signal.aborted, false);
            return;
        }
        await new Promise((done) => setImmediate(done));
        if (passwordRecovery) {
            assert.equal(typeof finishResume, "function");
            form.handlers.get("click")({
                target: new Element(),
                preventDefault() {},
            });
            assert.equal(typeof finishRecoveryStatus, "function");
            finishResume({ ok: true, json: async () => ({ data }) });
            await new Promise((done) => setImmediate(done));
            assert.equal(gates.length, 0);
            finishRecoveryStatus({
                json: async () => ({ data: { available: false } }),
            });
            await new Promise((done) => setImmediate(done));
            assert.equal(newestState().isPasswordResetMode, true);
            assert.equal(controls.get("#login-form-submit").hidden, true);
            return;
        }
        assert.equal(gates.length, 1);
        assert.equal(newestState().applyingAssurance, true);
        form = new Element();
        composerOptions.elements[0].onRender();
        await new Promise((done) => setImmediate(done));
        assert.equal(gates.length, 2);
        assert.equal(newestState().applyingAssurance, true);
        gates[0]();
        await new Promise((done) => setImmediate(done));
        assert.equal(
            newestState().applyingAssurance,
            true,
            "older completion must not release newer form busy state",
        );
        gates[1]();
    } finally {
        lifecycle.abort();
        globalThis.fetch = oldFetch;
    }
}
test("mounted login keeps newer prompt busy when an older render finishes", () =>
    exerciseMountedLogin());
test("entering password recovery ignores a delayed browser continuation response", () =>
    exerciseMountedLogin({ passwordRecovery: true }));
test("route changes abort the scoped login composer during initialization", () =>
    exerciseMountedLogin({ navigateDuringInitialization: true }));
