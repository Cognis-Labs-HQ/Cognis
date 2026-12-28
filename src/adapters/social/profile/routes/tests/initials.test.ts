import test from "node:test";
import assert from "node:assert/strict";
import { VolatileProfileStore } from "../../store-contract.js";
import { createProfileRoutes } from "../index.js";
import { issueAccessToken } from "../../../../../gateways/auth/access-tokens.js";
import { createDefaultRouteContext } from "../../../../../api/reuse/route-context.js";
import { makeRequest, setupUser } from "./route-fixtures.js";

test("avatar lookups require visibility, including verified community guests", async () => {
    const store = new VolatileProfileStore();
    await setupUser(store, "viewer", "community");
    await setupUser(store, "target", "community");
    const token = issueAccessToken("viewer", "user", 60);
    let guest = false;
    const context = createDefaultRouteContext({
        getCapability: <T>(id: string) =>
            (id === "share:getGuestClaims"
                ? async () => (guest ? { purpose: "share" } : null)
                : undefined) as T,
    });
    const route = createProfileRoutes(
        store,
        undefined,
        undefined,
        undefined,
        undefined,
        context,
    );
    async function lookup(credential: string | null, expectedStatus = 200) {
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
