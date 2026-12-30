import test from "node:test";
import assert from "node:assert/strict";
import { importTestModule } from "../../tooling/reuse/test-module.ts";

async function mountErrorPage({ offline = false, guest = false } = {}) {
    let composed;
    let initialized = false;
    const root = new EventTarget();
    const requests = [];
    const page = await importTestModule(
        new URL("../app/error/index.js", import.meta.url),
        {
            "../../reuse/offline-state.js": { isOffline: () => offline },
            "../../reuse/i18n.js": {
                applyDocumentTitle() {},
                createI18n: async () => ({ translate: (key) => key }),
            },
            "../../reuse/page-composer/index.js": {
                createPageComposer: (_root, options) => {
                    composed = options;
                    return {
                        init: async () => {
                            initialized = true;
                        },
                    };
                },
            },
            "../../reuse/page-entry.js": {
                mountWhenDirect: async () => {},
                navigateToDocument: (path, options) =>
                    requests.push({ path, signal: options.signal }),
            },
            "../../reuse/ui-ctx.js": {
                uiCtx: { capabilities: { get: () => () => guest } },
            },
            "../../reuse/auth-session.js": {
                checkIsAuthenticated: () => {
                    assert.equal(offline, false, "offline auth must not run");
                    return true;
                },
            },
            "../../reuse/escape-html.js": { escapeHtml: (value) => value },
            "../../reuse/theme-toggle.js": {
                applyTheme() {},
                getStoredTheme: () => "dark",
            },
        },
        {
            window: { location: { search: "" }, addEventListener() {} },
            URLSearchParams,
        },
    );
    const controller = new AbortController();
    await page.mount(root, { signal: controller.signal });
    return { composed, controller, initialized, requests, root };
}

test("offline error pages fit narrow grids and retain route cancellation", async () => {
    const { composed, controller, initialized } = await mountErrorPage({
        offline: true,
    });
    assert.equal(initialized, true);
    assert.equal(composed.signal, controller.signal);
    const element = composed.elements[0];
    // Fill-width placement must fit even a one-column viewport.
    assert.equal(Math.max(element.gridSize.min[0], 1), 1);
    assert.match(element.render(), /href="\/license"/);
});

test("Return to Dashboard requests the server document for guests", async () => {
    for (const guest of [true, false]) {
        const { composed, controller, requests, root } = await mountErrorPage({
            guest,
        });
        const markup = composed.elements[0].render();
        const click = Object.assign(new Event("click", { cancelable: true }), {
            button: 0,
        });
        root.closest = (selector) => {
            assert.equal(selector, "a[data-error-dashboard]");
            return markup.match(
                /<a href="\/dashboard"[^>]*data-error-dashboard>/,
            )?.[0];
        };
        root.dispatchEvent(click);
        assert.equal(click.defaultPrevented, guest);
        assert.deepEqual(
            requests,
            guest ? [{ path: "/dashboard", signal: controller.signal }] : [],
        );
    }
});
