import test from "node:test";
import assert from "node:assert/strict";
import { beginTfaSetup, cancelTfaSetup } from "../ui/security-api.js";

for (const [status, cancelled] of [
    [204, true],
    [404, true],
    [403, false],
    [500, false],
]) {
    test(`TFA enrollment cancellation checks the server acknowledgement (${status})`, async () => {
        const result = await cancelTfaSetup(
            async (url, options) => {
                assert.equal(url, "/api/v1/tfa/methods/totp/setup/cancel");
                assert.equal(options.method, "POST");
                assert.deepEqual(JSON.parse(options.body), {
                    setupId: "temporary-enrollment",
                });
                return new Response(null, { status });
            },
            "totp",
            "temporary-enrollment",
        );
        assert.equal(result, cancelled);
    });
}

test("unavailable enrollment cancellation cannot report success", async () => {
    await assert.rejects(
        cancelTfaSetup(
            async () => {
                throw new TypeError("network unavailable");
            },
            "totp",
            "temporary-enrollment",
        ),
    );
});

test("settings wait for the original operation and return its setup view", async () => {
    const setup = {
        setupId: "ready",
        view: { prompt: "Code", retryAfterSeconds: 15 },
    };
    let requests = 0;
    const result = await beginTfaSetup(async (url, options) => {
        assert.equal(url, "/api/v1/tfa/methods/proof/setup/begin");
        assert.deepEqual(
            JSON.parse(options.body),
            requests++ === 0 ? { poll: true } : { operationId: "pending" },
        );
        return requests < 3
            ? Response.json(
                  { data: { operationId: "pending" } },
                  { status: 202 },
              )
            : Response.json({ data: setup });
    }, "proof");
    assert.deepEqual(result, setup);
    assert.equal(requests, 3);
});

test("leaving settings stops polling a pending setup", async () => {
    const controller = new AbortController();
    let requests = 0;
    await beginTfaSetup(
        async (_url, options) => {
            assert.equal(options.signal, controller.signal);
            requests++;
            controller.abort();
            return Response.json(
                { data: { operationId: "pending" } },
                { status: 202 },
            );
        },
        "proof",
        controller.signal,
    );
    assert.equal(requests, 1);
});
