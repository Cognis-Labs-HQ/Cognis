import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout } from "node:timers/promises";
import {
    createAuthContext,
    dispatchRoute,
    RequestRecorder,
    ResponseRecorder,
} from "../../../api/tests/reuse/route-test-helpers.js";
import { encryptPayload } from "../../../api/reuse/crypto.js";
import { registerMessagesShareLinks } from "../../../adapters/social/messages/share-links.js";
import { createHost } from "./reuse/grant-host.js";

const roomId = "planning";
const authoredMessageId = "author-message";
const otherMessageId = "other-message";
const claims = new Map([
    ["author-token", { sub: "author", role: "admin", purpose: "session" }],
    ["other-token", { sub: "other", role: "user", purpose: "session" }],
    ["viewer-token", { sub: "viewer", role: "user", purpose: "session" }],
    [
        "onboarding-token",
        { sub: "author", role: "user", purpose: "onboarding" },
    ],
]);

async function setupSharing(context) {
    const host = await createHost(context, ({ capabilities }) => {
        capabilities.remove(
            "auth:routeContext",
            capabilities.require("auth:routeContext"),
        );
        capabilities.contribute("auth:routeContext", createAuthContext(claims));
        capabilities.contribute(
            "auth:issueAccessToken",
            () => "scoped-guest-credential",
        );
    });
    const key = await crypto.subtle.generateKey(
        { name: "AES-GCM", length: 256 },
        true,
        ["encrypt", "decrypt"],
    );
    const keyHex = Buffer.from(
        await crypto.subtle.exportKey("raw", key),
    ).toString("hex");
    const members = [
        { accountId: "author", archived: false },
        { accountId: "other", archived: false },
    ];
    const messages = new Map();
    async function appendMessage(messageId, senderId, text) {
        messages.set(messageId, {
            ...(await encryptPayload(key, text)),
            id: messageId,
            chatroomId: roomId,
            senderId,
            authTag: "",
            contentType: "text/plain",
            createdAt: new Date(
                Date.UTC(2026, 11, 1, 0, messages.size),
            ).toISOString(),
        });
    }
    await appendMessage(authoredMessageId, "author", "<b>Just my message</b>");
    await appendMessage(otherMessageId, "other", "Other member’s message");

    registerMessagesShareLinks(
        host.root.flow,
        {
            getRoom: async (requestedRoom) =>
                requestedRoom === roomId
                    ? { id: roomId, title: "Planning" }
                    : null,
            getMember: async (requestedRoom, accountId) =>
                requestedRoom === roomId
                    ? (members.find(
                          (member) => member.accountId === accountId,
                      ) ?? null)
                    : null,
            listMembers: async () => members,
            getMessage: async (messageId) => messages.get(messageId) ?? null,
            listMessages: async () => [...messages.values()].reverse(),
            getPendingRoomMessageRequest: async () => null,
            getUnwrappedRoomKey: async () => keyHex,
        },
        { getProfile: async () => ({ displayName: "Share requester" }) },
    );

    return {
        ...host,
        appendMessage,
        mint: (
            resourceType,
            resourceId,
            credential = "author-token",
            overrides = {},
        ) =>
            host.dispatch("POST", credential, "/api/v1/share/tokens", {
                resourceType,
                resourceId,
                shareMethod: "link",
                grantedCapabilities: ["messages:read"],
                ...overrides,
            }),
        resolve: (share, credential = "") => {
            const token = share.shareUrl.split("/").at(-1);
            return host.dispatch(
                "GET",
                credential,
                `/api/v1/share/resolve/${token}`,
            );
        },
    };
}

