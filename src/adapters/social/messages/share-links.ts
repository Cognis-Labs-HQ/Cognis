import type { SocialAdapterBootstrapCtx } from "../../../gateways/social/gateway.js";
import { decryptPayload } from "../../../api/reuse/crypto.js";
import {
    getFirstStageResult,
    getFirstMatchingStageResult,
} from "../../../api/reuse/flow-helpers.js";
import type { DatabaseMessagesStore } from "./store.js";
import type { MessageRow } from "./store/types.js";
import type { SocialMessagesProfileStore } from "./profile-store-contract.js";

const MESSAGE_RESOURCE = "messages-message";
const ROOM_RESOURCE = "messages-room";
const READ_CAPABILITY = "messages:read";
const SNAPSHOT_LIMIT = 50;
const RENDERER_URL = "/static/adapters/social/messages/shared-content.js";
const isMessagesResource = (type: unknown) =>
    type === MESSAGE_RESOURCE || type === ROOM_RESOURCE;
const isShareableMessage = (message: MessageRow) =>
    message.contentType === "text/plain" && Boolean(message.iv);

type MessagesShareStore = Pick<
    DatabaseMessagesStore,
    | "getRoom"
    | "getMember"
    | "listMembers"
    | "getMessage"
    | "listMessages"
    | "getPendingRoomMessageRequest"
    | "getUnwrappedRoomKey"
>;

async function loadShareableRoom(
    store: MessagesShareStore,
    roomId: string,
    requesterAccountId: string,
) {
    const [room, membership, pendingRequest] = await Promise.all([
        store.getRoom(roomId),
        store.getMember(roomId, requesterAccountId),
        store.getPendingRoomMessageRequest(roomId),
    ]);
    return room && membership && !membership.archived && !pendingRequest
        ? room
        : null;
}

type ShareResourceInput = {
    resourceType: string;
    resourceId: string;
    claims?: { sub?: string; purpose?: string };
    shareMethod?: string;
    contentUrl?: string;
    grantedCapabilities?: string[];
    accessControls?: { permissions?: string[]; recipients?: unknown[] };
};

async function validateShareResource(
    input: ShareResourceInput,
    store: MessagesShareStore,
    profiles: Pick<SocialMessagesProfileStore, "getProfile">,
) {
    const { resourceType, resourceId, claims } = input;
    if (!isMessagesResource(resourceType)) return null;
    const ownerAccountId = claims?.sub;
    if (
        !ownerAccountId ||
        claims.purpose !== "session" ||
        input.shareMethod !== "link" ||
        input.contentUrl ||
        input.grantedCapabilities?.length !== 1 ||
        input.grantedCapabilities[0] !== READ_CAPABILITY ||
        input.accessControls?.permissions?.includes("write") ||
        input.accessControls?.recipients?.length
    )
        return { valid: false as const };
    const targetMessage =
        resourceType === MESSAGE_RESOURCE
            ? await store.getMessage(resourceId)
            : null;
    if (
        resourceType === MESSAGE_RESOURCE &&
        (!targetMessage ||
            targetMessage.senderId !== ownerAccountId ||
            !isShareableMessage(targetMessage))
    )
        return { valid: false as const };
    const roomId = targetMessage?.chatroomId ?? resourceId;
    const room = await loadShareableRoom(store, roomId, ownerAccountId);
    if (!room) return { valid: false as const };
    const messages = targetMessage
        ? [targetMessage]
        : (await store.listMessages(roomId, SNAPSHOT_LIMIT)).filter(
              isShareableMessage,
          );
    if (!messages.length) return { valid: false as const };

    const metadata = {
        messagesRoomId: roomId,
        messagesSnapshot: JSON.stringify(messages.map((message) => message.id)),
    };
    const resource = {
        valid: true as const,
        resourceType,
        resourceId,
        ownerAccountId,
        metadata,
    };
    if (targetMessage) return resource;

    const [members, requester] = await Promise.all([
        store.listMembers(roomId),
        profiles.getProfile(ownerAccountId),
    ]);
    const targetAccountIds = [
        ...members
            .filter((member) => !member.archived)
            .map((member) => member.accountId),
        ...messages.map((message) => message.senderId),
    ];
    // Temporary Share identities cannot provide an authenticated approval.
    if (
        targetAccountIds.some(
            (accountId) => !accountId || accountId.startsWith("share:"),
        )
    ) {
        return { valid: false as const };
    }
    return {
        ...resource,
        approval: {
            requiresExplicitApproval: true,
            targetAccountIds,
            target: room.title ?? undefined,
            requesterDisplayName:
                requester?.displayName || requester?.handle || ownerAccountId,
        },
    };
}

type MessagesShareToken = {
    resourceType: string;
    resourceId: string;
    ownerAccountId: string;
    metadata?: Record<string, string>;
    grantedCapabilities: string[];
};

