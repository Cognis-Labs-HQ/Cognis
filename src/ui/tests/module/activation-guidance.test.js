import assert from "node:assert/strict";
import test from "node:test";
import { loadTestModule } from "../../../tooling/reuse/test-module.ts";

test("activation fallbacks report safe context and ignore cancelled requests", async () => {
    const logs = [];
    const failure = () => {
        throw new DOMException("private", "TimeoutError");
    };
    const capabilities = new Map([
        ["ui:log", (...args) => logs.push(args)],
        ["ui:pageComposer:targetUrl", () => "/administration"],
        ["auth:adapterClient", { isConfigured: failure }],
    ]);
    let request = failure;
    let popups = 0;
    const i18n = { translate: (key) => key };
    const { presentActivationGuidance, mountConfigurationLinks } =
        loadTestModule(
            new URL(
                "../../app/modules/activation-guidance.js",
                import.meta.url,
            ),
            {
                "../../reuse/api-client.js": { apiFetch: () => request() },
                "../../reuse/escape-html.js": { escapeHtml: String },
                "../../reuse/i18n.js": {
                    extendI18n: async (base, url) => (url ? failure() : base),
                },
                "../../reuse/popup.js": {
                    openPopup: () => {
                        popups++;
                    },
                },
                "../../reuse/ui-ctx.js": { uiCtx: { capabilities } },
            },
            { document: { createElement: () => ({}) } },
        );
    const target = { kind: "adapter", gatewayId: "auth", adapterId: "demo" };
    const record = {
        id: "module",
        ui: {
            activationGuidance: {
                titleKey: "title",
                steps: [{ id: "setup", labelKey: "step", targets: [target] }],
            },
        },
    };
    await presentActivationGuidance(record, i18n);
    assert.equal(popups, 1);
    const root = { querySelector: () => ({ isConnected: true, append() {} }) };
    await mountConfigurationLinks(root, record, i18n);
    request = () =>
        Response.json({
            data: [
                {
                    id: "section",
                    ownerId: "module",
                    stringsBaseUrl: "/strings",
                },
            ],
        });
    await mountConfigurationLinks(root, record, i18n);
    request = () => {
        throw new DOMException("cancel", "AbortError");
    };
    await mountConfigurationLinks(root, record, i18n);
    request = () => new Response("private", { status: 503 });
    await mountConfigurationLinks(root, record, i18n);
    const common = {
        component: "module-marketplace",
        errorName: "TimeoutError",
    };
    assert.deepEqual(JSON.parse(JSON.stringify(logs)), [
        [
            "error",
            "module_adapter_status_unavailable",
            {
                ...common,
                operation: "checkAdapterReadiness",
                gatewayId: "auth",
                adapterId: "demo",
            },
        ],
        [
            "error",
            "module_configuration_links_unavailable",
            {
                ...common,
                operation: "loadConfigurationLinks",
                moduleId: "module",
            },
        ],
        [
            "error",
            "module_section_label_unavailable",
            {
                ...common,
                operation: "localizeSectionLabel",
                moduleId: "module",
                sectionId: "section",
            },
        ],
        [
            "error",
            "module_configuration_links_unavailable",
            {
                ...common,
                errorName: "HttpError",
                operation: "loadConfigurationLinks",
                moduleId: "module",
                status: 503,
            },
        ],
    ]);
});
