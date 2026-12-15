import test from "node:test";
import assert from "node:assert/strict";
import { requestDelivery } from "../reuse/delivery-request.js";

test("delivery continuations never resubmit recipient data or configuration", async () => {
    const calls = [];
    const result = await requestDelivery(
        async (path, options) => {
            calls.push([path, JSON.parse(options.body)]);
            return calls.length < 3
                ? Response.json(
                      { data: { operationId: "handle" } },
                      { status: 202 },
                  )
                : Response.json(
                      { data: { sent: true } },
                      { headers: { "RateLimit-Reset": "12" } },
                  );
        },
        "/test",
        {
            method: "POST",
            body: JSON.stringify({ config: { password: "private" } }),
        },
    );
    assert.deepEqual(calls, [
        ["/test", { config: { password: "private" } }],
        ["/test", { operationId: "handle" }],
        ["/test", { operationId: "handle" }],
    ]);
    assert.equal(result.headers.get("RateLimit-Reset"), "12");
});

test("an invalid or cancelled continuation cannot start another delivery", async () => {
    let requests = 0;
    const controller = new AbortController();
    await assert.rejects(
        requestDelivery(
            async () => {
                requests++;
                controller.abort();
                return Response.json(
                    { data: { operationId: "handle" } },
                    { status: 202 },
                );
            },
            "/test",
            { method: "POST", signal: controller.signal },
        ),
        { name: "AbortError" },
    );
    await assert.rejects(
        requestDelivery(
            async () => {
                requests++;
                return Response.json({ data: {} }, { status: 202 });
            },
            "/test",
            { method: "POST" },
        ),
        /invalid_delivery_operation/,
    );
    assert.equal(requests, 2);
});
