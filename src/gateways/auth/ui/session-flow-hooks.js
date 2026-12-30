import { bindCapability } from "/static/reuse/capabilities.js";
import "./external-profile-sync.js";
import { createSessionIdentityClient } from "./session-identity.js";
/**
 * Auth-gateway default hooks for the `authenticate-session` and `load-page`
 * client-side flows.
 *
 * Registers stage hooks on the shared `uiCtx` singleton:
 *
 * `validate-stored-token` — verifies credential purpose through Auth,
 *   reads account information via apiFetch, and clears stale auth
 *   storage on failure. Returns `{ valid, reason, accountId, role }`.
 *
 * `enforce-setup-requirements` — when the token is valid, calls
 *   `/api/v1/auth/setup-status` to detect pending TFA/account-setup work.
 *   Returns `{ requiresSetup, redirectTo }`.
 *
 * `resolve-session` — assembles the final normalised session descriptor from
 *   prior stage results. This is the canonical result callers read. When a
 *   share token was attempted (`shareAttempted: true`) but failed to
 *   resolve, `requiresRedirect` stays false so the share page can render its
 *   own "share expired/deleted" fallback instead of being redirected to
 *   `/login`.
 *
 * `load-page` → `authenticate` — runs `authenticate-session` and redirects
 *   to `/login` (or `/settings#security` for TFA setup) when the session is
 *   invalid. Pages whose pathname is in `PUBLIC_AUTH_PATHNAMES` (i.e. `/login`
 *   and `/register`) are skipped entirely so they can load without a session
 *   and without triggering a redirect loop.
 *
 * `logout` — revokes the active server session, clears local account state,
 *   locks the keyring, and redirects to `/login`.
 */

import "/static/reuse/flow-registry.js";
import "/static/gateways/auth/reuse/password-confirmation.js";
import "/static/adapters/auth/keyring/keyring.js";
import { uiCtx } from "/static/reuse/ui-ctx.js";
import { isOffline } from "/static/reuse/offline-state.js";
import { apiFetch } from "/static/reuse/api-client.js";

const log = bindCapability("ui:log");

const AUTH_SETUP_CACHE_TTL_MS = 5_000;
let authSetupCacheExpiresAt = 0;
let authSetupRequiredCached = false;
let sessionExpiryNavigationPending = false;
const accountInfoByAccount = new Map();
let verifiedOfflineSession = null;

const sessionIdentity = createSessionIdentityClient(
    apiFetch,
    () => localStorage.getItem("cognis_access_token"),
    log,
);
uiCtx.capabilities.contribute("session:verifyIdentity", sessionIdentity.verify);
uiCtx.capabilities.contribute(
    "session:getVerifiedIdentity",
    sessionIdentity.get,
);

function isGuestSession() {
    return sessionIdentity.get()?.purpose === "share";
}

uiCtx.capabilities.contribute("session:isGuest", isGuestSession);
function isOfflineSessionValid() {
    const expiry = localStorage.getItem("cognis_session_expires_at");
    return Boolean(
        !isGuestSession() &&
        typeof verifiedOfflineSession?.instance === "string" &&
        verifiedOfflineSession.instance.length > 0 &&
        verifiedOfflineSession?.ready === true &&
        verifiedOfflineSession.setupKnown === true &&
        verifiedOfflineSession.token ===
            localStorage.getItem("cognis_access_token") &&
        verifiedOfflineSession.account ===
            localStorage.getItem("cognis_account") &&
        (!expiry || Date.parse(expiry) > Date.now()),
    );
}

uiCtx.capabilities.contribute("session:isOfflineValid", isOfflineSessionValid);
uiCtx.capabilities.contribute("session:getOfflineIdentity", () =>
    isOfflineSessionValid()
        ? {
              account: verifiedOfflineSession.account,
              instance: verifiedOfflineSession.instance,
              session: verifiedOfflineSession.token,
          }
        : null,
);
uiCtx.capabilities.contribute(
    "session:isAuthenticated",
    () =>
        sessionIdentity.get()?.purpose === "session" &&
        sessionIdentity.get()?.sub === localStorage.getItem("cognis_account"),
);

