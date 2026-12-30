import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { installI18nEnvironment } from "../../../../tooling/reuse/i18n-environment.js";
import { flowHost } from "../../tests/fixtures/flow-host.js";
import { createReuseResources } from "../../resources.js";
import { installTutorials } from "../index.js";
import { mountProvider } from "../../../layouts/tutorials.js";

test("workspace registration on Study requests uses the host build of the translator and tutorial modules", async (context) => {
    const controller = new AbortController();
    context.after(() => controller.abort());
    const { ctx } = flowHost(controller.signal);
    installI18nEnvironment(async (path) => {
        const locale = path.includes("/de/") ? "de" : "en";
        return new Response(
            await readFile(
                new URL(
                    `../../../languages/${locale}/strings.xml`,
                    import.meta.url,
                ),
            ),
        );
    });
    window.location.pathname = "/study/library/requests";
    document.querySelectorAll = () => [];
    ctx.capabilities.contribute("session:isAuthenticated", () => true);
    const reuse = createReuseResources();
    ctx.capabilities.contribute("ui:reuse", reuse);
    assert.equal(
        await reuse.importModule("i18n.js"),
        await import("../../i18n.js"),
    );
    assert.equal(
        await reuse.importModule("tutorials/pages.js"),
        await import("../pages.js"),
    );
    assert.equal(
        await reuse.importModule("tutorials/targets.js"),
        await import("../targets.js"),
    );
    const tutorials = installTutorials(ctx);
    const dispose = await mountProvider(ctx);
    assert.equal((await tutorials.list())[0].title, "Ihr Arbeitsbereich");
    dispose();
    assert.deepEqual(await tutorials.list(), []);
});
