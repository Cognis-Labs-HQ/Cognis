import { createDeliveryPoller } from "../../reuse/delivery-poll.js";
import {
    deliveryHeaders,
    deliveryRetrySeconds,
} from "../../reuse/delivery-retry.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { readJson, type GatewayBootstrapContext } from "../../shared.js";
import type { LocalAccountStore } from "@cognis/core";
import { matchesTrustedDomain } from "../../../api/reuse/security-settings.js";
import {
    resolveRouteContext,
    type RouteContext,
} from "../../../api/reuse/route-context.js";
import { CoreRegistrationGateway } from "../gateway.js";
import {
    inviteBaseUrl,
    issueInviteErrorStatus,
    redeemInviteErrorStatus,
} from "./helpers.js";

export type RegistrationProvider = { id: string; name: string; sso: boolean };

export function createRegistrationRoutes(
    gateway: CoreRegistrationGateway,
    accountStore: LocalAccountStore,
    getTrustedDomains: () => Promise<string[]> = async () => [],
    isGatewayEnabled: () => boolean = () => true,
    log?: GatewayBootstrapContext["log"],
    routeContext?: RouteContext,
    listProviders: () => RegistrationProvider[] = () => [],
) {
    const ctx = resolveRouteContext(routeContext);
    const pollInvite = createDeliveryPoller<{
        created: Awaited<ReturnType<CoreRegistrationGateway["issueInvite"]>>;
        cooldown: number;
    }>("registration-gateway", "issueInvite", log);
    const getInvitationPolicy = () =>
        typeof gateway.getInvitationPolicy === "function"
            ? gateway.getInvitationPolicy()
            : Promise.resolve({
                  founderInvitesEnabled: true,
                  adminInvitesEnabled: true,
              });
    return async (
        req: IncomingMessage,
        res: ServerResponse,
        url: URL,
    ): Promise<boolean> => {
        const claims = ctx.getAuthClaims(req);
        const logMetadata = {
            component: "registration-gateway",
            method: req.method ?? "GET",
            path: url.pathname,
            accountId: claims?.sub,
        };
        if (
            url.pathname === "/api/v1/registration/state" &&
            req.method === "GET"
        ) {
            const authenticatedClaims = ctx.requireAuth(req, res, "user");
            if (!authenticatedClaims) return true;
            const invitationPolicy = await getInvitationPolicy();
            const isFounder = await accountStore.isFounder(
                authenticatedClaims.sub,
            );
            const canInvite =
                authenticatedClaims.role === "owner" ||
                (authenticatedClaims.role === "admin" &&
                    invitationPolicy.adminInvitesEnabled) ||
                (isFounder && invitationPolicy.founderInvitesEnabled);
            const canGenerateToken =
                authenticatedClaims.role === "admin" ||
                authenticatedClaims.role === "owner";
            log?.("debug", "Read registration state.", {
                ...logMetadata,
                accountId: authenticatedClaims.sub,
                gatewayEnabled: isGatewayEnabled(),
                inviteEnabled: gateway.isInviteEnabled(),
                publicEnabled: gateway.isPublicEnabled(),
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    data: {
                        gatewayEnabled: isGatewayEnabled(),
                        inviteEnabled: gateway.isInviteEnabled(),
                        publicEnabled: gateway.isPublicEnabled(),
                        canInvite,
                        canGenerateToken,
                    },
                }),
            );
            return true;
        }

        if (
            url.pathname === "/api/v1/registration/policy" &&
            req.method === "GET"
        ) {
            const authenticatedClaims = ctx.requireAuth(req, res, "admin");
            if (!authenticatedClaims) return true;
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    data: {
                        ...(await getInvitationPolicy()),
                        publicRegistrationLabel:
                            gateway.publicRegistrationLabel(),
                        ssoProviders: listProviders().filter(
                            (provider) => provider.sso,
                        ),
                    },
                }),
            );
            return true;
        }

        if (
            url.pathname === "/api/v1/registration/policy" &&
            req.method === "PUT"
        ) {
            const authenticatedClaims = ctx.requireAuth(req, res, "owner");
            if (!authenticatedClaims) return true;
            const body = await readJson(req);
            const selected = body.activeSsoProviders;
            const available = new Set(
                listProviders()
                    .filter((provider) => provider.sso)
                    .map((provider) => provider.id),
            );
            if (
                selected !== undefined &&
                (!Array.isArray(selected) ||
                    selected.some((id) => !available.has(id)))
            ) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: { code: "invalid_registration_provider" },
                    }),
                );
                return true;
            }
            const current = await gateway.getInvitationPolicy();
            await gateway.setInvitationPolicy({
                activeSsoProviders: Array.isArray(selected)
                    ? [
                          ...current.activeSsoProviders.filter(
                              (id) => !available.has(id),
                          ),
                          ...selected,
                      ]
                    : current.activeSsoProviders,
                publicRegistrationEnabled:
                    typeof body.publicRegistrationEnabled === "boolean"
                        ? body.publicRegistrationEnabled
                        : current.publicRegistrationEnabled,
                founderInvitesEnabled:
                    typeof body.founderInvitesEnabled === "boolean"
                        ? body.founderInvitesEnabled
                        : current.founderInvitesEnabled,
                adminInvitesEnabled:
                    typeof body.adminInvitesEnabled === "boolean"
                        ? body.adminInvitesEnabled
                        : current.adminInvitesEnabled,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { saved: true } }));
            return true;
        }

        if (
            url.pathname === "/api/v1/registration/invite" &&
            req.method === "GET"
        ) {
            if (!gateway.isInviteEnabled()) {
                res.writeHead(409, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "invite_disabled",
                            message: "Invite registration is disabled",
                        },
                    }),
                );
                return true;
            }
            const token = String(url.searchParams.get("token") ?? "");
            if (!token) {
                log?.(
                    "warn",
                    "Invite lookup failed because token was missing.",
                    logMetadata,
                );
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "bad_request",
                            message: "token is required",
                        },
                    }),
                );
                return true;
            }
            const invite = await gateway.resolveInvite(token);
            if (!invite) {
                log?.(
                    "warn",
                    "Invite lookup failed because token was invalid.",
                    logMetadata,
                );
                res.writeHead(404, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "invalid_token",
                            message: "Invalid or expired registration token",
                        },
                    }),
                );
                return true;
            }
            log?.("debug", "Resolved registration invite.", {
                ...logMetadata,
                inviterAccountId: invite.inviterAccountId,
                inviteeEmail: invite.inviteeEmail,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    data: {
                        inviterDisplayName: invite.inviterDisplayName,
                        inviteeEmail: invite.inviteeEmail,
                        expiresAt: invite.expiresAt,
                    },
                }),
            );
            return true;
        }

        if (
            url.pathname === "/api/v1/registration/redeem" &&
            req.method === "POST"
        ) {
            if (!gateway.isInviteEnabled()) {
                res.writeHead(404, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "not_found",
                            message: "Route not found",
                        },
                    }),
                );
                return true;
            }
            const onboarding = ctx.getCapability<{
                issue(accountId: string): Promise<string>;
                listOperations(): string[];
            }>("auth:onboarding");
            let onboardingOperations: string[];
            try {
                if (!onboarding) throw new Error("onboarding_unavailable");
                await ctx.getCapability<() => Promise<void>>(
                    "auth:assertRegistrationValidationAvailable",
                )?.();
                onboardingOperations = onboarding.listOperations();
            } catch (error) {
                const code =
                    error instanceof Error &&
                    error.message === "user_validation_unavailable"
                        ? "registration_configuration_unavailable"
                        : "onboarding_unavailable";
                log?.("error", "registration_onboarding_unavailable", {
                    ...logMetadata,
                    operation: "redeemOnboarding",
                    code,
                    errorName:
                        error instanceof Error ? error.name : "UnknownError",
                });
                res.writeHead(503, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: { code },
                    }),
                );
                return true;
            }
            const body = await readJson(req);
            const token = String(body.token ?? "").trim();
            const username = String(body.username ?? "").trim();
            const password = String(body.password ?? "");
            const displayName = String(body.displayName ?? "").trim();
            const email = String(body.email ?? "").trim();
            let accountCreated = false;
            try {
                const result = await gateway.redeemInvite({
                    token,
                    username,
                    password,
                    displayName,
                    email,
                });
                accountCreated = true;
                const verifyToken = await onboarding.issue(
                    result.createdAccountId,
                );
                log?.("info", "Redeemed registration invite.", {
                    ...logMetadata,
                    createdAccountId: result.createdAccountId,
                    inviterAccountId: result.inviterAccountId,
                });
                res.writeHead(201, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        data: {
                            ...result,
                            verifyToken,
                            onboardingOperations,
                        },
                    }),
                );
            } catch (error) {
                const code = accountCreated
                    ? "onboarding_unavailable"
                    : error instanceof Error
                      ? error.message === "provider_username_taken"
                          ? "username_taken"
                          : error.message
                      : "redeem_failed";
                log?.("warn", "Invite redemption failed.", {
                    ...logMetadata,
                    code,
                    username,
                    accountCreated,
                });
                const status = accountCreated
                    ? 503
                    : redeemInviteErrorStatus(code);
                res.writeHead(status, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: { code, message: code },
                        data: { accountCreated },
                    }),
                );
            }
            return true;
        }

        if (
            url.pathname === "/api/v1/registration/tokens" &&
            req.method === "GET"
        ) {
            if (!gateway.isInviteEnabled()) {
                res.writeHead(404, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "not_found",
                            message: "Route not found",
                        },
                    }),
                );
                return true;
            }
            const authenticatedClaims = ctx.requireAuth(req, res, "user");
            if (!authenticatedClaims) return true;
            const isFounder = await accountStore.isFounder(
                authenticatedClaims.sub,
            );
            const invitationPolicy = await getInvitationPolicy();
            const canInvite =
                authenticatedClaims.role === "owner" ||
                (authenticatedClaims.role === "admin" &&
                    invitationPolicy.adminInvitesEnabled) ||
                (isFounder && invitationPolicy.founderInvitesEnabled);
            if (!canInvite) {
                res.writeHead(403, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: { code: "forbidden", message: "Access denied" },
                    }),
                );
                return true;
            }
            const invites = await gateway.listInvites({
                inviterAccountId: authenticatedClaims.sub,
                includeClosed: url.searchParams.get("includeClosed") === "true",
            });
            log?.("debug", "Listed registration invites.", {
                ...logMetadata,
                accountId: authenticatedClaims.sub,
                count: invites.length,
                includeClosed: url.searchParams.get("includeClosed") === "true",
            });
            res.writeHead(200, {
                "content-type": "application/json",
                "cache-control": "no-store",
            });
            res.end(JSON.stringify({ data: invites }));
            return true;
        }

        if (
            url.pathname === "/api/v1/registration/tokens" &&
            req.method === "POST"
        ) {
            if (!gateway.isInviteEnabled()) {
                res.writeHead(404, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "not_found",
                            message: "Route not found",
                        },
                    }),
                );
                return true;
            }
            const authenticatedClaims = ctx.requireAuth(req, res, "user");
            if (!authenticatedClaims) return true;
            const isPrivilegedRole =
                authenticatedClaims.role === "admin" ||
                authenticatedClaims.role === "owner";
            const isFounder = await accountStore.isFounder(
                authenticatedClaims.sub,
            );
            const invitationPolicy = await getInvitationPolicy();
            const canInvite =
                authenticatedClaims.role === "owner" ||
                (authenticatedClaims.role === "admin" &&
                    invitationPolicy.adminInvitesEnabled) ||
                (isFounder && invitationPolicy.founderInvitesEnabled);
            if (!canInvite) {
                res.writeHead(403, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: { code: "forbidden", message: "Access denied" },
                    }),
                );
                return true;
            }
            const body = await readJson(req);
            const deliverEmail = body.delivery !== "manual";
            if (!deliverEmail && !isPrivilegedRole) {
                res.writeHead(403, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: { code: "forbidden", message: "Access denied" },
                    }),
                );
                return true;
            }
            const inviteeEmail = String(body.email ?? "")
                .trim()
                .toLowerCase();
            if (
                body.operationId === undefined &&
                deliverEmail &&
                !inviteeEmail
            ) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "bad_request",
                            message: "email is required",
                        },
                    }),
                );
                return true;
            }
            try {
                const result = await pollInvite(
                    req,
                    res,
                    body,
                    { accountId: authenticatedClaims.sub },
                    async () => {
                        const trustedDomains = await getTrustedDomains();
                        if (inviteeEmail && trustedDomains.length > 0) {
                            const emailDomain =
                                inviteeEmail.split("@")[1] ?? "";
                            const allowed = matchesTrustedDomain(
                                emailDomain,
                                trustedDomains,
                            );
                            if (!allowed) {
                                throw new Error("email_domain_not_allowed");
                            }
                        }
                        const inviterDisplayName =
                            (await accountStore.getDisplayName(
                                authenticatedClaims.sub,
                            )) ?? authenticatedClaims.sub;
                        const policy = deliverEmail
                            ? ctx.getCapability<
                                  () => { minimumIntervalMs: number }
                              >("notify:emailDeliveryPolicy")
                            : undefined;
                        const cooldown = Math.ceil(
                            (policy?.().minimumIntervalMs ?? 0) / 1000,
                        );
                        const created = await gateway.issueInvite({
                            inviterAccountId: authenticatedClaims.sub,
                            inviterDisplayName,
                            inviteeEmail,
                            inviterIsFounder: !isPrivilegedRole && isFounder,
                            inviteBaseUrl: inviteBaseUrl(),
                            deliverEmail,
                        });
                        log?.("info", "Issued registration invite.", {
                            ...logMetadata,
                            accountId: authenticatedClaims.sub,
                            operation: "issueInvite",
                            deliverEmail,
                        });
                        return { created, cooldown };
                    },
                );
                if (!result) return true;
                const { created, cooldown } = result;
                res.writeHead(201, deliveryHeaders(cooldown));
                res.end(JSON.stringify({ data: created }));
            } catch (error) {
                const reason =
                    error instanceof Error ? error.message : "invite_failed";
                const retry = deliveryRetrySeconds(error);
                const status = retry ? 429 : issueInviteErrorStatus(reason);
                const code = retry
                    ? "email_rate_limited"
                    : status === 500
                      ? "invite_failed"
                      : reason;
                log?.("error", "registration_invite_failed", {
                    ...logMetadata,
                    operation: "issueInvite",
                    accountId: authenticatedClaims.sub,
                    code,
                    retryAfterSeconds: retry,
                });
                res.writeHead(status, deliveryHeaders(retry, true));
                res.end(JSON.stringify({ error: { code, message: code } }));
            }
            return true;
        }

        const founderResetMatch = url.pathname.match(
            /^\/api\/v1\/registration\/founders\/([^/]+)\/reset-invite-limit$/,
        );
        if (founderResetMatch && req.method === "POST") {
            const authenticatedClaims = ctx.requireAuth(req, res, "admin");
            if (!authenticatedClaims) return true;
            const accountId = decodeURIComponent(founderResetMatch[1]);
            await gateway.resetFounderInviteLimit(accountId);
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { reset: true } }));
            return true;
        }

        const revokeMatch = url.pathname.match(
            /^\/api\/v1\/registration\/tokens\/([^/]+)\/revoke$/,
        );
        if (revokeMatch && req.method === "POST") {
            if (!gateway.isInviteEnabled()) {
                res.writeHead(404, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "not_found",
                            message: "Route not found",
                        },
                    }),
                );
                return true;
            }
            const authenticatedClaims = ctx.requireAuth(req, res, "user");
            if (!authenticatedClaims) return true;
            const tokenId = decodeURIComponent(revokeMatch[1]);
            const isPrivilegedRole =
                authenticatedClaims.role === "admin" ||
                authenticatedClaims.role === "owner";
            const isFounder = await accountStore.isFounder(
                authenticatedClaims.sub,
            );
            if (!isPrivilegedRole && !isFounder) {
                res.writeHead(403, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: { code: "forbidden", message: "Access denied" },
                    }),
                );
                return true;
            }
            if (!isPrivilegedRole) {
                const myInvites = await gateway.listInvites({
                    inviterAccountId: authenticatedClaims.sub,
                });
                if (!myInvites.some((invite) => invite.id === tokenId)) {
                    res.writeHead(403, {
                        "content-type": "application/json",
                    });
                    res.end(
                        JSON.stringify({
                            error: {
                                code: "forbidden",
                                message: "Access denied",
                            },
                        }),
                    );
                    return true;
                }
            }
            const revoked = await gateway.revokeInvite({
                tokenId,
                revokedByAccountId: authenticatedClaims.sub,
            });
            if (!revoked) {
                log?.(
                    "warn",
                    "Registration invite revocation failed because token was not found.",
                    {
                        ...logMetadata,
                        accountId: authenticatedClaims.sub,
                        tokenId,
                    },
                );
                res.writeHead(404, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "not_found",
                            message: "Token not found",
                        },
                    }),
                );
                return true;
            }
            log?.("info", "Revoked registration invite.", {
                ...logMetadata,
                accountId: authenticatedClaims.sub,
                tokenId,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: { revoked: true } }));
            return true;
        }

        if (
            url.pathname === "/api/v1/registration/token-manager" &&
            req.method === "GET"
        ) {
            if (!gateway.isInviteEnabled()) {
                res.writeHead(302, { location: "/dashboard" });
                res.end();
                return true;
            }
            const session = ctx.getCookieSession(req);
            if (!session) {
                res.writeHead(302, { location: "/login" });
                res.end();
                return true;
            }
            res.writeHead(302, { location: "/administration" });
            res.end();
            return true;
        }

        return false;
    };
}
