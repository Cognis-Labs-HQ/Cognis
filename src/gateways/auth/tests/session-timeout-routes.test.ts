import test from "node:test";
import { ServerResponse } from "node:http";
import assert from "node:assert/strict";
import { CapabilityStore } from "@cognis/core";
import { createSecurityRoutes } from "../bootstrap/routes/security.js";
import {
    issueAccessToken,
    lookupAccessToken,
    revokeAccessTokensForSubject,
    verifyAccessToken,
} from "../access-tokens.js";
import { makeJsonRequest, makeResponse } from "./auth-gateway-test-helpers.js";
import { parseLoginSessionTimeoutMinutes } from "../session-timeout.js";
import { resolveLoginSessionTimeoutPreference } from "../session-timeout.js";

test("auth bootstrap preserves a globally disabled session timeout", () => {
    assert.equal(parseLoginSessionTimeoutMinutes(0), 0);
    assert.equal(parseLoginSessionTimeoutMinutes(720), 720);
    assert.equal(parseLoginSessionTimeoutMinutes(-1), 720);
});

test("session timeout resolution preserves personal sovereignty", () => {
    assert.deepEqual(resolveLoginSessionTimeoutPreference("120", 240), {
        timeoutMinutes: 120,
        shouldPersist: false,
    });
    assert.deepEqual(resolveLoginSessionTimeoutPreference("120", 60), {
        timeoutMinutes: 60,
        shouldPersist: true,
    });
    assert.deepEqual(resolveLoginSessionTimeoutPreference("120", 0), {
        timeoutMinutes: 0,
        shouldPersist: true,
    });
    assert.deepEqual(resolveLoginSessionTimeoutPreference("0", 240), {
        timeoutMinutes: 240,
        shouldPersist: true,
    });
});

test("a user timeout preference survives compatible administration updates", async () => {
    const capabilities = new CapabilityStore();
    let maximumMinutes = 720;
    let storedTimeout = "120";
    capabilities.contribute("preferences:store", {
        async get(accountId: string, key: string) {
            assert.equal(accountId, "alice");
            assert.equal(key, "login-session-timeout-minutes");
            return storedTimeout;
        },
        async set(_accountId: string, _key: string, value: string) {
            storedTimeout = value;
        },
        async delete() {},
        async list() {
            return [];
        },
    });
    capabilities.contribute(
        "auth:revokeAccessTokensForSubject",
        revokeAccessTokensForSubject,
    );
    const route = createSecurityRoutes({
        capabilities,
        securitySubsections: [],
        registrationsEnabled: async () => false,
        readSecuritySettings: async () => ({
            registrationsEnabled: false,
            userValidationMode: "none",
            loginSessionTimeoutMinutes: maximumMinutes,
        }),
    });
    const token = issueAccessToken("alice", "user", 60);

    async function readTimeout() {
        const response = makeResponse();
        await route(
            {
                method: "GET",
                headers: { authorization: `Bearer ${token}` },
            } as import("node:http").IncomingMessage,
            response as unknown as import("node:http").ServerResponse,
            new URL("/api/v1/auth/login-session-timeout", "http://localhost"),
            { component: "auth", method: "GET", path: "session-timeout" },
        );
        assert.equal(response.status, 200);
        return JSON.parse(response.payload).data.timeoutMinutes as number;
    }

    assert.equal(await readTimeout(), 120);
    maximumMinutes = 240;
    assert.equal(await readTimeout(), 120);
    maximumMinutes = 60;
    assert.equal(await readTimeout(), 60);
    assert.equal(storedTimeout, "60");
    maximumMinutes = 240;
    assert.equal(await readTimeout(), 60);
    const updateResponse = makeResponse();
    await route(
        makeJsonRequest(
            "PUT",
            { timeoutMinutes: 90 },
            { authorization: `Bearer ${token}` },
        ),
        updateResponse as unknown as import("node:http").ServerResponse,
        new URL("/api/v1/auth/login-session-timeout", "http://localhost"),
        { component: "auth", method: "PUT", path: "session-timeout" },
    );
    assert.equal(updateResponse.status, 200);
    assert.equal(storedTimeout, "90");
    assert.equal(
        JSON.parse(updateResponse.payload).data.appliesOnNextLogin,
        true,
    );
    assert.notEqual(verifyAccessToken(token), null);

    const otherSession = issueAccessToken("alice", "user", 60);
    const shorterResponse = makeResponse();
    await route(
        makeJsonRequest(
            "PUT",
            { timeoutMinutes: 30 },
            { authorization: `Bearer ${token}` },
        ),
        shorterResponse as unknown as import("node:http").ServerResponse,
        new URL("/api/v1/auth/login-session-timeout", "http://localhost"),
        { component: "auth", method: "PUT", path: "session-timeout" },
    );
    assert.equal(shorterResponse.status, 200);
    assert.equal(
        JSON.parse(shorterResponse.payload).data.appliesOnNextLogin,
        false,
    );
    for (const session of [token, otherSession]) {
        assert.equal(verifyAccessToken(session), null);
        assert.equal(
            lookupAccessToken(session)?.revocationReason,
            "session_timeout_changed",
        );
    }
});

