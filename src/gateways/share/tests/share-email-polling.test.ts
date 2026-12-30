import test from "node:test";
import assert from "node:assert/strict";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { setImmediate as nextTurn } from "node:timers/promises";
import { createCtx } from "@cognis/core";
import { createDefaultRouteContext } from "../../../api/reuse/route-context.js";
import { createShareRoutes } from "../bootstrap/routes.js";
import type { CoreShareGateway } from "../gateway/index.js";

function fixture() {
    const gate = Promise.withResolvers<void>();
    const deliveries: string[] = [];
    let owner = "alice";
    let serializations = 0;
    const gateway = {
        getTokenById: async () => ({ ownerAccountId: owner }),
        serializeRecord: async () => {
            serializations++;
            return { shareUrl: "https://example.test/item" };
        },
        getCapability: (name: string) =>
            name === "notify:sendEmail"
                ? async ({ recipientEmail }: { recipientEmail: string }) => {
                      deliveries.push(recipientEmail);
                      if (recipientEmail === "slow@example.test") {
                          await gate.promise;
                          throw Object.assign(new Error("rate_limited"), {
                              retryAfterSeconds: 7,
                          });
                      }
                      return { cooldownSeconds: 15 };
                  }
                : undefined,
    } as unknown as CoreShareGateway;
    const flow = createCtx().flow;
    const route = createShareRoutes({
        gateway,
        flow,
        emailPurpose: "share",
        uiRoot: "",
        routeContext: {
            ...createDefaultRouteContext({ flow }),
            requireAuth: () => ({ sub: "alice", role: "user" }),
        },
    });
    async function request(body: Record<string, unknown>, shareId = "item") {
        const req = new IncomingMessage(new Socket());
        req.method = "POST";
        req.push(Buffer.from(JSON.stringify(body)));
        req.push(null);
        const res = new ServerResponse(req);
        res.setHeader("content-type", "application/json");
        let payload = "";
        res.end = (chunk?: unknown) => {
            payload = String(chunk);
            return res;
        };
        await route(
            req,
            res,
            new URL(
                "http://localhost/api/v1/share/tokens/" + shareId + "/email",
            ),
        );
        return {
            status: res.statusCode,
            headers: res.getHeaders(),
            ...JSON.parse(payload),
        };
    }
    return {
        gate,
        deliveries,
        request,
        serializations: () => serializations,
        changeOwner: (name: string) => {
            owner = name;
        },
    };
}

test("a share batch survives a five-minute retry and reports only the failed recipient", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const host = fixture();
    const recipients = ["ok@example.test", "slow@example.test"];
    let body: Record<string, unknown> = { poll: true, recipients };
    for (let attempt = 0; attempt < 30; attempt++) {
        const pending = host.request(body);
        await nextTurn();
        context.mock.timers.tick(10000);
        const response = await pending;
        assert.equal(response.status, 202);
        assert.equal(typeof response.data.operationId, "string");
        body = { operationId: response.data.operationId };
    }
    assert.equal((await host.request(body, "different")).status, 404);
    host.changeOwner("bob");
    assert.equal((await host.request(body)).status, 404);
    host.changeOwner("alice");
    const pending = host.request(body);
    await nextTurn();
    const overlapping = host.request(body);
    await nextTurn();
    host.gate.resolve();
    const result = await pending;
    assert.deepEqual(await overlapping, result);
    assert.equal(result.status, 429);
    assert.equal(result.headers["retry-after"], "7");
    assert.deepEqual(result.error.failedRecipients, ["slow@example.test"]);
    host.changeOwner("bob");
    assert.equal((await host.request(body)).status, 404);
    host.changeOwner("alice");
    assert.equal((await host.request(body, "different")).status, 404);
    context.mock.timers.tick(59999);
    assert.deepEqual(await host.request(body), result);
    context.mock.timers.tick(1);
    assert.equal((await host.request({ ...body, recipients })).status, 404);
    assert.deepEqual(host.deliveries, recipients);
    assert.equal(host.serializations(), 1);
});

test("expired operations fail closed and immediate share delivery keeps its cooldown", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const host = fixture();
    const sent = await host.request({
        poll: true,
        recipients: ["ok@example.test"],
    });
    assert.equal(sent.status, 200);
    assert.equal(sent.headers["ratelimit-reset"], "15");
    const pending = host.request({
        poll: true,
        recipients: ["slow@example.test"],
    });
    await nextTurn();
    context.mock.timers.tick(10000);
    const response = await pending;
    context.mock.timers.tick(60000);
    assert.equal((await host.request(response.data)).status, 404);
    assert.equal(host.deliveries.length, 2);
    host.gate.resolve();
});
