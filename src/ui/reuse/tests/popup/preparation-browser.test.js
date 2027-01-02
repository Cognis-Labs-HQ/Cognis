import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { setTimeout } from "node:timers/promises";
import {
    findChromium,
    launchChromium,
} from "../../../tests/integration/chromium.js";
import { serveBrowserFixture } from "../../../tests/integration/fixture-server.js";

const executable = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();
const skip =
    !executable && "Enable COGNIS_BROWSER_TESTS=1 with Chromium installed.";

async function stylesheetRequest(browser, count) {
    const deadline = performance.now() + 3000;
    while (performance.now() < deadline) {
        const requests = browser.events.filter(
            (event) => event.method === "Fetch.requestPaused",
        );
        if (requests.length >= count) {
            assert.equal(requests.length, count);
            return requests.at(-1).params.requestId;
        }
        await setTimeout(25);
    }
    assert.fail("Popup stylesheet request was not intercepted");
}

for (const width of [390, 1440])
    test(
        `${width}px popup preparation cancels a waiter, rejects failed CSS and retries a new opening`,
        { skip, timeout: 30000 },
        async (context) => {
            const server = await serveBrowserFixture(
                fileURLToPath(
                    new URL("./fixtures/preparation/", import.meta.url),
                ),
            );
            context.after(() => server.close());
            const browser = await launchChromium(executable);
            context.after(() => browser.close());
            await browser.resize(width, 844);
            await browser.command("Fetch.enable", {
                patterns: [{ urlPattern: "*/static/styles/popup.css" }],
            });
            await browser.command("Page.navigate", { url: server.url });
            await browser.waitFor("Boolean(window.fixture)");
            await browser.evaluate(
                "fixture.start('canceled'); fixture.start('first'); fixture.start('peer')",
            );
            const first = await stylesheetRequest(browser, 1);
            await browser.evaluate("fixture.abort('canceled')");
            await browser.waitFor("fixture.results.canceled?.value === null");
            assert.equal(
                await browser.evaluate(
                    "document.querySelector('.popup-overlay')",
                ),
                null,
            );
            assert.equal(
                await browser.evaluate("document.body.style.overflow"),
                "",
            );
            await browser.command("Fetch.failRequest", {
                requestId: first,
                errorReason: "Failed",
            });
            await browser.waitFor(
                "fixture.results.first && fixture.results.peer",
            );
            const results = await browser.evaluate("fixture.results");
            assert.deepEqual(results, {
                canceled: { value: null },
                first: { error: "popup_stylesheet_load_failed" },
                peer: { error: "popup_stylesheet_load_failed" },
            });
            assert.equal(
                await browser.evaluate(
                    "document.querySelectorAll('.toast').length",
                ),
                1,
            );
            assert.equal(
                await browser.evaluate(
                    "document.querySelectorAll('.popup-overlay, link[href=\"/static/styles/popup.css\"]').length",
                ),
                0,
            );
            assert.equal(
                browser.events.filter(
                    (event) => event.method === "Fetch.requestPaused",
                ).length,
                1,
            );
            await browser.evaluate("fixture.start('retry')");
            const retry = await stylesheetRequest(browser, 2);
            await browser.command("Fetch.continueRequest", {
                requestId: retry,
            });
            await browser.waitFor(
                "Boolean(document.querySelector('.popup-overlay--visible'))",
            );
            assert.equal(
                await browser.evaluate(
                    "getComputedStyle(document.querySelector('.popup-overlay')).position",
                ),
                "fixed",
            );
            assert.equal(
                await browser.evaluate("document.body.style.overflow"),
                "hidden",
            );
            await browser.evaluate(
                "document.querySelector('[data-popup-action=done]').click()",
            );
            await browser.waitFor(
                "fixture.results.retry?.value === 'done' && !document.querySelector('.popup-overlay')",
            );
            assert.equal(
                await browser.evaluate("document.body.style.overflow"),
                "",
            );
            assert.equal(
                await browser.evaluate("document.activeElement.id"),
                "invoker",
            );
            assert.equal(
                browser.events.filter(
                    (event) => event.method === "Runtime.exceptionThrown",
                ).length,
                0,
            );
        },
    );
