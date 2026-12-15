import type { IncomingMessage, ServerResponse } from "node:http";
import {
    extractBearerToken,
    extractCookieToken,
} from "../../api/reuse/access-token-http.js";
import {
    getAccessTokenTtlSeconds,
    lookupAccessToken,
    verifyAccessToken,
    type AccessRole,
} from "./access-tokens.js";
import {
    hasMinRole,
    isRoleAllowed,
    isAccessRole,
    type RoleAccessPolicy,
} from "@cognis/core";

export { hasMinRole, isRoleAllowed, isAccessRole };
export type { RoleAccessPolicy };

const pageScriptOriginsByOwner = new Map<string, Set<string>>();
const limitedAuthPathAllowances = new Map<
    string,
    (path: string, accountId: string) => boolean
>();

function normalizePageResourceOrigin(
    rawOrigin: string | null | undefined,
): string | null {
    const trimmed = String(rawOrigin ?? "").trim();
    if (!trimmed) return null;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return null;
        }
        return `${parsed.protocol}//${parsed.host}`;
    } catch {
        return null;
    }
}

function listPageHttpOrigins(): string[] {
    return Array.from(pageScriptOriginsByOwner.values())
        .flatMap((origins) => Array.from(origins))
        .sort();
}

function listPageConnectOrigins(): string[] {
    return listPageHttpOrigins().flatMap((origin) => {
        const parsed = new URL(origin);
        if (parsed.protocol === "https:")
            return [origin, `wss://${parsed.host}`];
        if (parsed.protocol === "http:") return [origin, `ws://${parsed.host}`];
        return [origin];
    });
}

function buildPageResourceDirective(name: string): string {
    const allowedSources = [
        "'self'",
        ...(name === "connect-src"
            ? listPageConnectOrigins()
            : listPageHttpOrigins()),
    ];
    return `${name} ${allowedSources.join(" ")}`;
}

export function registerPageScriptOrigins(
    ownerId: string,
    rawOrigins: Array<string | null | undefined>,
): string[] {
    const normalizedOwnerId = String(ownerId ?? "").trim();
    if (!normalizedOwnerId) return [];

    const origins = Array.from(
        new Set(
            rawOrigins
                .map((rawOrigin) => normalizePageResourceOrigin(rawOrigin))
                .filter((origin): origin is string => Boolean(origin)),
        ),
    ).sort();

    if (origins.length === 0) {
        pageScriptOriginsByOwner.delete(normalizedOwnerId);
        return [];
    }

    pageScriptOriginsByOwner.set(normalizedOwnerId, new Set(origins));
    return origins;
}

export function registerPageScriptOrigin(
    rawOrigin: string | null | undefined,
): string | null {
    const registeredOrigins = registerPageScriptOrigins("global", [rawOrigin]);
    return registeredOrigins[0] ?? null;
}

export function registerLimitedAuthPathAllowance(
    ownerId: string,
    predicate: (path: string, accountId: string) => boolean,
): void {
    const normalizedOwnerId = String(ownerId ?? "").trim();
    if (!normalizedOwnerId) return;
    limitedAuthPathAllowances.set(normalizedOwnerId, predicate);
}

export interface AuthClaims {
    purpose: "session" | "share";
    sub: string;
    role: AccessRole;
    providerId: string;
    setupPending: boolean;
    ttlSeconds: number | null;
}

function isTfaSetupPendingPathAllowed(
    path: string,
    accountId: string,
): boolean {
    if (
        path.startsWith("/api/v1/ui/") ||
        path === "/api/v1/auth/password-change-capability" ||
        path === "/api/v1/auth/security-sections" ||
        path === "/api/v1/auth/setup-status" ||
        path === "/api/v1/auth/session-identity"
    ) {
        return true;
    }
    const encodedAccountId = encodeURIComponent(accountId);
    return (
        path === `/api/v1/users/${encodedAccountId}/info` ||
        path.startsWith(`/api/v1/users/${encodedAccountId}/preferences/`)
    );
}

function isRegisteredLimitedPathAllowed(
    path: string,
    accountId: string,
): boolean {
    for (const predicate of limitedAuthPathAllowances.values()) {
        if (predicate(path, accountId)) {
            return true;
        }
    }
    return false;
}

/**
 * Returns true when the caller may read or write another user's data.
 * Access is granted if the caller is the target user themselves, or if the
 * caller holds at least admin rank (which includes owner).
 */
export function canAccessUserData(
    claims: { sub: string; role: AccessRole },
    targetUsername: string,
): boolean {
    return claims.sub === targetUsername || hasMinRole(claims.role, "admin");
}

