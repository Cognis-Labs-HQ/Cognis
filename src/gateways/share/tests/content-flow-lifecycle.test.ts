import assert from "node:assert/strict";
import test from "node:test";
import { createCtx, runBootstrapScope } from "@cognis/core";
import {
    loadShareContent,
    registerShareContentFlow,
} from "../bootstrap/load-content.js";
import { createHost } from "./reuse/grant-host.js";

test("Share pauses content loading while disabled and restores the active requirements", async (context) => {
    const { root, gatewayRegistry } = await createHost(context);
    const requirement = { id: "fixture:check", challenge: { revision: 1 } };
    root.addFlowStageHook(
        "share:loadContent",
        "checkRequirements",
        { id: requirement.id },
        () => ({
            status: "required",
            requirement,
        }),
    );
    const read = () =>
        loadShareContent(
            root.flow,
            { shareId: "fixture", viewer: "guest", responses: {} },
            async () => assert.fail("A pending check must block content"),
        );
    const pending = {
        reason: "share_requirements_pending",
        requirements: [requirement],
    };
    assert.deepEqual(await read(), pending);
    assert.equal(await gatewayRegistry.disable("share"), true);
    assert.equal(root.flow.exists("share:loadContent"), false);
    assert.deepEqual(await read(), {
        reason: "share_requirements_unavailable",
    });
    assert.equal(await gatewayRegistry.enable("share"), true);
    assert.deepEqual(await read(), pending);
});

test("a failed Share bootstrap releases its content flow for a fresh bootstrap", async () => {
    const root = createCtx();
    await assert.rejects(
        runBootstrapScope(root, "gateway:share", async () => {
            registerShareContentFlow(root);
            throw new Error("fixture_bootstrap_failed");
        }),
        /fixture_bootstrap_failed/,
    );
    assert.equal(root.flow.exists("share:loadContent"), false);
    await runBootstrapScope(root, "gateway:share", async () =>
        registerShareContentFlow(root),
    );
    assert.equal(root.flow.exists("share:loadContent"), true);
});
