import { readLoginLifetime } from "./login-lifetime.js";
import { createChallengeOperations } from "./challenge-operations.js";
import {
    deliveryHeaders,
    deliveryRetrySeconds,
} from "../../reuse/delivery-retry.js";
import type { ApplyEnforcementPolicy } from "./enforcement-policy.js";
import type { RouteLifetime } from "./route-lifetime.js";
import {
    commitVerifiedSession,
    rejectExpiredAssurance,
    type CompleteSession,
} from "./session-completion.js";
import type { AccessRole, CapabilityContracts, Ctx } from "@cognis/core";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
    readJson,
    hasMinRole,
    type GatewayBootstrapContext,
} from "../../shared.js";
import { CoreTfaGateway } from "../gateway.js";

function resolveTargetAccountId(
    claims: { sub: string; role: AccessRole },
    url: URL,
): string | null {
    const requestedAccountId = String(
        url.searchParams.get("accountId") ?? "",
    ).trim();
    if (!requestedAccountId) return claims.sub;
    return hasMinRole(claims.role, "admin") ? requestedAccountId : null;
}

// Browser polls must carry the Auth-scoped continuation cookie.
export const loginChallengePath = "/api/v1/auth/tfa/login/resend";

export function createTfaRoutes(
    gateway: CoreTfaGateway,
    capabilities: GatewayBootstrapContext["capabilities"],
    log?: GatewayBootstrapContext["log"],
    lifetime?: Pick<RouteLifetime, "capture" | "isCurrent">,
) {
    const { pollSetup, pollLogin, beginChallenge, requireAuth } =
        createChallengeOperations(gateway, capabilities);
    return async (
        req: IncomingMessage,
        res: ServerResponse,
        url: URL,
    ): Promise<boolean> => {
        const revision = lifetime?.capture();
        const logMetadata = {
            component: "tfa-gateway",
            method: req.method ?? "GET",
            path: url.pathname,
        };
        function loginLifetime(loginAttemptId: string, accountId: string) {
            try {
                return readLoginLifetime(
                    capabilities,
                    loginAttemptId,
                    accountId,
                );
            } catch (error) {
                log?.("error", "tfa_login_lifetime_unavailable", {
                    ...logMetadata,
                    operation: "read_login_lifetime",
                    errorName:
                        error instanceof Error ? error.name : "UnknownError",
                });
                res.writeHead(503, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "tfa_unavailable",
                            message: "tfa_unavailable",
                        },
                    }),
                );
                return null;
            }
        }

        if (
            (url.pathname === loginChallengePath ||
                url.pathname === "/api/v1/tfa/login/resend") &&
            req.method === "POST"
        ) {
            const body = await readJson(req);
            const loginAttemptId = String(body.loginAttemptId ?? "").trim();
            const methodId = String(body.methodId ?? "").trim();
            if (!loginAttemptId || !methodId) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "bad_request",
                            message: "loginAttemptId and methodId are required",
                        },
                    }),
                );
                return true;
            }
            const getPendingLoginAttempt = capabilities.get<
                (loginAttemptId: string) => {
                    accountId: string;
                } | null
            >("tfa:getPendingLoginAttempt");
            if (!getPendingLoginAttempt) {
                res.writeHead(503, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "tfa_unavailable",
                            message: "Two-factor verification is unavailable",
                        },
                    }),
                );
                return true;
            }
            const pendingAttempt = getPendingLoginAttempt(loginAttemptId);
            if (!pendingAttempt) {
                res.writeHead(401, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "tfa_attempt_expired",
                            message: "TFA login attempt expired",
                        },
                    }),
                );
                return true;
            }
            const challengeLifetime = loginLifetime(
                loginAttemptId,
                pendingAttempt.accountId,
            );
            if (!challengeLifetime) return true;
            const accountId = pendingAttempt.accountId;
            const start = () =>
                beginChallenge(accountId, methodId, challengeLifetime);
            const contracts = capabilities
                .get<Ctx>("system:ctx")
                ?.getCapability<CapabilityContracts>("system:contracts");
            let finishWait: (() => string | undefined) | undefined;
            const beginWait = () => {
                const capability = "auth:creditLoginDeliveryWait";
                if (contracts?.describe(capability)?.version !== 2) return;
                finishWait = contracts.resolve<
                    (id: string, req: IncomingMessage) => typeof finishWait
                >(capability, 2)(loginAttemptId, req);
            };
            let challenge;
            try {
                challenge =
                    body.poll === true || body.operationId !== undefined
                        ? await pollLogin(
                              { accountId, methodId, loginAttemptId, revision },
                              body.operationId,
                              start,
                              beginWait,
                          )
                        : await start();
            } catch (error) {
                const cookie = finishWait?.();
                if (cookie) res.setHeader("set-cookie", cookie);
                const missing =
                    error instanceof Error &&
                    error.message === "challenge_not_found";
                log?.("error", "tfa_login_challenge_poll_failed", {
                    component: "tfa-gateway",
                    operation: "poll_login_challenge",
                    accountId,
                    methodId,
                    failure: missing
                        ? "challenge_not_found"
                        : "challenge_unavailable",
                });
                res.writeHead(missing ? 404 : 503, deliveryHeaders());
                res.end(
                    JSON.stringify({
                        error: {
                            code: missing
                                ? "challenge_not_found"
                                : "tfa_method_unavailable",
                        },
                    }),
                );
                return true;
            }
            const cookie = finishWait?.();
            if (rejectExpiredAssurance(res, lifetime, revision)) return true;
            if (
                getPendingLoginAttempt(loginAttemptId)?.accountId !== accountId
            ) {
                res.writeHead(401, deliveryHeaders());
                res.end(
                    JSON.stringify({ error: { code: "tfa_attempt_expired" } }),
                );
                return true;
            }
            if (cookie) res.setHeader("set-cookie", cookie);
            if ("operationId" in challenge) {
                res.writeHead(202, {
                    ...deliveryHeaders(),
                    "cache-control": "no-store",
                });
                res.end(JSON.stringify({ data: challenge }));
                return true;
            }
            if (!challenge.ready) {
                const unavailableCode =
                    challenge.message === "method_not_configured"
                        ? "method_not_configured"
                        : "tfa_method_unavailable";
                res.writeHead(503, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: unavailableCode,
                            message: unavailableCode,
                        },
                    }),
                );
                return true;
            }
            const {
                deliveryStatus,
                maxLength,
                message,
                retryAfterSeconds,
                resendAvailableAt,
            } = challenge;
            const deadline = new Date(
                Date.now() + (retryAfterSeconds ?? 0) * 1000,
            );
            const presentation = {
                ...(deliveryStatus ? { deliveryStatus } : {}),
                ...(maxLength != null ? { maxLength } : {}),
                ...(message ? { message } : {}),
                ...(retryAfterSeconds != null ? { retryAfterSeconds } : {}),
                ...(resendAvailableAt ? { resendAvailableAt } : {}),
            };
            const presentationCapability = "auth:updateLoginPresentation";
            // Replaying an older response must not overwrite a newer challenge.
            if (
                !challenge.published &&
                contracts?.describe(presentationCapability)?.version === 1
            ) {
                const publish = contracts.resolve<
                    (
                        attemptId: string,
                        integrationId: string,
                        update: (methods: unknown[]) => unknown[],
                    ) => void
                >(presentationCapability, 1);
                publish(loginAttemptId, "tfa", (methods) =>
                    methods.map((method) =>
                        method !== null &&
                        typeof method === "object" &&
                        "id" in method &&
                        method.id === methodId
                            ? { ...method, challenge: presentation }
                            : method,
                    ),
                );
                challenge.published = true;
            }
            if (challenge.rateLimited) {
                res.writeHead(429, deliveryHeaders(retryAfterSeconds, true));
                res.end(
                    JSON.stringify({
                        error: { code: message, ...presentation },
                    }),
                );
                return true;
            }
            res.writeHead(200, deliveryHeaders(retryAfterSeconds));
            res.end(JSON.stringify({ data: { challenge: presentation } }));
            return true;
        }

        if (
            url.pathname === "/api/v1/tfa/login/verify" &&
            req.method === "POST"
        ) {
            const body = await readJson(req);
            const loginAttemptId = String(body.loginAttemptId ?? "").trim();
            const methodId = String(body.methodId ?? "").trim();
            if (!loginAttemptId || !methodId) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "bad_request",
                            message: "loginAttemptId and methodId are required",
                        },
                    }),
                );
                return true;
            }
            const getPendingLoginAttempt = capabilities.get<
                (loginAttemptId: string) => {
                    accountId: string;
                    displayName: string;
                    provider: string;
                    providerId: string;
                    role: string;
                    isFounder: boolean;
                    userValidationMode: "none" | "email";
                    requiredUserValidation: boolean;
                    ttlSeconds: number | null;
                } | null
            >("tfa:getPendingLoginAttempt");
            const consumePendingLoginAttempt = capabilities.get<
                (loginAttemptId: string) => boolean
            >("auth:consumePendingLoginAttempt");
            const completeSession = capabilities.get<CompleteSession>(
                "auth:completeSession",
            );
            const buildCookie = capabilities.get<
                (
                    req: IncomingMessage,
                    rawToken: string,
                    ttlSeconds: number | null,
                ) => string
            >("auth:buildAccessTokenCookie");
            if (
                !getPendingLoginAttempt ||
                !consumePendingLoginAttempt ||
                !completeSession ||
                !buildCookie
            ) {
                res.writeHead(503, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "tfa_unavailable",
                            message: "Two-factor verification is unavailable",
                        },
                    }),
                );
                return true;
            }
            const pendingAttempt = getPendingLoginAttempt(loginAttemptId);
            if (!pendingAttempt) {
                res.writeHead(401, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "tfa_attempt_expired",
                            message: "TFA login attempt expired",
                        },
                    }),
                );
                return true;
            }
            const challengeLifetime = loginLifetime(
                loginAttemptId,
                pendingAttempt.accountId,
            );
            if (!challengeLifetime) return true;
            const tfaResult = await gateway
                .verifyLogin(
                    pendingAttempt.accountId,
                    methodId,
                    body,
                    challengeLifetime,
                )
                .catch(
                    (
                        error,
                    ): import("../gateway.js").TfaLoginVerificationResult => {
                        log?.("error", "Second-factor verification failed.", {
                            ...logMetadata,
                            operation: "verifyLogin",
                            accountId: pendingAttempt.accountId,
                            errorName:
                                error instanceof Error
                                    ? error.name
                                    : "UnknownError",
                        });
                        return {
                            verified: false,
                            message: "verification_failed",
                        };
                    },
                );
            if (rejectExpiredAssurance(res, lifetime, revision)) return true;
            if (!tfaResult.verified) {
                res.writeHead(401, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code:
                                tfaResult.message || "tfa_verification_failed",
                            message:
                                tfaResult.message ||
                                "Two-factor verification failed",
                        },
                    }),
                );
                return true;
            }
            // A concurrent verifier may have consumed this attempt while the factor was checked.
            if (!consumePendingLoginAttempt(loginAttemptId)) {
                res.writeHead(401, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "tfa_attempt_expired",
                            message: "tfa_attempt_expired",
                        },
                    }),
                );
                return true;
            }
            const accessTokenTtlSeconds = pendingAttempt.ttlSeconds;
            const apiToken = await commitVerifiedSession(
                completeSession,
                {
                    accountId: pendingAttempt.accountId,
                    role: pendingAttempt.role as AccessRole,
                    ttlSeconds: accessTokenTtlSeconds,
                    providerId: pendingAttempt.providerId,
                    ...(lifetime
                        ? {
                              isAssuranceCurrent: () =>
                                  lifetime.isCurrent(revision!),
                          }
                        : {}),
                },
                res,
                log,
            );
            if (!apiToken) return true;
            log?.("info", "Login succeeded after TFA verification.", {
                ...logMetadata,
                accountId: pendingAttempt.accountId,
                provider: pendingAttempt.provider,
                role: pendingAttempt.role,
                methodId,
            });
            res.writeHead(200, {
                "content-type": "application/json",
                "set-cookie": buildCookie(req, apiToken, accessTokenTtlSeconds),
            });
            res.end(
                JSON.stringify({
                    data: {
                        accountId: pendingAttempt.accountId,
                        displayName: pendingAttempt.displayName,
                        provider: pendingAttempt.provider,
                        providerId: pendingAttempt.providerId,
                        role: pendingAttempt.role,
                        isFounder: pendingAttempt.isFounder,
                        token: apiToken,
                        ttlSeconds: accessTokenTtlSeconds,
                        userValidationMode: pendingAttempt.userValidationMode,
                        requiredUserValidation:
                            pendingAttempt.requiredUserValidation,
                        usedRecoveryCode: tfaResult.usedRecoveryCode === true,
                        recoveryCodesRemaining:
                            Number.isFinite(tfaResult.recoveryCodesRemaining) &&
                            Number(tfaResult.recoveryCodesRemaining) >= 0
                                ? Number(tfaResult.recoveryCodesRemaining)
                                : null,
                    },
                }),
            );
            return true;
        }

        if (url.pathname === "/api/v1/tfa/status" && req.method === "GET") {
            const claims = requireAuth(req, res, "user");
            if (!claims) return true;
            const targetAccountId = resolveTargetAccountId(claims, url);
            if (!targetAccountId) {
                res.writeHead(403, { "content-type": "application/json" });
                res.end(JSON.stringify({ error: { code: "forbidden" } }));
                return true;
            }
            const status = await gateway.getUserStatus(targetAccountId);
            log?.("debug", "Read TFA status.", {
                ...logMetadata,
                accountId: claims.sub,
                targetAccountId,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: status }));
            return true;
        }

        if (url.pathname === "/api/v1/tfa/methods" && req.method === "GET") {
            const claims = requireAuth(req, res, "user");
            if (!claims) return true;
            const targetAccountId = resolveTargetAccountId(claims, url);
            if (!targetAccountId) {
                res.writeHead(403, { "content-type": "application/json" });
                res.end(JSON.stringify({ error: { code: "forbidden" } }));
                return true;
            }
            const status = await gateway.getUserStatus(targetAccountId);
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    data: {
                        availableMethods: status.availableMethods,
                        enabledMethods: status.enabledMethods,
                        preferredMethodIds: status.preferredMethodIds,
                        requiresSetup: status.requiresSetup,
                        enforcementRequired: status.enforcementRequired,
                        hasRecoveryCodes: status.hasRecoveryCodes,
                        recoveryCodesTotal: status.recoveryCodesTotal,
                        recoveryCodesRemaining: status.recoveryCodesRemaining,
                    },
                }),
            );
            return true;
        }

        const setupBeginMatch = url.pathname.match(
            /^\/api\/v1\/tfa\/methods\/([^/]+)\/setup\/begin$/,
        );
        if (setupBeginMatch && req.method === "POST") {
            const claims = requireAuth(req, res, "user");
            if (!claims) return true;
            const methodId = decodeURIComponent(setupBeginMatch[1]);
            const body = await readJson(req);
            const displayName =
                String(body.displayName ?? claims.sub).trim() || claims.sub;
            try {
                const start = () =>
                    gateway.beginMethodSetup({
                        accountId: claims.sub,
                        displayName,
                        methodId,
                    });
                const setup =
                    body.poll === true || body.operationId !== undefined
                        ? await pollSetup(
                              { accountId: claims.sub, methodId, revision },
                              body.operationId,
                              start,
                          )
                        : await start();
                if (rejectExpiredAssurance(res, lifetime, revision))
                    return true;
                if ("operationId" in setup) {
                    res.writeHead(202, deliveryHeaders());
                } else {
                    res.writeHead(
                        200,
                        deliveryHeaders(setup.view.retryAfterSeconds),
                    );
                }
                res.end(JSON.stringify({ data: setup }));
            } catch (error) {
                const message =
                    error instanceof Error ? error.message : String(error);
                const retry = deliveryRetrySeconds(error);
                log?.("error", "tfa_setup_begin_failed", {
                    component: "tfa-gateway",
                    operation: "beginSetup",
                    accountId: claims.sub,
                    methodId,
                    errorName:
                        error instanceof Error ? error.name : "UnknownError",
                    retryAfterSeconds: retry,
                });
                res.writeHead(retry ? 429 : 400, deliveryHeaders(retry, true));
                res.end(
                    JSON.stringify({
                        error: {
                            code: "setup_begin_failed",
                            message,
                        },
                    }),
                );
            }
            return true;
        }

        const setupVerifyMatch = url.pathname.match(
            /^\/api\/v1\/tfa\/methods\/([^/]+)\/setup\/verify$/,
        );
        if (setupVerifyMatch && req.method === "POST") {
            const claims = requireAuth(req, res, "user");
            if (!claims) return true;
            const completeSession = capabilities.get<CompleteSession>(
                "auth:completeSession",
            );
            const buildCookie = capabilities.get<
                (
                    req: IncomingMessage,
                    rawToken: string,
                    ttlSeconds: number | null,
                ) => string
            >("auth:buildAccessTokenCookie");
            const body = await readJson(req);
            const setupId = String(body.setupId ?? "").trim();
            if (!setupId) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "bad_request",
                            message: "setupId is required",
                        },
                    }),
                );
                return true;
            }
            if (!completeSession || !buildCookie) {
                res.writeHead(503, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "session_unavailable",
                            message: "session_unavailable",
                        },
                    }),
                );
                return true;
            }
            const verification =
                body.verification && typeof body.verification === "object"
                    ? (body.verification as Record<string, unknown>)
                    : body;
            const result = await gateway.verifyMethodSetup({
                accountId: claims.sub,
                setupId,
                verification,
            });
            if (!result.verified) {
                res.writeHead(422, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: result.message || "setup_verification_failed",
                            message:
                                result.message || "Setup verification failed",
                        },
                    }),
                );
                return true;
            }
            if (rejectExpiredAssurance(res, lifetime, revision)) return true;
            const responseData: Record<string, unknown> = { verified: true };
            const responseHeaders: Record<string, string> = {
                "content-type": "application/json",
            };
            const accessTokenTtlSeconds = claims.ttlSeconds;
            const refreshedToken = await commitVerifiedSession(
                completeSession,
                {
                    accountId: claims.sub,
                    role: claims.role,
                    ttlSeconds: accessTokenTtlSeconds,
                    providerId: claims.providerId,
                    isAssuranceCurrent: () => {
                        const current =
                            capabilities.get<
                                (
                                    request: IncomingMessage,
                                ) => { sub: string } | null
                            >("auth:getAuthClaims")?.(req);
                        return (
                            current?.sub === claims.sub &&
                            (!lifetime || lifetime.isCurrent(revision!))
                        );
                    },
                },
                res,
                log,
            );
            if (!refreshedToken) return true;
            responseHeaders["set-cookie"] = buildCookie(
                req,
                refreshedToken,
                accessTokenTtlSeconds,
            );
            responseData.token = refreshedToken;
            responseData.accountId = claims.sub;
            responseData.role = claims.role;
            responseData.providerId = claims.providerId;
            responseData.ttlSeconds = accessTokenTtlSeconds;
            res.writeHead(200, responseHeaders);
            res.end(JSON.stringify({ data: responseData }));
            return true;
        }

        const setupCancelMatch = url.pathname.match(
            /^\/api\/v1\/tfa\/methods\/([^/]+)\/setup\/cancel$/,
        );
        if (setupCancelMatch && req.method === "POST") {
            const claims = requireAuth(req, res, "user");
            if (!claims) return true;
            const body = await readJson(req);
            const setupId = String(body.setupId ?? "").trim();
            if (setupId) {
                await gateway.cancelMethodSetup(claims.sub, setupId);
            }
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { cancelled: true } }));
            return true;
        }

        const disableMatch = url.pathname.match(
            /^\/api\/v1\/tfa\/methods\/([^/]+)\/disable$/,
        );
        if (disableMatch && req.method === "POST") {
            const claims = requireAuth(req, res, "user");
            if (!claims) return true;
            const methodId = decodeURIComponent(disableMatch[1]);
            const targetAccountId = resolveTargetAccountId(claims, url);
            if (!targetAccountId) {
                res.writeHead(403, { "content-type": "application/json" });
                res.end(JSON.stringify({ error: { code: "forbidden" } }));
                return true;
            }
            await gateway.disableMethod(targetAccountId, methodId);
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { updated: true } }));
            return true;
        }

        const enableMatch = url.pathname.match(
            /^\/api\/v1\/tfa\/methods\/([^/]+)\/enable$/,
        );
        if (enableMatch && req.method === "POST") {
            const claims = requireAuth(req, res, "user");
            if (!claims) return true;
            const methodId = decodeURIComponent(enableMatch[1]);
            const targetAccountId = resolveTargetAccountId(claims, url);
            if (!targetAccountId) {
                res.writeHead(403, { "content-type": "application/json" });
                res.end(JSON.stringify({ error: { code: "forbidden" } }));
                return true;
            }
            const enabled = await gateway.enableMethod(
                targetAccountId,
                methodId,
            );
            if (!enabled) {
                res.writeHead(404, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "method_not_configured",
                            message: "method_not_configured",
                        },
                    }),
                );
                return true;
            }
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { updated: true } }));
            return true;
        }

        const detailsMatch = url.pathname.match(
            /^\/api\/v1\/tfa\/methods\/([^/]+)\/details$/,
        );
        if (detailsMatch && req.method === "GET") {
            const claims = requireAuth(req, res, "user");
            if (!claims) return true;
            const methodId = decodeURIComponent(detailsMatch[1]);
            const details = await gateway.getMethodDetails(
                claims.sub,
                methodId,
            );
            if (!details) {
                res.writeHead(404, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "method_details_unavailable",
                            message: "method_details_unavailable",
                        },
                    }),
                );
                return true;
            }
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: details }));
            return true;
        }

        if (
            url.pathname === "/api/v1/tfa/methods/preferences" &&
            req.method === "PUT"
        ) {
            const claims = requireAuth(req, res, "user");
            if (!claims) return true;
            const body = await readJson(req);
            const preferredMethodIds = Array.isArray(body.methodIds)
                ? body.methodIds
                      .filter(
                          (methodId: unknown) => typeof methodId === "string",
                      )
                      .map((methodId: string) => methodId.trim())
                      .filter(Boolean)
                : [];
            const targetAccountId = resolveTargetAccountId(claims, url);
            if (!targetAccountId) {
                res.writeHead(403, { "content-type": "application/json" });
                res.end(JSON.stringify({ error: { code: "forbidden" } }));
                return true;
            }
            await gateway.setPreferredMethods(
                targetAccountId,
                preferredMethodIds,
            );
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { updated: true } }));
            return true;
        }

        if (
            url.pathname === "/api/v1/tfa/recovery-codes" &&
            req.method === "GET"
        ) {
            const claims = requireAuth(req, res, "user");
            if (!claims) return true;
            const targetAccountId = resolveTargetAccountId(claims, url);
            if (!targetAccountId) {
                res.writeHead(403, { "content-type": "application/json" });
                res.end(JSON.stringify({ error: { code: "forbidden" } }));
                return true;
            }
            const recoveryStatus =
                await gateway.getRecoveryCodesStatus(targetAccountId);
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: recoveryStatus }));
            return true;
        }

        if (
            url.pathname === "/api/v1/tfa/recovery-codes/rotate" &&
            req.method === "POST"
        ) {
            const claims = requireAuth(req, res, "user");
            if (!claims) return true;
            const targetAccountId = resolveTargetAccountId(claims, url);
            if (!targetAccountId) {
                res.writeHead(403, { "content-type": "application/json" });
                res.end(JSON.stringify({ error: { code: "forbidden" } }));
                return true;
            }
            const codes = await gateway.generateRecoveryCodes(targetAccountId);
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { recoveryCodes: codes } }));
            return true;
        }

        if (
            url.pathname === "/api/v1/tfa/recovery-codes/status" &&
            req.method === "GET"
        ) {
            const claims = requireAuth(req, res, "user");
            if (!claims) return true;
            const targetAccountId = resolveTargetAccountId(claims, url);
            if (!targetAccountId) {
                res.writeHead(403, { "content-type": "application/json" });
                res.end(JSON.stringify({ error: { code: "forbidden" } }));
                return true;
            }
            const available = await gateway.hasRecoveryCodes(targetAccountId);
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { available } }));
            return true;
        }

        const adminResetMatch = url.pathname.match(
            /^\/api\/v1\/tfa\/admin\/users\/([^/]+)\/reset$/,
        );
        if (adminResetMatch && req.method === "POST") {
            const claims = requireAuth(req, res, "admin");
            if (!claims) return true;
            const accountId = decodeURIComponent(adminResetMatch[1]);
            await gateway.resetUser(accountId);
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { reset: true } }));
            log?.("warn", "Admin reset user TFA state.", {
                ...logMetadata,
                accountId: claims.sub,
                targetAccountId: accountId,
            });
            return true;
        }

        if (
            url.pathname === "/api/v1/tfa/enforcement" &&
            req.method === "GET"
        ) {
            const claims = requireAuth(req, res, "admin");
            if (!claims) return true;
            const enforceAllUsers = await gateway.getEnforceAllUsers();
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { enforceAllUsers } }));
            return true;
        }

        if (
            url.pathname === "/api/v1/tfa/enforcement" &&
            req.method === "PUT"
        ) {
            const claims = requireAuth(req, res, "admin");
            if (!claims) return true;
            const body = await readJson(req);
            if (typeof body.enforceAllUsers !== "boolean") {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({ error: { code: "invalid_tfa_policy" } }),
                );
                return true;
            }
            const enforceAllUsers = body.enforceAllUsers;
            try {
                await capabilities.require<ApplyEnforcementPolicy>(
                    "tfa:applyEnforcementPolicy",
                )({ required: enforceAllUsers });
            } catch (error) {
                log?.("error", "Could not update mandatory TFA enforcement.", {
                    ...logMetadata,
                    operation: "applyEnforcementPolicy",
                    errorName:
                        error instanceof Error ? error.name : "UnknownError",
                });
                res.writeHead(503, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: { code: "tfa_policy_unavailable" },
                    }),
                );
                return true;
            }
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { enforceAllUsers } }));
            return true;
        }

        return false;
    };
}
