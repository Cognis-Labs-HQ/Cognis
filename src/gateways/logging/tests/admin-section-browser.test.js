import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
    findChromium,
    launchChromium,
} from "../../../ui/tests/integration/chromium.js";
import { serveBrowserFixture } from "../../../ui/tests/integration/fixture-server.js";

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
        const section = createAdminSection({
            escapeHtml: String,
            i18n: {t: key => key === "ui.reuse.pagination.page" ? "Page {{current}} of {{total}}" : key},
            apiFetch: async () => new Response(new ReadableStream({
                start(controller) {
                    window.addLog = message => controller.enqueue(new TextEncoder().encode("event: log\\ndata: " + JSON.stringify({message}) + "\\n\\n"));
                    for (let i=1; i<=401; i++) window.addLog("entry " + i);
                }
            })),
        }).subComposerOptions;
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
        const next = () =>
            browser.evaluate(
                "document.querySelector('[data-pagination-next]').click()",
            );
        for (let page = 1; page < 41; page++) await next();
        assert.equal(await browser.evaluate(rows), 1);
        await browser.evaluate("window.addLog('entry 402')");
        await browser.waitFor(rows + " === 2");
        assert.equal(await browser.evaluate(status), "Page 41 of 41");
        await browser.evaluate(
            "document.querySelector('.logs-stream-apply').click()",
        );
        await browser.waitFor(status + " === 'Page 1 of 41'");
        assert.equal(await browser.evaluate(rows), 10);
        await browser.evaluate("window.closeSection()");
    },
);
