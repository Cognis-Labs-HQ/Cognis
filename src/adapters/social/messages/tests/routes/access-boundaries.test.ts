import assert from "node:assert/strict";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import test from "node:test";
import { createCtx, hasMinRole } from "@cognis/core";
import type { DatabaseExecutor } from "../../../../../gateways/db/reuse/db-executor.js";
import type { RouteContext } from "../../../../../api/reuse/route-context.js";
import type { SocialMessagesProfileStore } from "../../profile-store-contract.js";
import { createMessagesRoutes } from "../../routes/index.js";
import { DatabaseMessagesStore } from "../../store.js";

function unexpectedCall(): never {
    throw new Error("Unexpected access-boundary fixture operation");
}

function fixture({ isMember = false, isSession = true } = {}) {
    let messageReads = 0;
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
                        isMember && command.table === "chatroom_members"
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
                            sender_id: "former-member",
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
    const routeContext: RouteContext = {
        requireAuth: () => ({
            sub: "visitor",
            role: "user",
            purpose: isSession ? "session" : undefined,
        }),
        getAuthClaims: unexpectedCall,
        requireRoleAccess: unexpectedCall,
        canAccessUserData: unexpectedCall,
        hasMinRole,
        getCookieSession: unexpectedCall,
        setPageSecurityHeaders: unexpectedCall,
        lookupAccessToken: unexpectedCall,
        revokeAccessTokensForSubject: unexpectedCall,
        getCapability: () => undefined,
        requireCapability: unexpectedCall,
        flow: createCtx().flow,
    };
    const profileStore: SocialMessagesProfileStore = {
        getProfile: async () => null,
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
    return { invoke, messageReads: () => messageReads };
}

for (const [method, suffix] of [
    ["GET", "messages"],
    ["POST", "messages"],
    ["POST", "key-contribution"],
    ["POST", "key-contribution/acknowledge"],
    ["POST", "members"],
    ["DELETE", "members/owner"],
]) {
    test(`room ${method} ${suffix} requires both a session and membership`, async () => {
        for (const harness of [
            fixture(),
            fixture({ isMember: true, isSession: false }),
        ]) {
            const response = await harness.invoke(method, suffix);
            assert.equal(response.statusCode, 403);
            assert.equal(harness.messageReads(), 0);
        }
    });
}

test("members can read room history when an old sender has no profile", async () => {
    const harness = fixture({ isMember: true });
    const response = await harness.invoke("GET", "messages");
    assert.equal(response.statusCode, 200);
    assert.equal(harness.messageReads(), 1);
    assert.equal(response.data[0].senderId, "former-member");
    assert.equal(response.data[0].senderDisplayName, null);
});
