import type { IncomingMessage, ServerResponse } from "node:http";
import type { BootstrapLog, Ctx } from "@cognis/core";
import type { RouteContext } from "./route-context.js";
import { readJson } from "./read-json.js";

export const accessFlow = "access:request";
const pageEndpoint = "/api/v1/ui/page-access";

function localPath(value: unknown): value is string {
    if (
        typeof value !== "string" ||
        !/^\/(?!\/)[^?#\\\s\x00-\x1f]*$/.test(value)
    )
        return false;
    return new URL(value, "http://localhost").pathname === value;
}

/** Return true only when authorization itself has completed the response. */
export function createRequestAccess(
    system: Ctx,
    context: RouteContext,
    log: BootstrapLog,
) {
    system.registerFlow({ id: accessFlow, stages: ["authorize"] });
    return async (
        req: IncomingMessage,
        res: ServerResponse,
        url: URL,
    ): Promise<boolean> => {
        const page = url.pathname === pageEndpoint && req.method === "POST";
        const reply = (status: number, body: object) => {
            res.writeHead(status, {
                "content-type": "application/json",
                "cache-control": "no-store",
            });
            res.end(JSON.stringify(body));
            return true;
        };
        let path = url.pathname;
        if (page) {
            try {
                const body = await readJson(req, { maxBytes: 8192 });
                if (!localPath(body.path))
                    return reply(400, { error: { code: "invalid_page_path" } });
                path = body.path;
            } catch {
                log("warn", "invalid_page_request", {
                    component: "api",
                    operation: "authorize",
                });
                return reply(400, { error: { code: "invalid_page_request" } });
            }
        }
        try {
            const claims = context.getAuthClaims(req);
            const input = Object.freeze({
                kind: page
                    ? "page"
                    : path.startsWith("/api/")
                      ? "api"
                      : "document",
                method: page ? "GET" : req.method,
                path,
                account: claims
                    ? Object.freeze({
                          accountId: claims.sub,
                          role: claims.role,
                      })
                    : null,
            });
            const { stageResults } = await system.flow.run(accessFlow, input);
            // A later allow cannot override another policy's denial.
            for (const decision of stageResults.authorize as Array<{
                allowed?: boolean;
                redirectTo?: string;
            }>) {
                if (decision?.allowed === true) continue;
                if (decision?.allowed !== false)
                    throw new Error("invalid_access_decision");
                const target = decision.redirectTo;
                const redirectTo =
                    localPath(target) && target !== path ? target : undefined;
                if (
                    input.kind === "document" &&
                    redirectTo &&
                    req.method === "GET"
                ) {
                    res.writeHead(303, {
                        location: redirectTo,
                        "cache-control": "no-store",
                    });
                    res.end();
                    return true;
                }
                return reply(403, {
                    error: { code: "access_denied" },
                    ...(page && redirectTo ? { redirectTo } : {}),
                });
            }
            return page ? reply(200, { data: { allowed: true } }) : false;
        } catch {
            log("error", "request_access_unavailable", {
                component: "api",
                operation: "authorize",
            });
            return reply(503, { error: { code: "access_unavailable" } });
        }
    };
}
