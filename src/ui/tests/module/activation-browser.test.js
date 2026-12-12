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
            steps: [{ id: "adapter", labelKey: "ui.reuse.settings" }],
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
        const installed = () => [
            { ...moduleRecord, status: enabled ? "enabled" : "disabled" },
        ];
        const server = await serveBrowserFixture(
            fileURLToPath(new URL("./fixtures/activation/", import.meta.url)),
            {
                staticRoots: {
                    "/static/gateways/auth/": fileURLToPath(
                        new URL("../../../gateways/auth/ui/", import.meta.url),
                    ),
                    "/static/gateways/tfa/": fileURLToPath(
                        new URL("../../../gateways/tfa/ui/", import.meta.url),
                    ),
                },
                apiResponses: {
                    "/api/v1/system/healthcheck": { ok: true },
                    "/api/v1/system/health": { data: null },
                    "/api/v1/ui/app-routes": { data: [] },
                    "/api/v1/modules/integrity": { data: [] },
                    "/api/v1/gateways": { data: [] },
                    "/api/v1/admin/sections": { data: [] },
                    "/api/v1/tutorials/completions": {
                        data: ["ui.marketplace:details"],
                    },
                },
                apiHandler(request, response, { pathname }) {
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
        context.after(() => server.close());
        const browser = await launchChromium(chromium);
        context.after(() => browser.close());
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
        const toasts = await browser.evaluate(
            `Array.from(document.querySelectorAll(".toast-message"), (element) => element.textContent)`,
        );
        assert.ok(toasts.includes("Module activated."));
        assert.doesNotMatch(toasts.join("\n"), /abort/i);
    },
);
