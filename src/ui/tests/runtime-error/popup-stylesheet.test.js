import { subscribeDiagnostics } from "../../../tooling/reuse/diagnostic-fixture.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

test("popup caches the complete stylesheet before a service interruption", () => {
    const source = readFileSync(resolve(ROOT, "src/ui/reuse/popup.js"), "utf8");

    const preparation = readFileSync(
        resolve(ROOT, "src/ui/reuse/popup/preparation.js"),
        "utf8",
    );
    assert.match(source, /export function primePopupStylesheet/);
    assert.match(preparation, /stylesheetCache\.put\(\s*POPUP_STYLESHEET_URL/);
    assert.match(
        preparation,
        /stylesheetCache\?\.match\(POPUP_STYLESHEET_URL\)/,
    );
    assert.match(preparation, /cachedStylesheet\.textContent = text/);
    const runtimeErrorSource = readFileSync(
        resolve(ROOT, "src/ui/reuse/runtime-error-popup.js"),
        "utf8",
    );
    assert.match(runtimeErrorSource, /void primePopupStylesheet\(\);/);
});

test("popup stylesheet priming reports cache refresh failures", async () => {
    const originalCaches = globalThis.caches;
    const originalConsoleError = console.error;
    const originalFetch = globalThis.fetch;
    const loggedErrors = [];
    const release = subscribeDiagnostics(async (entry) => {
        loggedErrors.push(entry);
        return true;
    });
    globalThis.caches = {
        async open() {
            return {
                async put() {
                    throw new Error("storage denied");
                },
            };
        },
    };
    globalThis.fetch = async () =>
        new Response(".popup { display: block; }", {
            headers: { "content-type": "text/css" },
        });
    console.error = () =>
        assert.fail("Stylesheet failures must use gateway diagnostics");

    try {
        const { primePopupStylesheet } = await import(
            `../../reuse/popup.js?cache-error-test=${Date.now()}`
        );
        await primePopupStylesheet();
    } finally {
        globalThis.caches = originalCaches;
        globalThis.fetch = originalFetch;
        console.error = originalConsoleError;
        release();
    }

    assert.equal(loggedErrors.length, 1);
    assert.equal(loggedErrors[0].message, "popup_stylesheet_cache_failed");
    assert.equal(loggedErrors[0].level, "error");
    assert.deepEqual(loggedErrors[0].meta, {
        component: "ui.popup",
        operation: "writeStylesheetCache",
        href: "/static/styles/popup.css",
        errorName: "Error",
    });
});

test("popup stylesheet priming stores the actual CSS response", async () => {
    const stylesheet = readFileSync(
        resolve(ROOT, "src/ui/styles/popup.css"),
        "utf8",
    );
    const originalCaches = globalThis.caches;
    const originalDocument = globalThis.document;
    const originalFetch = globalThis.fetch;
    const installedStylesheet = { textContent: "stale stylesheet" };
    let storedStylesheet = "";
    let storedUrl = "";
    globalThis.caches = {
        async open() {
            return {
                async put(url, response) {
                    assert.equal(response.headers.has("vary"), false);
                    storedUrl = url;
                    storedStylesheet = await response.text();
                },
            };
        },
    };
    globalThis.document = {
        querySelector() {
            return installedStylesheet;
        },
    };
    globalThis.fetch = async () =>
        new Response(stylesheet, {
            headers: { "content-type": "text/css", vary: "*" },
        });

    try {
        const { primePopupStylesheet } = await import(
            `../../reuse/popup.js?cache-test=${Date.now()}`
        );
        await primePopupStylesheet();
    } finally {
        globalThis.caches = originalCaches;
        globalThis.document = originalDocument;
        globalThis.fetch = originalFetch;
    }

    assert.equal(storedUrl, "/static/styles/popup.css");
    assert.equal(storedStylesheet, stylesheet);
    assert.equal(installedStylesheet.textContent, stylesheet);
});

test("popup styling survives storage denial and ignores incomplete or non-CSS responses", async (context) => {
    const installed = { textContent: "previous" };
    const writes = [];
    const diagnostics = [];
    context.after(subscribeDiagnostics((entry) => diagnostics.push(entry)));
    for (const key of ["document", "caches", "fetch"]) {
        const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
        context.after(() => {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else delete globalThis[key];
        });
    }
    globalThis.document = { querySelector: () => installed };
    globalThis.caches = {
        open: async () => ({
            async put(url, response) {
                writes.push(await response.text());
                throw new DOMException("quota", "QuotaExceededError");
            },
        }),
    };
    const responses = [
        new Response("<html>offline</html>", {
            headers: { "content-type": "text/html" },
        }),
        new Response("partial", {
            status: 206,
            headers: { "content-type": "text/css" },
        }),
        new Response(" ", { headers: { "content-type": "text/css" } }),
        new Response(".popup {display:block}", {
            headers: { "content-type": "text/css" },
        }),
    ];
    globalThis.fetch = async () => responses.shift();
    const { primePopupStylesheet } =
        await import("../../reuse/popup.js?cache-denied");
    for (let attempt = 0; attempt < 3; attempt++) {
        await primePopupStylesheet();
        assert.equal(installed.textContent, "previous");
        assert.deepEqual(writes, []);
    }
    await primePopupStylesheet();
    assert.deepEqual(writes, [".popup {display:block}"]);
    assert.equal(installed.textContent, writes[0]);
    assert.equal(diagnostics.length, 1);
    assert.equal(diagnostics[0].level, "warn");
    assert.equal(diagnostics[0].meta.operation, "writeStylesheetCache");
});