export function sessionDenialCode(req: IncomingMessage) {
    const token = extractBearerToken(req) ?? extractCookieToken(req);
    const stored = token ? lookupAccessToken(token) : null;
    return stored?.revoked &&
        stored.revocationReason === "session_timeout_changed"
        ? "session_timeout_changed"
        : "unauthorized";
}

function assessCredential(
    req: IncomingMessage,
    purpose: "session" | "share",
): AuthClaims | "tfa_setup_required" | null {
    const token = extractBearerToken(req) ?? extractCookieToken(req);
    if (!token) return null;
    const access = verifyAccessToken(token, { purpose });
    if (!access) return null;
    const requestPath = String(req.url ?? "").split("?")[0] || "/";
    if (
        access.setupPending &&
        !isTfaSetupPendingPathAllowed(requestPath, access.sub) &&
        !isRegisteredLimitedPathAllowed(requestPath, access.sub)
    ) {
        return "tfa_setup_required";
    }
    return {
        purpose,
        sub: access.sub,
        role: access.role,
        providerId: access.providerId,
        setupPending: access.setupPending,
        ttlSeconds: getAccessTokenTtlSeconds(token),
    };
}

export function readCredentialClaims(
    req: IncomingMessage,
    purpose: "session" | "share" = "session",
): AuthClaims | null {
    if (purpose !== "session" && purpose !== "share") return null;
    const claims = assessCredential(req, purpose);
    return claims === "tfa_setup_required" ? null : claims;
}

export function getAuthClaims(req: IncomingMessage): AuthClaims | null {
    return readCredentialClaims(req, "session");
}

export function requireAuth(
    req: IncomingMessage,
    res: ServerResponse,
    minRole: AccessRole = "user",
) {
    const claims = assessCredential(req, "session");
    if (claims === "tfa_setup_required") {
        res.writeHead(403, { "content-type": "application/json" });
        res.end(
            JSON.stringify({
                error: {
                    code: "tfa_setup_required",
                    message:
                        "Two-factor setup must be completed before accessing this resource",
                },
            }),
        );
        return null;
    }
    if (!claims) {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(
            JSON.stringify({
                error: { code: "unauthorized", message: "Login required" },
            }),
        );
        return null;
    }
    if (!hasMinRole(claims.role, minRole)) {
        res.writeHead(403, { "content-type": "application/json" });
        res.end(
            JSON.stringify({
                error: {
                    code: "forbidden",
                    message: `Requires ${minRole} scope`,
                },
            }),
        );
        return null;
    }
    return claims;
}

export function requireRoleAccess(
    req: IncomingMessage,
    res: ServerResponse,
    policy: RoleAccessPolicy,
): AuthClaims | null {
    const claims = requireAuth(req, res, policy.minRole ?? "user");
    if (!claims) return null;
    if (!policy.onlyRole || claims.role === policy.onlyRole) {
        return claims;
    }
    res.writeHead(403, { "content-type": "application/json" });
    res.end(
        JSON.stringify({
            error: {
                code: "forbidden",
                message: `Requires ${policy.onlyRole} role`,
            },
        }),
    );
    return null;
}

/**
 * Reads the session cookie and returns the session claims, or null when the
 * visitor is not logged in or the token is invalid. Used by page-serving
 * routes to gate HTML delivery behind authentication.
 */
export function getCookieSession(
    req: IncomingMessage,
): Omit<AuthClaims, "ttlSeconds" | "purpose"> | null {
    const cookie = req.headers.cookie ?? "";
    const match = cookie.match(/(?:^|; )cognis_access_token=([^;]+)/);
    if (!match) return null;
    const token = decodeURIComponent(match[1]);
    const access = verifyAccessToken(token);
    if (!access) return null;
    return {
        sub: access.sub,
        role: access.role,
        providerId: access.providerId,
        setupPending: access.setupPending,
    };
}

/**
 * Applies the standard security response headers for pages served as HTML.
 * Call this before writing a 200 response body for any HTML page route.
 */
export function setPageSecurityHeaders(res: ServerResponse): void {
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("x-frame-options", "DENY");
    res.setHeader("referrer-policy", "no-referrer");
    res.setHeader(
        "content-security-policy",
        [
            "default-src 'self'",
            "img-src 'self' blob:",
            "media-src 'self' blob:",
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
            "font-src 'self' https://fonts.gstatic.com",
            buildPageResourceDirective("script-src"),
            buildPageResourceDirective("script-src-elem"),
            buildPageResourceDirective("connect-src"),
            "frame-src 'self' https: http:",
            "worker-src 'self'",
            "manifest-src 'self'",
        ].join("; "),
    );
}
