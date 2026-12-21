import { targetUrl } from "../page-composer/target-url.js";
import { createCapabilityRegistry } from "../capabilities.js";
import { registerFloatingMenus } from "../floating-menu-queue.js";
import { installPageReadiness } from "../page-readiness.js";
import { installTutorials } from "../tutorials/index.js";
import { createTopBanners } from "../top-banners.js";
import { registerOfflineRuntime } from "../offline-runtime.js";
import { BROWSER_FLOW_CONTRACTS } from "../flow-contracts.js";
import { loadTestModule } from "../../../tooling/reuse/test-module.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

function loadUiCtxForTests() {
    const context = {
        console,
        BROWSER_FLOW_CONTRACTS,
        createReuseResources: () => Object.freeze({}),
        createNestedPageRegistry: () => Object.freeze({}),
    };
    return loadTestModule(
        new URL("../ui-ctx.js", import.meta.url),
        {
            "./page-composer/target-url.js": { targetUrl },
            "./capabilities.js": { uiCapabilities: createCapabilityRegistry() },
            "./flow-contracts.js": context,
            "./tutorials/index.js": { installTutorials },
            "./page-readiness.js": { installPageReadiness },
            "./floating-menu-queue.js": { registerFloatingMenus },
            "./offline-runtime.js": { registerOfflineRuntime },
            "./resources.js": context,
            "./top-banners.js": { createTopBanners },
            "./sub-page-registry.js": context,
        },
        context,
    );
}

test("uiCtx — registerFlow and flowExists", () => {
    const { uiCtx: engine } = loadUiCtxForTests();
    assert.equal(engine.flowExists("my-flow"), false);
    engine.registerFlow("my-flow", ["stage-a", "stage-b"]);
    assert.equal(engine.flowExists("my-flow"), true);
});

test("uiCtx initializes built-in flows before hook modules can extend them", async () => {
    const { uiCtx } = await import("../ui-ctx.js");
    assert.equal(uiCtx.flowExists("authenticate-session"), true);
    assert.equal(uiCtx.flowExists("load-page"), true);
    assert.equal(typeof uiCtx.capabilities.get("ui:reuse"), "object");
});

test("uiCtx — registering the same flow twice throws", () => {
    const { uiCtx: engine } = loadUiCtxForTests();
    engine.registerFlow("dup-flow", ["s1"]);
    assert.throws(
        () => engine.registerFlow("dup-flow", ["s1"]),
        /already registered/i,
    );
});

test("uiCtx — runFlow executes hooks in stage order", async () => {
    const { uiCtx: engine } = loadUiCtxForTests();
    engine.registerFlow("ordered-flow", ["alpha", "beta"]);

    const calls = [];
    engine.extendFlow("ordered-flow", "beta", { id: "hook-beta" }, async () => {
        calls.push("beta");
        return { ran: "beta" };
    });
    engine.extendFlow(
        "ordered-flow",
        "alpha",
        { id: "hook-alpha" },
        async () => {
            calls.push("alpha");
            return { ran: "alpha" };
        },
    );

    const result = await engine.runFlow("ordered-flow", {});
    assert.deepEqual(calls, ["alpha", "beta"]);
    assert.deepEqual(JSON.parse(JSON.stringify(result.stageResults["alpha"])), [
        { ran: "alpha" },
    ]);
    assert.deepEqual(JSON.parse(JSON.stringify(result.stageResults["beta"])), [
        { ran: "beta" },
    ]);
});

test("uiCtx — stageCtx.data is shared across hooks within the same run", async () => {
    const { uiCtx: engine } = loadUiCtxForTests();
    engine.registerFlow("data-flow", ["write", "read"]);

    engine.extendFlow(
        "data-flow",
        "write",
        { id: "writer" },
        async (stageCtx) => {
            stageCtx.data.message = "hello";
        },
    );
    engine.extendFlow(
        "data-flow",
        "read",
        { id: "reader" },
        async (stageCtx) => {
            return { got: stageCtx.data.message };
        },
    );

    const result = await engine.runFlow("data-flow", {});
    assert.deepEqual(JSON.parse(JSON.stringify(result.stageResults["read"])), [
        { got: "hello" },
    ]);
});

test("uiCtx — runFlow on an unknown flow throws", async () => {
    const { uiCtx: engine } = loadUiCtxForTests();
    await assert.rejects(
        () => engine.runFlow("ghost-flow", {}),
        /not registered/i,
    );
});

