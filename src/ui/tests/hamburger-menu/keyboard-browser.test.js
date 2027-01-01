import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { findChromium, launchChromium } from "../integration/chromium.js";
import { serveBrowserFixture } from "../integration/fixture-server.js";

const executable = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();
const skip =
    !executable && "Enable COGNIS_BROWSER_TESTS=1 with Chromium installed.";

async function key(
    browser,
    key,
    windowsVirtualKeyCode,
    modifiers = 0,
    code = key,
) {
    const event = { key, code, windowsVirtualKeyCode, modifiers };
    await browser.command("Input.dispatchKeyEvent", {
        type: key === "Enter" || key === " " ? "keyDown" : "rawKeyDown",
        ...(key === "Enter"
            ? { text: "\r" }
            : key === " "
              ? { text: " " }
              : {}),
        ...event,
    });
    await browser.command("Input.dispatchKeyEvent", {
        type: "keyUp",
        ...event,
    });
}

for (const width of [390, 1440])
    test(
        `${width}px action menu uses native keyboard traversal, selection and dismissal`,
        { skip, timeout: 30000 },
        async (context) => {
            const server = await serveBrowserFixture(
                fileURLToPath(new URL("./fixtures/keyboard/", import.meta.url)),
            );
            context.after(() => server.close());
            const browser = await launchChromium(executable);
            context.after(() => browser.close());
            await browser.resize(width, 844);
            await browser.command("Page.navigate", { url: server.url });
            await browser.waitFor("Boolean(window.fixture)");
            const active = () =>
                browser.evaluate(
                    "document.activeElement.dataset.actionId ?? document.activeElement.id",
                );
            const open = async () => {
                await browser.evaluate(
                    "document.querySelector('#trigger').focus()",
                );
                await key(browser, "Enter", 13);
                await browser.waitFor(
                    "document.querySelector('#trigger').getAttribute('aria-expanded') === 'true'",
                );
                assert.equal(await active(), "inspect");
            };
            const settled = async (count, choice, focus) => {
                await browser.waitFor(
                    `window.fixture.choices.length === ${count}`,
                );
                assert.equal(
                    await browser.evaluate("window.fixture.choices.at(-1)"),
                    choice,
                );
                assert.equal(await active(), focus);
                assert.equal(
                    await browser.evaluate(
                        "document.querySelector('.hamburger-menu')",
                    ),
                    null,
                );
            };
            await open();
            await key(browser, "ArrowDown", 40);
            assert.equal(await active(), "edit");
            await key(browser, "ArrowDown", 40);
            assert.equal(await active(), "inspect");
            await key(browser, "ArrowUp", 38);
            assert.equal(await active(), "edit");
            await key(browser, "End", 35);
            assert.equal(await active(), "edit");
            await key(browser, "Home", 36);
            assert.equal(await active(), "inspect");
            await key(browser, "Escape", 27);
            await settled(1, null, "trigger");
            await open();
            await key(browser, "Tab", 9);
            await settled(2, null, "after");
            await open();
            await key(browser, "Tab", 9, 8);
            await settled(3, null, "before");
            await open();
            await key(browser, "ArrowDown", 40);
            await key(browser, "Enter", 13);
            await settled(4, "edit", "trigger");
            await open();
            await key(browser, " ", 32, 0, "Space");
            await settled(5, "inspect", "trigger");
            assert.equal(
                browser.events.filter(
                    (event) => event.method === "Runtime.exceptionThrown",
                ).length,
                0,
            );
        },
    );
