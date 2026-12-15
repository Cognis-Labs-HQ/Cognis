import assert from "node:assert/strict";
import test from "node:test";
import { resolve } from "node:path";
import { findChromium, launchChromium } from "../integration/chromium.js";
import { serveBrowserFixture } from "../integration/fixture-server.js";

const chromium = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();

test(
    "Public Registration reports activation, cancellation, failed disable and successful gateway cascade",
    {
        skip: !chromium && "Requires Chromium",
        timeout: 30000,
    },
    async (context) => {
        const gateway = {
            id: "registration",
            name: "Registration",
            status: "active",
            hasAdapters: true,
        };
        const adapter = {
            id: "public",
            name: "Public Registration",
            enabled: false,
        };
        let rejectDisable = true;
        const changes = [];
        const server = await serveBrowserFixture(
            resolve(import.meta.dirname, "../module/fixtures/activation"),
            {
                staticRoots: Object.fromEntries(
                    ["auth", "tfa"].map((id) => [
                        `/static/gateways/${id}/`,
                        resolve(
                            import.meta.dirname,
                            "../../../gateways",
                            id,
                            "ui",
                        ),
                    ]),
                ),
                apiResponses: {
                    "/api/v1/system/healthcheck": { ok: true },
                    "/api/v1/system/health": { data: null },
                    "/api/v1/ui/app-routes": { data: [] },
                    "/api/v1/modules": { data: [] },
                    "/api/v1/modules/integrity": { data: [] },
                    "/api/v1/admin/sections": { data: [] },
                    "/api/v1/gateways": { data: [gateway] },
                    "/api/v1/gateways/registration/adapters": {
                        data: [adapter],
                    },
                    "/api/v1/tutorials/completions": {
                        data: ["ui.administration:components"],
                    },
                },
                apiHandler(req, res, { pathname }) {
                    if (
                        req.method !== "POST" ||
                        !pathname.startsWith("/api/v1/gateways/registration/")
                    )
                        return false;
                    const action = pathname.slice(
                        "/api/v1/gateways/registration/".length,
                    );
                    changes.push(action);
                    if (action === "adapters/public/enable")
                        adapter.enabled = true;
                    else if (action === "adapters/public/disable") {
                        if (rejectDisable) res.statusCode = 409;
                        else adapter.enabled = false;
                    } else if (action === "disable")
                        gateway.status = "disabled";
                    else return false;
                    res.end("{}");
                    return true;
                },
            },
        );
        context.after(() => server.close());
        const browser = await launchChromium(chromium);
        context.after(() => browser.close());
        await browser.command("Page.navigate", { url: server.url });
        await browser.waitFor("document.querySelector('#app')");
        await browser.evaluate(`(async()=>{
        localStorage.setItem("cognis_account","fixture");
        localStorage.setItem("cognis_access_token","fixture-noncredential");
        localStorage.setItem("cognis_role","admin");
        const {uiCtx}=await import("/static/reuse/ui-ctx.js");
        uiCtx.capabilities.contribute("session:isAuthenticated",()=>true);
        const {initializeRouter,navigateTo}=await import("/static/reuse/app-router.js");
        initializeRouter(document.querySelector("#app"));
        return navigateTo("/administration");
    })()`);
        const toggle = 'document.querySelector("input[data-adapter=public]")';
        const click = async () => {
            await browser.waitFor(toggle + "?.disabled === false");
            await browser.evaluate(toggle + ".click()");
        };
        const decide = async (id) => {
            const button = `document.querySelector(".popup-overlay--visible [data-popup-action=${id}]")`;
            await browser.waitFor(button);
            await browser.evaluate(button + ".click()");
            await browser.waitFor(
                '!document.querySelector(".popup-overlay--visible")',
            );
        };
        const toast = async (variant, text) =>
            browser.waitFor(
                `Array.from(document.querySelectorAll(".toast--${variant} .toast-message")).some(el=>el.textContent===${JSON.stringify(text)})`,
            );
        await click();
        await toast("success", "Public Registration enabled.");
        await click();
        await decide("cancel");
        await browser.waitFor(toggle + ".checked");
        assert.deepEqual(changes, ["adapters/public/enable"]);
        await click();
        await decide("confirm");
        await toast("error", "Could not disable Public Registration.");
        await browser.waitFor(toggle + "?.checked");
        assert.equal(gateway.status, "active");
        rejectDisable = false;
        await click();
        await decide("confirm");
        await toast("success", "Public Registration disabled.");
        await toast("success", "Registration disabled.");
        assert.deepEqual(changes, [
            "adapters/public/enable",
            "adapters/public/disable",
            "adapters/public/disable",
            "disable",
        ]);
    },
);
