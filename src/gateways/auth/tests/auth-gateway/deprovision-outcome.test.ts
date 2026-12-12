import assert from "node:assert/strict";
import test from "node:test";
import {
    CapabilityStore,
    CTX_CAPABILITY,
    createCtx,
    GatewayRegistry,
    type CapabilityContracts,
} from "@cognis/core";
import { RouteRegistry } from "../../../../api/reuse/route-registry.js";
import type { DeprovisionOutcomes } from "../../contracts/deprovision-outcome.js";
import {
    bootstrapAuthTestHost,
    contributeTestKeyring,
    makeInMemoryDatabase,
} from "../auth-gateway-test-helpers.js";

test("Auth publishes the deprovision contract and attests only its own persisted deletion", async () => {
    const root = createCtx();
    const capabilities = new CapabilityStore();
    capabilities.contribute(CTX_CAPABILITY, root);
    capabilities.contribute("db:executor", makeInMemoryDatabase());
    contributeTestKeyring(capabilities);
    await bootstrapAuthTestHost({
        adaptersRoot: "/nonexistent",
        gatewayRegistry: new GatewayRegistry(),
        routeRegistry: new RouteRegistry(),
        capabilities,
        flow: root.flow,
    });

    const contracts =
        root.requireCapability<CapabilityContracts>("system:contracts");
    const id = "auth:deprovisionOutcome";
    assert.equal(contracts.describe(id)?.owner, "gateway:auth");
    assert.equal(capabilities.get(id), root.getCapability(id));
    const outcomes = contracts.resolve<DeprovisionOutcomes>(id, 1);
    const cleanup: Array<string | undefined> = [];
    root.flow.extend(
        "deprovision-user",
        "persist-state",
        { id: "test:untrusted-result" },
        () => ({
            persisted: true,
            username: "unrelated-account",
            action: "delete",
        }),
    );
    root.flow.extend(
        "deprovision-user",
        "cleanup-dependencies",
        { id: "test:consumer" },
        ({ input, stageResults }) => {
            cleanup.push(outcomes.deletedAccount(input, stageResults));
        },
    );

    const input = {
        username: "fixture-account",
        action: "delete",
        callerRole: "admin",
        targetRole: "user",
        targetIsFounder: false,
    };
    const deleted = await root.flow.run("deprovision-user", input);
    assert.equal(
        outcomes.deletedAccount(input, deleted.stageResults),
        input.username,
        JSON.stringify(deleted.stageResults),
    );
    assert.equal(
        outcomes.deletedAccount({ ...input }, deleted.stageResults),
        undefined,
    );
    assert.equal(
        outcomes.deletedAccount(input, { ...deleted.stageResults }),
        undefined,
    );
    assert.ok(Object.isFrozen(outcomes.read(input, deleted.stageResults)));

    const protectedInput = { ...input, targetIsFounder: true };
    const denied = await root.flow.run("deprovision-user", protectedInput);
    assert.deepEqual(outcomes.read(protectedInput, denied.stageResults), {
        persisted: false,
        reason: "protected_founder_account",
        status: 403,
    });
    const disabledInput = { ...input, action: "disable" };
    const disabled = await root.flow.run("deprovision-user", disabledInput);
    assert.equal(
        outcomes.read(disabledInput, disabled.stageResults)?.persisted,
        true,
    );
    assert.deepEqual(cleanup, [input.username, undefined, undefined]);

    await root.flow.run("deprovision-user", input);
    assert.equal(outcomes.read(input, deleted.stageResults), undefined);
});
