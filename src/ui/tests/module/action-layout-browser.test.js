import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { findChromium, launchChromium } from "../integration/chromium.js";
import { serveBrowserFixture } from "../integration/fixture-server.js";

const chromium = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();

test(
    "release-channel progress fits narrow cards and floating actions",
    {
        skip: !chromium && "Requires COGNIS_BROWSER_TESTS=1 and Chromium",
        timeout: 30000,
    },
    async (context) => {
        const server = await serveBrowserFixture(
            fileURLToPath(new URL("./fixtures/activation/", import.meta.url)),
        );
        const browser = await launchChromium(chromium);
        context.after(async () => {
            await browser.close();
            await server.close();
        });
        await browser.command("Page.navigate", { url: server.url });
        await browser.waitFor("document.querySelector('#app')");
        const results = await browser.evaluate(`(async () => {
        await Promise.all(["modules","reuse/button-loading"].map(name => new Promise((resolve,reject)=>{
            const link = document.createElement("link");
            link.rel="stylesheet";
            link.href="/static/styles/"+name+".css";
            link.onload=resolve;
            link.onerror=reject;
            document.head.append(link);
        })));
        const {renderActions} = await import("/static/app/modules/detail-rendering.js");
        const results = [];
        for (const width of [235,384]) for (const card of [true,false]) {
            const group = document.createElement("div");
            if(card) group.className="module-store-card-actions";
            else group.dataset.floatingSlot="module-actions";
            group.style.width=width+"px";
            group.innerHTML=renderActions({installed:true,status:"disabled"}, {
                pendingAction:"change-channel",escapeHtml:String,
                i18n:{t:key=>key.endsWith("changing_release_channel")?"Changing Release Channel":key.split(".").pop()},
                selectedBranch:()=> "main", hasModuleUpdate:()=>false,dependencyHint:()=>"",
            });
            document.querySelector("#app").append(group);
            const busy=group.querySelector("[aria-busy]");
            results.push(busy.textContent==="Changing Release Channel" &&
                busy.scrollWidth<=busy.clientWidth+1 && group.scrollWidth<=width+1 &&
                busy.getBoundingClientRect().bottom<=group.querySelector("[data-module-enable]").getBoundingClientRect().top);
        }
        return results;
    })()`);
        assert.deepEqual(results, [true, true, true, true]);
    },
);

test(
    "returning administrators see shared work and can independently save checks, updates and exclusions",
    {
        skip: !chromium && "Requires COGNIS_BROWSER_TESTS=1 and Chromium",
        timeout: 30000,
    },
    async (context) => {
        const module = {
            id: "notes",
            uuid: "65767584-c720-4130-8069-c7f94855f996",
            name: "Notes",
            version: "1.0.0",
            installed: true,
            status: "disabled",
        };
        const tasks = [
            {
                jobId: "example",
                moduleUuid: module.uuid,
                moduleId: module.id,
                action: "change-channel",
                status: "running",
            },
        ];
        let settings = {
            recommendedModulesUrl: "https://example.com/modules.json",
            checkHours: 6,
            applyHours: 0,
            excludedModuleUuids: [],
        };
        const server = await serveBrowserFixture(
            fileURLToPath(new URL("./fixtures/activation/", import.meta.url)),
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
                    "/api/v1/modules/marketplace-state": {
                        data: {
                            installed: [module],
                            cached: [module],
                            sources: [],
                            tasks,
                        },
                    },
                    "/api/v1/modules/tasks": { data: tasks },
                    "/api/v1/modules/sources": { data: [] },
                },
                async apiHandler(request, response, { pathname }) {
                    if (pathname !== "/api/v1/modules/settings") return false;
                    if (request.method === "PUT") {
                        let body = "";
                        for await (const chunk of request) body += chunk;
                        settings = JSON.parse(body);
                    }
                    response.end(JSON.stringify({ data: settings }));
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
        return navigateTo("/administration/modules");
    })()`);
        await browser.waitFor(
            "document.querySelector('.module-activity')?.textContent.includes('Running') && document.querySelector('[data-module-enable]')?.disabled",
        );
        await browser.evaluate(
            "document.querySelector('#module-marketplace-settings').click()",
        );
        await browser.waitFor(
            "document.querySelector('[name=checkHours]')?.value === '6'",
        );
        await browser.evaluate(`(() => {
        document.querySelector("[name=applyHours]").value="24";
        document.querySelector("[name=exclude-${module.uuid}]").click();
        document.querySelector("[data-popup-action=save-settings]").click();
    })()`);
        await browser.waitFor(
            "!document.querySelector('.popup-overlay--visible')",
        );
        assert.deepEqual(settings, {
            recommendedModulesUrl: "https://example.com/modules.json",
            checkHours: 6,
            applyHours: 24,
            excludedModuleUuids: [module.uuid],
        });
        tasks[0].status = "failed";
        await browser.waitFor(
            "document.querySelector('.module-activity')?.textContent.includes('Failed') && !document.querySelector('[data-module-enable]')?.disabled",
        );
    },
);
