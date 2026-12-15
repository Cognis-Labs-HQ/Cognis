import test from "node:test";
import assert from "node:assert/strict";
import {
    SmtpNotificationQueue,
    SmtpRateLimiter,
    SmtpRetryError,
} from "../../notification-queue.js";

const message = {
    purpose: "example",
    recipientEmail: "Alice@example.test",
    subject: "A",
    body: "Message",
};

test("interactive duplicates never enter the queue or extend the cooldown", async (context) => {
    context.mock.timers.enable({ apis: ["Date"], now: 1000 });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
        release = resolve;
    });
    const deliveries: string[] = [];
    const queue = new SmtpNotificationQueue(
        new SmtpRateLimiter(15000),
        async () => assert.fail("unexpected delay"),
        async (item) => {
            if (item.subject === "A") await gate;
            deliveries.push(item.subject);
        },
        message.purpose,
    );
    const first = queue.enqueue(message, true);
    const duplicate = () =>
        queue.enqueue(
            {
                ...message,
                recipientEmail: " alice@EXAMPLE.TEST ",
                subject: "Duplicate",
            },
            true,
        );
    assert.throws(duplicate, SmtpRetryError);
    const other = queue.enqueue(
        { ...message, recipientEmail: "bob@example.test", subject: "B" },
        true,
    );
    await queue.waitForResult(other.notificationId);
    assert.deepEqual(deliveries, ["B"]);
    context.mock.timers.tick(5000);
    release();
    await queue.waitForResult(first.notificationId);
    for (const remaining of [15, 10, 5]) {
        assert.throws(
            duplicate,
            (error) =>
                error instanceof SmtpRetryError &&
                error.retryAfterSeconds === remaining,
        );
        context.mock.timers.tick(5000);
    }
    assert.equal(queue.listQueue().length, 2);
    await queue.waitForResult(duplicate().notificationId);
    assert.deepEqual(deliveries, ["B", "A", "Duplicate"]);
});

test("failure releases queued mail immediately and a later interactive retry can succeed", async () => {
    const attempts: string[] = [];
    const queue = new SmtpNotificationQueue(
        new SmtpRateLimiter(15000),
        async () => assert.fail("failed delivery must not delay a retry"),
        async (item) => {
            attempts.push(item.subject);
            if (item.subject !== "Retry") throw new Error("transport failed");
        },
        message.purpose,
    );
    const first = queue.enqueue(message, true);
    const second = queue.enqueue({ ...message, subject: "B" });
    await assert.rejects(
        queue.waitForResult(first.notificationId),
        /transport failed/,
    );
    await assert.rejects(
        queue.waitForResult(second.notificationId),
        /transport failed/,
    );
    await queue.waitForResult(
        queue.enqueue({ ...message, subject: "Retry" }, true).notificationId,
    );
    assert.deepEqual(attempts, ["A", "B", "Retry"]);
});

test("unrelated resources can reach the same person without delaying one another", async () => {
    const queue = new SmtpNotificationQueue(
        new SmtpRateLimiter(15000),
        async () => assert.fail("unexpected delay"),
        async () => {},
        message.purpose,
    );
    for (const cooldownScope of ["first", "second"]) {
        const entry = queue.enqueue({ ...message, cooldownScope }, true);
        await queue.waitForResult(entry.notificationId);
        assert.throws(
            () => queue.enqueue({ ...message, cooldownScope }, true),
            SmtpRetryError,
        );
    }
});

test("failed background deliveries emit a structured event without message or transport secrets", async () => {
    const events: unknown[][] = [];
    const queue = new SmtpNotificationQueue(
        new SmtpRateLimiter(15000),
        async () => assert.fail("unexpected delay"),
        async () => {
            throw new Error("private credentials");
        },
        message.purpose,
        (...args) => {
            events.push(args);
        },
    );
    const { notificationId } = queue.enqueue({
        ...message,
        config: { password: "private" },
    });
    await assert.rejects(queue.waitForResult(notificationId));
    assert.deepEqual(events, [
        [
            "error",
            "smtp_queue_delivery_failed",
            {
                component: "notify-smtp",
                operation: "deliver",
                purpose: message.purpose,
                notificationId,
                errorName: "Error",
            },
        ],
    ]);
});
