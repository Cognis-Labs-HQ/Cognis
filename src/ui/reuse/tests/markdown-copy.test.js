import test from "node:test";
import assert from "node:assert/strict";
import { loadTestModule } from "../../../tooling/reuse/test-module.ts";
import { createDiagnosticFixture } from "../../../tooling/reuse/diagnostic-fixture.ts";

function fixture(locale = "de") {
    const loads = [];
    const writes = [];
    const toasts = [];
    const listeners = {};
    const button = {
        closest: () => button,
        setAttribute: (_, label) => {
            button.label = label;
        },
        getAttribute: () => "code",
        querySelector: () => null,
        classList: { add() {}, remove() {} },
    };
    const document = {
        addEventListener(name, callback) {
            listeners[name] = callback;
        },
        querySelectorAll: () => [button],
    };
    loadTestModule(
        new URL("../markdown-renderer.js", import.meta.url),
        {
            "./capabilities.js": createDiagnosticFixture(),
            "./clipboard.js": {
                copyTextToClipboard: async (value) => {
                    writes.push(value);
                    return true;
                },
            },
            "./i18n.js": {
                createI18n: () => {
                    const load = Promise.withResolvers();
                    loads.push(load);
                    return load.promise;
                },
            },
            "./bundled-strings.js": {
                bundledStrings: () => ({
                    locale,
                    translate: (key) => "local:" + key,
                }),
            },
            "./toast.js": { showToast: (message) => toasts.push(message) },
        },
        { document, window: document, setTimeout() {} },
    );
    return {
        loads,
        writes,
        toasts,
        button,
        refresh: listeners["cognis:navbar-refresh"],
        click: () => listeners.click({ target: button, preventDefault() {} }),
    };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("Markdown copies immediately during a stalled load and retries rejected translations", async () => {
    const { loads, click, writes, toasts, button } = fixture();
    assert.equal(button.label, "local:ui.reuse.copy");
    await click();
    assert.deepEqual(writes, ["code"]);
    assert.equal(toasts[0], "local:ui.reuse.markdown_code_copied");
    loads[0].reject(new Error("offline"));
    await settle();
    await click();
    assert.equal(loads.length, 2);
    loads[1].resolve({ locale: "de", translate: (key) => "de:" + key });
    await settle();
    assert.equal(button.label, "de:ui.reuse.copy");
    await click();
    assert.equal(toasts[2], "de:ui.reuse.markdown_code_copied");
    assert.equal(writes.length, 3);
});

test("Markdown keeps the working resolver through failed and superseded refreshes", async () => {
    const { loads, click, refresh, toasts } = fixture("ja");
    loads[0].resolve({ locale: "ja", translate: (key) => "ja:" + key });
    await settle();
    refresh();
    refresh();
    loads[1].reject(new Error("stale"));
    await settle();
    await click();
    assert.equal(loads.length, 3);
    loads[2].reject(new Error("offline"));
    await settle();
    await click();
    assert.equal(loads.length, 4);
    assert.equal(toasts[1], "ja:ui.reuse.markdown_code_copied");
});