uiCtx.capabilities.contribute(
    "session:getAccountInfo",
    (accountId) => accountInfoByAccount.get(accountId) ?? null,
);

function getFirstResult(stageResults, stageId) {
    return (
        (stageResults[stageId] ?? []).find((result) => result != null) ?? null
    );
}

function isStoredSessionCurrent(token, account) {
    return (
        token === localStorage.getItem("cognis_access_token") &&
        account === localStorage.getItem("cognis_account")
    );
}

function clearStoredSession({
    clearKeyring = false,
    skipKeyring = false,
} = {}) {
    verifiedOfflineSession = null;
    sessionIdentity.clear();
    if (!skipKeyring) {
        const keyringAction = clearKeyring
            ? uiCtx.capabilities.get("keyring:clearAccountState")
            : uiCtx.capabilities.get("keyring:lock");
        void keyringAction?.();
    }
    localStorage.removeItem("cognis_access_token");
    localStorage.removeItem("cognis_account");
    localStorage.removeItem("cognis_display_name");
    localStorage.removeItem("cognis_role");
    localStorage.removeItem("cognis_is_founder");
    localStorage.removeItem("cognis_session_expires_at");
    localStorage.removeItem("cognis_provider_id");
    localStorage.removeItem("cognis_user_validation_mode");
    document.cookie = "cognis_access_token=; Path=/; Max-Age=0";
}

uiCtx.extendFlow(
    "logout",
    "revokeSession",
    { id: "authGateway:revokeLogoutSession" },
    async () => {
        try {
            await apiFetch("/api/v1/auth/logout", { method: "POST" });
        } catch {
            return { revoked: false };
        }
        return { revoked: true };
    },
);

uiCtx.extendFlow(
    "logout",
    "clearSession",
    { id: "authGateway:clearLogoutSession" },
    async () => {
        await uiCtx.capabilities.get("keyring:lock")?.();
        clearStoredSession({ skipKeyring: true });
        return { cleared: true };
    },
);

uiCtx.extendFlow(
    "logout",
    "redirectToLogin",
    { id: "authGateway:redirectLogoutToLogin" },
    () => {
        window.location.href = "/login";
        return { redirectTo: "/login" };
    },
);

uiCtx.extendFlow(
    "authenticate-session",
    "validate-stored-token",
    { id: "auth-gateway:validate-stored-token" },
    async () => {
        const token = localStorage.getItem("cognis_access_token");
        const account = localStorage.getItem("cognis_account");
        if (!token) {
            clearStoredSession();
            return { valid: false, reason: "session_expired" };
        }
        const offlineSession = () => {
            return isOfflineSessionValid()
                ? verifiedOfflineSession.result
                : { valid: false, reason: null };
        };
        if (isOffline()) return offlineSession();
        try {
            const verification = await sessionIdentity.verifyResult(token);
            const identity = verification?.identity;
            if (!isStoredSessionCurrent(token, account))
                return { valid: false, reason: "session_changed" };
            if (identity?.purpose === "share")
                return {
                    valid: false,
                    reason: "guest_session",
                    purpose: "share",
                };
            if (identity?.purpose !== "session" || identity.sub !== account) {
                clearStoredSession();
                return {
                    valid: false,
                    reason: verification?.reason ?? "session_expired",
                };
            }
            const response = await apiFetch(
                "/api/v1/users/" + encodeURIComponent(account) + "/info",
                { suppressAccessDeniedEvent: true },
            );
            if (!isStoredSessionCurrent(token, account))
                return { valid: false, reason: "session_changed" };
            if (response.ok) {
                const payload = await response.json().catch(() => null);
                if (!isStoredSessionCurrent(token, account))
                    return { valid: false, reason: "session_changed" };
                if (payload?.data) {
                    accountInfoByAccount.set(account, payload.data);
                }
                if (payload?.data?.enabled === false) {
                    clearStoredSession();
                    return { valid: false, reason: "account_disabled" };
                }
                const result = {
                    valid: true,
                    reason: null,
                    accountId: account,
                    role: identity.role,
                    purpose: identity.purpose,
                };
                const previous =
                    verifiedOfflineSession?.token === token &&
                    verifiedOfflineSession?.account === account
                        ? verifiedOfflineSession
                        : null;
                if (!previous) authSetupCacheExpiresAt = 0;
                verifiedOfflineSession = {
                    token,
                    account,
                    result,
                    ready: previous?.ready === true,
                    setupKnown: previous?.setupKnown === true,
                    instance: previous?.instance,
                };
                return result;
            }
            if (isOffline()) return offlineSession();
            if (response.status === 404) {
                clearStoredSession({ clearKeyring: true });
                return { valid: false, reason: "account_deleted" };
            }
            if (response.status === 401 || response.status === 403) {
                clearStoredSession();
                return { valid: false, reason: "session_expired" };
            }
        } catch {
            if (!isStoredSessionCurrent(token, account))
                return { valid: false, reason: "session_changed" };
            if (isOffline()) return offlineSession();
            return { valid: false, reason: null };
        }
        clearStoredSession();
        return { valid: false, reason: "session_expired" };
    },
);

