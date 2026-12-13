import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { findChromium, launchChromium } from "../integration/chromium.js";
import { serveBrowserFixture } from "../integration/fixture-server.js";

const chromium = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();

for (const required of [false, true]) {
    test(
        `Install then Enable prompts once at ${required ? "Install" : "Enable"} for ${required ? "mixed" : "optional"} dependencies`,
        { skip: !chromium && "Requires Chromium", timeout: 25000 },
        async (context) => {
            const dependency = {
                id: "calendar",
                uuid: "ad89b9bf-6138-433c-b7f8-f7627261d68e",
                name: "Calendar",
                version: "1.0.0",
                installed: true,
                status: "disabled",
            };
            const item = {
                id: "classroom",
                uuid: "21a73d21-37ef-52cc-9244-218e063e788b",
                name: "Classroom",
                version: "1.0.0",
                hardDependencies: required ? [dependency.uuid] : [],
                softDependencies: ["optional-board"],
            };
            const actions = [];
            const server = await serveBrowserFixture(
                fileURLToPath(
                    new URL("./fixtures/activation/", import.meta.url),
                ),
                {
                    apiResponses: {
                        "/api/v1/system/healthcheck": { ok: true },
                        "/api/v1/ui/app-routes": { data: [] },
                        "/api/v1/tutorials/completions": {
                            data: ["ui.marketplace:details"],
                        },
                    },
                    apiHandler(request, response, { pathname }) {
                        const send = (data) =>
                            response.end(JSON.stringify({ data }));
                        if (pathname === "/api/v1/modules/marketplace-state") {
                            send({
                                sources: [],
                                cached: [item],
                                installed: item.installed
                                    ? [dependency, item]
                                    : [dependency],
                            });
                        } else if (
                            pathname === "/api/v1/modules/install" &&
                            request.method === "POST"
                        ) {
                            actions.push("install");
                            send({ jobId: "fixture" });
                        } else if (
                            pathname === "/api/v1/modules/install/fixture"
                        ) {
                            Object.assign(item, {
                                installed: true,
                                status: "disabled",
                            });
                            send({ status: "succeeded", data: item });
                        } else if (
                            request.method === "POST" &&
                            [item, dependency].some(
                                (entry) =>
                                    pathname ===
                                    "/api/v1/modules/" + entry.id + "/enable",
                            )
                        ) {
                            const target = pathname.endsWith("/calendar/enable")
                                ? dependency
                                : item;
                            actions.push(target.id);
                            target.status = "enabled";
                            send(target);
                        } else return false;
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
            return navigateTo("/administration/modules/${item.uuid}");
        })()`);
            const click = async (selector) => {
                const button = `document.querySelector('${selector}')`;
                await browser.waitFor(button + "?.disabled === false");
                await browser.evaluate(button + ".click()");
            };
            await click("[data-module-install]");
            if (required) {
                await click(
                    ".popup-overlay--visible [data-install-dependency]",
                );
                await click(
                    ".popup-overlay--visible [data-popup-action=install]",
                );
            }
            await click("[data-module-enable]");
            if (!required)
                await click(
                    ".popup-overlay--visible [data-popup-action=enable]",
                );
            await browser.waitFor(
                'document.querySelector("[data-module-disable]")',
            );
            assert.deepEqual(
                actions,
                required
                    ? ["calendar", "install", "classroom"]
                    : ["install", "classroom"],
            );
        },
    );
}
