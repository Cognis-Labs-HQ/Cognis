import type { FlowApi } from "@cognis/core";
import type { IncomingMessage } from "node:http";
import type { DatabaseMessagesStore } from "../../store.js";

export const externalRoomAccessFlow = "social:messages:authorizeExternalRoom";

interface ExternalRoomGrant {
    subject: string;
    sourceType: string;
    sourceId: string;
}

export async function resolveExternalRoomAccess({
    flow,
    req,
    roomId,
    operationPath,
    resourceId,
    store,
}: {
    flow?: FlowApi;
    req: IncomingMessage;
    roomId: string;
    operationPath?: string;
    resourceId?: string;
    store: DatabaseMessagesStore;
}): Promise<ExternalRoomGrant | null> {
    const readsHistory = operationPath === "messages" && req.method === "GET";
    const writesMessage = operationPath === "messages" && req.method === "POST";
    const readsKey =
        operationPath === "key-contribution" && req.method === "POST";
    if (
        resourceId ||
        !(readsHistory || writesMessage || readsKey) ||
        !flow?.exists(externalRoomAccessFlow)
    )
        return null;

    const source = await store.getRoomSource(roomId);
    if (!source) return null;
    const result = await flow.run(externalRoomAccessFlow, {
        request: req,
        roomId,
        source,
        operation: writesMessage ? "write" : "read",
    });
    const grants = result.stageResults.authorize.filter(
        (candidate): candidate is ExternalRoomGrant => {
            const grant = candidate as Partial<ExternalRoomGrant> | null;
            return (
                typeof grant?.subject === "string" &&
                grant.subject.length > 0 &&
                grant.sourceType === source.sourceType &&
                grant.sourceId === source.sourceId
            );
        },
    );
    return grants.length === 1 ? grants[0] : null;
}
