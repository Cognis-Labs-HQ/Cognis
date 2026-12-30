import assert from "node:assert/strict";
import test from "node:test";
import {
    createCtx,
    runBootstrapScope,
    type CapabilityContracts,
} from "@cognis/core";
import { registerEngagementAccountCleanup } from "../../bootstrap/engagement-account-cleanup.js";

test("engagement account cleanup follows provider cleanup and only confirmed Auth deletion", async () => {
    const ctx = createCtx();
    ctx.registerFlow({
        id: "deprovision-user",
        stages: ["persist-state", "cleanup-dependencies"],
    });
    await runBootstrapScope(ctx, "gateway:auth", async () => {
        ctx.requireCapability<CapabilityContracts>("system:contracts").define(
            "auth:deprovisionOutcome",
            {
                version: 1,
                kind: "object",
                members: { deletedAccount: "function" },
                description: "Test owner outcome",
            },
        );
        ctx.contributePublicCapability("auth:deprovisionOutcome", {
            deletedAccount(
                input: { username: string; action: string },
                stageResults: Record<string, unknown[]>,
            ) {
                return input.action === "delete" &&
                    stageResults["persist-state"]?.[0] === true
                    ? input.username
                    : undefined;
            },
        });
    });
    const calls: string[] = [];
    let reconcile: ((accountId: string) => Promise<void>) | undefined;
    registerEngagementAccountCleanup(
        ctx,
        async (id) => {
            calls.push("ledger:" + id);
        },
        (owner, purge) => {
            assert.equal(owner, "core-engagement");
            reconcile = purge;
        },
    );
    ctx.flow.extend(
        "deprovision-user",
        "cleanup-dependencies",
        { id: "module:test" },
        () => {
            calls.push("provider");
        },
    );
    const run = (action: string, persisted: boolean) =>
        ctx.flow.run(
            "deprovision-user",
            { username: " Learner ", action },
            {
                handlers: { "persist-state": () => persisted },
            },
        );
    await run("disable", true);
    await run("delete", false);
    assert.deepEqual(calls, ["provider", "provider"]);
    calls.length = 0;
    await run("delete", true);
    assert.deepEqual(calls, ["provider", "ledger:learner"]);
    assert.ok(reconcile);
    await reconcile!("replacement");
    assert.deepEqual(calls, [
        "provider",
        "ledger:learner",
        "ledger:replacement",
    ]);
});
