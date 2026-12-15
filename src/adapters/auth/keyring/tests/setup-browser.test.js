import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import {
    findChromium,
    launchChromium,
} from "../../../../ui/tests/integration/chromium.js";
import { serveBrowserFixture } from "../../../../ui/tests/integration/fixture-server.js";
import {
    pressEnter,
    workspaceBrowserSkip,
} from "../../../../ui/tests/integration/reuse/workspace.js";

test(
    "Enter sets up a separate keyring password and account reuse stays on the left",
    { skip: workspaceBrowserSkip, timeout: 30000 },
    async (context) => {
        const server = await serveBrowserFixture(
            resolve(import.meta.dirname, "fixtures"),
            {
                staticRoots: {
                    "/static/adapters/auth/keyring/": resolve(
                        import.meta.dirname,
                        "../ui",
                    ),
                },
            },
        );
        context.after(() => server.close());
        const browser = await launchChromium(findChromium());
        context.after(() => browser.close());
        await browser.resize(1024, 768);
        await browser.command("Page.navigate", { url: server.url });
        await browser.waitFor('document.title === "Keyring setup"');
        await browser.evaluate(`(async () => {
        const { requestKeyringSetup } = await import("/static/adapters/auth/keyring/password-prompts.js");
        window.result = requestKeyringSetup("account", {
            getRelockMinutes: () => 5,
            setRelockMinutes: minutes => { window.minutes = minutes; },
        });
    })()`);
        await browser.waitFor(
            'Boolean(document.querySelector("#keyring-setup-form"))',
        );
        assert.equal(
            await browser.evaluate(`(() => {
        const reuse = document.querySelector('[data-popup-action="use-account-password"].btn-neutral');
        const setup = document.querySelector('[data-popup-action="setup"].btn-confirm');
        return reuse.getBoundingClientRect().right < setup.getBoundingClientRect().left &&
            document.querySelectorAll(".popup-footer .btn-confirm").length === 1;
    })()`),
            true,
        );
        await pressEnter(browser);
        await browser.waitFor('document.activeElement?.name === "password"');
        await browser.evaluate(`for (const field of document.querySelectorAll('#keyring-setup-form input[type=password]')) {
        field.value = "separate";
        field.dispatchEvent(new Event("input", {bubbles:true}));
        field.focus();
    }`);
        await pressEnter(browser);
        await browser.waitFor("window.minutes === 5");
        assert.equal(await browser.evaluate("window.result"), "separate");
    },
);
