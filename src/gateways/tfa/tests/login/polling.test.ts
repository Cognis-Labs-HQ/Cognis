import { runBootstrapScope, type CapabilityContracts } from "@cognis/core";
import type { IncomingMessage } from "node:http";
import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as nextTurn } from "node:timers/promises";
import { createSessionFixture, candidate } from "../reuse/session-fixture.js";

const path = "/api/v1/auth/tfa/login/resend";
async function delayedLogin() {
    const fixture = await createSessionFixture();
    const delivery = Promise.withResolvers<void>();
    let sends = 0;
    Object.assign(fixture.adapter, {
        loginUi: {
            placeholderKey: "code",
            challengeOnSelect: true,
            supportsResend: true,
        },
    });
    fixture.adapter.beginLoginChallenge = async () => {
        sends++;
        await delivery.promise;
        return { ready: true, maxLength: 8, retryAfterSeconds: 15 };
    };
    await fixture.enroll();
    const login = await fixture.assess();
    assert.equal(login.outcome, "tfa_required");
    assert.equal(sends, 0);
    const request = {
        loginAttemptId: String(login.loginAttemptId),
        methodId: fixture.adapter.id,
    };
    return { ...fixture, requestBody: request, delivery, sends: () => sends };
}

test("a selected login method survives both greylisting retries without duplicating delivery", async (context) => {
    context.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000 });
    const fixture = await delayedLogin();
    const request = fixture.requestBody;
    let credited = 0;
    let waits = 0;
    await runBootstrapScope(fixture.root, "gateway:auth", async () => {
        fixture.root
            .requireCapability<CapabilityContracts>("system:contracts")
            .define("auth:creditLoginDeliveryWait", {
                version: 2,
                kind: "function",
                description: "Test login delivery wait credit.",
            });
        fixture.root.contributePublicCapability(
            "auth:creditLoginDeliveryWait",
            (id: string, req: IncomingMessage) => {
                waits++;
                const startedAt = Date.now();
                assert.equal(req.url, path);
                assert.equal(id, request.loginAttemptId);
                return () => {
                    if (startedAt === Date.now()) return;
                    credited += Date.now() - startedAt;
                    fixture.lifetimes.get(id)!.expiresAt +=
                        Date.now() - startedAt;
                    return "test_continuation=bound; HttpOnly";
                };
            },
        );
    });
    let body: Record<string, unknown> = { ...request, poll: true };
    for (let attempt = 0; attempt < 60; attempt++) {
        const pending = fixture.request(path, body);
        await nextTurn();
        context.mock.timers.tick(10_000);
        const response = await pending;
        assert.equal(response.status, 202);
        assert.equal(
            response.headers["set-cookie"],
            "test_continuation=bound; HttpOnly",
        );
        assert.equal(response.headers["cache-control"], "no-store");
        assert.equal(typeof response.body.data?.operationId, "string");
        body = { ...request, operationId: response.body.data?.operationId };
    }
    assert.equal(credited, 600_000);
    fixture.attempts.set("other", candidate);
    fixture.lifetimes.set("other", {
        ...fixture.lifetimes.get(request.loginAttemptId)!,
        id: "other",
    });
    assert.equal(
        (await fixture.request(path, { ...body, loginAttemptId: "other" }))
            .status,
        404,
    );
    assert.equal(
        (await fixture.request(path, { ...body, methodId: "other" })).status,
        404,
    );
    fixture.delivery.resolve();
    const completed = await fixture.request(path, body);
    assert.equal(completed.status, 200);
    assert.equal(completed.headers["set-cookie"], undefined);
    assert.equal(completed.headers["ratelimit-reset"], "15");
    assert.deepEqual(completed.body.data?.challenge, {
        maxLength: 8,
        retryAfterSeconds: 15,
        resendAvailableAt: new Date(Date.now() + 15000).toISOString(),
    });
    context.mock.timers.tick(5000);
    assert.deepEqual((await fixture.request(path, body)).body, completed.body);
    assert.equal(credited, 600_000);
    assert.equal(
        waits,
        61,
        "invalid and completed replays never start new waits",
    );
    fixture.attempts.clear();
    assert.equal((await fixture.request(path, body)).status, 401);
    assert.equal(fixture.sends(), 1);
});

test("a revoked attempt cannot receive a delayed login challenge", async () => {
    const fixture = await delayedLogin();
    const pending = fixture.request(path, {
        ...fixture.requestBody,
        poll: true,
    });
    await nextTurn();
    fixture.attempts.clear();
    fixture.delivery.resolve();
    assert.equal((await pending).status, 401);
});
