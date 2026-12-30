import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { findChromium, launchChromium } from "../integration/chromium.js";
import { serveBrowserFixture } from "../integration/fixture-server.js";

const chromium = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();

for (const scenario of ["optional", "mixed", "uninstalled", "conflicting"]) {
    const required = scenario !== "optional";
    const conflict = scenario === "conflicting";
    const needsInstall = scenario === "uninstalled" || conflict;
    test(
        conflict
            ? "A newer task blocks enablement after dependency installation"
            : `Install then Enable prompts once at ${required ? "Install" : "Enable"} for ${scenario} dependencies`,
        { skip: !chromium && "Requires Chromium", timeout: 25000 },
        async (context) => {
            const dependency = {
                id: "calendar",
                uuid: "ad89b9bf-6138-433c-b7f8-f7627261d68e",
                name: "Calendar",
                version: "1.0.0",
                installed: !needsInstall,
                status: needsInstall ? undefined : "disabled",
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
            let tasks = [];
            let releaseInstall = false;
            const server = await serveBrowserFixture(
                fileURLToPath(
                    new URL("./fixtures/activation/", import.meta.url),
                ),
                {
                    apiResponses: {
                        "/api/v1/system/healthcheck": { ok: true },
                        "/api/v1/ui/app-routes": { data: [] },
                        "/api/v1/tutorials/completions": {
                            data: [
                                "ui.marketplace:browse",
                                "ui.marketplace:details",
                            ],
                        },
                    },
                    apiHandler(request, response, { pathname }) {
                        const send = (data) =>
                            response.end(JSON.stringify({ data }));
                        if (pathname === "/api/v1/modules/tasks") {
                            send(tasks);
                        } else if (
                            pathname === "/api/v1/modules/marketplace-state"
                        ) {
                            send({
                                tasks,
                                sources: [],
                                cached: [item, dependency],
                                installed: [dependency, item].filter(
                                    (entry) => entry.installed,
                                ),
                            });
                        } else if (
                            pathname === "/api/v1/modules/install" &&
                            request.method === "POST"
                        ) {
                            actions.push("install");
                            if (!dependency.installed)
                                tasks = [
                                    {
                                        jobId: "fixture",
                                        moduleUuid: dependency.uuid,
                                        moduleId: dependency.id,
                                        action: "install",
                                        status: "running",
                                    },
                                ];
                            send({ jobId: "fixture" });
                        } else if (
                            pathname === "/api/v1/modules/install/fixture"
                        ) {
                            if (!dependency.installed && !releaseInstall) {
                                send({ status: "running" });
                                return true;
                            }
                            tasks = conflict
                                ? [
                                      {
                                          ...tasks[0],
                                          jobId: "newer",
                                          action: "uninstall",
                                      },
                                  ]
                                : [];
                            const installing = dependency.installed
                                ? item
                                : dependency;
                            Object.assign(installing, {
                                installed: true,
                                status: "disabled",
                            });
                            send({ status: "succeeded", data: installing });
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
            const browser = await launchChromium(chromium);
            context.after(async () => {
                await browser.close();
                await server.close();
            });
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
            void navigateTo("/administration/modules${required ? "" : "/" + item.uuid}");
        })()`);
            const click = async (selector) => {
                const button = `document.querySelector('${selector}')`;
                await browser.waitFor(button + "?.disabled === false", {
                    timeoutMs: 15000,
                });
                await browser.evaluate(button + ".click()");
            };
            await click(`[data-module-install="${item.uuid}"]`);
            if (required) {
                await click(
                    ".popup-overlay--visible [data-install-dependency]",
                );
                if (needsInstall) {
                    await browser.waitFor(
                        "document.querySelector('.module-activity')?.textContent.includes('Running')",
                    );
                    releaseInstall = true;
                    if (conflict) {
                        await browser.waitFor(
                            "document.querySelector('.module-activity')?.textContent.includes('Uninstall') && document.querySelector('[data-install-dependency]')?.disabled === false",
                        );
                        assert.deepEqual(actions, ["install"]);
                        return;
                    }
                }
                await browser.waitFor(
                    `document.querySelector('[data-module-disable="${dependency.uuid}"]') && !document.querySelector('[data-module-enable="${dependency.uuid}"]')`,
                );
                await click(
                    ".popup-overlay--visible [data-popup-action=install]",
                );
            }
            await click(`[data-module-enable="${item.uuid}"]`);
            if (!required)
                await click(
                    ".popup-overlay--visible [data-popup-action=enable]",
                );
            await browser.waitFor(
                `document.querySelector('[data-module-disable="${item.uuid}"]')`,
            );
            assert.deepEqual(
                actions,
                required
                    ? [
                          ...(needsInstall ? ["install"] : []),
                          "calendar",
                          "install",
                          "classroom",
                      ]
                    : ["install", "classroom"],
            );
        },
    );
}
