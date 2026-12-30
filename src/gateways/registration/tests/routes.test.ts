import type { IncomingMessage } from "node:http";
import { CoreRegistrationGateway } from "../gateway.js";
import { PolicyExecutor } from "./reuse/policy-executor.js";
import { authorizeAccountCreation } from "../bootstrap/account-creation-gate.js";
import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { createCtx, CapabilityStore, runBootstrapScope } from "@cognis/core";
import {
    registerRegistrationPreflight,
    REGISTRATION_PREFLIGHT_FLOW,
} from "../bootstrap/preflight.js";
import { issueAccessToken } from "../../auth/access-tokens.js";
import {
    createRegistrationRoutes,
    createRegistrationPageRoutes,
} from "../bootstrap.js";

function makeResponse() {
    let status = 0;
    let payload = "";
    return {
        writeHead(code: number) {
            status = code;
        },
        end(data: string) {
            payload = data;
        },
        get status() {
            return status;
        },
        get payload() {
            return payload;
        },
    } as any;
}

const founderToken = issueAccessToken("founder-user", "user", 60);
const adminToken = issueAccessToken("admin-user", "admin", 60);

const accountStore = {
    async register(username: string) {
        return { username, role: "user", enabled: true };
    },
    async verify() {
        return null;
    },
    async has() {
        return false;
    },
    async list() {
        return [];
    },
    async setRole() {},
    async setPassword() {},
    async setEnabled() {},
    async delete() {},
    async getInfo() {
        return null;
    },
    async updateLastLogin() {},
    async setFounder() {},
    async isFounder(username: string) {
        return username === "founder-user";
    },
    async exists() {
        return true;
    },
    async getDisplayName(username: string) {
        return username;
    },
} as any;

test("founder can list only their pending registration tokens", async () => {
    let inviterFilter = "";
    const route = createRegistrationRoutes(
        {
            isInviteEnabled() {
                return true;
            },
            async listInvites(filter?: { inviterAccountId?: string }) {
                inviterFilter = filter?.inviterAccountId ?? "";
                return [];
            },
            async issueInvite() {
                return { tokenId: "t", inviteUrl: "u", expiresAt: "x" };
            },
            async revokeInvite() {
                return true;
            },
            async resolveInvite() {
                return null;
            },
            async redeemInvite() {
                return { createdAccountId: "x", inviterAccountId: "y" };
            },
        } as any,
        accountStore,
    );

    const res = makeResponse();
    const handled = await route(
        {
            method: "GET",
            headers: { authorization: `Bearer ${founderToken}` },
        } as any,
        res,
        new URL("http://localhost/api/v1/registration/tokens"),
    );
    assert.equal(handled, true);
    assert.equal(res.status, 200);
    assert.equal(inviterFilter, "founder-user");
});

test("admin invite management is scoped to invitations they created", async () => {
    let inviterFilter = "";
    const route = createRegistrationRoutes(
        {
            isInviteEnabled() {
                return true;
            },
            async listInvites(filter?: { inviterAccountId?: string }) {
                inviterFilter = filter?.inviterAccountId ?? "";
                return [];
            },
            async issueInvite() {
                return { tokenId: "t", inviteUrl: "u", expiresAt: "x" };
            },
            async revokeInvite() {
                return true;
            },
            async resolveInvite() {
                return null;
            },
            async redeemInvite() {
                return { createdAccountId: "x", inviterAccountId: "y" };
            },
        } as any,
        accountStore,
    );

    const res = makeResponse();
    const handled = await route(
        {
            method: "GET",
            headers: { authorization: `Bearer ${adminToken}` },
        } as any,
        res,
        new URL("http://localhost/api/v1/registration/tokens"),
    );
    assert.equal(handled, true);
    assert.equal(res.status, 200);
    assert.equal(inviterFilter, "admin-user");
});

