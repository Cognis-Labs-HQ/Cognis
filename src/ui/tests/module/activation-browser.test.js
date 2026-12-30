import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { findChromium, launchChromium } from "../integration/chromium.js";
import { serveBrowserFixture } from "../integration/fixture-server.js";

const chromium = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();
const moduleRecord = {
    id: "fixture-sso",
    uuid: "21a73d21-37ef-52cc-9244-218e063e788b",
    name: "Fixture SSO",
    version: "1.0.0",
    installed: true,
    status: "disabled",
    ui: {
        activationGuidance: {
            titleKey: "ui.app.modules.configure_adapters",
            steps: [
                {
                    id: "adapter",
                    labelKey: "ui.reuse.settings",
                    targets: [
                        {
                            kind: "adapter",
                            gatewayId: "auth",
                            adapterId: "fixture-sso",
                        },
                    ],
                },
            ],
        },
    },
};

test(
    "Configure Adapters leaves the marketplace without an abort toast and opens the unfinished Components guide",
    {
        skip: !chromium && "Requires COGNIS_BROWSER_TESTS=1 and Chromium",
        timeout: 30000,
    },
    async (context) => {
        let enabled = false;
        let configured = false;
        const installed = () => [
            { ...moduleRecord, status: enabled ? "enabled" : "disabled" },
        ];
        const server = await serveBrowserFixture(
            fileURLToPath(new URL("./fixtures/activation/", import.meta.url)),
            {
                staticRoots: {
                    "/static/gateways/notify/": fileURLToPath(
                        new URL(
                            "../../../gateways/notify/ui/",
                            import.meta.url,
                        ),
                    ),
                    "/static/modules/fixture-sso/": fileURLToPath(
                        new URL("./fixtures/activation/", import.meta.url),
                    ),
                    "/static/gateways/auth/": fileURLToPath(
                        new URL("../../../gateways/auth/ui/", import.meta.url),
                    ),
                    "/static/gateways/tfa/": fileURLToPath(
                        new URL("../../../gateways/tfa/ui/", import.meta.url),
                    ),
                },
                apiResponses: {
                    "/api/v1/modules/tasks": { data: [] },
                    "/api/v1/ui/capability-providers": {
                        data: [
                            {
                                scriptUrl: "/static/reuse/scoped-actions.js",
                                providesCapabilities: ["ui:scopedActions"],
                            },
                            ...["auth", "notify"].map((gateway) => ({
                                scriptUrl: `/static/gateways/${gateway}/adapter-client.js`,
                                providesCapabilities: [
                                    gateway + ":adapterClient",
                                ],
                            })),
                        ],
                    },
                    "/api/v1/gateways/notify/adapters/smtp/config": {
                        data: {
                            host: "smtp.example.org",
                            from: "admin@example.org",
                            user: "",
                            password: "",
                        },
                        envValues: { user: "mailer" },
                        requiredFields: ["host", "from", "user", "password"],
                        configuredSecretFields: ["password"],
                    },
                    "/api/v1/gateways/notify/adapters/incomplete/config": {
                        data: { host: "smtp.example.org", password: "" },
                        requiredFields: ["host", "password"],
                        configuredSecretFields: [],
                    },
                    "/api/v1/system/healthcheck": { ok: true },
                    "/api/v1/system/health": { data: null },
                    "/api/v1/ui/app-routes": { data: [] },
                    "/api/v1/modules/integrity": { data: [] },
                    "/api/v1/gateways": {
                        data: [
                            {
                                id: "auth",
                                name: "Authentication",
                                hasAdapters: true,
                                status: "active",
                            },
                        ],
                    },
                    "/api/v1/gateways/auth/adapters": {
                        data: [
                            {
                                id: "fixture-sso",
                                name: "Fixture SSO",
                                enabled: false,
                                schema: [{ key: "clientId" }],
                            },
                        ],
                    },
                    "/api/v1/admin/sections": {
                        data: [
                            {
                                id: "fixture-admin",
                                ownerId: "fixture-sso",
                                label: "ui.reuse.settings",
                                scriptUrl:
                                    "/static/modules/fixture-sso/section.js",
                            },
                        ],
                    },
                    "/api/v1/tutorials/completions": {
                        data: [
                            "ui.marketplace:browse",
                            "ui.marketplace:details",
                        ],
                    },
                },
                apiHandler(request, response, { pathname }) {
                    if (
                        pathname ===
                        "/api/v1/gateways/auth/adapters/fixture-sso/config"
                    ) {
                        response.end(JSON.stringify({ configured }));
                        return true;
                    }
                    if (
                        request.method === "POST" &&
                        pathname === "/api/v1/modules/fixture-sso/enable"
                    ) {
                        enabled = true;
                        response.end(JSON.stringify({ data: installed()[0] }));
                    } else if (pathname === "/api/v1/modules") {
                        response.end(JSON.stringify({ data: installed() }));
                    } else if (
                        pathname === "/api/v1/modules/marketplace-state"
                    ) {
                        response.end(
                            JSON.stringify({
                                data: {
                                    sources: [],
                                    cached: [],
                                    installed: installed(),
                                },
                            }),
                        );
                    } else {
                        return false;
                    }
                    return true;
                },
            },
        );
        const browser = await launchChromium(chromium);
        context.after(async () => {
            await browser.close();
            await server.close();
        });
        await browser.command("Page.navigate", { url: server.url });
        await browser.waitFor("document.querySelector('#app') !== null");
        assert.equal(
            await browser.evaluate(`(async () => {
                localStorage.setItem("cognis_account", "fixture");
                localStorage.setItem("cognis_access_token", "fixture-noncredential");
                localStorage.setItem("cognis_role", "admin");
                const { uiCtx } = await import("/static/reuse/ui-ctx.js");
                uiCtx.capabilities.contribute("session:isAuthenticated", () => true);
                const { initializeRouter, navigateTo } = await import("/static/reuse/app-router.js");
                initializeRouter(document.querySelector("#app"));
                return navigateTo("/administration/modules/${moduleRecord.uuid}");
            })()`),
            true,
        );
        await browser.waitFor("document.querySelector('[data-module-enable]')");
        await browser.evaluate(
            "document.querySelector('[data-module-enable]').click()",
        );
        await browser.waitFor(
            "document.querySelector('.popup-overlay--visible [data-popup-action=configure]')",
        );
        assert.deepEqual(
            await browser.evaluate(
                `Array.from(document.querySelectorAll('.popup-overlay--visible .btn-prompt'),button=>button.dataset.popupAction)`,
            ),
            ["configure"],
        );
        await browser.evaluate(
            "document.querySelector('.popup-overlay--visible [data-popup-action=configure]').click()",
        );
        try {
            await browser.waitFor(`location.pathname === "/administration"
                && document.querySelector(".tutorial-callout")?.textContent.includes("Enable And Disable")`);
        } catch (error) {
            const state = await browser.evaluate(`({
                path: location.pathname,
                ready: document.body.dataset.pageReady,
                guide: document.querySelector(".tutorial-callout")?.textContent,
                popup: document.querySelector(".popup-overlay--visible")?.textContent,
                toasts: document.querySelector(".toast-tray")?.textContent,
                components: document.querySelector("#components")?.innerText,
            })`);
            throw new Error(JSON.stringify(state), { cause: error });
        }
        assert.equal(enabled, true);
        await browser.waitFor(
            'document.querySelector("details[data-gateway=auth][open] details[data-adapter-id=fixture-sso][data-settings-popup][open]")',
        );
        assert.equal(
            await browser.evaluate("location.search+location.hash"),
            "?target=auth%3Afixture-sso#components",
        );
        const toasts = await browser.evaluate(
            `Array.from(document.querySelectorAll(".toast-message"), (element) => element.textContent)`,
        );
        assert.ok(toasts.includes("Module activated."));
        assert.doesNotMatch(toasts.join("\n"), /abort/i);
        assert.equal(
            await browser.evaluate(`(async()=>{
            const {uiCtx}=await import("/static/reuse/ui-ctx.js");
            return uiCtx.capabilities.get("notify:adapterClient").isConfigured({adapterId:"incomplete"});
        })()`),
            false,
        );
        configured = true;
        await browser.evaluate(`(async()=>{
            const {uiCtx}=await import("/static/reuse/ui-ctx.js");
            await uiCtx.capabilities.get("ui:navigate")("/administration/modules");
        })()`);
        await browser.waitFor('document.querySelector(".module-store-grid")');
        assert.equal(
            await browser.evaluate(
                '!!document.querySelector(".module-detail")',
            ),
            false,
        );
        await browser.evaluate(`(async()=>{
            const {presentActivationGuidance}=await import("/static/app/modules/activation-guidance.js");
            const moduleRecord=${JSON.stringify(moduleRecord)};
            moduleRecord.ui.activationGuidance.steps[0].targets.push({kind:"adapter", gatewayId:"notify",adapterId:"smtp"});
            await presentActivationGuidance(moduleRecord,{translate:key=>key});
        })()`);
        assert.equal(
            await browser.evaluate(
                '!!document.querySelector(".popup-overlay--visible [data-popup-action=configure]")',
            ),
            false,
        );
        await browser.evaluate(
            'document.querySelector(".module-store-card").click()',
        );
        await browser.waitFor(
            'document.querySelector(".module-configuration-links a[href*=fixture-admin]")',
        );
        assert.deepEqual(
            await browser.evaluate(
                'Array.from(document.querySelectorAll(".module-configuration-links a"),link=>link.getAttribute("href"))',
            ),
            [
                "/administration?target=auth%3Afixture-sso#components",
                "/administration#fixture-admin",
            ],
        );
        await browser.evaluate(
            'document.querySelector(".module-configuration-links a[href*=fixture-admin]").click()',
        );
        await browser.waitFor(
            'document.querySelector("[data-fixture-section]")',
        );
    },
);
