import { lifetime } from "./fixtures/delivery.js";
import assert from "node:assert/strict";
import test from "node:test";
import {
    CapabilityStore,
    createCtx,
    runBootstrapScope,
    type CapabilityContracts,
    type BootstrapDisposer,
} from "@cognis/core";
import { createAdapter } from "../index.js";

const account = { accountId: "alice", displayName: "Alice", issuer: "Cognis" };

async function fixture(
    context: import("node:test").TestContext,
    boundedDelivery = true,
) {
    const root = createCtx();
    const capabilities = new CapabilityStore();
    const delivered: string[] = [];
    let length = 6;
    let available = true;
    const activation: boolean[] = [];
    capabilities.contribute("system:ctx", root);
    capabilities.contribute(
        "notify:registerEmailPurpose",
        async (id: string) => `adapter:tfa:smtp:${id}`,
    );
    capabilities.contribute("notify:emailAvailable", () => available);
    capabilities.contribute("notify:emailDeliveryPolicy", () => ({
        codeLength: length,
        minimumIntervalMs: 0,
    }));
    const contracts =
        root.requireCapability<CapabilityContracts>("system:contracts");
    capabilities.contribute("system:contracts", contracts);
    let legacyCalls = 0;
    capabilities.contribute("notify:sendEmail", async () => {
        legacyCalls++;
    });
    if (boundedDelivery)
        await runBootstrapScope(root, "adapter:notify:synthetic", async () => {
            contracts.define("notify:deliverEmail", {
                version: 1,
                kind: "function",
                description:
                    "Synthetic public owner contract for isolated lifetime testing.",
            });
            root.contributePublicCapability(
                "notify:deliverEmail",
                async (input: { variables: { code: string } }) => {
                    delivered.push(input.variables.code);
                    const receipt = {
                        notificationId: String(delivered.length),
                        status: "sent",
                        createdAt: "",
                        updatedAt: "",
                    };
                    return { receipt, completion: Promise.resolve(receipt) };
                },
            );
        });
    capabilities.contribute(
        "notify:getPrimaryEmail",
        async () => "alice@example.test",
    );
    capabilities.contribute(
        "notify:setSenderEnabled",
        async (_id: string, enabled: boolean) => {
            activation.push(enabled);
        },
    );
    const disposers: BootstrapDisposer[] = [];
    const dispose = async () => {
        for (const cleanup of disposers.splice(0).reverse()) await cleanup();
    };
    context.after(dispose);
    const adapter = createAdapter();
    const listeners: Array<(enabled: boolean) => Promise<void>> = [];
    let enabled = true;
    await runBootstrapScope(
        root,
        "adapter:tfa:smtp",
        () =>
            adapter.bootstrap!({
                capabilities,
                isEnabled: () => enabled,
                registerSyncTarget: () => {},
                onEnabledChange: (_id, listener) => listeners.push(listener),
            }),
        (cleanup) => disposers.push(cleanup),
    );
    return {
        adapter,
        legacyCalls: () => legacyCalls,
        setEnabled: async (value: boolean) => {
            enabled = value;
            for (const listener of listeners) await listener(value);
        },
        dispose,
        delivered,
        activation,
        capabilities,
        setLength: (value: number) => {
            length = value;
        },
        disableOwner: () => {
            available = false;
        },
    };
}

test("SMTP reads live delivery policy for each setup and login challenge", async (context) => {
    const host = await fixture(context);
    for (const length of [6, 4, 10, 8]) {
        host.setLength(length);
        const setup = await host.adapter.beginSetup({
            ...account,
            lifetime: lifetime(),
        });
        const code = host.delivered.at(-1)!;
        assert.equal(code.length, length);
        assert.equal(setup.view.fields?.[0].maxLength, length);
        host.setLength(4);
        const result = await host.adapter.verifySetup({
            accountId: account.accountId,
            pendingPayload: setup.pendingPayload,
            verification: { code },
        });
        assert.equal(result.verified, true);
    }
    await host.dispose();
    const restarted = await fixture(context);
    restarted.setLength(8);
    const challenge = await restarted.adapter.beginLoginChallenge!({
        accountId: account.accountId,
        lifetime: lifetime(),
        state: { email: "alice@example.test" },
    });
    assert.equal(challenge.maxLength, 8);
    assert.equal(restarted.delivered.at(-1)!.length, 8);
});

test("SMTP clears pending codes on disable and scope cleanup", async (context) => {
    const host = await fixture(context);
    const begin = () =>
        host.adapter.beginSetup({ ...account, lifetime: lifetime() });
    for (const deactivate of [
        async () => {
            await host.setEnabled(false);
            await host.setEnabled(true);
        },
        host.dispose,
    ]) {
        const setup = await begin();
        const code = host.delivered.at(-1)!;
        await deactivate();
        const result = await host.adapter.verifySetup({
            accountId: account.accountId,
            pendingPayload: setup.pendingPayload,
            verification: { code },
        });
        assert.equal(result.verified, false);
    }
    assert.deepEqual(host.activation, [true, true]);
    await assert.rejects(begin(), /email_delivery_unavailable/);
});

test("SMTP rejects a missing delivery policy", async (context) => {
    const host = await fixture(context);
    host.capabilities.remove("notify:emailDeliveryPolicy");
    await assert.rejects(
        host.adapter.beginSetup({ ...account, lifetime: lifetime() }),
        /email_delivery_unavailable/,
    );
});

test("SMTP rejects an unavailable owner with a valid policy", async (context) => {
    const host = await fixture(context);
    host.disableOwner();
    await assert.rejects(
        host.adapter.beginSetup({ ...account, lifetime: lifetime() }),
        /email_delivery_unavailable/,
    );
});
test("an alternative provider with only sendEmail cannot silently bypass bounded delivery", async (context) => {
    const host = await fixture(context, false);
    await assert.rejects(
        host.adapter.beginSetup({ ...account, lifetime: lifetime() }),
    );
    assert.equal(host.legacyCalls(), 0);
    assert.equal(host.delivered.length, 0);
});
