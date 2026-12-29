import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { findChromium, launchChromium } from "../integration/chromium.js";
import { pressEnter } from "../integration/reuse/workspace.js";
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
                i18n:{translate:key=>key.endsWith("changing_release_channel")?"Changing Release Channel":key.split(".").pop()},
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
    "administrators see local activity times, tour schedules and save independent checks, updates and exclusions",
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
                startedAt: Date.UTC(2026, 0, 1, 12, 34),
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
                    "/api/v1/social/users/fixture/preferences/ui-preferences": {
                        data: {
                            layoutJson: JSON.stringify({
                                timezone: "Asia/Tokyo",
                                timeFormat: "24h",
                            }),
                        },
                    },
                    "/api/v1/ui/app-routes": { data: [] },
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
        void navigateTo("/administration/modules");
    })()`);
        await browser.waitFor(
            "document.querySelector('.module-activity')?.textContent.includes('Running') && document.querySelector('[data-module-enable]')?.disabled",
            { timeoutMs: 15000 },
        );
        assert.match(
            await browser.evaluate(
                "document.querySelector('.module-activity').textContent",
            ),
            /21:34/,
        );
        const step = async (
            title,
            selector = ".tutorial-actions [data-action=next].btn-prompt",
        ) => {
            await browser.waitFor(
                `document.querySelector('.tutorial-callout')?.textContent.includes('${title}') && document.querySelector('${selector}')?.getBoundingClientRect().width > 0`,
            );
            await browser.evaluate(
                `document.querySelector('${selector}').click()`,
            );
        };
        await step("Discovery And Sources");
        await step("Module Details");
        await step("Review Recent Operations");
        await step(
            "Review Marketplace Sources",
            "#module-marketplace-settings",
        );
        await step("Schedule Update Checks");
        await step("Schedule Automatic Updates");
        await step("Exclude Individual Modules");
        await browser.waitFor(
            "!document.querySelector('.popup-overlay--visible') && !document.querySelector('.tutorial-callout')",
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

test(
    "the grid scrolls after five rows and history retains its page and keyboard focus across task polls",
    {
        skip: !chromium && "Requires Chromium",
        timeout: 30000,
    },
    async (context) => {
        const modules = Array.from({ length: 24 }, (_, index) => ({
            id: "notes-" + index,
            uuid: "module-" + index,
            name: "Notes " + index,
            version: "1.0.0",
            categories: ["module.notes.category.productivity"],
            tags: ["arbitrary-" + index],
        }));
        const tasks = Array.from({ length: 21 }, (_, index) => ({
            jobId: String(index),
            moduleId: "",
            moduleUuid: "",
            action: "refresh",
            scheduled: index % 2 === 0,
            status:
                index === 0 ? "running" : index === 1 ? "queued" : "completed",
        }));
        const server = await serveBrowserFixture(
            fileURLToPath(new URL("./fixtures/activation/", import.meta.url)),
            {
                apiResponses: {
                    "/api/v1/system/healthcheck": { ok: true },
                    "/api/v1/ui/app-routes": { data: [] },
                    "/api/v1/tutorials/completions": {
                        data: ["ui.marketplace:browse"],
                    },
                    "/api/v1/modules/marketplace-state": {
                        data: {
                            cached: modules,
                            installed: [],
                            sources: [],
                            tasks,
                        },
                    },
                    "/api/v1/modules/tasks": { data: tasks },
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
        void navigateTo("/administration/modules");
    })()`);
        await browser.waitFor(
            "document.querySelector('.module-store-grid + [data-module-history] [data-pagination-next]')",
            { timeoutMs: 15000 },
        );
        for (const [width, columns] of [
            [900, 2],
            [1300, 3],
            [1800, 4],
        ]) {
            const sizes = await browser.evaluate(`(() => {
                const grid = document.querySelector(".module-store-grid").cloneNode(true);
                grid.style.width = "${width}px";
                document.body.append(grid);
                const sizes = [];
                while (grid.children.length > 0) {
                    if (grid.children.length <= ${columns} + 1) {
                        const card = grid.firstElementChild;
                        sizes.push({
                            wrapped: grid.lastElementChild.offsetTop > card.offsetTop,
                            card: card.offsetWidth,
                            button: card.querySelector(".module-store-card-actions button").offsetWidth,
                        });
                    }
                    grid.lastElementChild.remove();
                }
                grid.remove();
                return sizes;
            })()`);
            assert.equal(sizes.shift().wrapped, true);
            assert.equal(sizes[0].wrapped, false);
            for (const size of sizes) assert.deepEqual(size, sizes[0]);
        }
        for (const width of [370, 900]) {
            await browser.evaluate(
                `document.querySelector('.module-store-grid').style.width='${width}px'`,
            );
            await browser.waitFor(`(()=>{
            const grid=document.querySelector('.module-store-grid');
            const rows=[...new Set([...grid.children].map(card=>card.offsetTop))];
            return rows.length>5 && rows[4]<grid.clientHeight && grid.clientHeight<rows[5] && grid.scrollHeight>grid.clientHeight;
        })()`);
        }
        const history = "document.querySelector('[data-module-history]')";
        const count = () =>
            browser.evaluate(history + ".querySelectorAll('tbody tr').length");
        assert.equal(await count(), 10);
        assert.deepEqual(
            await browser.evaluate(`(() => {
                const table = document.querySelector("[data-module-history] table");
                const heading = document.getElementById(table.getAttribute("aria-labelledby"));
                return [heading.textContent, ...Array.from(table.tHead.rows[0].cells, cell => cell.textContent)];
            })()`),
            ["Recent operations", "Operation", "Started", "Status"],
        );
        assert.ok(
            await browser.evaluate(`(() => {
            const table = document.querySelector("[data-module-history] table");
            const row = table.tBodies[0].rows[0];
            return table.tHead.rows[0].cells.length === 3 && row.cells.length === 3 &&
                getComputedStyle(table).borderCollapse === "collapse" &&
                parseFloat(getComputedStyle(row.cells[2]).paddingLeft) > 0 &&
                getComputedStyle(document.querySelector("[data-module-history] nav")).justifyContent === "center";
        })()`),
        );
        const text = await browser.evaluate(history + ".textContent");
        assert.match(text, /Running/);
        assert.match(text, /Queued/);
        assert.match(text, /Page 1 of 3/);
        assert.equal(
            await browser.evaluate(
                "document.querySelectorAll('.module-activity').length",
            ),
            1,
        );
        assert.match(text, /Refresh catalog · Manual/);
        assert.match(text, /Refresh catalog · Automatic/);
        await browser.evaluate(
            "document.querySelector('.module-store-grid').scrollTop=120",
        );
        await browser.evaluate(
            history + ".querySelector('[data-pagination-next]').focus()",
        );
        await pressEnter(browser);
        assert.equal(await count(), 10);
        await pressEnter(browser);
        assert.equal(await count(), 1);
        tasks[20].status = "failed";
        await browser.waitFor(history + ".textContent.includes('Failed')");
        assert.equal(await count(), 1);
        assert.equal(
            await browser.evaluate(
                "document.querySelector('.module-store-grid').scrollTop",
            ),
            120,
        );
        assert.equal(
            await browser.evaluate(
                history +
                    ".querySelector('[data-pagination-previous]') === document.activeElement",
            ),
            true,
        );
        await pressEnter(browser);
        assert.equal(await count(), 10);
    },
);

