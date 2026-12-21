import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { findChromium, launchChromium } from "./chromium.js";
import { serveBrowserFixture } from "./fixture-server.js";

const chromium = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();

test(
    "browser history restores direct and SPA page owners from the back-forward cache",
    {
        skip: !chromium && "Requires COGNIS_BROWSER_TESTS=1 and Chromium",
        timeout: 45000,
    },
    async (context) => {
        const server = await serveBrowserFixture(
            fileURLToPath(
                new URL("./fixtures/page-restoration/", import.meta.url),
            ),
            {
                apiResponses: {
                    "/api/v1/system/healthcheck": { ok: true },
                    "/api/v1/ui/app-routes": {
                        data: [
                            {
                                id: "test.pageRestoration",
                                pattern: "^/restorable$",
                                base: "/restorable",
                                scriptUrl: "/page.js",
                                public: true,
                            },
                        ],
                    },
                },
            },
        );
        context.after(() => server.close());
        const browser = await launchChromium(chromium);
        context.after(() => browser.close());
        await browser.command("Page.enable");

        for (const mode of ["direct", "SPA"]) {
            await context.test(mode, async () => {
                await browser.command("Page.navigate", { url: server.url });
                await browser.waitFor("window.fixture?.mounts.length === 1");
                const documentId = await browser.evaluate(
                    "window.fixture.documentId",
                );
                const path = mode === "SPA" ? "/restorable" : "/";
                if (mode === "SPA") {
                    assert.equal(
                        await browser.evaluate(`(async () => {
                            const { navigateTo } = await import("/static/reuse/app-router.js");
                            return navigateTo("/restorable");
                        })()`),
                        true,
                    );
                }
                if (mode === "direct") {
                    await browser.evaluate(`(async () => {
                        const { loadWithSpaImportGuard } = await import("/static/reuse/page-entry.js");
                        const preload = Promise.withResolvers();
                        window.fixture.finishPreload = preload.resolve;
                        void loadWithSpaImportGuard(() => preload.promise);
                    })()`);
                }
                const mounts = mode === "SPA" ? 2 : 1;
                const releases = mounts - 1;
                await browser.evaluate("void location.assign('/away.html')");
                await browser.waitFor("document.body?.id === 'away'");
                const history = await browser.command(
                    "Page.getNavigationHistory",
                );
                const entry = history.entries[history.currentIndex - 1];
                await browser.command("Page.navigateToHistoryEntry", {
                    entryId: entry.id,
                });
                await browser.waitFor("window.fixture?.restored === 1");
                try {
                    await browser.waitFor(
                        `window.fixture.mounts.length === ${mounts + 1}`,
                    );
                } catch (error) {
                    const state = await browser.evaluate(
                        `({ fixture: window.fixture, path: location.pathname, spa: globalThis.__spaRouter, ready: document.body.dataset.pageReady, generation: window[Symbol.for("cognis.documentPageLifecycle")]?.generation, popup: document.querySelector(".popup-overlay")?.innerText })`,
                    );
                    throw new Error(JSON.stringify(state), { cause: error });
                }
                await browser.evaluate("window.fixture.finishPreload?.()");
                const restored = await browser.evaluate(`({
                    id: window.fixture.documentId,
                    releases: window.fixture.releases,
                    path: window.fixture.mounts.at(-1),
                    updates: window.fixture.updates,
                })`);
                assert.equal(restored.id, documentId);
                assert.equal(restored.releases, releases + 1);
                assert.equal(restored.path, path);
                await browser.waitFor(
                    `window.fixture.updates > ${restored.updates}`,
                );
                assert.equal(
                    await browser.evaluate(
                        "Number(document.querySelector('#fixture-clock').textContent) === window.fixture.updates",
                    ),
                    true,
                );
            });
        }
    },
);
