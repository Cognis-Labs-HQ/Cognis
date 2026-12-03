import test from "node:test";
import assert from "node:assert/strict";
import {
    CoreNotificationGateway,
    VolatileNotificationPreferenceStore,
} from "../gateway.js";
test("senders declare email requirements without tying preferences to their identifier", () => {
    const gateway = new CoreNotificationGateway(
        new VolatileNotificationPreferenceStore(),
    );
    gateway.registerSender({
        senderId: "mail-service",
        requiresVerifiedEmail: true,
        isConfigured: () => true,
        send: async () => {
            throw new Error("unexpected_delivery");
        },
    });
    const provider = gateway.listSenders()[0];
    assert.equal(provider.senderId, "mail-service");
    assert.equal(provider.active, true);
    assert.equal(provider.requiresVerifiedEmail, true);
});