test("registration state exposes founder-safe gateway status", async () => {
    const route = createRegistrationRoutes(
        {
            isInviteEnabled() {
                return true;
            },
            isPublicEnabled() {
                return false;
            },
        } as any,
        accountStore,
        async () => [],
        () => false,
    );

    const res = makeResponse();
    const handled = await route(
        {
            method: "GET",
            headers: { authorization: `Bearer ${founderToken}` },
        } as any,
        res,
        new URL("http://localhost/api/v1/registration/state"),
    );

    assert.equal(handled, true);
    assert.equal(res.status, 200);
    assert.match(res.payload, /"gatewayEnabled":false/);
    assert.match(res.payload, /"inviteEnabled":true/);
    assert.match(res.payload, /"canGenerateToken":false/);
});

test("founding users cannot issue manual registration tokens", async () => {
    let issued = false;
    const route = createRegistrationRoutes(
        {
            isInviteEnabled() {
                return true;
            },
            async issueInvite() {
                issued = true;
                return { tokenId: "t", inviteUrl: "u", expiresAt: "x" };
            },
        } as any,
        accountStore,
    );
    const req = Readable.from([JSON.stringify({ delivery: "manual" })]);
    Object.assign(req, {
        method: "POST",
        headers: {
            authorization: `Bearer ${founderToken}`,
            "content-type": "application/json",
        },
    });
    const res = makeResponse();

    await route(
        req as any,
        res,
        new URL("http://localhost/api/v1/registration/tokens"),
    );

    assert.equal(res.status, 403);
    assert.equal(issued, false);
});

test("invite endpoint returns inviter details for valid token", async () => {
    const route = createRegistrationRoutes(
        {
            isInviteEnabled() {
                return true;
            },
            async listInvites() {
                return [];
            },
            async issueInvite() {
                return { tokenId: "t", inviteUrl: "u", expiresAt: "x" };
            },
            async revokeInvite() {
                return true;
            },
            async resolveInvite() {
                return {
                    id: "token-1",
                    inviterAccountId: "founder-user",
                    inviterDisplayName: "Founder Name",
                    inviteeEmail: "invitee@example.com",
                    expiresAt: new Date(Date.now() + 1000).toISOString(),
                };
            },
            async redeemInvite() {
                return { createdAccountId: "x", inviterAccountId: "y" };
            },
        } as any,
        accountStore,
    );

    const res = makeResponse();
    const handled = await route(
        { method: "GET", headers: {} } as any,
        res,
        new URL("http://localhost/api/v1/registration/invite?token=a.b"),
    );
    assert.equal(handled, true);
    assert.equal(res.status, 200);
    assert.match(res.payload, /Founder Name/);
});

test("invite endpoint returns invite_disabled when invite adapter is disabled", async () => {
    const route = createRegistrationRoutes(
        {
            isInviteEnabled() {
                return false;
            },
        } as any,
        accountStore,
    );

    const res = makeResponse();
    const handled = await route(
        { method: "GET", headers: {} } as any,
        res,
        new URL("http://localhost/api/v1/registration/invite?token=a.b"),
    );
    assert.equal(handled, true);
    assert.equal(res.status, 409);
    assert.match(res.payload, /invite_disabled/);
});

test("issue invite returns 409 when email is already registered", async () => {
    const route = createRegistrationRoutes(
        {
            isInviteEnabled() {
                return true;
            },
            async listInvites() {
                return [];
            },
            async issueInvite() {
                throw new Error("email_taken");
            },
            async revokeInvite() {
                return true;
            },
            async resolveInvite() {
                return null;
            },
            async redeemInvite() {
                return { createdAccountId: "x", inviterAccountId: "y" };
            },
        } as any,
        accountStore,
    );

    const res = makeResponse();
    const handled = await route(
        {
            method: "POST",
            headers: { authorization: `Bearer ${adminToken}` },
            [Symbol.asyncIterator]: async function* () {
                yield Buffer.from('{"email":"taken@example.com"}');
            },
        } as any,
        res,
        new URL("http://localhost/api/v1/registration/tokens"),
    );

    assert.equal(handled, true);
    assert.equal(res.status, 409);
    assert.match(res.payload, /email_taken/);
});

