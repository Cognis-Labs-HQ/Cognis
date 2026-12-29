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

test(
    "Keys and Logs paginate independently, clamp after deletion and clear on lock",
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
        await browser.command("Page.navigate", { url: server.url });
        await browser.waitFor('document.title === "Keyring setup"');
        await browser.evaluate(`(async () => {
        await import("/static/reuse/pagination.js");
        const {uiCtx} = await import("/static/reuse/ui-ctx.js");
        const {createSettingsSection} = await import("/static/adapters/auth/keyring/settings.js");
        let entries = Array.from({length:21}, (_,i)=>({id:"key-"+i, label:"Label "+i, source:"Fixture", value:"example-"+i,updatedAt:1}));
        let unlocked = true;
        const events = Array.from({length:21}, (_,i)=>({identifier:"log-"+i,type:"read",timestamp:1}));
        for(const [method,fn] of Object.entries({
            forComponent:()=>({}),
            isUnlocked:()=>unlocked,
            getRelockMinutes:()=>5,
            readState:async()=>({exists:true,unlocked}),
            list:()=>entries,
            listEvents:()=>events,
            delete:async id=>{entries=entries.filter(entry=>entry.id!==id);},
        })) uiCtx.capabilities.contribute("keyring:"+method,fn);
        const section = createSettingsSection({root:document.body,i18n:{translate:key=>key}});
        document.body.innerHTML=section.renderContent();
        window.lockFixture=()=>{unlocked=false; window.dispatchEvent(new CustomEvent("cognis:keyring-event",{detail:{type:"locked"}}));};
        await section.onRender();
    })()`);
        const keys = "document.querySelector('[data-keyring-section=keys]')";
        const logs = "document.querySelector('[data-keyring-section=logs]')";
        const focusNext = (section) =>
            browser.evaluate(
                section + ".querySelector('[data-pagination-next]').focus()",
            );
        const assertFocused = async (section, direction) =>
            assert.equal(
                await browser.evaluate(
                    section +
                        ".querySelector('[data-pagination-" +
                        direction +
                        "]') === document.activeElement",
                ),
                true,
            );
        const count = () =>
            browser.evaluate(
                keys + ".querySelectorAll('[data-keyring-id]').length",
            );
        assert.equal(await count(), 10);
        assert.equal(
            await browser.evaluate(
                logs + ".querySelectorAll('tbody tr').length",
            ),
            10,
        );
        assert.equal(
            await browser.evaluate(
                "getComputedStyle(document.querySelector('.pagination-table')).borderCollapse",
            ),
            "collapse",
        );
        await focusNext(keys);
        await pressEnter(browser);
        await assertFocused(keys, "next");
        await pressEnter(browser);
        await assertFocused(keys, "previous");
        await focusNext(logs);
        await pressEnter(browser);
        await assertFocused(logs, "next");
        assert.equal(await count(), 1);
        assert.equal(
            await browser.evaluate(
                keys + ".querySelector('[data-keyring-id]').dataset.keyringId",
            ),
            "key-20",
        );
        assert.equal(
            await browser.evaluate(
                logs + ".querySelector('tbody code').textContent",
            ),
            "log-10",
        );
        await browser.evaluate(
            keys + ".querySelector('[data-keyring-delete]').click()",
        );
        await browser.waitFor(
            "document.querySelectorAll('[data-keyring-id]').length===10",
        );
        assert.equal(
            await browser.evaluate(
                logs + ".querySelector('tbody code').textContent",
            ),
            "log-10",
        );
        await browser.evaluate("window.lockFixture()");
        assert.equal(await count(), 0);
        assert.equal(
            await browser.evaluate(
                "document.querySelectorAll('.pagination-controls').length",
            ),
            0,
        );
    },
);
