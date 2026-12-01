import assert from "node:assert/strict";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import test from "node:test";
import { CapabilityStore, createCtx, hasMinRole } from "@cognis/core";
import type { DatabaseExecutor } from "../../../../../gateways/db/reuse/db-executor.js";
import type { RouteContext } from "../../../../../api/reuse/route-context.js";
import type { SocialMessagesProfileStore } from "../../profile-store-contract.js";
import { createMessagesRoutes } from "../../routes/index.js";
import { DatabaseMessagesStore } from "../../store.js";

function unexpectedCall(): never {
    throw new Error("Unexpected access-boundary fixture operation");
}

function fixture(
    guestAuthorized: boolean,
    existingMember = false,
    hasGuestProfiles = true,
) {
    let messageReads = 0;
    let profileReads = 0;
    const executor: DatabaseExecutor = {
        ensureTable: unexpectedCall,
        transaction: (callback) => callback(executor),
        async executeCommand(command) {
            assert.equal(command.option, "SELECT");
            if (command.option !== "SELECT") return unexpectedCall();
            if (command.table === "chatrooms") {
                return {
                    rows: [
                        {
                            id: "room",
                            kind: "group",
                            created_by: "owner",
                            created_at: "",
                            updated_at: "",
                        },
                    ],
                };
            }
            if (
                command.table === "chatroom_members" ||
                command.table === "chat_message_requests"
            ) {
                return {
                    rows:
                        existingMember && command.table === "chatroom_members"
                            ? [
                                  {
                                      chatroom_id: "room",
                                      account_id: "visitor",
                                      role: "member",
                                  },
                              ]
                            : [],
                };
            }
            if (command.table === "chat_messages") {
                messageReads++;
                return {
                    rows: [
                        {
                            id: "message",
                            chatroom_id: "room",
                            sender_id: "share:grant:guest-sender",
                            ciphertext: "ciphertext",
                            iv: "iv",
                            auth_tag: "tag",
                            content_type: "text/plain",
                            created_at: "",
                        },
                    ],
                };
            }
            if (command.table === "chat_message_reactions") return { rows: [] };
            return unexpectedCall();
        },
    };
    const capabilities = new CapabilityStore();
    if (guestAuthorized || existingMember) {
        capabilities.contribute("share:getGuestClaims", async () => ({
            sub: "visitor",
            role: "user",
            purpose: "share",
        }));
        capabilities.contribute(
            "social:messages:authorizeExternalRoomAccess",
            async () => ({ external: true, authorized: guestAuthorized }),
        );
    }
    if (hasGuestProfiles)
        capabilities.contribute(
            "share:getGuestProfileForSubject",
            async (subject: string) => {
                assert.equal(subject, "share:grant:guest-sender");
                profileReads++;
                return { displayName: "Guest", avatarKey: "guest-avatar" };
            },
        );
    const routeContext: RouteContext = {
        requireAuth: () => ({
            sub: "visitor",
            role: "user",
            purpose: "session",
        }),
        getAuthClaims: unexpectedCall,
        requireRoleAccess: unexpectedCall,
        canAccessUserData: unexpectedCall,
        hasMinRole,
        getCookieSession: unexpectedCall,
        setPageSecurityHeaders: unexpectedCall,
        lookupAccessToken: unexpectedCall,
        revokeAccessTokensForSubject: unexpectedCall,
        getCapability: (id) => capabilities.get(id),
        requireCapability: (id) => {
            const value = capabilities.get(id);
            if (value === undefined)
                throw new Error(`Missing capability: ${id}`);
            return capabilities.get(id)!;
        },
        flow: createCtx().flow,
    };
    const profileStore: SocialMessagesProfileStore = {
        getProfile: unexpectedCall,
        getProfileByHandle: unexpectedCall,
        searchProfiles: unexpectedCall,
        isBlocked: unexpectedCall,
        isFollowing: unexpectedCall,
    };
    const route = createMessagesRoutes({
        messagesStore: new DatabaseMessagesStore(executor),
        profileStore,
        dispatch: null,
        isAdapterEnabled: () => true,
        routeContext,
    });
    async function invoke(method: string, suffix: string) {
        const request = new IncomingMessage(new Socket());
        request.method = method;
        request.push(null);
        const response = new ServerResponse(request);
        let body: string | undefined;
        response.end = (chunk?: unknown) => {
            body = typeof chunk === "string" ? chunk : undefined;
            return response;
        };
        await route(
            request,
            response,
            new URL(
                `http://localhost/api/v1/social/messages/rooms/room/${suffix}`,
            ),
        );
        return {
            statusCode: response.statusCode,
            data: body && JSON.parse(body).data,
        };
    }
    return {
        invoke,
        messageReads: () => messageReads,
        profileReads: () => profileReads,
    };
}

for (const guestAuthorized of [false, true]) {
    for (const [method, suffix] of [
        ["POST", "members"],
        ["DELETE", "members/owner"],
    ]) {
        test(`${guestAuthorized ? "authorized guest" : "nonmember"} cannot mutate room membership through ${method}`, async () => {
            const harness = fixture(guestAuthorized);
            const response = await harness.invoke(method, suffix);
            assert.equal(response.statusCode, 403);
            assert.equal(harness.messageReads(), 0);
            assert.equal(harness.profileReads(), 0);
        });
    }
}

test("only authorized room readers can resolve stored guest sender metadata", async () => {
    const outsider = fixture(false);
    assert.equal((await outsider.invoke("GET", "messages")).statusCode, 403);
    assert.equal(outsider.messageReads(), 0);
    const guest = fixture(true);
    const response = await guest.invoke("GET", "messages");
    assert.equal(response.statusCode, 200);
    assert.equal(guest.messageReads(), 1);
    assert.equal(guest.profileReads(), 1);
    assert.equal(response.data[0].senderDisplayName, "Guest");
    assert.equal(response.data[0].senderAvatarKey, "guest-avatar");
});

test("an unavailable guest display provider does not block authorized room reads", async () => {
    const guest = fixture(true, false, false);
    const response = await guest.invoke("GET", "messages");
    assert.equal(response.statusCode, 200);
    assert.equal(response.data[0].senderDisplayName, null);
});

test("guest credential cannot fall back to existing account membership after scope denial", async () => {
    const state = fixture(false, true);
    assert.equal((await state.invoke("GET", "messages")).statusCode, 403);
    assert.equal(state.messageReads(), 0);
});