test("GET /register does not redirect authenticated users to dashboard", async () => {
    const route = createRegistrationPageRoutes();
    const token = issueAccessToken("reg-authed-user", "user", 60);
    let status = 0;
    let location = "";

    const handled = await route(
        {
            method: "GET",
            headers: { cookie: `cognis_access_token=${token}` },
        } as any,
        {
            setHeader() {},
            writeHead(code: number, headers: Record<string, string>) {
                status = code;
                location = headers?.location ?? "";
            },
            end() {},
        } as any,
        new URL("http://localhost/register"),
    );

    assert.equal(handled, true);
    assert.notEqual(status, 302);
    assert.notEqual(location, "/dashboard");
});

test("GET /register serves the registration page to unauthenticated visitors", async () => {
    const route = createRegistrationPageRoutes();
    let status = 0;

    const handled = await route(
        { method: "GET", headers: {} } as any,
        {
            setHeader() {},
            writeHead(code: number) {
                status = code;
            },
            end() {},
        } as any,
        new URL("http://localhost/register"),
    );

    assert.equal(handled, true);
    assert.notEqual(
        status,
        302,
        "unauthenticated user should not be redirected",
    );
});

test("signup username checks respect public and invite policy and do not redeem invitations", async () => {
    let publicEnabled = false;
    const checks: string[] = [];
    const systemCtx = createCtx();
    const capabilities = new CapabilityStore();
    capabilities.contribute("system:ctx", systemCtx);
    capabilities.contribute(
        "auth:checkRegistrationUsername",
        async (username: string) => {
            checks.push(username);
            return username === "taken" ? "username_taken" : null;
        },
    );
    const route = await runBootstrapScope(
        systemCtx,
        "gateway:registration",
        async () =>
            registerRegistrationPreflight({
                ctx: { capabilities, flow: systemCtx.flow },
                gateway: {
                    isPublicEnabled: () => publicEnabled,
                    isInviteEnabled: () => true,
                    resolveInvite: async (token: string) =>
                        token === "valid"
                            ? {
                                  id: "fixture",
                                  inviterAccountId: "founder-user",
                                  inviterDisplayName: "Fixture Founder",
                                  inviteeEmail: "",
                                  expiresAt: "2099-01-01T00:00:00.000Z",
                              }
                            : null,
                },
                accountStore,
                isGatewayEnabled: () => true,
            }),
    );
    assert.equal(
        systemCtx.flow.extend(
            REGISTRATION_PREFLIGHT_FLOW,
            "authorizeRegistration",
            { id: "fixture:authorizeRegistration" },
            ({ input }) =>
                (input as { username: string }).username === "denied"
                    ? "registrations_disabled"
                    : null,
        ),
        true,
    );
    assert.equal(
        systemCtx.flow.extend(
            REGISTRATION_PREFLIGHT_FLOW,
            "validateUsername",
            { id: "fixture:validateUsername" },
            ({ input }) =>
                (input as { username: string }).username === "reserved"
                    ? "username_invalid"
                    : null,
        ),
        true,
    );
    async function check(body: object) {
        const request = Object.assign(
            Readable.from([Buffer.from(JSON.stringify(body))]),
            {
                headers: {},
                method: "POST",
            },
        );
        const response = makeResponse();
        assert.equal(
            await route(
                request as any,
                response,
                new URL("http://localhost/api/v1/registration/check"),
            ),
            true,
        );
        return response;
    }
    assert.equal((await check({ username: "taken" })).status, 403);
    assert.equal(
        (await check({ username: "taken", token: "invalid" })).status,
        400,
    );
    assert.deepEqual(checks, []);
    const invited = await check({ username: "taken", token: "valid" });
    assert.equal(invited.status, 409);
    assert.equal(JSON.parse(invited.payload).error.code, "username_taken");
    publicEnabled = true;
    assert.equal((await check({ username: "available" })).status, 204);
    assert.equal((await check({ username: "denied" })).status, 403);
    const reserved = await check({ username: "reserved" });
    assert.equal(reserved.status, 400);
    assert.equal(JSON.parse(reserved.payload).error.code, "username_invalid");
    assert.deepEqual(checks, ["taken", "available", "reserved"]);

    capabilities.remove("auth:checkRegistrationUsername");
    const unavailable = await check({ username: "available" });
    assert.equal(unavailable.status, 503);
    assert.equal(
        JSON.parse(unavailable.payload).error.code,
        "username_check_unavailable",
    );
});

