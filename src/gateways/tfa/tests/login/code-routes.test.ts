import assert from "node:assert/strict";
import test from "node:test";
import { CapabilityStore, createCtx, runBootstrapScope } from "@cognis/core";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { createLoginCodeRoutes } from "../../bootstrap/login-code-routes.js";
import { CoreTfaGateway } from "../../gateway.js";
import {
    createStoreMock,
    createAdapterMock,
} from "../reuse/gateway-fixture.js";

test("admin login code issuing resolves one enrolled account and denies unauthorized targets", async () => {
    const capabilities = new CapabilityStore();
    const root = createCtx();
    capabilities.contribute("system:ctx", root);
    const store = createStoreMock();
    const gateway = new CoreTfaGateway(store);
    const normal = createAdapterMock();
    gateway.registerAdapter(normal);
    await gateway.enableAdapter(normal.id);
    const generated: string[] = [];
    const adapter = {
        ...normal,
        id: "test-code",
        getLoginState: async () => ({}),
        generateLoginCode: async (accountId: string) => {
            generated.push(accountId);
            return {
                code: "synthetic-private-code",
                expiresAt: "2027-01-01T00:00:00.000Z",
            };
        },
    };
    gateway.registerAdapter(adapter);
    await gateway.enableAdapter(adapter.id);
    await store.upsertUserMethod({
        accountId: "alice-id",
        methodId: normal.id,
        enabled: true,
        sortOrder: 0,
        state: {},
    });
    await store.upsertUserMethod({
        accountId: "peer-id",
        methodId: normal.id,
        enabled: true,
        sortOrder: 0,
        state: {},
    });
    const claims = { sub: "admin-id", role: "admin", setupPending: false };
    capabilities.contribute(
        "auth:requireAuth",
        (_req: IncomingMessage, res: ServerResponse) => {
            if (claims.role === "user") {
                res.writeHead(403);
                res.end(JSON.stringify({ error: { code: "forbidden" } }));
                return null;
            }
            return claims;
        },
    );
    capabilities.contribute("auth:accountStore", {
        list: async () => [
            {
                accountId: "alice-id",
                username: "Alice",
                enabled: true,
                isFounder: false,
                role: "user",
            },
            {
                accountId: "peer-id",
                username: "Peer",
                enabled: true,
                isFounder: false,
                role: "admin",
            },
            {
                accountId: "admin-id",
                username: "Self",
                enabled: true,
                isFounder: false,
                role: "admin",
            },
            {
                accountId: "no-tfa",
                username: "NoTfa",
                enabled: true,
                isFounder: false,
                role: "user",
            },
            {
                accountId: "disabled-id",
                username: "Disabled",
                enabled: false,
                isFounder: false,
                role: "user",
            },
        ],
    });
    const logs: unknown[] = [];
    const route = await runBootstrapScope(root, "gateway:tfa", async () =>
        createLoginCodeRoutes(gateway, capabilities, (...args) => {
            logs.push(args);
        }),
    );
    await assert.rejects(
        root.flow.run("tfa:generateLoginCode", {
            actorId: "owner-id",
            role: "owner",
            target: "Alice",
            methodId: "test-code",
        }),
        /forbidden/,
    );
    async function request(target: string) {
        const url = new URL(
            `http://localhost/api/v1/tfa/admin/users/${target}/methods/test-code/code`,
        );
        const req = new IncomingMessage(new Socket());
        req.method = "POST";
        const res = new ServerResponse(req);
        let body = "";
        res.end = (chunk?: unknown) => {
            body = String(chunk ?? "");
            return res;
        };
        assert.equal(await route(req, res, url), true);
        return {
            status: res.statusCode,
            headers: res.getHeaders(),
            body: JSON.parse(body),
        };
    }
    const success = await request("Alice");
    assert.equal(success.status, 201);
    assert.equal(success.body.data.code, "synthetic-private-code");
    assert.equal(success.body.data.accountId, "alice-id");
    assert.equal(success.headers["cache-control"], "no-store");
    assert.equal((await request("Peer")).status, 403);
    assert.equal((await request("Self")).status, 403);
    assert.equal((await request("NoTfa")).status, 409);
    assert.equal((await request("Disabled")).status, 404);
    assert.equal((await request("unknown")).status, 404);
    claims.setupPending = true;
    assert.equal((await request("Alice")).status, 403);
    claims.setupPending = false;
    claims.role = "user";
    assert.equal((await request("Alice")).status, 403);
    claims.role = "owner";
    claims.sub = "owner-id";
    assert.equal((await request("Peer")).status, 201);
    await gateway.disableAdapter(adapter.id);
    assert.equal((await request("Alice")).status, 503);
    assert.deepEqual(generated, ["alice-id", "peer-id"]);
    assert.ok(!JSON.stringify(logs).includes("synthetic-private-code"));
});