test("uiCtx — extendFlow on an unknown flow throws", () => {
    const { uiCtx: engine } = loadUiCtxForTests();
    assert.throws(
        () =>
            engine.extendFlow("ghost-flow", "s1", { id: "h1" }, async () => {}),
        /not registered/i,
    );
});

test("uiCtx — extendFlow on an unknown stage throws", () => {
    const { uiCtx: engine } = loadUiCtxForTests();
    engine.registerFlow("stage-flow", ["real-stage"]);
    assert.throws(
        () =>
            engine.extendFlow(
                "stage-flow",
                "ghost-stage",
                { id: "h1" },
                async () => {},
            ),
        /not a registered stage/i,
    );
});

test("uiCtx — multiple hooks in one stage accumulate results", async () => {
    const { uiCtx: engine } = loadUiCtxForTests();
    engine.registerFlow("multi-flow", ["stage"]);

    engine.extendFlow("multi-flow", "stage", { id: "hook-1" }, async () => ({
        index: 1,
    }));
    engine.extendFlow("multi-flow", "stage", { id: "hook-2" }, async () => ({
        index: 2,
    }));

    const result = await engine.runFlow("multi-flow", {});
    assert.deepEqual(JSON.parse(JSON.stringify(result.stageResults["stage"])), [
        { index: 1 },
        { index: 2 },
    ]);
});

test("uiCtx — stageCtx.input is the original flow input", async () => {
    const { uiCtx: engine } = loadUiCtxForTests();
    engine.registerFlow("input-flow", ["check"]);

    let received = null;
    engine.extendFlow(
        "input-flow",
        "check",
        { id: "checker" },
        async (stageCtx) => {
            received = stageCtx.input;
        },
    );

    await engine.runFlow("input-flow", { userId: "alice" });
    assert.deepEqual(received, { userId: "alice" });
});

test("uiCtx — registered hooks can be removed", async () => {
    const { uiCtx: engine } = loadUiCtxForTests();
    engine.registerFlow("removable-flow", ["compose"]);
    engine.extendFlow(
        "removable-flow",
        "compose",
        { id: "provider:compose" },
        async () => "included",
    );

    assert.equal(
        engine.removeFlowHook("removable-flow", "compose", "provider:compose"),
        true,
    );
    const result = await engine.runFlow("removable-flow", {});
    assert.deepEqual(
        JSON.parse(JSON.stringify(result.stageResults.compose)),
        [],
    );
    assert.equal(
        engine.removeFlowHook("removable-flow", "compose", "provider:compose"),
        false,
    );
});

test("uiCtx exposes the shared broadcast publisher before a page or provider mounts", async () => {
    const { uiCtx: ctx } = loadUiCtxForTests();
    assert.equal(
        typeof ctx.capabilities.get("ui:broadcast").publish,
        "function",
    );
    const first = await import("../ui-ctx.js");
    const publisher = first.uiCtx.capabilities.get("ui:broadcast");
    const nestedPages = first.uiCtx.capabilities.get("ui:subPages");
    const second = await import("../ui-ctx.js?broadcast-lifecycle");
    assert.equal(second.uiCtx.capabilities.get("ui:broadcast"), publisher);
    assert.equal(second.uiCtx.capabilities.get("ui:subPages"), nestedPages);
});

test("uiCtx installs executable floating-menu queue flows before page providers mount", async () => {
    const { uiCtx } = loadUiCtxForTests();
    const queue = uiCtx.capabilities.get("ui:floatingMenus");
    assert.equal(queue.version, 1);
    const lease = await queue.request({});
    const element = { hidden: true };
    await lease.present(element);
    assert.equal(element.hidden, false);
    await lease.dispose();
    assert.equal(element.hidden, true);
    for (const action of ["request", "present", "dismiss", "release"])
        assert.equal(uiCtx.flowExists(`ui:floatingMenu:${action}`), true);
});

test("page composer exposes safe local links for sections and ordered targets", () => {
    const { uiCtx } = loadUiCtxForTests();
    const link = uiCtx.capabilities.get("ui:pageComposer:targetUrl");
    assert.equal(
        link({
            path: "/administration",
            sectionId: "components",
            targetIds: ["example", "example:external-login"],
        }),
        "/administration?target=example&target=example%3Aexternal-login#components",
    );
    assert.equal(
        link({ path: "/admin", targetIds: ["bad&target=other"] }),
        null,
    );
    assert.equal(
        link({ path: "/settings", sectionId: "languages" }),
        "/settings#languages",
    );
    for (const path of [
        "//remote",
        "/../other",
        "https://other",
        "/admin?unsafe",
        "/a%2fb",
    ])
        assert.equal(link({ path, sectionId: "roles" }), null);
});
