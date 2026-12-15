import type { AccessRole } from "@cognis/core";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { GatewayBootstrapContext } from "../../shared.js";
import type { CoreTfaGateway } from "../gateway.js";
import type { TfaChallengeLifetime } from "../contracts/method.js";
import { createOperationPoller } from "../../reuse/operation-poller.js";
type RequireAuth = (
    req: IncomingMessage,
    res: ServerResponse,
    minRole: AccessRole,
) => {
    sub: string;
    role: AccessRole;
    providerId?: string;
    ttlSeconds: number | null;
    setupPending?: boolean;
} | null;

/** Keep login and setup polling state local to the route owner. */
export function createChallengeOperations(
    gateway: CoreTfaGateway,
    capabilities: GatewayBootstrapContext["capabilities"],
    log?: GatewayBootstrapContext["log"],
) {
    const pollSetup =
        createOperationPoller<
            Awaited<ReturnType<CoreTfaGateway["beginMethodSetup"]>>
        >("setup_not_found");
    async function beginChallenge(
        accountId: string,
        methodId: string,
        challengeLifetime: TfaChallengeLifetime,
    ) {
        const challenge = await gateway.beginLoginChallenge(
            accountId,
            methodId,
            challengeLifetime,
        );
        const deadline = new Date(
            Date.now() + (challenge.retryAfterSeconds ?? 0) * 1000,
        );
        return {
            ...challenge,
            resendAvailableAt:
                challenge.resendAvailableAt ??
                (challenge.retryAfterSeconds &&
                Number.isFinite(deadline.getTime())
                    ? deadline.toISOString()
                    : undefined),
            published: false,
        };
    }
    const pollLogin = createOperationPoller<
        Awaited<ReturnType<typeof beginChallenge>>
    >("challenge_not_found");
    const requireAuth: RequireAuth = (req, res, minRole) => {
        const current = capabilities.get<RequireAuth>("auth:requireAuth");
        if (typeof current === "function") {
            const claims = current(req, res, minRole);
            return claims ? { ...claims } : null;
        }
        log?.("error", "TFA route authentication is unavailable.", {
            component: "tfa-gateway",
            operation: "requireAuth",
        });
        res.writeHead(503, { "content-type": "application/json" });
        res.end(
            JSON.stringify({ error: { code: "account_policy_unavailable" } }),
        );
        return null;
    };
    return { pollSetup, pollLogin, beginChallenge, requireAuth };
}