uiCtx.extendFlow(
    "authenticate-session",
    "enforce-setup-requirements",
    { id: "auth-gateway:enforce-setup-requirements" },
    async (stageCtx) => {
        const tokenResult = getFirstResult(
            stageCtx.stageResults,
            "validate-stored-token",
        );
        const alternateResult = getFirstResult(
            stageCtx.stageResults,
            "apply-alternate-auth",
        );
        if (alternateResult?.reason === "session_changed")
            return {
                requiresSetup: false,
                redirectTo: null,
                reason: "session_changed",
            };
        if (alternateResult?.isGuestSession === true)
            return { requiresSetup: false, redirectTo: null };
        if (!tokenResult?.valid && !alternateResult?.authenticated) {
            return { requiresSetup: false, redirectTo: null };
        }
        const normalizedHash = String(window.location.hash ?? "").toLowerCase();
        const isSecurityRoute =
            window.location.pathname === "/settings" &&
            normalizedHash === "#security";
        if (isOffline() || Date.now() < authSetupCacheExpiresAt) {
            if (!authSetupRequiredCached)
                return { requiresSetup: false, redirectTo: null };
            if (isSecurityRoute)
                return { requiresSetup: true, redirectTo: null };
            return { requiresSetup: true, redirectTo: "/settings#security" };
        }
        if (!localStorage.getItem("cognis_access_token")) {
            authSetupRequiredCached = false;
            authSetupCacheExpiresAt = Date.now() + AUTH_SETUP_CACHE_TTL_MS;
            return { requiresSetup: false, redirectTo: null };
        }
        const snapshot = verifiedOfflineSession;
        const token = localStorage.getItem("cognis_access_token");
        const account = localStorage.getItem("cognis_account");
        const isCurrent = () =>
            isStoredSessionCurrent(token, account) &&
            verifiedOfflineSession === snapshot;
        const changedSession = {
            requiresSetup: false,
            redirectTo: null,
            reason: "session_changed",
        };
        try {
            const response = await apiFetch("/api/v1/auth/setup-status");
            if (!isCurrent()) return changedSession;
            if (!response.ok) throw new Error("setup_status_unavailable");
            const data = (await response.json())?.data;
            if (!isCurrent()) return changedSession;
            if (
                typeof data?.accountInstanceId !== "string" ||
                !data.accountInstanceId.trim()
            )
                throw new Error("account_instance_unavailable");
            if (verifiedOfflineSession)
                verifiedOfflineSession.instance = data.accountInstanceId;
            if (
                verifiedOfflineSession &&
                (data?.requiresSetup || data?.integrations?.length)
            ) {
                verifiedOfflineSession.setupKnown = false;
                verifiedOfflineSession.ready = false;
            }
            for (const integration of data?.integrations ?? []) {
                const scriptUrl = new URL(
                    integration.scriptUrl,
                    window.location.origin,
                );
                if (
                    scriptUrl.origin !== window.location.origin ||
                    !scriptUrl.pathname.startsWith("/static/")
                ) {
                    throw new Error("invalid_setup_integration");
                }
                const client = await import(scriptUrl.href);
                if (!isCurrent()) return changedSession;
                await client.enforceSetup({ accountId: account });
                if (!isCurrent()) return changedSession;
            }
            if (verifiedOfflineSession)
                verifiedOfflineSession.setupKnown = true;
            authSetupRequiredCached = data?.requiresSetup === true;
        } catch (error) {
            if (!isCurrent()) return changedSession;
            if (
                isOffline() &&
                verifiedOfflineSession?.ready &&
                verifiedOfflineSession.setupKnown &&
                !authSetupRequiredCached
            ) {
                return { requiresSetup: false, redirectTo: null };
            }
            void log("error", "[auth]:setup-enforcement-failed", {
                component: "auth",
                operation: "enforceSetup",
                error,
            });
            if (verifiedOfflineSession) {
                verifiedOfflineSession.ready = false;
                verifiedOfflineSession.setupKnown = false;
            }
            authSetupRequiredCached = true;
            return { requiresSetup: true, redirectTo: "/login" };
        }
        authSetupCacheExpiresAt = Date.now() + AUTH_SETUP_CACHE_TTL_MS;
        if (!authSetupRequiredCached)
            return { requiresSetup: false, redirectTo: null };
        if (isSecurityRoute) return { requiresSetup: true, redirectTo: null };
        return { requiresSetup: true, redirectTo: "/settings#security" };
    },
);