async function resolveSharedMessages(
    store: MessagesShareStore,
    token: MessagesShareToken,
) {
    const single = token.resourceType === MESSAGE_RESOURCE;
    const roomId = token.metadata?.messagesRoomId;
    const snapshot = token.metadata?.messagesSnapshot;
    if (
        !roomId ||
        !snapshot ||
        !token.grantedCapabilities.includes(READ_CAPABILITY)
    )
        return null;
    const ids: unknown = JSON.parse(snapshot);
    if (
        !Array.isArray(ids) ||
        !ids.length ||
        ids.length > SNAPSHOT_LIMIT ||
        ids.some((id) => typeof id !== "string") ||
        (single
            ? ids.length !== 1 || ids[0] !== token.resourceId
            : roomId !== token.resourceId)
    )
        return null;
    if (!(await loadShareableRoom(store, roomId, token.ownerAccountId)))
        return null;
    const rows = await Promise.all(ids.map((id) => store.getMessage(id)));
    const messages = rows.filter((row): row is MessageRow =>
        Boolean(row && row.chatroomId === roomId && isShareableMessage(row)),
    );
    if (single && messages[0]?.senderId !== token.ownerAccountId) return null;
    const keyHex = await store.getUnwrappedRoomKey(roomId);
    if (!keyHex || !messages.length) return null;
    const key = await crypto.subtle.importKey(
        "raw",
        Buffer.from(keyHex, "hex"),
        "AES-GCM",
        false,
        ["decrypt"],
    );
    const content = await Promise.all(
        messages.reverse().map(async (message) => ({
            text: await decryptPayload(
                key,
                message.iv,
                message.ciphertext + message.authTag,
            ),
            createdAt: message.createdAt,
        })),
    );
    return { messages: content };
}

export function registerMessagesShareLinks(
    flow: SocialAdapterBootstrapCtx["flow"],
    store: MessagesShareStore,
    profiles: Pick<SocialMessagesProfileStore, "getProfile">,
    isEnabled = () => true,
): void {
    if (!flow.exists("mint-share-token") || !flow.exists("resolve-share-token"))
        return;

    flow.extend(
        "mint-share-token",
        "validate-resource",
        { id: "messages:validate-share" },
        ({ input }) =>
            isEnabled()
                ? validateShareResource(
                      input as ShareResourceInput,
                      store,
                      profiles,
                  )
                : null,
    );
    flow.extend(
        "mint-share-token",
        "authorize-minter",
        { id: "messages:authorize-share" },
        ({ stageResults, input }) => {
            const request = input as ShareResourceInput;
            if (!isMessagesResource(request.resourceType)) return null;
            const result = getFirstMatchingStageResult(
                stageResults,
                "validate-resource",
                (entry) => {
                    const resource = entry as Awaited<
                        ReturnType<typeof validateShareResource>
                    >;
                    return (
                        resource?.valid === true &&
                        resource.resourceType === request.resourceType &&
                        resource.resourceId === request.resourceId
                    );
                },
            );
            return {
                authorized: Boolean(result),
                ownerAccountId: request.claims?.sub,
            };
        },
    );
    flow.extend(
        "resolve-share-token",
        "resolve-resource",
        { id: "messages:resolve-share" },
        async ({ stageResults }) => {
            const result = getFirstStageResult(
                stageResults,
                "validate-token",
            ) as { valid?: boolean; tokenRecord?: MessagesShareToken } | null;
            const token = result?.tokenRecord;
            if (
                !isEnabled() ||
                !result?.valid ||
                !token ||
                !isMessagesResource(token.resourceType)
            )
                return null;
            const payload = await resolveSharedMessages(store, token);
            return payload
                ? {
                      resolved: true,
                      resourceType: token.resourceType,
                      resourceId: token.resourceId,
                      payload,
                  }
                : null;
        },
    );
    flow.extend(
        "resolve-share-token",
        "check-access",
        { id: "messages:allow-public-share-view" },
        ({ input, stageResults }) => {
            const resolved = getFirstMatchingStageResult(
                stageResults,
                "resolve-resource",
                (entry) => {
                    const resource = entry as {
                        resolved?: boolean;
                        resourceType?: string;
                    } | null;
                    return (
                        resource?.resolved === true &&
                        isMessagesResource(resource.resourceType)
                    );
                },
            );
            if (!resolved) return null;
            const request = input as { requesterClaims?: { sub?: string } };
            return {
                allowed: true,
                directAccess: Boolean(request.requesterClaims?.sub),
            };
        },
    );
    if (flow.exists("revoke-share-token")) {
        flow.extend(
            "revoke-share-token",
            "authorize-revocation",
            { id: "messages:revoke-share" },
            ({ input }) => {
                const request = input as {
                    resourceType?: string;
                    resourceId?: string;
                    shareId?: string;
                    ownerAccountId?: string;
                    claims?: { sub?: string; purpose?: string };
                };
                if (!isMessagesResource(request.resourceType)) return null;
                return {
                    authorized:
                        request.claims?.purpose === "session" &&
                        request.claims.sub === request.ownerAccountId &&
                        Boolean(request.claims.sub),
                    shareId: request.shareId,
                    ownerAccountId: request.ownerAccountId,
                    resourceType: request.resourceType,
                    resourceId: request.resourceId,
                };
            },
        );
    }
    if (flow.exists("construct-share-page")) {
        flow.extend(
            "construct-share-page",
            "resolve-resource-renderer",
            { id: "messages:share-renderer" },
            ({ input }) =>
                isMessagesResource(
                    (input as { resourceType?: string }).resourceType,
                )
                    ? {
                          mountScriptUrl: RENDERER_URL,
                          stringsBaseUrl:
                              "/static/adapters/social/messages/languages",
                          stylesheetUrls: [
                              "/static/adapters/social/messages/shared-content.css",
                          ],
                      }
                    : null,
        );
    }
}
