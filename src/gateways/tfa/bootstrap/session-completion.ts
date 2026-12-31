import type { RouteLifetime } from "./route-lifetime.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { TfaLoginVerificationResult } from "../gateway.js";
import type { AccessRole } from "@cognis/core";
import type { GatewayBootstrapContext } from "../../shared.js";

export interface AssuredSession {
    accountId: string;
    role: AccessRole;
    ttlSeconds: number | null;
    providerId?: string;
    isAssuranceCurrent?: () => boolean;
}

export type CompleteSession = (
    input: AssuredSession,
) => Promise<{ outcome: string; token?: string }>;

export async function commitVerifiedSession(
    complete: CompleteSession,
    input: AssuredSession,
    res: ServerResponse,
    log?: GatewayBootstrapContext["log"],
): Promise<string | null> {
    let result: Awaited<ReturnType<CompleteSession>>;
    try {
        result = await complete(input);
    } catch (error) {
        log?.("error", "Verified session commit failed.", {
            component: "tfa-gateway",
            operation: "completeSession",
            accountId: input.accountId,
            errorName: error instanceof Error ? error.name : "UnknownError",
        });
        result = { outcome: "session_unavailable" };
    }
    if (result.outcome === "success" && result.token) return result.token;
    const denied = ["account_archived", "account_disabled"].includes(
        result.outcome,
    );
    const code = denied ? result.outcome : "session_unavailable";
    res.writeHead(denied ? 403 : 503, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { code, message: code } }));
    return null;
}

export function rejectExpiredAssurance(
    res: ServerResponse,
    lifetime: Pick<RouteLifetime, "isCurrent"> | undefined,
    revision: number | undefined,
): boolean {
    if (!lifetime || lifetime.isCurrent(revision ?? -1)) return false;
    res.writeHead(503, { "content-type": "application/json" });
    res.end(
        JSON.stringify({
            error: { code: "tfa_unavailable", message: "tfa_unavailable" },
        }),
    );
    return true;
}

export interface PendingLoginAttempt extends AssuredSession {
    displayName: string;
    provider: string;
    isFounder: boolean;
    userValidationMode: "none" | "email";
    requiredUserValidation: boolean;
}

export function loginCompletion(
    capabilities: GatewayBootstrapContext["capabilities"],
) {
    const consume = capabilities.get<(id: string) => boolean>(
        "auth:consumePendingLoginAttempt",
    );
    const complete = capabilities.get<CompleteSession>("auth:completeSession");
    const buildCookie = capabilities.get<
        (req: IncomingMessage, token: string, ttl: number | null) => string
    >("auth:buildAccessTokenCookie");
    if (!consume || !complete || !buildCookie) return null;
    return { consume, complete, buildCookie };
}

export async function finishPendingLogin(
    dependencies: NonNullable<ReturnType<typeof loginCompletion>>,
    req: IncomingMessage,
    res: ServerResponse,
    attemptId: string,
    attempt: PendingLoginAttempt,
    assurance: {
        methodId: string;
        deliveryFailed?: boolean;
        result?: TfaLoginVerificationResult;
        isAssuranceCurrent?: () => boolean;
    },
    log?: GatewayBootstrapContext["log"],
): Promise<void> {
    if (!dependencies.consume(attemptId)) {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(
            JSON.stringify({
                error: {
                    code: "tfa_attempt_expired",
                    message: "tfa_attempt_expired",
                },
            }),
        );
        return;
    }
    const token = await commitVerifiedSession(
        dependencies.complete,
        {
            accountId: attempt.accountId,
            role: attempt.role,
            ttlSeconds: attempt.ttlSeconds,
            providerId: attempt.providerId,
            ...(assurance.isAssuranceCurrent
                ? { isAssuranceCurrent: assurance.isAssuranceCurrent }
                : {}),
        },
        res,
        log,
    );
    if (!token) return;
    log?.(
        assurance.deliveryFailed ? "warn" : "info",
        assurance.deliveryFailed
            ? "tfa_login_delivery_failure_fallback"
            : "tfa_login_verification_completed",
        {
            component: "tfa-gateway",
            operation: "completeSession",
            accountId: attempt.accountId,
            provider: attempt.provider,
            role: attempt.role,
            methodId: assurance.methodId,
        },
    );
    res.writeHead(200, {
        "content-type": "application/json",
        "cache-control": "no-store",
        "set-cookie": dependencies.buildCookie(req, token, attempt.ttlSeconds),
    });
    res.end(
        JSON.stringify({
            data: {
                accountId: attempt.accountId,
                displayName: attempt.displayName,
                provider: attempt.provider,
                providerId: attempt.providerId,
                role: attempt.role,
                isFounder: attempt.isFounder,
                token,
                ttlSeconds: attempt.ttlSeconds,
                userValidationMode: attempt.userValidationMode,
                requiredUserValidation: attempt.requiredUserValidation,
                usedRecoveryCode: assurance.result?.usedRecoveryCode === true,
                recoveryCodesRemaining:
                    Number.isFinite(assurance.result?.recoveryCodesRemaining) &&
                    Number(assurance.result?.recoveryCodesRemaining) >= 0
                        ? Number(assurance.result?.recoveryCodesRemaining)
                        : null,
                ...(assurance.deliveryFailed
                    ? { tfaDeliveryFailed: true }
                    : {}),
            },
        }),
    );
}