test(
    "direct Modules loads the shared table styles without visiting Settings",
    {
        skip: !chromium && "Requires Chromium",
        timeout: 30000,
    },
    async (context) => {
        const tasks = [
            {
                jobId: "1",
                action: "refresh",
                status: "completed",
                startedAt: Date.UTC(2026, 0, 1, 12, 34),
            },
        ];
        const server = await serveBrowserFixture(
            fileURLToPath(new URL("../../public/pages/", import.meta.url)),
            {
                apiResponses: {
                    "/api/v1/system/healthcheck": { ok: true },
                    "/api/v1/ui/app-routes": { data: [] },
                    "/api/v1/tutorials/completions": {
                        data: ["ui.marketplace:browse"],
                    },
                    "/api/v1/modules/marketplace-state": {
                        data: { cached: [], installed: [], sources: [], tasks },
                    },
                    "/api/v1/modules/tasks": { data: tasks },
                },
            },
        );
        context.after(() => server.close());
        const browser = await launchChromium(chromium);
        context.after(() => browser.close());
        await browser.command("Page.addScriptToEvaluateOnNewDocument", {
            source: `
        localStorage.setItem("cognis_account","fixture");
        localStorage.setItem("cognis_access_token","fixture-noncredential");
        localStorage.setItem("cognis_role","admin");
        history.replaceState(null,"","/administration/modules");
    `,
        });
        await browser.command("Page.navigate", {
            url: server.url + "/modules.html",
        });
        await browser.waitFor(
            "document.querySelector('[data-module-history] tbody tr')",
            { timeoutMs: 15000 },
        );
        assert.ok(
            await browser.evaluate(`(() => {
        const row = document.querySelector("[data-module-history] tbody tr");
        return row.cells[0].textContent.includes("Refresh catalog") &&
            row.cells[1].textContent.trim().length > 0 &&
            row.cells[2].textContent === "Completed" &&
            parseFloat(getComputedStyle(row.cells[2]).paddingLeft)>0 &&
            getComputedStyle(document.querySelector("[data-module-history] nav")).display==="flex";
    })()`),
        );
    },
);