test("resetting adopts the current administration timeout without following increases", async () => {
    const capabilities = new CapabilityStore();
    let maximumMinutes = 720;
    let storedTimeout = "120";
    capabilities.contribute("preferences:store", {
        async get() {
            return storedTimeout;
        },
        async set(_accountId: string, _key: string, value: string) {
            storedTimeout = value;
        },
        async clearUser() {},
    });
    capabilities.contribute(
        "auth:revokeAccessTokensForSubject",
        revokeAccessTokensForSubject,
    );
    const route = createSecurityRoutes({
        capabilities,
        securitySubsections: [],
        registrationsEnabled: async () => false,
        readSecuritySettings: async () => ({
            registrationsEnabled: false,
            userValidationMode: "none",
            loginSessionTimeoutMinutes: maximumMinutes,
        }),
    });
    const token = issueAccessToken("alice", "user", 60);
    const headers = { authorization: `Bearer ${token}` };
    const resetResponse = makeResponse();

    await route(
        makeJsonRequest("PUT", { useDefault: true }, headers),
        resetResponse as unknown as import("node:http").ServerResponse,
        new URL("/api/v1/auth/login-session-timeout", "http://localhost"),
        { component: "auth", method: "PUT", path: "session-timeout" },
    );

    assert.equal(resetResponse.status, 200);
    assert.equal(storedTimeout, "720");
    assert.equal(
        JSON.parse(resetResponse.payload).data.appliesOnNextLogin,
        true,
    );
    assert.notEqual(verifyAccessToken(token), null);
    maximumMinutes = 1440;
    const getResponse = makeResponse();
    await route(
        {
            method: "GET",
            headers: { authorization: `Bearer ${token}` },
        } as import("node:http").IncomingMessage,
        getResponse as unknown as import("node:http").ServerResponse,
        new URL("/api/v1/auth/login-session-timeout", "http://localhost"),
        { component: "auth", method: "GET", path: "session-timeout" },
    );
    const payload = JSON.parse(getResponse.payload).data;
    assert.equal(payload.timeoutMinutes, 720);
    assert.equal(payload.usesDefault, false);
});

test("timeout updates fail without preference storage and preserve sessions", async () => {
    const capabilities = new CapabilityStore();
    capabilities.contribute(
        "auth:revokeAccessTokensForSubject",
        revokeAccessTokensForSubject,
    );
    const route = createSecurityRoutes({
        capabilities,
        securitySubsections: [],
        registrationsEnabled: async () => false,
        readSecuritySettings: async () => ({
            registrationsEnabled: false,
            userValidationMode: "none",
            loginSessionTimeoutMinutes: 60,
        }),
    });
    const token = issueAccessToken("storage-less-user", "user", 60);
    const response = makeResponse();

    await route(
        makeJsonRequest(
            "PUT",
            { timeoutMinutes: 30 },
            { authorization: `Bearer ${token}` },
        ),
        response as unknown as import("node:http").ServerResponse,
        new URL("/api/v1/auth/login-session-timeout", "http://localhost"),
        { component: "auth", method: "PUT", path: "session-timeout" },
    );

    assert.equal(response.status, 503);
    assert.equal(
        JSON.parse(response.payload).error.code,
        "preferences_unavailable",
    );
    assert.notEqual(verifyAccessToken(token), null);
});

test("timeout updates reject nonnumeric input without changing preferences or sessions", async (context) => {
    const capabilities = new CapabilityStore();
    let writes = 0;
    let revocations = 0;
    capabilities.contribute("preferences:store", {
        async get() {
            return "60";
        },
        async set() {
            writes++;
        },
    });
    capabilities.contribute("auth:revokeAccessTokensForSubject", () => {
        revocations++;
        return 0;
    });
    const route = createSecurityRoutes({
        capabilities,
        securitySubsections: [],
        registrationsEnabled: async () => false,
        readSecuritySettings: async () => ({
            registrationsEnabled: false,
            userValidationMode: "none",
            loginSessionTimeoutMinutes: 60,
        }),
    });
    const token = issueAccessToken("invalid-timeout-user", "user", 60);
    for (const timeoutMinutes of ["30", null, true, [], {}, 0, -1, 1.5, 61]) {
        const req = makeJsonRequest(
            "PUT",
            { timeoutMinutes },
            { authorization: `Bearer ${token}` },
        );
        const res = new ServerResponse(req);
        let payload = "";
        context.mock.method(res, "end", (chunk?: string | Buffer) => {
            payload = String(chunk ?? "");
            return res;
        });
        assert.equal(
            await route(
                req,
                res,
                new URL(
                    "/api/v1/auth/login-session-timeout",
                    "http://localhost",
                ),
                {
                    component: "auth",
                    method: "PUT",
                    path: "session-timeout",
                },
            ),
            true,
        );
        assert.equal(res.statusCode, 400);
        assert.equal(JSON.parse(payload).error.code, "invalid_session_timeout");
        assert.notEqual(verifyAccessToken(token), null);
    }
    assert.equal(writes, 0);
    assert.equal(revocations, 0);
});
