import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as nextTurn } from "node:timers/promises";
import { createSessionFixture } from "./reuse/session-fixture.js";

const path = "/api/v1/tfa/methods/totp/setup/begin";

async function delayedSetup() {
    const fixture = await createSessionFixture();
    const delivery = Promise.withResolvers<void>();
    let sends = 0;
    fixture.adapter.beginSetup = async () => {
        sends++;
        await delivery.promise;
        return {
            pendingPayload: {},
            view: { prompt: "Enter code", retryAfterSeconds: 15 },
        };
    };
    return { ...fixture, delivery, sends: () => sends };
}

test("setup survives a five-minute retry with one delivery, then verifies the returned setup", async (context) => {
    context.mock.timers.enable({ apis: ["Date", "setTimeout"] });
    const fixture = await delayedSetup();
    let request: Record<string, unknown> = { poll: true };
    for (let attempt = 0; attempt < 30; attempt++) {
        const pending = fixture.request(path, request);
        await nextTurn();
        context.mock.timers.tick(10_000);
        const response = await pending;
        assert.equal(response.status, 202);
        assert.equal(typeof response.body.data?.operationId, "string");
        request = { operationId: response.body.data?.operationId };
    }
    assert.equal(fixture.sends(), 1);
    fixture.state.authenticated = false;
    assert.equal((await fixture.request(path, request)).status, 401);
    fixture.state.authenticated = true;
    fixture.claims.sub = "bob";
    assert.equal((await fixture.request(path, request)).status, 400);
    fixture.claims.sub = "alice";
    assert.equal(
        (await fixture.request(path.replace("totp", "other"), request)).status,
        400,
    );
    fixture.delivery.resolve();
    const completed = await fixture.request(path, request);
    assert.equal(completed.status, 200);
    assert.equal(completed.headers["ratelimit-reset"], "15");
    const setupId = completed.body.data?.setupId;
    assert.equal(typeof setupId, "string");
    assert.deepEqual(
        (await fixture.request(path, request)).body,
        completed.body,
    );
    assert.equal(fixture.sends(), 1);
    assert.equal(
        (
            await fixture.request(path.replace("begin", "verify"), {
                setupId,
                verification: { code: "123456" },
            })
        ).status,
        200,
    );
});

test("abandoned polls expire without triggering another setup", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const fixture = await delayedSetup();
    const pending = fixture.request(path, { poll: true });
    await nextTurn();
    context.mock.timers.tick(10_000);
    const response = await pending;
    assert.equal(response.status, 202);
    context.mock.timers.tick(60_000);
    const expired = await fixture.request(path, {
        operationId: response.body.data?.operationId,
    });
    assert.equal(expired.body.error?.code, "setup_begin_failed");
    assert.equal(fixture.sends(), 1);
    fixture.delivery.resolve();
});

test("a delayed setup failure retains its retry response", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const fixture = await delayedSetup();
    const pending = fixture.request(path, { poll: true });
    await nextTurn();
    context.mock.timers.tick(10_000);
    const response = await pending;
    fixture.delivery.reject(
        Object.assign(new Error("rate_limited"), { retryAfterSeconds: 7 }),
    );
    const failed = await fixture.request(path, {
        operationId: response.body.data?.operationId,
    });
    assert.equal(failed.status, 429);
    assert.equal(failed.headers["retry-after"], "7");
    const replay = await fixture.request(path, {
        operationId: response.body.data?.operationId,
    });
    assert.equal(replay.status, failed.status);
    assert.equal(replay.headers["retry-after"], "7");
    context.mock.timers.tick(60000);
    assert.equal(
        (await fixture.request(path, response.body.data!)).status,
        400,
    );
    assert.equal(fixture.sends(), 1);
});