uiCtx.extendFlow(
    "authenticate-session",
    "resolve-session",
    { id: "auth-gateway:resolve-session" },
    (stageCtx) => {
        const tokenResult = getFirstResult(
            stageCtx.stageResults,
            "validate-stored-token",
        );
        const alternateResult = getFirstResult(
            stageCtx.stageResults,
            "apply-alternate-auth",
        );
        const setupResult = getFirstResult(
            stageCtx.stageResults,
            "enforce-setup-requirements",
        );

        if (
            tokenResult?.reason === "session_changed" ||
            alternateResult?.reason === "session_changed" ||
            setupResult?.reason === "session_changed"
        ) {
            return {
                authenticated: false,
                accountId: null,
                role: null,
                requiresRedirect: false,
                redirectTo: null,
                shareContext: null,
                isGuestSession: false,
                failureReason: "session_changed",
            };
        }

        if (setupResult?.requiresSetup && setupResult.redirectTo) {
            return {
                authenticated: false,
                accountId: null,
                role: null,
                requiresRedirect: true,
                redirectTo: setupResult.redirectTo,
                shareContext: null,
                isGuestSession: false,
            };
        }

        const authenticated =
            tokenResult?.valid === true ||
            alternateResult?.authenticated === true;
        if (
            isOffline() &&
            (!authenticated || verifiedOfflineSession?.ready !== true)
        )
            throw new Error("offline_operation_unavailable");
        if (!isOffline() && authenticated && verifiedOfflineSession)
            verifiedOfflineSession.ready =
                verifiedOfflineSession.setupKnown === true &&
                !setupResult?.requiresSetup;
        if (!authenticated) {
            if (alternateResult) {
                // A share token was present on this page (e.g. /share/:token)
                // but failed to resolve (expired, revoked, or invalid). The
                // share page owns rendering its own "share expired/deleted"
                // fallback screen for guests, so it must not be bounced to
                // /login here the way a normal expired session would be.
                return {
                    authenticated: false,
                    accountId: null,
                    role: null,
                    requiresRedirect: false,
                    redirectTo: null,
                    shareContext: null,
                    isGuestSession: false,
                    shareAttempted: true,
                    failureReason: alternateResult.reason ?? null,
                };
            }
            const reason = tokenResult?.reason ?? null;
            const redirectTo = reason
                ? "/login?reason=" + encodeURIComponent(reason)
                : "/login";
            return {
                authenticated: false,
                accountId: null,
                role: null,
                requiresRedirect: true,
                redirectTo,
                shareContext: null,
                isGuestSession: false,
                shareAttempted: false,
                failureReason: null,
            };
        }

        return {
            authenticated: true,
            accountId:
                tokenResult?.accountId ?? alternateResult?.accountId ?? null,
            role: tokenResult?.role ?? alternateResult?.role ?? "user",
            requiresRedirect: false,
            redirectTo: null,
            shareContext: alternateResult?.shareContext ?? null,
            isGuestSession: alternateResult?.isGuestSession === true,
            shareAttempted: alternateResult !== null,
            failureReason:
                alternateResult?.authenticated === false
                    ? (alternateResult.reason ?? null)
                    : null,
        };
    },
);