test("a sender's link exposes just that message to visitors and signed-in nonmembers", async (context) => {
    const sharing = await setupSharing(context);
    const minted = await sharing.mint("messages-message", authoredMessageId);
    assert.equal(minted.statusCode, 200, JSON.stringify(minted.body));
    for (const credential of ["", "viewer-token"]) {
        const result = await sharing.resolve(minted.body.data, credential);
        assert.equal(result.statusCode, 200);
        assert.deepEqual(
            result.body.data.payload.messages.map((message) => message.text),
            ["<b>Just my message</b>"],
        );
        assert.equal(result.body.data.directAccess, Boolean(credential));
        assert.equal(
            result.body.data.guestAccessToken,
            credential ? "" : "scoped-guest-credential",
        );
        assert.match(
            result.body.data.page.mountScriptUrl,
            /\/shared-content\.js$/,
        );
        assert.doesNotMatch(
            JSON.stringify(result.body.data.payload),
            /ciphertext|roomId|Other member/,
        );
    }

    const statusUrl = new URL(
        `http://localhost/api/v1/share/status/${minted.body.data.id}`,
    );
    const linkToken = minted.body.data.shareUrl.split("/").at(-1);
    async function checkSignedInStatus(proof) {
        const request = new RequestRecorder({
            method: "GET",
            token: "viewer-token",
            headers: { "x-cognis-share-token": proof },
        });
        const response = new ResponseRecorder();
        await dispatchRoute(sharing.routes, request, response, statusUrl);
        return response.statusCode;
    }
    assert.equal(await checkSignedInStatus("wrong-secret"), 403);
    assert.equal(await checkSignedInStatus(linkToken), 200);

    const revoked = await sharing.dispatch(
        "DELETE",
        "author-token",
        `/api/v1/share/tokens/${minted.body.data.id}`,
    );
    assert.equal(revoked.statusCode, 200);
    assert.equal((await sharing.resolve(minted.body.data)).statusCode, 404);
    assert.equal(await checkSignedInStatus(linkToken), 404);
});

test("nobody can mint an individual link to another sender's message", async (context) => {
    const sharing = await setupSharing(context);
    for (const [messageId, credential, options] of [
        [otherMessageId, "author-token", {}],
        [authoredMessageId, "onboarding-token", {}],
        [authoredMessageId, "viewer-token", {}],
        [authoredMessageId, "author-token", { shareMethod: "user" }],
        [
            authoredMessageId,
            "author-token",
            { grantedCapabilities: ["messages:read", "chat:write"] },
        ],
    ]) {
        const result = await sharing.mint(
            "messages-message",
            messageId,
            credential,
            options,
        );
        assert.ok(result.statusCode >= 400, JSON.stringify(result.body));
    }
    assert.deepEqual(sharing.database.tables.get("share_tokens"), []);
});

async function waitForRoomApproval(sharing) {
    for (let attempt = 0; attempt < 20; attempt++) {
        const pending = await sharing.dispatch(
            "GET",
            "other-token",
            "/api/v1/share/approvals/pending",
        );
        const approval = pending.body?.data[0];
        if (approval) return approval;
        await setTimeout(10);
    }
    assert.fail("room approver did not receive a request");
}

test("a room link waits for approval and exposes only the original snapshot", async (context) => {
    const sharing = await setupSharing(context);
    const pendingMint = sharing.mint("messages-room", roomId);
    const approval = await waitForRoomApproval(sharing);
    assert.equal(approval.requiresExplicitApproval, true);
    assert.equal(approval.target, "Planning");
    assert.deepEqual(sharing.database.tables.get("share_tokens"), []);
    await sharing.appendMessage(
        "future-message",
        "other",
        "Sent after approval was requested",
    );
    const response = await sharing.dispatch(
        "POST",
        "other-token",
        `/api/v1/share/approvals/${approval.id}/respond`,
        { decision: "approved" },
    );
    assert.equal(response.statusCode, 200);
    const minted = await pendingMint;
    assert.equal(minted.statusCode, 200, JSON.stringify(minted.body));
    const resolved = await sharing.resolve(minted.body.data, "viewer-token");
    assert.equal(resolved.statusCode, 200);
    assert.deepEqual(
        resolved.body.data.payload.messages.map((message) => message.text),
        ["<b>Just my message</b>", "Other member’s message"],
    );
});

test("declined and expired room requests issue no link", async (context) => {
    const sharing = await setupSharing(context);
    for (const decision of ["declined", "expired"]) {
        const pendingMint = sharing.mint("messages-room", roomId);
        const approval = await waitForRoomApproval(sharing);
        if (decision === "declined") {
            const response = await sharing.dispatch(
                "POST",
                "other-token",
                `/api/v1/share/approvals/${approval.id}/respond`,
                { decision },
            );
            assert.equal(response.statusCode, 200);
        } else {
            sharing.database.tables
                .get("share_approval_requests")
                .find((row) => row.id === approval.id).expires_at =
                "2020-01-01T00:00:00.000Z";
        }
        assert.equal((await pendingMint).statusCode, 403);
        assert.deepEqual(sharing.database.tables.get("share_tokens"), []);
    }
});
