import assert from "node:assert/strict";
import test from "node:test";
import { createSessionFixture } from "../reuse/session-fixture.js";
import {
    createAdapterMock,
    createLoginLifetime,
} from "../reuse/gateway-fixture.js";

const resendPath = "/api/v1/auth/tfa/login/resend";
async function fixture() {
    const host = await createSessionFixture();
    let proof = true;
    let bound = true;
    let wait = false;
    Object.assign(host.adapter, {
        loginUi: {
            placeholderKey: "code",
            supportsResend: true,
            challengeOnSelect: true,
        },
        beginLoginChallenge: async (input: {
            waitForDeliveryOutcome?: boolean;
        }) => {
            wait = input.waitForDeliveryOutcome === true;
            return {
                ready: false,
                message: "email_delivery_unavailable",
                ...(proof && wait
                    ? { isCurrentDeliveryFailure: () => proof }
                    : {}),
            };
        },
    });
    host.capabilities.contribute("auth:isBoundLoginAttempt", () => bound);
    await host.enroll();
    return {
        ...host,
        setProof(value: boolean) {
            proof = value;
        },
        setBound(value: boolean) {
            bound = value;
        },
        waited: () => wait,
    };
}

test("confirmed sole factor delivery failure completes Auth-owned session once", async () => {
    const host = await fixture();
    const assessment = await host.assess();
    assert.equal(assessment.outcome, "tfa_required");
    const body = {
        loginAttemptId: assessment.loginAttemptId,
        methodId: host.adapter.id,
    };
    const response = await host.request(resendPath, body);
    assert.equal(host.waited(), true);
    assert.equal(response.status, 200);
    assert.equal(response.body.data?.tfaDeliveryFailed, true);
    assert.equal(response.body.data?.token, "assured-token");
    assert.equal(response.headers["set-cookie"], "session=assured-token");
    assert.equal(host.state.commits, 1);
    assert.equal((await host.request(resendPath, body)).status, 401);
    assert.equal(host.state.commits, 1);
});

for (const scenario of [
    "wrong-code",
    "backup",
    "admin-code",
    "other-configured",
    "unbound",
    "unproven",
    "legacy-route",
    "blocked-account",
] as const)
    test(`${scenario} does not grant a delivery fallback session`, async () => {
        const host = await fixture();
        if (scenario === "backup")
            host.store.recoveryCodes.push({
                accountId: "alice",
                codeHash: "test-code",
                sortOrder: 0,
                createdAt: new Date().toISOString(),
                usedAt: null,
            });
        if (scenario === "other-configured")
            await host.store.upsertUserMethod({
                accountId: "alice",
                methodId: "missing",
                enabled: true,
                sortOrder: 1,
                state: {},
            });
        if (scenario === "admin-code") {
            const adapter = {
                ...createAdapterMock(),
                id: "synthetic-admin",
                getLoginState: async () => ({}),
            };
            host.gateway.registerAdapter(adapter);
            await host.gateway.enableAdapter(adapter.id);
        }
        if (scenario === "unbound") host.setBound(false);
        if (scenario === "unproven") host.setProof(false);
        if (scenario === "blocked-account")
            host.state.commitOutcome = "account_disabled";
        const assessment = await host.assess();
        const body = {
            loginAttemptId: assessment.loginAttemptId,
            methodId: host.adapter.id,
            code: "wrong",
        };
        const path =
            scenario === "wrong-code"
                ? "/api/v1/tfa/login/verify"
                : scenario === "legacy-route"
                  ? "/api/v1/tfa/login/resend"
                  : resendPath;
        const result = await host.request(path, body);
        assert.notEqual(result.status, 200);
        assert.equal(result.body.data?.token, undefined);
        assert.equal(result.headers["set-cookie"], undefined);
        if (["backup", "admin-code", "other-configured"].includes(scenario))
            assert.equal(host.waited(), false);
        if (scenario !== "blocked-account") assert.equal(host.state.commits, 0);
    });

test("login-only adapter joins only enrolled login, is not a setup method, and is removed when disabled", async () => {
    const host = await createSessionFixture();
    let live = false;
    const adapter = {
        ...createAdapterMock(),
        id: "synthetic-admin",
        name: "Admin Code",
        getLoginState: async () => (live ? {} : null),
        generateLoginCode: async () => {
            live = true;
            return { code: "test-code", expiresAt: "2027-01-01T00:00:00.000Z" };
        },
        revokeLoginCode: async () => {
            live = false;
        },
    };
    host.gateway.registerAdapter(adapter);
    await host.gateway.enableAdapter(adapter.id);
    await assert.rejects(
        host.gateway.generateLoginCode("alice", adapter.id),
        /method_not_configured/,
    );
    await host.enroll();
    const methods = async () =>
        (
            await host.gateway.getLoginMethods("alice", createLoginLifetime())
        ).map((method) => method.id);
    assert.deepEqual(await methods(), [host.adapter.id]);
    assert.equal(
        (await host.gateway.generateLoginCode("alice", adapter.id)).code,
        "test-code",
    );
    assert.deepEqual(await methods(), [host.adapter.id, adapter.id]);
    assert.ok(
        !(await host.gateway.getUserStatus("alice")).availableMethods.some(
            (method) => method.id === adapter.id,
        ),
    );
    await assert.rejects(
        host.gateway.beginMethodSetup({
            accountId: "alice",
            displayName: "Alice",
            methodId: adapter.id,
        }),
        /tfa_method_unavailable/,
    );
    await host.gateway.disableAdapter(adapter.id);
    assert.deepEqual(await methods(), [host.adapter.id]);
    assert.equal(
        (
            await host.gateway.verifyLogin(
                "alice",
                adapter.id,
                { code: "test-code" },
                createLoginLifetime(),
            )
        ).verified,
        false,
    );
    await host.gateway.enableAdapter(adapter.id);
    await host.gateway.resetUser("alice");
    assert.equal(live, false);
});

test("unavailable login-only availability cannot prevent the normal factor or authorize fallback", async () => {
    const host = await fixture();
    const adapter = {
        ...createAdapterMock(),
        id: "optional-code",
        getLoginState: async () => {
            throw new Error("synthetic_read_failure");
        },
    };
    host.gateway.registerAdapter(adapter);
    await host.gateway.enableAdapter(adapter.id);
    const assessment = await host.assess();
    assert.equal(assessment.outcome, "tfa_required");
    assert.deepEqual(
        (assessment.methods as Array<{ id: string }>).map(
            (method) => method.id,
        ),
        [host.adapter.id],
    );
    const result = await host.request(resendPath, {
        loginAttemptId: assessment.loginAttemptId,
        methodId: host.adapter.id,
    });
    assert.equal(host.waited(), false);
    assert.equal(result.status, 503);
    assert.equal(host.state.commits, 0);
});
