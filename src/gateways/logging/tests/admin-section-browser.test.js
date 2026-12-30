import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
    findChromium,
    launchChromium,
} from "../../../ui/tests/integration/chromium.js";
import { serveBrowserFixture } from "../../../ui/tests/integration/fixture-server.js";

import { pressEnter } from "../../../ui/tests/integration/reuse/workspace.js";

const chromium = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();

test(
    "live administration logs paginate ten rows and reset when filters change",
    {
        skip: !chromium && "Requires Chromium",
        timeout: 30000,
    },
    async (context) => {
        const server = await serveBrowserFixture(
            fileURLToPath(new URL("./fixtures/", import.meta.url)),
            {
                staticRoots: {
                    "/static/gateways/logging/": fileURLToPath(
                        new URL("../ui/", import.meta.url),
                    ),
                },
            },
        );
        context.after(() => server.close());
        const browser = await launchChromium(chromium);
        context.after(() => browser.close());
        await browser.command("Page.navigate", { url: server.url });
        await browser.waitFor("document.querySelector('main')");
        await browser.evaluate(`(async () => {
        const { createAdminSection } = await import("/static/gateways/logging/admin-section.js");
        const root = document.querySelector("main");
        const definition = createAdminSection({
            escapeHtml: String,
            i18n: {translate: key => key === "ui.reuse.pagination_page" ? "Page {{current}} of {{total}}" : key},
            apiFetch: async (path,{limit}) => new Response(new ReadableStream({
                start(controller) {
                    const params=new URL(path,location.href).searchParams;
                    window.requestedLogPage=Object.fromEntries(params);
                    const page=Number(params.get("page"));
                    window.logCount ??= 401;
                    window.addLog = () => {window.logCount++;send();};
                    function send(){
                        const total=params.has("keyword")?401:window.logCount;
                        const last=total-(page-1)*limit;
                        const items=Array.from({length:Math.min(limit,last)},(_,i)=>({message:"entry "+(last-i)}));
                        controller.enqueue(new TextEncoder().encode("event: page\\ndata: " + JSON.stringify({items,total,page,dates:["2026-12-01","2026-12-03"]}) + "\\n\\n"));
                    }
                    send();
                }
            })),
        });
        await definition.dataReady;
        const section=definition.subComposerOptions;
        root.innerHTML = section.elements[0].render();
        section.onRender(root);
        window.closeSection = section.onUnmount;
    })()`);
        const status =
            "document.querySelector('.pagination-controls span')?.textContent";
        const rows = "document.querySelectorAll('.logs-stream-row').length";
        const first =
            "document.querySelector('.logs-stream-message')?.textContent";
        await browser.waitFor(status + " === 'Page 1 of 41'");
        assert.equal(await browser.evaluate(rows), 10);
        assert.equal(await browser.evaluate(first), "entry 401");
        const focused = (direction) =>
            browser.evaluate(
                `document.activeElement.matches('[data-pagination-${direction}]')`,
            );
        await browser.evaluate(
            "document.querySelector('[data-pagination-next]').focus()",
        );
        await pressEnter(browser);
        assert.equal(await browser.evaluate(status), "Page 2 of 41");
        assert.ok(await focused("next"));
        await pressEnter(browser);
        assert.equal(await browser.evaluate(status), "Page 3 of 41");
        const next = () =>
            browser.evaluate(
                "document.querySelector('[data-pagination-next]').click()",
            );
        for (let page = 3; page < 40; page++) await next();
        await pressEnter(browser);
        assert.ok(await focused("previous"));
        assert.equal(await browser.evaluate(rows), 1);
        await browser.evaluate("window.addLog('entry 402')");
        await browser.waitFor(rows + " === 2");
        assert.equal(await browser.evaluate(status), "Page 41 of 41");
        await browser.evaluate(
            "for(let i=403; i<=411; i++) window.addLog('entry ' + i)",
        );
        await browser.waitFor(status + " === 'Page 41 of 42'");
        assert.ok(await focused("previous"));
        await pressEnter(browser);
        assert.equal(await browser.evaluate(status), "Page 40 of 42");
        await browser.evaluate(
            "document.querySelector('[name=logsKeyword]').focus(); for(let i=412; i<=421; i++) window.addLog('entry ' + i)",
        );
        await browser.waitFor(status + " === 'Page 40 of 43'");
        assert.equal(
            await browser.evaluate("document.activeElement.name"),
            "logsKeyword",
        );
        await browser.evaluate(
            "document.querySelector('[name=logsKeyword]').value='entry';document.querySelector('.logs-stream-apply').click()",
        );
        await browser.waitFor(status + " === 'Page 1 of 41'");
        assert.equal(await browser.evaluate(rows), 10);
        assert.equal(
            await browser.evaluate(
                "document.querySelector('[name=logsSeverity]').value",
            ),
            "info",
        );
        assert.equal(
            await browser.evaluate(
                "document.querySelectorAll('[data-log-days] button:enabled').length",
            ),
            2,
        );
        assert.ok(
            await browser.evaluate(
                "document.querySelector('[data-date=\"2026-12-02\"]').disabled",
            ),
        );
        assert.ok(
            await browser.evaluate(
                `!document.querySelector('[name="logsTimeRange"]') && !document.querySelector('[data-log-days]').getClientRects().length`,
            ),
        );
        await browser.evaluate(
            `document.querySelector("[data-log-calendar] summary").click()`,
        );
        await browser.waitFor(
            "document.querySelector('[data-log-days]').getClientRects().length",
        );
        await browser.evaluate(`
        document.querySelector('[data-date="2026-12-03"]').click();
        document.querySelector('[data-date="2026-12-01"]').click();
        document.querySelector(".logs-stream-apply").click()`);
        await browser.waitFor(
            "requestedLogPage.from==='2026-12-01' && requestedLogPage.to==='2026-12-03'",
        );
        assert.ok(
            await browser.evaluate(
                "!document.querySelector('[data-log-calendar]').open",
            ),
        );
        await browser.evaluate("window.closeSection()");
    },
);
