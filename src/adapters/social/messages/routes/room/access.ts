import type { ServerResponse } from "node:http";

export function rejectUnavailableRoomAccess(
    res: ServerResponse,
    {
        isShareGuest,
        isAllowedShareGuest,
        isMember,
        operationPath,
        resourceId,
        method,
        canReadChat,
    }: {
        isShareGuest: boolean;
        isAllowedShareGuest: boolean;
        isMember: boolean;
        operationPath?: string;
        resourceId?: string;
        method?: string;
        canReadChat: boolean;
    },
): boolean {
    if (
        (isShareGuest && !isAllowedShareGuest) ||
        (!isMember && !isAllowedShareGuest)
    ) {
        res.writeHead(403, { "content-type": "application/json" });
        res.end(
            JSON.stringify({
                error: {
                    code: "not_member",
                    message: "Not a member of this room.",
                },
            }),
        );
        return true;
    }
    if (
        isAllowedShareGuest &&
        !(
            (!operationPath && method === "GET") ||
            (operationPath === "key-contribution" &&
                method === "POST" &&
                canReadChat) ||
            (operationPath === "messages" &&
                !resourceId &&
                (method === "GET" || method === "POST"))
        )
    ) {
        res.writeHead(403, { "content-type": "application/json" });
        res.end(
            JSON.stringify({
                error: {
                    code: "forbidden",
                    message: "Share guest access is limited to message reads.",
                },
            }),
        );
        return true;
    }
    return false;
}
