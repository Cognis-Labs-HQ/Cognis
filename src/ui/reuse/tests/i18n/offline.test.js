import test from "node:test";
import assert from "node:assert/strict";
import { installI18nEnvironment } from "../../../../tooling/reuse/i18n-environment.js";
import { workerFixture } from "../../../tests/fixtures/offline-worker.js";

const xml = (text) =>
    new Response(
        `<resources><string name="title">${text}</string></resources>`,
    );

test(
    "cold offline translations render cached locales after the worker refresh deadline",
    { timeout: 5000 },
    async (testContext) => {
        const locales = ["de", "en"];
        const catalogPath = (locale) =>
            `/static/languages/${locale}/strings.xml`;
        const refreshes = new Map(
            locales.map((locale) => [
                catalogPath(locale),
                Promise.withResolvers(),
            ]),
        );
        const deadlines = [];
        const worker = workerFixture({
            abortSignal: {
                timeout(milliseconds) {
                    assert.equal(milliseconds, 4000);
                    const deadline = new AbortController();
                    deadlines.push(deadline);
                    return deadline.signal;
                },
                any: AbortSignal.any,
            },
        });
        await worker.lifecycle("install");
        worker.serve(() => xml("Cached"));
        for (const locale of locales) await worker.request(catalogPath(locale));

        const timeout = new DOMException("deadline", "TimeoutError");
        testContext.after(() => {
            worker.unavailable = true;
            for (const deadline of deadlines) deadline.abort(timeout);
        });
        worker.serve((url, { signal }) => {
            const refresh = refreshes.get(new URL(url).pathname);
            assert.ok(refresh, `Unexpected refresh: ${url}`);
            refresh.resolve(deadlines.at(-1));
            return new Promise((_resolve, reject) => {
                signal.addEventListener("abort", () => reject(signal.reason), {
                    once: true,
                });
            });
        });

        const host = installI18nEnvironment(
            (path, options) =>
                worker.beginRequest(path, undefined, options).response,
        );
        const { createI18n } = await import(
            `../../i18n.js?offline=${crypto.randomUUID()}`
        );
        const translation = createI18n({ preferredLanguages: locales });
        for (const locale of locales) {
            const deadline = await Promise.race([
                refreshes.get(catalogPath(locale)).promise,
                translation.then(() =>
                    assert.fail(
                        `Rendered before the ${locale} catalog refresh`,
                    ),
                ),
            ]);
            deadline.abort(timeout);
        }

        const i18n = await translation;
        assert.equal(i18n.locale, "de");
        assert.equal(i18n.translate("title"), "Cached");
        assert.deepEqual(
            host.requests.map(({ path, options }) => [path, options.cache]),
            locales.map((locale) => [catalogPath(locale), "default"]),
        );
    },
);
