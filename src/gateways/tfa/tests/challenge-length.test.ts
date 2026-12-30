import assert from "node:assert/strict";
import test from "node:test";
import { CoreTfaGateway } from "../gateway.js";
import {
    createLoginLifetime,
    createAdapterMock,
    createStoreMock,
} from "./reuse/gateway-fixture.js";

test("TFA forwards the adapter's setup and login limits across a restart", async () => {
    const store = createStoreMock();
    const methodId = "proof";
    await store.saveAdapterConfig(methodId, true, { codeLength: 9 });
    const start = async () => {
        const gateway = new CoreTfaGateway(store);
        gateway.registerAdapter({
            ...createAdapterMock(),
            id: methodId,
            name: "Proof",
            beginSetup: async () => ({
                pendingPayload: {},
                view: {
                    prompt: "Enter code",
                    fields: [
                        {
                            key: "code",
                            label: "Code",
                            type: "text",
                            maxLength: 6,
                        },
                    ],
                },
            }),
            beginLoginChallenge: async () => ({ ready: true, maxLength: 10 }),
        });
        await gateway.loadPersistedConfigs();
        return gateway;
    };

    const gateway = await start();
    const setup = await gateway.beginMethodSetup({
        accountId: "alice",
        displayName: "Alice",
        methodId,
    });
    assert.equal(setup.view.fields?.[0].maxLength, 6);
    const result = await gateway.verifyMethodSetup({
        accountId: "alice",
        setupId: setup.setupId,
        verification: { code: "123456" },
    });
    assert.equal(result.verified, true);

    const restarted = await start();
    const methods = await restarted.getLoginMethods(
        "alice",
        createLoginLifetime(),
    );
    assert.equal(methods[0].challenge?.maxLength, 10);
});