export function invalidateAuthSetupCache() {
    authSetupCacheExpiresAt = 0;
    authSetupRequiredCached = false;
}

const PUBLIC_AUTH_PATHNAMES = new Set(["/login", "/register"]);

window.addEventListener("cognis:api-access-denied", async (event) => {
    // Let a component that owns the denied request claim it before the
    // account-session fallback handles the event below.
    await Promise.resolve();
    if (
        event.detail?.handled === true ||
        event.detail?.status !== 401 ||
        sessionExpiryNavigationPending ||
        PUBLIC_AUTH_PATHNAMES.has(window.location.pathname) ||
        isGuestSession() ||
        !localStorage.getItem("cognis_access_token")
    ) {
        return;
    }
    sessionExpiryNavigationPending = true;
    try {
        const flowResult = await uiCtx.runFlow("authenticate-session", {});
        const session = getFirstResult(
            flowResult?.stageResults ?? {},
            "resolve-session",
        );
        if (session?.authenticated === true) {
            sessionExpiryNavigationPending = false;
            return;
        }
        if (session?.redirectTo === "/login?reason=session_timeout_changed") {
            window.location.replace(session.redirectTo);
            return;
        }
        window.location.replace("/dashboard");
    } catch (error) {
        void log("error", "[auth-gateway]:session-revalidation-failed", {
            error,
        });
        sessionExpiryNavigationPending = false;
    }
});

uiCtx.extendFlow(
    "load-page",
    "authenticate",
    { id: "auth-gateway:load-page-authenticate" },
    async (stageCtx) => {
        const mountCallback = stageCtx.input?.mount;
        if (PUBLIC_AUTH_PATHNAMES.has(window.location.pathname)) {
            stageCtx.data.mountFn = mountCallback;
            stageCtx.data.session = null;
            return { authenticated: false };
        }
        const signal = stageCtx.input?.signal;
        const flowResult = await uiCtx.runFlow("authenticate-session", {
            signal,
        });
        if (signal?.aborted) return { authenticated: false };
        const session =
            (flowResult?.stageResults?.["resolve-session"] ?? [])[0] ?? null;
        if (session?.requiresRedirect && session.redirectTo) {
            window.location.replace(session.redirectTo);
            stageCtx.data.redirected = true;
            return { authenticated: false, redirected: true };
        }
        stageCtx.data.mountFn = mountCallback;
        stageCtx.data.session = session;
        return { authenticated: session?.authenticated === true };
    },
);

uiCtx.extendFlow(
    "load-page",
    "mount-page",
    { id: "auth-gateway:load-page-mount" },
    async (stageCtx) => {
        if (stageCtx.data.redirected || stageCtx.input?.signal?.aborted)
            return { mounted: false };
        const mountCallback = stageCtx.data.mountFn ?? stageCtx.input?.mount;
        if (typeof mountCallback !== "function") return { mounted: false };
        const root = stageCtx.input?.root ?? null;
        await mountCallback(root, stageCtx.data.session);
        return { mounted: true };
    },
);
