import type { IncomingMessage, ServerResponse } from "node:http";
import type { BootstrapLog } from "@cognis/core";
import { createOperationPoller } from "./operation-poller.js";
import { deliveryHeaders } from "./delivery-retry.js";

/** Call after authorizing each request. Only the first POST can start delivery.
 * A pending or missing operation writes its own response and returns undefined.
 */
export function createDeliveryPoller<Result extends object>(
    component: string,
    operation: string,
    log?: BootstrapLog,
) {
    const missing = "delivery_operation_not_found";
    const poll = createOperationPoller<Result>(missing);
    return async (
        req: IncomingMessage,
        res: ServerResponse,
        body: Record<string, unknown>,
        owner: { accountId: string; [key: string]: string },
        start: () => Promise<Result>,
    ): Promise<Result | undefined> => {
        if (
            body.operationId === undefined &&
            body.poll !== true &&
            req.headers?.prefer !== "respond-async"
        )
            return start();
        if (!owner.accountId) {
            res.writeHead(403, deliveryHeaders());
            res.end(JSON.stringify({ error: { code: "forbidden" } }));
            return;
        }
        try {
            const result = await poll(owner, body.operationId, start);
            if (!("operationId" in result)) return result;
            res.writeHead(202, {
                ...deliveryHeaders(),
                "cache-control": "no-store",
            });
            res.end(JSON.stringify({ data: result }));
        } catch (error) {
            if (!(error instanceof Error) || error.message !== missing)
                throw error;
            log?.("error", missing, {
                component,
                operation,
                accountId: owner.accountId,
            });
            res.writeHead(404, deliveryHeaders());
            res.end(JSON.stringify({ error: { code: missing } }));
        }
    };
}
