import assert from "node:assert/strict";
import test from "node:test";
import { createHost } from "./reuse/grant-host.js";
import { LiveAccountAccess } from "../gateway/live-account-access.js";

test("live account admission requires verified resolution, current credential and unchanged Share record", async (context) => {
    const credentials = new Map([
        [
            "account",
            {
                sub: "recipient",
                purpose: "session",
                role: "user",
                setupPending: false,
            },
        ],
        [
            "other",
            {
                sub: "other",
                purpose: "session",
                role: "user",
                setupPending: false,
            },
        ],
        [
            "guest",
            {
                sub: "recipient",
                purpose: "share",
                role: "user",
                setupPending: false,
            },
        ],
    ]);
    const host = await createHost(context, ({ capabilities }) => {
        capabilities.contribute(
            "auth:readCredentialClaims",
            (request, purpose) => {
                const claims = credentials.get(request.headers.authorization);
                return claims?.purpose === purpose ? claims : null;
            },
        );
    });
    const share = await host.issue({
        metadata: { adapterId: "link" },
        accessControls: { recipients: [] },
        password: "Synthetic-password!",
    });
    const token = decodeURIComponent(
        new URL(share.shareUrl, "https://fixture.invalid").pathname
            .split("/")
            .at(-1),
    );
    host.root.flow.extend(
        "resolve-share-token",
        "resolve-resource",
        { id: "fixture:live" },
        ({ stageResults }) => {
            const record = stageResults["validate-token"]?.find(
                (result) => result?.valid,
            )?.tokenRecord;
            return record?.resourceType === "fixture"
                ? {
                      resolved: true,
                      resourceType: record.resourceType,
                      resourceId: record.resourceId,
                  }
                : null;
        },
    );
    host.root.flow.extend(
        "resolve-share-token",
        "check-access",
        { id: "fixture:account" },
        ({ input }) =>
            input.requesterClaims?.purpose === "session"
                ? { allowed: true, directAccess: true }
                : null,
    );
    host.root.flow.extend(
        "construct-share-page",
        "resolve-resource-renderer",
        { id: "fixture:live-renderer" },
        () => ({ mountScriptUrl: "/static/fixture.js", liveSession: true }),
    );
    const target = {
        shareId: share.id,
        resourceType: "fixture",
        resourceId: "resource-1",
        requiredCapability: "read",
    };
    const check = host.capabilities.require("share:liveAccount");
    const access = (authorization, requestTarget = target) =>
        check({ headers: { authorization } }, requestTarget);
    assert.deepEqual(await access("account"), { authorized: false });
    const resolve = (password) =>
        host.root.flow.run("resolve-share-token", {
            token,
            password,
            requesterClaims: credentials.get("account"),
            requirementResponses: {},
        });
    await resolve("wrong");
    assert.deepEqual(await access("account"), { authorized: false });
    const verified = await resolve("Synthetic-password!");
    assert.equal(
        verified.stageResults["issue-guest-token"][0].reason,
        "direct_access",
    );
    assert.deepEqual(await access("account"), {
        authorized: true,
        accountId: "recipient",
    });
    assert.deepEqual(await access("other"), { authorized: false });
    assert.deepEqual(await access("guest"), { authorized: false });
    assert.deepEqual(
        await access("account", { ...target, resourceId: "wrong" }),
        { authorized: false },
    );
    assert.deepEqual(
        await access("account", { ...target, requiredCapability: "write" }),
        { authorized: false },
    );
    const record = host.database.tables
        .get("share_tokens")
        .find((entry) => entry.id === share.id);
    record.password_hash = null;
    assert.deepEqual(await access("account"), { authorized: false });
    await resolve();
    assert.deepEqual(await access("account"), {
        authorized: true,
        accountId: "recipient",
    });
    assert.equal(
        await host.capabilities.require("share:deleteToken")({
            shareId: share.id,
            ownerAccountId: "owner",
        }),
        true,
    );
    assert.deepEqual(await access("account"), { authorized: false });
});

test("a recently resolved link cannot admit an account after the admission window", async () => {
    let now = 1000;
    const record = {
        id: "share-id",
        resourceType: "fixture",
        resourceId: "resource",
        ownerAccountId: "owner",
        tokenHash: "synthetic",
        passwordHash: null,
        updatedAt: "revision",
        expiresAt: "",
        accessControls: { recipients: [] },
        grantedCapabilities: ["read"],
        metadata: {},
    };
    const access = new LiveAccountAccess(
        async () => record,
        () => now,
    );
    const target = {
        shareId: record.id,
        resourceType: record.resourceType,
        resourceId: record.resourceId,
        requiredCapability: "read",
    };
    access.remember(record, "recipient");
    assert.equal(await access.authorize("recipient", target), true);
    now += 60_000;
    assert.equal(await access.authorize("recipient", target), false);
});
