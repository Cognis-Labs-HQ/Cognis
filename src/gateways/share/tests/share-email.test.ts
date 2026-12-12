import test from "node:test";
import assert from "node:assert/strict";
import { ServerResponse, IncomingMessage } from "node:http";
import { Socket } from "node:net";
import { deliverShareEmails } from "../bootstrap/share-email.js";

test("delivery logs safe error events per failed recipient and separate aggregate counts", async () => {
    const events: unknown[][] = [];
    const res = new ServerResponse(new IncomingMessage(new Socket()));
    await deliverShareEmails(res, {
        recipients: [
            "busy@example.test",
            "failed@example.test",
            "ok@example.test",
        ],
        shareId: "share-1",
        purpose: "share",
        variables: {},
        log: (...args) => {
            events.push(args);
        },
        sendEmail: async ({ recipientEmail }) => {
            if (recipientEmail.startsWith("busy"))
                throw Object.assign(new Error(recipientEmail), {
                    retryAfterSeconds: 4,
                });
            if (recipientEmail.startsWith("failed"))
                throw new Error("email_delivery_unavailable", {
                    cause: Object.assign(new Error("secret"), {
                        code: "ETIMEDOUT",
                    }),
                });
            return {
                sent: true,
                notificationId: "sent",
                status: "sent",
                createdAt: "",
                updatedAt: "",
            };
        },
    });
    assert.equal(res.statusCode, 429);
    assert.equal(events.length, 3);
    const base = {
        component: "share-gateway",
        operation: "send_share_email",
        shareId: "share-1",
    };
    assert.deepEqual(events[0], [
        "error",
        "share_email_delivery_failed",
        {
            ...base,
            recipientIndex: 0,
            failure: "rate_limited",
            retryAfterSeconds: 4,
        },
    ]);
    assert.deepEqual(events[1], [
        "error",
        "share_email_delivery_failed",
        {
            ...base,
            recipientIndex: 1,
            failure: "ETIMEDOUT",
            retryAfterSeconds: undefined,
        },
    ]);
    assert.equal(events[2][0], "info");
    assert.deepEqual(events[2][2], { ...base, sent: 1, failedCount: 2 });
    assert.doesNotMatch(JSON.stringify(events), /secret|@example/);
});
