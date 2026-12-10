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

export function createRegistrationRoutes(
    gateway: CoreRegistrationGateway,
    accountStore: LocalAccountStore,
    getTrustedDomains: () => Promise<string[]> = async () => [],
    isGatewayEnabled: () => boolean = () => true,
    log?: GatewayBootstrapContext["log"],
    routeContext?: RouteContext,
) {
    const ctx = resolveRouteContext(routeContext);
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
                    data: await getInvitationPolicy(),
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
            await gateway.setInvitationPolicy({
                publicRegistrationEnabled:
                    body.publicRegistrationEnabled === true,
                founderInvitesEnabled: body.founderInvitesEnabled !== false,
                adminInvitesEnabled: body.adminInvitesEnabled !== false,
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
            url.pathname === "/api/v1/registration/check" &&
            req.method === "POST"
        ) {
            const { username, token } = await readJson(req, { maxBytes: 2048 });
            let errorCode: string | null;
            let status: number;
            if (!isGatewayEnabled()) {
                status = 403;
                errorCode = "registrations_disabled";
            } else if (token !== undefined) {
                const invite =
                    gateway.isInviteEnabled() && typeof token === "string"
                        ? await gateway.resolveInvite(token)
                        : null;
                errorCode = !invite
                    ? "invalid_token"
                    : !(await accountStore.exists(invite.inviterAccountId))
                      ? "inviter_not_found"
                      : null;
                status = errorCode === "inviter_not_found" ? 409 : 400;
            } else {
                errorCode = gateway.isPublicEnabled()
                    ? null
                    : "registrations_disabled";
                status = 403;
            }
            if (!errorCode) {
                try {
                    const checkUsername = ctx.getCapability<
                        (value: string) => Promise<string | null>
                    >("auth:checkRegistrationUsername");
                    if (!checkUsername)
                        throw new Error(
                            "registration_username_check_unavailable",
                        );
                    errorCode = await checkUsername(
                        typeof username === "string" ? username.trim() : "",
                    );
                    status = errorCode === "username_taken" ? 409 : 400;
                } catch (error) {
                    log?.("error", "registration_username_check_failed", {
                        ...logMetadata,
                        operation: "checkRegistrationUsername",
                        errorName:
                            error instanceof Error ? error.name : "Error",
                    });
                    errorCode = "username_check_unavailable";
                    status = 503;
                }
            }
            res.writeHead(errorCode ? status : 204, {
                "cache-control": "no-store",
                ...(errorCode ? { "content-type": "application/json" } : {}),
            });
            res.end(
                errorCode
                    ? JSON.stringify({ error: { code: errorCode } })
                    : undefined,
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
            if (deliverEmail && !inviteeEmail) {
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
            const trustedDomains = await getTrustedDomains();
            if (inviteeEmail && trustedDomains.length > 0) {
                const emailDomain = inviteeEmail.split("@")[1] ?? "";
                const allowed = matchesTrustedDomain(
                    emailDomain,
                    trustedDomains,
                );
                if (!allowed) {
                    res.writeHead(422, {
                        "content-type": "application/json",
                    });
                    res.end(
                        JSON.stringify({
                            error: {
                                code: "email_domain_not_allowed",
                                message: "email_domain_not_allowed",
                            },
                        }),
                    );
                    return true;
                }
            }
            const inviterDisplayName =
                (await accountStore.getDisplayName(authenticatedClaims.sub)) ??
                authenticatedClaims.sub;
            try {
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
                    inviteeEmail,
                    tokenId: created.tokenId,
                });
                res.writeHead(201, { "content-type": "application/json" });
                res.end(JSON.stringify({ data: created }));
            } catch (error) {
                const code =
                    error instanceof Error ? error.message : "invite_failed";
                log?.("warn", "Registration invite issuance failed.", {
                    ...logMetadata,
                    accountId: authenticatedClaims.sub,
                    inviteeEmail,
                    code,
                });
                const status = issueInviteErrorStatus(code);
                res.writeHead(status, {
                    "content-type": "application/json",
                });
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
