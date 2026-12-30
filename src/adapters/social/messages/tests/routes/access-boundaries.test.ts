import assert from "node:assert/strict";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import test from "node:test";
import { createCtx, hasMinRole } from "@cognis/core";
import type { DatabaseExecutor } from "../../../../../gateways/db/reuse/db-executor.js";
import type { RouteContext } from "../../../../../api/reuse/route-context.js";
import type { SocialMessagesProfileStore } from "../../profile-store-contract.js";
import { createMessagesRoutes } from "../../routes/index.js";
import {
    externalRoomAccessFlow,
    externalRoomAuthorsFlow,
} from "../../routes/room/external-access.js";
import { DatabaseMessagesStore } from "../../store.js";

function unexpectedCall(): never {
    throw new Error("Unexpected access-boundary fixture operation");
}

function fixture({
    isMember = false,
    isSession = true,
    external = false,
    externalAuthor = false,
    externalSenderName = "",
} = {}) {
    let messageReads = 0;
    let keyReads = 0;
    const host = createCtx();
    host.registerFlow({ id: externalRoomAccessFlow, stages: ["authorize"] });
    if (externalAuthor) {
        host.registerFlow({ id: externalRoomAuthorsFlow, stages: ["resolve"] });
        host.flow.extend(
            externalRoomAuthorsFlow,
            "resolve",
            { id: "fixture:authors" },
            ({ input }) => {
                assert.deepEqual(input, {
                    roomId: "room",
                    source: {
                        sourceType: "fixture",
                        sourceId: "bound-resource",
                    },
                    subjects: ["former-member"],
                });
                return [
                    { subject: "former-member", displayName: "Guest #123456" },
                ];
            },
        );
    }
    host.flow.extend(
        externalRoomAccessFlow,
        "authorize",
        { id: "fixture:source" },
        ({ input }) => {
            const { request, operation } = input as {
                request: IncomingMessage;
                operation: "read" | "write";
            };
            if (
                request.headers.authorization !== "Bearer room-reader" ||
                operation !== "read"
            )
                return null;
            return {
                subject: "external-reader",
                sourceType: "fixture",
                sourceId: "bound-resource",
            };
        },
    );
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
                            source_type: "fixture",
                            source_id: "bound-resource",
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
                            external_sender_name: externalSenderName,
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
        requireAuth: (_request, response) => {
            if (external) {
                response.writeHead(401).end();
                return null;
            }
            return {
                sub: "visitor",
                role: "user",
                purpose: isSession ? "session" : undefined,
            };
        },
        getAuthClaims: () => null,
        requireRoleAccess: unexpectedCall,
        canAccessUserData: unexpectedCall,
        hasMinRole,
        getCookieSession: unexpectedCall,
        setPageSecurityHeaders: unexpectedCall,
        lookupAccessToken: unexpectedCall,
        revokeAccessTokensForSubject: unexpectedCall,
        getCapability: () => undefined,
        requireCapability: unexpectedCall,
        flow: host.flow,
    };
    const profileStore: SocialMessagesProfileStore = {
        getProfile: async () => null,
        getProfileByHandle: unexpectedCall,
        searchProfiles: unexpectedCall,
        isBlocked: unexpectedCall,
        isFollowing: unexpectedCall,
    };
    const messagesStore = new DatabaseMessagesStore(executor);
    messagesStore.getUnwrappedRoomKey = async (roomId) => {
        assert.equal(roomId, "room");
        keyReads++;
        return "fixture-key";
    };
    const route = createMessagesRoutes({
        messagesStore,
        profileStore,
        dispatch: null,
        isAdapterEnabled: () => true,
        routeContext,
        flow: host.flow,
    });
    async function invoke(
        method: string,
        suffix: string,
        authorization?: string,
    ) {
        const request = new IncomingMessage(new Socket());
        request.method = method;
        if (authorization) request.headers.authorization = authorization;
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
            cacheControl: response.getHeader("cache-control"),
        };
    }
    return {
        invoke,
        messageReads: () => messageReads,
        keyReads: () => keyReads,
    };
}

test("a bound external room grant delivers the key without granting member operations", async () => {
    const { invoke, keyReads, messageReads } = fixture({ external: true });
    const authorized = "Bearer room-reader";
    assert.equal(
        (await invoke("POST", "key-contribution", "Bearer wrong")).statusCode,
        401,
    );
    assert.equal(keyReads(), 0);
    const key = await invoke("POST", "key-contribution", authorized);
    assert.equal(key.statusCode, 200);
    assert.equal(key.cacheControl, "no-store");
    assert.equal(key.data.keyContribution.id, "chatroom:room:key");
    assert.equal(key.data.keyContribution.value, "fixture-key");
    assert.equal(keyReads(), 1);
    assert.equal((await invoke("GET", "messages", authorized)).statusCode, 200);
    assert.equal(messageReads(), 1);
    for (const suffix of [
        "messages",
        "key-contribution/acknowledge",
        "members",
    ])
        assert.equal(
            (await invoke("POST", suffix, authorized)).statusCode,
            401,
        );
    assert.equal(keyReads(), 1);
});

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

test("room history identifies external senders from the room owner or the stored name", async () => {
    for (const options of [
        { externalAuthor: true },
        { externalSenderName: "Guest #123456" },
    ]) {
        const response = await fixture({ isMember: true, ...options }).invoke(
            "GET",
            "messages",
        );
        assert.equal(response.data[0].senderDisplayName, "Guest #123456");
        assert.equal(response.data[0].senderHandle, null);
    }
});