test(
    "a channel change started in details keeps a round spinner and wrapped label after Back",
    {
        skip: !chromium && "Requires Chromium",
        timeout: 30000,
    },
    async (context) => {
        const module = {
            id: "notes",
            uuid: "65767584-c720-4130-8069-c7f94855f996",
            name: "Notes",
            version: "1.0.0",
            installed: true,
            status: "enabled",
            installedBranch: "main",
            defaultBranch: "main",
            branches: [{ name: "main" }, { name: "preview" }],
        };
        const tasks = [];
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
                            cached: [module],
                            installed: [module],
                            sources: [],
                            tasks,
                        },
                    },
                    "/api/v1/modules/tasks": { data: tasks },
                    "/api/v1/modules/install/job": {
                        data: { status: "running" },
                    },
                },
                async apiHandler(request, response, { pathname }) {
                    if (pathname !== "/api/v1/modules/install") return false;
                    let body = "";
                    for await (const part of request) body += part;
                    const { action } = JSON.parse(body);
                    tasks.push({
                        jobId: "job",
                        moduleUuid: module.uuid,
                        moduleId: module.id,
                        status: "running",
                        action,
                    });
                    response.end(JSON.stringify({ data: { jobId: "job" } }));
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
 await navigateTo("/administration/modules");
 })()`);
        for (const selector of [
            ".module-store-card",
            "[data-module-menu]",
            "[data-action-id=change-channel]",
            "[data-release-channel=preview]",
            "[data-popup-action=confirm]",
        ]) {
            await browser.waitFor(`document.querySelector('${selector}')`);
            await browser.evaluate(
                `document.querySelector('${selector}').click()`,
            );
        }
        await browser.waitFor(
            "document.querySelector('.module-activity')?.textContent.includes('Running')",
        );
        assert.equal(tasks[0].action, "change-channel");
        await browser.evaluate("history.back()");
        await browser.waitFor(
            "document.querySelector('.module-store-card-actions [aria-busy]')",
        );
        assert.ok(
            await browser.evaluate(`(()=>{
 const group=document.querySelector(".module-store-card-actions");
 group.style.width="235px";group.style.fontSize="20px";
 const busy=group.querySelector("[aria-busy]");
 const spinner=getComputedStyle(busy,"::after");
 return busy.textContent==="Changing Release Channel" && busy.scrollWidth<=busy.clientWidth+1 &&
 busy.offsetWidth===group.clientWidth && spinner.content!=="none" && parseFloat(spinner.width)>0 && spinner.width===spinner.height && spinner.flexShrink==="0" &&
 spinner.animationName==="button-loading-spin";
 })()`),
        );
    },
);
