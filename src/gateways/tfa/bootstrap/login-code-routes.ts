import {
    registerBootstrapFlow,
    type Ctx,
    type LocalAccountStore,
} from "@cognis/core";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { GatewayBootstrapContext } from "../../shared.js";
import { sendJson } from "../../../api/reuse/http-response.js";
import type { CoreTfaGateway } from "../gateway.js";

export function createLoginCodeRoutes(
    gateway: CoreTfaGateway,
    capabilities: GatewayBootstrapContext["capabilities"],
    log?: GatewayBootstrapContext["log"],
) {
    const root = capabilities.require<Ctx>("system:ctx");
    type Request = Readonly<{
        actorId: string;
        role: string;
        target: string;
        methodId: string;
    }>;
    type Issuance = {
        accountId?: string;
        result?: { code: string; expiresAt: string };
    };
    const admitted = new WeakMap<Request, Issuance>();
    const flowId = "tfa:generateLoginCode";
    const flow = registerBootstrapFlow(root, {
        id: flowId,
        stages: ["authorizeTarget", "issueCode"],
    });
    flow.extend(
        "authorizeTarget",
        { id: "tfa:authorizeLoginCodeTarget" },
        async ({ input }) => {
            const request = input as Request;
            const issuance = admitted.get(request);
            if (!issuance || issuance.accountId) throw new Error("forbidden");
            const accounts = await capabilities
                .require<LocalAccountStore>("auth:accountStore")
                .list();
            const matching = accounts.filter(
                (account) =>
                    account.accountId.toLowerCase() === request.target ||
                    account.username.toLowerCase() === request.target,
            );
            if (matching.length !== 1 || !matching[0].enabled)
                throw new Error("not_found");
            const account = matching[0];
            if (
                account.accountId === request.actorId ||
                (request.role !== "owner" &&
                    (account.isFounder ||
                        !["user", "teacher", "moderator"].includes(
                            account.role ?? "",
                        )))
            )
                throw new Error("forbidden");
            issuance.accountId = account.accountId;
        },
    );
    flow.extend(
        "issueCode",
        { id: "tfa:issueLoginCode" },
        async ({ input }) => {
            const request = input as Request;
            const issuance = admitted.get(request);
            if (!issuance?.accountId || issuance.result)
                throw new Error("forbidden");
            issuance.result = await gateway.generateLoginCode(
                issuance.accountId,
                request.methodId,
            );
        },
    );
    async function issue(request: Request) {
        const issuance: Issuance = {};
        admitted.set(request, issuance);
        try {
            await root.flow.run(flowId, request);
            if (!issuance.accountId || !issuance.result)
                throw new Error("tfa_unavailable");
            return { accountId: issuance.accountId, ...issuance.result };
        } finally {
            admitted.delete(request);
        }
    }

    return async (
        req: IncomingMessage,
        res: ServerResponse,
        url: URL,
    ): Promise<boolean> => {
        const match = url.pathname.match(
            /^\/api\/v1\/tfa\/admin\/users\/([^/]+)\/methods\/([^/]+)\/code$/,
        );
        if (!match || req.method !== "POST") return false;
        const requireAuth = capabilities.require<
            (
                req: IncomingMessage,
                res: ServerResponse,
                minRole: "admin",
            ) => {
                sub: string;
                role: string;
                setupPending?: boolean;
            } | null
        >("auth:requireAuth");
        const claims = requireAuth(req, res, "admin");
        if (!claims) return true;
        const headers = { "cache-control": "no-store" };
        for (const [name, value] of Object.entries(headers))
            res.setHeader(name, value);
        if (claims.setupPending || !["admin", "owner"].includes(claims.role)) {
            sendJson(res, 403, { error: { code: "forbidden" } });
            return true;
        }
        let target: string;
        let methodId: string;
        try {
            target = decodeURIComponent(match[1]).trim().toLowerCase();
            methodId = decodeURIComponent(match[2]);
        } catch {
            sendJson(res, 400, { error: { code: "bad_request" } });
            return true;
        }
        try {
            const result = await issue(
                Object.freeze({
                    actorId: claims.sub,
                    role: claims.role,
                    target,
                    methodId,
                }),
            );
            log?.("warn", "tfa_admin_login_code_generated", {
                component: "tfa-gateway",
                operation: "generateLoginCode",
                accountId: claims.sub,
                targetAccountId: result.accountId,
                methodId,
                expiresAt: result.expiresAt,
            });
            sendJson(res, 201, {
                data: result,
            });
        } catch (error) {
            const code = error instanceof Error ? error.message : "";
            log?.("error", "tfa_admin_login_code_generation_failed", {
                component: "tfa-gateway",
                operation: "generateLoginCode",
                accountId: claims.sub,
                methodId,
                errorName: error instanceof Error ? error.name : "UnknownError",
            });
            if (code === "forbidden") sendJson(res, 403, { error: { code } });
            else if (code === "not_found")
                sendJson(res, 404, { error: { code } });
            else if (code === "method_not_configured")
                sendJson(res, 409, { error: { code } });
            else if (code === "tfa_method_unavailable")
                sendJson(res, 503, { error: { code } });
            else sendJson(res, 503, { error: { code: "tfa_unavailable" } });
        }
        return true;
    };
}
