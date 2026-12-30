import { createDiagnosticFixture } from "../../../../tooling/reuse/diagnostic-fixture.ts";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export async function mountRegistrationPage({
    fieldFailure = false,
    usernameError,
    registrationDescriptors,
} = {}) {
    const uiRoot = fileURLToPath(new URL("../../ui/", import.meta.url));
    const accountCreations = [];
    const completedCredentials = [];
    const onboardingCalls = [];
    const toasts = [];
    const popups = [];
    const timers = [];
    const stringCatalogs = [];
    const descriptors =
        registrationDescriptors ??
        (fieldFailure
            ? [
                  {
                      id: "consent",
                      scriptUrl: "synthetic:consent",
                      onboardingOperations: ["consent:record"],
                  },
              ]
            : [
                  {
                      id: "verification-fixture",
                      scriptUrl: "synthetic:verification",
                      onboardingOperations: ["verification-fixture:begin"],
                  },
              ]);
    class Form {
        constructor() {
            this.handlers = {};
            for (const [key, value] of Object.entries({
                email: "synthetic@example.test",
                username: "synthetic",
                displayName: "Synthetic",
                password: "synthetic-password",
                confirmPassword: "synthetic-password",
            }))
                this[key] = { value };
            this.elements = { namedItem: () => null };
        }
        addEventListener(key, callback) {
            this.handlers[key] = callback;
        }
    }
    const form = new Form();
    const root = {
        querySelector: (selector) =>
            selector === "#register-form" ? form : null,
    };
    const window = new EventTarget();
    window.location = { search: "", href: "/register" };
    window.setTimeout = (callback) => timers.push(callback);
    const i18n = { locale: "en", translate: (key) => key };
    const registrationClient = {
        stringsBaseUrl: "/fixture/account-catalog",
        loadRegistrationConfig: async () => ({
            registrationsEnabled: true,
            requiredFields: fieldFailure ? [] : ["email"],
            integrations: descriptors,
        }),
        getPendingAccountCreation: async () => null,
        loadPasswordPolicy: async () => ({}),
        countPatternMatches: (value, pattern) =>
            [...value.matchAll(pattern)].length,
        bindConfirmPasswordRevalidation() {},
        formatCountdownClock: String,
        async registerPublicAccount(account) {
            accountCreations.push(account);
            return {
                verifyToken: "synthetic-only",
                onboardingOperations: ["verification-fixture:begin"],
            };
        },
        createOnboardingClient(credential) {
            return {
                async execute(operation, input) {
                    onboardingCalls.push({ operation, input, credential });
                },
                async complete() {
                    completedCredentials.push(credential);
                },
            };
        },
    };
    const context = vm.createContext({
        console: { error() {}, warn() {} },
        URL,
        URLSearchParams,
        AbortController,
        Error,
        Object,
        Array,
        Set,
        String,
        Date,
        JSON,
        async fetch(url) {
            if (url === "/api/v1/registration/check")
                return {
                    ok: !usernameError,
                    json: async () => ({ error: { code: usernameError } }),
                };
            if (url === "/api/v1/auth/logout") return { ok: true, status: 204 };
            if (url === "/api/v1/system/languages")
                return { ok: true, json: async () => ({ data: [] }) };
            throw new Error(`Unexpected fetch ${url}`);
        },
        localStorage: { getItem: () => null },
        window,
        HTMLFormElement: Form,
        HTMLSelectElement: class {},
        FormData: class {
            entries() {
                return Object.entries({
                    email: "synthetic@example.test",
                    username: "synthetic",
                    password: "synthetic-password",
                    confirmPassword: "synthetic-password",
                });
            }
        },
        setInterval,
        clearInterval,
    });
    const fakes = {
        "/static/reuse/ui-ctx.js": {
            uiCtx: {
                capabilities: {
                    get(id) {
                        if (id !== "auth:registrationClient")
                            throw new Error(`Unexpected capability ${id}`);
                        return registrationClient;
                    },
                },
            },
        },
        "/static/reuse/ui-provider-loader.js": {
            ensureUiProvidersLoaded: async () => {},
        },
        "/static/reuse/capabilities.js": createDiagnosticFixture(),
        "/static/reuse/auth-session.js": { clearStoredAuthSession() {} },
        "synthetic:verification": {
            async completeRegistration({ executeOnboarding, signal }) {
                await executeOnboarding("verification-fixture:begin", {});
                return new Promise((resolve) => {
                    const popup = { signal, closed: signal.aborted };
                    popups.push(popup);
                    if (signal.aborted) {
                        resolve(false);
                        return;
                    }
                    signal.addEventListener(
                        "abort",
                        () => {
                            popup.closed = true;
                            resolve(false);
                        },
                        { once: true },
                    );
                });
            },
        },
        "synthetic:consent": {
            createRegistrationField() {
                throw new Error("synthetic_field_failure");
            },
            completeRegistration: async () => {},
        },
        "/static/reuse/page-composer/index.js": {
            createPageComposer: (_root, config) => ({
                async init() {
                    for (const element of config.elements) {
                        element.render();
                        element.onRender();
                    }
                },
            }),
        },
        "/static/reuse/auth-footer.js": {
            loadAuthFooterPlugins: async () => {},
            mountAuthFooter: () => {},
            renderAuthFooter: () => "",
        },
        "/static/reuse/page-entry.js": { mountWhenDirect: async () => {} },
        "/static/reuse/i18n.js": {
            DEFAULT_LOCALE: "en",
            createI18n: async ({ componentStringBaseUrls }) => {
                stringCatalogs.push(...componentStringBaseUrls);
                return i18n;
            },
            extendI18n: async () => i18n,
            applyDocumentTitle: () => {},
            readPreferredLanguages: () => ["en"],
            sanitizeLanguagePriority: (value) => value,
            selectSupportedLanguage: () => "en",
            setPreferredLanguages: () => {},
        },
        "/static/reuse/escape-html.js": { escapeHtml: (value) => value },
        "/static/reuse/toast.js": {
            showToast: (...value) => toasts.push(value),
        },
        "/static/reuse/in-page-callout.js": { renderInPageCallout: () => "" },
        "/static/reuse/auth-typing.js": {
            loadAuthTypingSamples: async () => [],
            runTypingShowcase: () => {},
        },
        "/static/reuse/auth-layout.js": {
            renderAuthBrandline: () => "",
            renderAuthLayout: ({ formPanelHtml }) => formPanelHtml,
        },
        "/static/reuse/form-builder.js": {
            createFormBuilder: () => ({
                render: () => "",
                attach: () => ({ validateAll: () => true }),
            }),
        },
    };
    const cache = new Map();
    async function get(id, parent) {
        const filename = Object.hasOwn(fakes, id)
            ? id
            : path.resolve(path.dirname(parent), id);
        if (!Object.hasOwn(fakes, id) && !filename.startsWith(uiRoot))
            throw new Error(`Unexpected module ${id}`);
        if (cache.has(filename)) return cache.get(filename);
        let module;
        if (fakes[id]) {
            const values = fakes[id];
            module = new vm.SyntheticModule(
                Object.keys(values),
                function () {
                    for (const [key, value] of Object.entries(values))
                        this.setExport(key, value);
                },
                { context, identifier: filename },
            );
        } else {
            module = new vm.SourceTextModule(readFileSync(filename, "utf8"), {
                context,
                identifier: filename,
                importModuleDynamically: async (specifier, ref) => {
                    const child = await get(specifier, ref.identifier);
                    if (child.status === "unlinked")
                        await child.link((specifier, reference) =>
                            get(specifier, reference.identifier),
                        );
                    if (child.status === "linked") await child.evaluate();
                    return child;
                },
            });
        }
        cache.set(filename, module);
        return module;
    }
    const file = path.join(uiRoot, "register/index.js");
    const module = await get(file, file);
    await module.link((specifier, ref) => get(specifier, ref.identifier));
    await module.evaluate();
    const controller = new AbortController();
    await module.namespace.mount(root, { signal: controller.signal });
    return {
        accountCreations,
        completedCredentials,
        onboardingCalls,
        toasts,
        popups,
        timers,
        form,
        controller,
        stringCatalogs,
    };
}
