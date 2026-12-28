import test from "node:test";
import assert from "node:assert/strict";
import { VolatileProfileStore } from "../../store-contract.js";
import { createProfileRoutes } from "../index.js";
import { createCtx, runBootstrapScope } from "@cognis/core";
import { avatarReadFlow, registerAvatarReadFlow } from "../visibility.js";
import { createDefaultRouteContext } from "../../../../../api/reuse/route-context.js";
import { makeRequest, setupUser } from "./route-fixtures.js";

test("avatar lookups require visibility, including verified community guests", async () => {
    const store = new VolatileProfileStore();
    await setupUser(store, "viewer", "community");
    await setupUser(store, "target", "community");
    const token = "viewer-fixture";
    const runtime = createCtx();
    const stages: string[] = [];
    await runBootstrapScope(runtime, "adapter:social:profile", async () =>
        registerAvatarReadFlow(runtime),
    );
    for (const stage of ["authenticate", "lookup", "authorize", "project"]) {
        assert.ok(
            runtime.flow.extend(
                avatarReadFlow,
                stage,
                { id: "observer" },
                ({ stageId }) => stages.push(stageId),
            ),
        );
    }
    let guest = false;
    const context = createDefaultRouteContext({
        flow: runtime.flow,
        getCapability: <T>(id: string) =>
            (id === "share:getGuestClaims"
                ? async () => (guest ? { purpose: "share" } : null)
                : undefined) as T,
    });
    context.getAuthClaims = (req) =>
        req.headers.authorization === "Bearer " + token
            ? { sub: "viewer", role: "user" }
            : null;
    context.requireAuth = (req, res, role) => {
        assert.equal(role, "user");
        const claims = context.getAuthClaims(req);
        if (!claims) {
            res.writeHead(401);
            res.end(JSON.stringify({ data: null }));
        }
        return claims;
    };
    const route = createProfileRoutes(
        store,
        undefined,
        undefined,
        undefined,
        undefined,
        context,
    );
    async function lookup(credential: string | null, expectedStatus = 200) {
        stages.length = 0;
        let status = 0;
        let body = "";
        await route(
            makeRequest("GET", credential),
            {
                writeHead(code: number) {
                    status = code;
                },
                end(value: string) {
                    body = value;
                },
            } as any,
            new URL("http://localhost/api/v1/social/users/target/avatar"),
        );
        assert.equal(status, expectedStatus);
        assert.deepEqual(stages, [
            "authenticate",
            "lookup",
            "authorize",
            "project",
        ]);
        return JSON.parse(body).data;
    }
    await lookup(null, 401);
    guest = true;
    assert.deepEqual(await lookup(null), {
        handle: "target",
        displayName: "target",
        avatarKey: null,
    });
    await store.updateProfile("target", { visibility: "friends" });
    assert.equal(await lookup(null), null);
    assert.equal(await lookup(token), null);
    await store.follow("target", "viewer");
    await store.follow("viewer", "target");
    assert.equal((await lookup(token)).handle, "target");
    await store.block("target", "viewer");
    assert.equal(await lookup(token), null);
    await store.updateProfile("target", { visibility: "hidden" });
    assert.equal(await lookup(null), null);
});