test("polling an email invitation returns the same token and never creates another", async (context) => {
    const gate = Promise.withResolvers<void>();
    let invites = 0;
    const route = createRegistrationRoutes(
        {
            isInviteEnabled: () => true,
            issueInvite: async () => {
                invites++;
                await gate.promise;
                return {
                    tokenId: "one",
                    inviteUrl: "private",
                    expiresAt: "later",
                    registrationToken: "secret",
                };
            },
        } as unknown as Parameters<typeof createRegistrationRoutes>[0],
        accountStore,
    );
    const request = async (
        body: Record<string, unknown>,
        token = adminToken,
    ) => {
        const req = Object.assign(
            Readable.from([Buffer.from(JSON.stringify(body))]),
            {
                method: "POST",
                headers: {
                    authorization: "Bearer " + token,
                    prefer: "respond-async",
                },
            },
        );
        const res = makeResponse();
        await route(
            req as unknown as Parameters<typeof route>[0],
            res,
            new URL("http://localhost/api/v1/registration/tokens"),
        );
        return { status: res.status, ...JSON.parse(res.payload) };
    };
    context.mock.timers.enable({ apis: ["setTimeout"] });
    const pending = request({ email: "person@example.test" });
    await new Promise<void>((resolve) => setImmediate(resolve));
    context.mock.timers.tick(10000);
    const first = await pending;
    assert.equal(first.status, 202);
    assert.deepEqual(Object.keys(first.data), ["operationId"]);
    assert.equal((await request(first.data, founderToken)).status, 404);
    gate.resolve();
    const finished = await request(first.data);
    assert.equal(finished.status, 201);
    assert.equal(finished.data.tokenId, "one");
    assert.deepEqual((await request(first.data)).data, finished.data);
    assert.equal(invites, 1);
});

test("owners opt into individual SSO registrations independently of public signup", async () => {
    const db = new PolicyExecutor();
    const gateway = new CoreRegistrationGateway(db);
    await gateway.ensureSchema();
    const providers = [
        { id: "first", name: "First", sso: true },
        { id: "second", name: "Second", sso: true },
        { id: "credential", name: "Credential", sso: false },
    ];
    const list = () => providers;
    const route = createRegistrationRoutes(
        gateway,
        accountStore,
        undefined,
        undefined,
        undefined,
        undefined,
        list,
    );
    const owner = issueAccessToken("owner-user", "owner", 60);
    async function policy(token: string, selected?: string[]) {
        const request = Readable.from(
            selected ? [JSON.stringify({ activeSsoProviders: selected })] : [],
        );
        Object.assign(request, {
            method: selected ? "PUT" : "GET",
            headers: {
                authorization: "Bearer " + token,
                "content-type": "application/json",
            },
        });
        const response = makeResponse();
        await route(
            request as IncomingMessage,
            response,
            new URL("http://localhost/api/v1/registration/policy"),
        );
        return response;
    }
    const data = JSON.parse((await policy(adminToken)).payload).data;
    assert.deepEqual(data.ssoProviders, providers.slice(0, 2));
    assert.deepEqual(data.activeSsoProviders, []);
    assert.equal((await policy(adminToken, ["first"])).status, 403);
    assert.equal((await policy(owner, ["credential"])).status, 400);
    assert.equal((await policy(owner, ["unknown"])).status, 400);
    assert.equal((await policy(owner, ["first"])).status, 200);
    const restored = new CoreRegistrationGateway(db);
    await restored.ensureSchema();
    const authorize = (providerId: string) =>
        authorizeAccountCreation(restored, true, { providerId }, list);
    assert.equal((await authorize("first")).authorized, true);
    assert.equal((await authorize("second")).authorized, false);
    assert.equal(
        (
            await authorizeAccountCreation(
                restored,
                false,
                { providerId: "first" },
                list,
            )
        ).authorized,
        false,
    );
    providers.shift();
    assert.equal((await authorize("first")).authorized, false);
    assert.equal((await policy(owner, ["first"])).status, 400);
});
