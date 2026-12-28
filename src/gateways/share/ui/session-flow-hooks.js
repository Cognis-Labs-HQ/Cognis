/**
 * Share-gateway hook for the `apply-alternate-auth` stage of the
 * `authenticate-session` client-side flow.
 *
 * When the current URL matches `/share/:token`, this hook resolves the
 * share token via the API and configures the share page's renderer via a
 * `shareContext` descriptor:
 *
 * - If the visitor already has a valid full-account session AND the server
 *   reports they have direct access to the resource through that account
 *   (e.g. they are the meeting owner or an invited participant), their
 *   session is left untouched — no token swap happens, so the resource
 *   renders normally under their own identity and every subsequent request
 *   continues to authenticate as themselves.
 * - Otherwise (anonymous visitor, or a logged-in user without direct
 *   access), localStorage is swapped to the guest access token for the
 *   duration of the page session, using the share token as a one-time means
 *   of accessing the resource — without the share page ever touching
 *   localStorage directly.
 *
 * Token lifecycle (guest path only):
 * - The prior access token is stashed in sessionStorage before the swap.
 * - A `beforeunload` listener (removed via AbortSignal) restores the prior
 *   token when the user leaves the share page.
 *
 * Guest identity is established by Auth's verified credential contract.
 * Storage markers retain restoration state, never authentication evidence.
 * The verified guest remains scoped while navigating its content route. This lets
 * client-side navigation to other dashboard routes mount long enough for the
 * guest-navigation guard (see `/static/reuse/guest-blocked-popup.js` and the
 * app router) to intercept it with a "Guests cannot view this page" popup
 * instead of silently bouncing the guest to `/login`.
 *
 * This file must be imported before the first `authenticate-session` flow
 * run on any share page. `share.html` imports it as a module script so the
 * hook is registered before `index.js` runs the flow.
 */

import { bindCapability } from "/static/reuse/capabilities.js";
import "/static/reuse/page-flow-catalog.js";
import { uiCtx } from "/static/reuse/ui-ctx.js";
import { resolveReceivedShare } from "./received-share.js";
import { apiFetch } from "/static/reuse/api-client.js";
import {
    GUEST_SESSION_ACTIVE_STORAGE_KEY,
    isViewingAsGuest,
} from "./reuse/share-button.js";
import {
    listenForShareRevocation,
    publishShareRevoked,
} from "./session-events.js";
import { stopShareStatusWatch, watchShareStatus } from "./status-monitor.js";

const log = bindCapability("ui:log");

const ACCESS_TOKEN_KEY = "cognis_access_token";
const PREVIOUS_ACCESS_TOKEN_KEY = "cognis_prev_access_token";
const PREVIOUS_ACCOUNT_KEY = "cognis_prev_account";
const PREVIOUS_DISPLAY_NAME_KEY = "cognis_prev_display_name";
const GUEST_TOKEN_ACTIVE_KEY = GUEST_SESSION_ACTIVE_STORAGE_KEY;
const DISPLAY_NAME_KEY = "cognis_display_name";
const ACCOUNT_KEY = "cognis_account";
const ACCESS_DENIED_TOKEN_KEY = "cognis_share_access_denied_token";
let activeGuestSession = null;
let activeShareSession = null;
let accessDeniedNavigationPending = false;
let closedLiveShareToken = "";
let activeGuestKeyring = null;
let activatedGuestToken = null;
let pendingShareResolution = null;
const sessionIdentity = () =>
    JSON.stringify([
        localStorage.getItem(ACCOUNT_KEY),
        localStorage.getItem(ACCESS_TOKEN_KEY),
    ]);
const isCurrentResolution = (resolution) =>
    pendingShareResolution === resolution &&
    !resolution.signal.aborted &&
    resolution.identity === sessionIdentity();

uiCtx.extendFlow(
    "spawn-component-page",
    "validate",
    { id: "share-gateway:authorize-shared-component-page-spawn", order: 100 },
    ({ data }) => {
        const sharedPageIsActive =
            isActiveShareContentRoute(activeShareSession);
        if (data.requestValid && (isViewingAsGuest() || sharedPageIsActive)) {
            data.spawnAuthorized = true;
        }
    },
);

uiCtx.extendFlow(
    "spawn-component-page",
    "prepare",
    { id: "share-gateway:provide-component-page-share-context", order: 100 },
    ({ data }) => {
        const shareContext = activeShareSession?.session?.shareContext ?? null;
        if (!data.route || !shareContext || !isViewingAsGuest()) return;
        data.mountOptions = {
            ...data.mountOptions,
            shareContext,
        };
    },
);

function hasStoredAccountSession() {
    const identity = uiCtx.capabilities.get("session:getVerifiedIdentity")?.();
    return (
        identity?.purpose === "session" &&
        identity.sub === localStorage.getItem(ACCOUNT_KEY)
    );
}

function cancelPendingShareResolution() {
    pendingShareResolution?.controller.abort();
    pendingShareResolution = null;
}

function discardStaleGuestMarkers() {
    cancelPendingShareResolution();
    stopShareStatusMonitor();
    sessionStorage.removeItem(PREVIOUS_ACCESS_TOKEN_KEY);
    sessionStorage.removeItem(PREVIOUS_ACCOUNT_KEY);
    sessionStorage.removeItem(PREVIOUS_DISPLAY_NAME_KEY);
    sessionStorage.removeItem(GUEST_TOKEN_ACTIVE_KEY);
    delete document.body.dataset.shareGuest;
    activeGuestSession = null;
    activeShareSession = null;
}

function stopShareStatusMonitor() {
    stopShareStatusWatch();
}

async function navigateToMissingShare() {
    restoreGuestToken();
    const errorPath = "/error?code=404";
    const navigate = uiCtx.capabilities.get("ui:navigate");
    try {
        await navigate?.(errorPath);
    } catch (error) {
        void log("error", "[share] failed to open missing-share error route", {
            operation: "navigate_missing_share_error",
            error,
        });
    }
}

function startShareStatusMonitor(shareId) {
    stopShareStatusMonitor();
    if (!shareId) return;
    watchShareStatus(shareId, (response) => {
        // Admission-only providers own seat authorization. Link invalidation
        // is not evidence that the admitted guest's credential is invalid.
        if (
            isLiveGuestAdmission(activeShareSession) &&
            [401, 403, 404].includes(response.status)
        )
            return;
        if (
            [401, 404, 410].includes(response.status) &&
            isLiveGuestShare(activeShareSession)
        ) {
            return navigateToClosedLiveShare();
        }
        if (response.status === 404) {
            return navigateToMissingShare();
        }
        publishShareRevoked(shareId);
    });
}

function isLiveAccountShare(activeSession) {
    return (
        activeSession?.session?.isGuestSession === false &&
        activeSession.session.shareContext?.page?.liveSession === true &&
        activeSession.session.shareContext?.page?.liveAccountAdmission === true
    );
}

function isLiveGuestShare(activeSession) {
    return (
        activeSession?.session?.isGuestSession === true &&
        activeSession.session.shareContext?.page?.liveSession === true &&
        isViewingAsGuest()
    );
}

function isLiveGuestAdmission(activeSession) {
    return (
        isLiveGuestShare(activeSession) &&
        activeSession.session.shareContext?.page?.liveGuestAdmission === true
    );
}

async function navigateToClosedLiveShare() {
    const shareToken = activeShareSession?.shareToken;
    if (!shareToken || accessDeniedNavigationPending) return;
    closedLiveShareToken = shareToken;
    accessDeniedNavigationPending = true;
    restoreGuestToken();
    try {
        await uiCtx.capabilities.get("ui:navigate")?.(
            `/share/${encodeURIComponent(shareToken)}`,
            { replace: true, bypassGuard: true },
        );
    } catch (error) {
        void log("error", "share_live_session_exit_failed", {
            errorName: error?.name,
        });
    } finally {
        accessDeniedNavigationPending = false;
    }
}

window.addEventListener("cognis:api-access-denied", (event) => {
    if (accessDeniedNavigationPending) return;
    const shareToken = activeShareSession?.shareToken;
    const contentUrl = activeShareSession?.session?.shareContext?.contentUrl;
    if (!shareToken || !contentUrl) return;
    const activeUrl = new URL(window.location.href);
    const expectedUrl = new URL(contentUrl, window.location.origin);
    if (
        activeUrl.pathname !== expectedUrl.pathname ||
        activeUrl.search !== expectedUrl.search
    )
        return;
    event.detail.handled = true;
    sessionStorage.setItem(ACCESS_DENIED_TOKEN_KEY, shareToken);
    accessDeniedNavigationPending = true;
    restoreGuestToken();
    const navigate = uiCtx.capabilities.get("ui:navigate");
    Promise.resolve(
        navigate?.(`/share/${encodeURIComponent(shareToken)}`) ?? false,
    )
        .catch((error) => {
            void log("error", "[share] failed to open access-denied route", {
                operation: "navigateAccessDenied",
                errorName: error?.name,
            });
        })
        .finally(() => {
            accessDeniedNavigationPending = false;
        });
});

uiCtx.capabilities.contribute("session:ensureGuestKeyring", async () => {
    if (!isViewingAsGuest() || !activeGuestKeyring) return false;
    if (uiCtx.capabilities.get("keyring:isUnlocked")?.() === true) return true;
    const activateTemporaryKeyring = uiCtx.capabilities.get(
        "keyring:activateTemporary",
    );
    return Boolean(
        await activateTemporaryKeyring?.(
            activeGuestKeyring.accountId,
            activeGuestKeyring.passphrase,
        ),
    );
});
uiCtx.capabilities.contribute("session:isGuestAllowedPath", (path) => {
    const contentUrl = activeGuestSession?.session?.shareContext?.contentUrl;
    if (!contentUrl) return false;
    const expectedUrl = new URL(contentUrl, window.location.origin);
    const requestedUrl = new URL(path, window.location.origin);
    return (
        expectedUrl.pathname === requestedUrl.pathname &&
        expectedUrl.search === requestedUrl.search
    );
});

const SHARE_GUEST_PAGE_DEFAULTS = Object.freeze({
    showNavbar: false,
    showShareControls: false,
});

function resolveShareTokenFromRoute(routePath) {
    const routeUrl = new URL(
        String(routePath ?? window.location.href),
        window.location.origin,
    );
    const pathnameMatch = routeUrl.pathname.match(/^\/share\/(shr_[^/]+)$/);
    if (pathnameMatch) return decodeURIComponent(pathnameMatch[1]);
    const queryToken = String(routeUrl.searchParams.get("token") ?? "").trim();
    return queryToken.startsWith("shr_") ? queryToken : "";
}

function isActiveShareContentRoute(activeSession) {
    const contentUrl = activeSession?.session?.shareContext?.contentUrl;
    if (!contentUrl) return false;
    const expectedUrl = new URL(contentUrl, window.location.origin);
    return (
        expectedUrl.pathname === window.location.pathname &&
        expectedUrl.search === window.location.search
    );
}

function resolveActiveShareContentSession(activeSession) {
    const session = activeSession?.session;
    if (!session || session.isGuestSession === true) return session ?? null;
    return {
        ...session,
        shareContext: null,
    };
}

async function activateGuestToken(
    guestAccessToken,
    guestProfile = null,
    guestKeyring = null,
    resolution,
) {
    const normalized = String(guestAccessToken ?? "").trim();
    if (!normalized) return null;
    const startingToken = localStorage.getItem(ACCESS_TOKEN_KEY);
    const verifyIdentity = uiCtx.capabilities.get("session:verifyIdentity");
    let identity;
    try {
        identity = await verifyIdentity?.(normalized);
    } catch (error) {
        void log("error", "share_guest_identity_unavailable", {
            operation: "verifyGuestIdentity",
            errorName: error?.name,
        });
        return null;
    }
    if (
        !isCurrentResolution(resolution) ||
        localStorage.getItem(ACCESS_TOKEN_KEY) !== startingToken ||
        identity?.purpose !== "share" ||
        identity.sub !== guestKeyring?.accountId
    )
        return null;
    const guestSessionAlreadyActive = isViewingAsGuest();
    const prior = localStorage.getItem(ACCESS_TOKEN_KEY);
    const priorAccount = localStorage.getItem(ACCOUNT_KEY);
    const priorDisplayName = localStorage.getItem(DISPLAY_NAME_KEY);
    const hasAccountSession = hasStoredAccountSession();
    if (!guestSessionAlreadyActive || hasAccountSession) {
        if (prior) {
            sessionStorage.setItem(PREVIOUS_ACCESS_TOKEN_KEY, prior);
        } else {
            sessionStorage.removeItem(PREVIOUS_ACCESS_TOKEN_KEY);
        }
        if (priorAccount) {
            sessionStorage.setItem(PREVIOUS_ACCOUNT_KEY, priorAccount);
        } else {
            sessionStorage.removeItem(PREVIOUS_ACCOUNT_KEY);
        }
        if (priorDisplayName) {
            sessionStorage.setItem(PREVIOUS_DISPLAY_NAME_KEY, priorDisplayName);
        } else {
            sessionStorage.removeItem(PREVIOUS_DISPLAY_NAME_KEY);
        }
    }
    sessionStorage.setItem(GUEST_TOKEN_ACTIVE_KEY, "1");
    document.body.dataset.shareGuest = "true";
    localStorage.setItem(ACCESS_TOKEN_KEY, normalized);
    activatedGuestToken = normalized;
    const guestKeyringAccountId = String(guestKeyring?.accountId ?? "").trim();
    const guestKeyringPassphrase = String(guestKeyring?.passphrase ?? "");
    if (guestKeyringAccountId && guestKeyringPassphrase) {
        activeGuestKeyring = {
            accountId: guestKeyringAccountId,
            passphrase: guestKeyringPassphrase,
        };
        localStorage.setItem(ACCOUNT_KEY, guestKeyringAccountId);
        const activateTemporaryKeyring = uiCtx.capabilities.get(
            "keyring:activateTemporary",
        );
        resolution.identity = sessionIdentity();
        const rollback = () => {
            if (
                pendingShareResolution === resolution &&
                activatedGuestToken === normalized &&
                resolution.identity === sessionIdentity()
            )
                restoreGuestCredentials();
        };
        resolution.finishGuestActivation = (committed = false) => {
            resolution.signal.removeEventListener("abort", rollback);
            resolution.finishGuestActivation = null;
            if (!committed) rollback();
        };
        resolution.signal.addEventListener("abort", rollback, { once: true });
        let activated;
        try {
            activated = await activateTemporaryKeyring?.(
                guestKeyringAccountId,
                guestKeyringPassphrase,
            );
        } catch (error) {
            if (!isCurrentResolution(resolution)) return null;
            throw error;
        }
        if (!isCurrentResolution(resolution)) return null;
        if (!activated) {
            log("error", "share_keyring_activation_failed", {
                component: "share",
                operation: "activateGuestKeyring",
            });
            restoreGuestToken();
            return null;
        }
    } else {
        localStorage.removeItem(ACCOUNT_KEY);
    }
    resolution.identity = sessionIdentity();
    const displayName = String(guestProfile?.displayName ?? "").trim();
    if (displayName) localStorage.setItem(DISPLAY_NAME_KEY, displayName);
    return new AbortController();
}

function restoreGuestToken() {
    cancelPendingShareResolution();
    stopShareStatusMonitor();
    restoreGuestCredentials();
}

function restoreGuestCredentials() {
    if (
        activatedGuestToken &&
        localStorage.getItem(ACCESS_TOKEN_KEY) !== activatedGuestToken
    )
        return;
    if (
        !isViewingAsGuest() &&
        (!activatedGuestToken ||
            localStorage.getItem(ACCESS_TOKEN_KEY) !== activatedGuestToken)
    )
        return;
    uiCtx.capabilities.get("keyring:endTemporary")?.();
    activeGuestKeyring = null;
    activatedGuestToken = null;
    const prior = sessionStorage.getItem(PREVIOUS_ACCESS_TOKEN_KEY);
    const priorAccount = sessionStorage.getItem(PREVIOUS_ACCOUNT_KEY);
    const priorDisplayName = sessionStorage.getItem(PREVIOUS_DISPLAY_NAME_KEY);
    if (prior) {
        localStorage.setItem(ACCESS_TOKEN_KEY, prior);
    } else {
        localStorage.removeItem(ACCESS_TOKEN_KEY);
    }
    if (priorAccount) {
        localStorage.setItem(ACCOUNT_KEY, priorAccount);
    } else {
        localStorage.removeItem(ACCOUNT_KEY);
    }
    if (priorDisplayName) {
        localStorage.setItem(DISPLAY_NAME_KEY, priorDisplayName);
    } else {
        localStorage.removeItem(DISPLAY_NAME_KEY);
    }
    sessionStorage.removeItem(PREVIOUS_ACCESS_TOKEN_KEY);
    sessionStorage.removeItem(PREVIOUS_ACCOUNT_KEY);
    sessionStorage.removeItem(PREVIOUS_DISPLAY_NAME_KEY);
    sessionStorage.removeItem(GUEST_TOKEN_ACTIVE_KEY);
    delete document.body.dataset.shareGuest;
    activeGuestSession = null;
    activeShareSession = null;
}

listenForShareRevocation((shareId) => {
    const activeShareId = String(
        activeShareSession?.session?.shareContext?.shareId ?? "",
    );
    if (!shareId || shareId !== activeShareId) return;
    // A live resource authorizes an admitted account on every action.
    // Its invitation is not the lifetime of that account's seat.
    if (
        isLiveAccountShare(activeShareSession) ||
        isLiveGuestAdmission(activeShareSession)
    )
        return;
    const shareToken = activeShareSession?.shareToken;
    if (!shareToken) return;
    sessionStorage.setItem(ACCESS_DENIED_TOKEN_KEY, shareToken);
    restoreGuestToken();
    const sharePath = `/share/${encodeURIComponent(shareToken)}`;
    const navigate = uiCtx.capabilities.get("ui:navigate");
    Promise.resolve(navigate?.(sharePath) ?? false).catch((error) => {
        void log("error", "[share] failed to navigate revoked share", {
            operation: "navigateRevokedShare",
            errorName: error?.name,
        });
    });
});

window.addEventListener("cognis:notification-arrival", (event) => {
    const notification = event.detail?.notification;
    if (notification?.category !== "share") return;
    const shareId = String(notification.metadata?.shareId ?? "").trim();
    if (!shareId) return;
    window.dispatchEvent(
        new CustomEvent("cognis:share-revoked", { detail: { shareId } }),
    );
});

uiCtx.extendFlow(
    "authenticate-session",
    "validate-stored-token",
    { id: "share-gateway:restore-account-session", order: -100 },
    async (stageCtx) => {
        const shareToken = resolveShareTokenFromRoute(
            stageCtx.input?.routePath,
        );
        const verifyIdentity = uiCtx.capabilities.get("session:verifyIdentity");
        if (!verifyIdentity) return null;
        const token = localStorage.getItem(ACCESS_TOKEN_KEY);
        const startingIdentity = sessionIdentity();
        let identity;
        try {
            identity = await verifyIdentity(token);
        } catch (error) {
            void log("error", "share_session_identity_unavailable", {
                operation: "verifySessionIdentity",
                errorName: error?.name,
            });
            return null;
        }
        if (startingIdentity !== sessionIdentity()) return null;
        if (!identity && token && token === activatedGuestToken) {
            stageCtx.data.shareGuestRejected =
                shareToken === activeShareSession?.shareToken ||
                isActiveShareContentRoute(activeShareSession);
            restoreGuestToken();
            return null;
        }
        const hasAccountSession = hasStoredAccountSession();
        if (
            hasAccountSession &&
            sessionStorage.getItem(GUEST_TOKEN_ACTIVE_KEY)
        ) {
            discardStaleGuestMarkers();
            return null;
        }
        if (
            shareToken.startsWith("shr_") ||
            isActiveShareContentRoute(activeShareSession)
        )
            return null;
        if (isViewingAsGuest()) {
            restoreGuestToken();
        }
        return null;
    },
);

uiCtx.extendFlow(
    "authenticate-session",
    "apply-alternate-auth",
    { id: "share-gateway:apply-alternate-auth" },
    async (stageCtx) => {
        const shareToken = resolveShareTokenFromRoute(
            stageCtx.input?.routePath,
        );
        if (shareToken && shareToken === closedLiveShareToken) {
            closedLiveShareToken = "";
            return {
                authenticated: false,
                reason: "share_live_session_closed",
            };
        }
        if (stageCtx.data.shareGuestRejected)
            return { authenticated: false, reason: "share_access_denied" };
        if (
            activeShareSession?.session?.isGuestSession &&
            !isViewingAsGuest()
        ) {
            restoreGuestToken();
            return { authenticated: false, reason: "share_access_denied" };
        }
        if (!shareToken) {
            if (isActiveShareContentRoute(activeShareSession)) {
                return resolveActiveShareContentSession(activeShareSession);
            }
            cancelPendingShareResolution();
            if (isViewingAsGuest()) restoreGuestToken();
            return null;
        }
        if (sessionStorage.getItem(ACCESS_DENIED_TOKEN_KEY) === shareToken) {
            sessionStorage.removeItem(ACCESS_DENIED_TOKEN_KEY);
            return { authenticated: false, reason: "share_access_denied" };
        }

        if (
            activeShareSession?.shareToken === shareToken &&
            activeShareSession.identity === sessionIdentity()
        ) {
            return activeShareSession.session;
        }
        if (
            pendingShareResolution?.shareToken === shareToken &&
            !pendingShareResolution.signal.aborted &&
            pendingShareResolution.identity === sessionIdentity()
        ) {
            return pendingShareResolution.promise;
        }
        if (isViewingAsGuest()) restoreGuestToken();
        cancelPendingShareResolution();
        const controller = new AbortController();
        const pageSignal = stageCtx.input?.signal;
        const resolution = {
            controller,
            signal: pageSignal
                ? AbortSignal.any([controller.signal, pageSignal])
                : controller.signal,
            shareToken,
            identity: sessionIdentity(),
            promise: null,
        };
        pendingShareResolution = resolution;
        resolution.promise = resolveShareSession(
            stageCtx,
            shareToken,
            resolution,
        );
        try {
            return await resolution.promise;
        } finally {
            resolution.finishGuestActivation?.();
            if (pendingShareResolution === resolution)
                pendingShareResolution = null;
        }
    },
);

async function resolveShareSession(stageCtx, shareToken, resolution) {
    // If the visitor already has a valid full-account session, send
    // their existing token along so the server can check whether they
    // already have direct access to the shared resource through their
    // own account (e.g. they are the meeting owner or an invited
    // participant). Read this *before* any guest-token swap below.
    const priorSessionResult =
        (stageCtx.stageResults?.["validate-stored-token"] ?? []).find(
            (result) => result?.purpose === "session",
        ) ?? null;
    const ownAccountId = String(localStorage.getItem(ACCOUNT_KEY) ?? "").trim();
    const hasValidatedAccountSession =
        priorSessionResult?.valid === true &&
        priorSessionResult?.purpose === "session" &&
        hasStoredAccountSession();
    let response;
    try {
        response = await resolveReceivedShare(shareToken, {
            useAccountKeyring: hasValidatedAccountSession,
            signal: resolution.signal,
        });
    } catch (error) {
        if (!isCurrentResolution(resolution))
            return {
                authenticated: false,
                reason: "share_resolution_cancelled",
            };
        log("error", "share_session_resolution_failed", {
            component: "share",
            operation: "resolveSession",
            errorName: error?.name,
        });
        return {
            authenticated: false,
            reason:
                error?.message === "share_requirements_unavailable"
                    ? "share_requirements_unavailable"
                    : "share_resolve_failed",
        };
    }

    if (!isCurrentResolution(resolution))
        return { authenticated: false, reason: "share_resolution_cancelled" };
    if (!response) {
        return {
            authenticated: false,
            reason: "share_unlock_cancelled",
        };
    }

    if (response.status === 202)
        return { authenticated: false, reason: "share_requirements_pending" };

    if (!response.ok) {
        const wasDeniedWhileOpen =
            sessionStorage.getItem(ACCESS_DENIED_TOKEN_KEY) === shareToken;
        if (wasDeniedWhileOpen) {
            sessionStorage.removeItem(ACCESS_DENIED_TOKEN_KEY);
        }
        const errorPayload = await response
            .clone()
            .json()
            .catch(() => null);
        const errorCode = String(errorPayload?.error?.code ?? "");
        if (errorCode === "share_requirements_unavailable")
            return { authenticated: false, reason: errorCode };
        return {
            authenticated: false,
            reason: wasDeniedWhileOpen
                ? "share_access_denied"
                : errorCode === "recipient_restricted" ||
                    errorCode === "forbidden"
                  ? "share_access_denied"
                  : response.status === 404
                    ? "share_not_found"
                    : "share_expired",
        };
    }

    const body = await response.json().catch(() => ({ data: null }));
    const shareData = body?.data ?? null;
    if (!isCurrentResolution(resolution))
        return { authenticated: false, reason: "share_resolution_cancelled" };
    if (!shareData?.resourceType) {
        return { authenticated: false, reason: "share_malformed" };
    }
    const isUserShare = Array.isArray(shareData.accessControls?.recipients)
        ? shareData.accessControls.recipients.some(
              (recipient) => recipient?.type === "user",
          )
        : false;
    if (isUserShare && shareData.directAccess !== true) {
        return {
            authenticated: false,
            reason: "recipient_restricted",
        };
    }

    const shareContext = {
        shareId: String(shareData.shareId ?? ""),
        resourceType: shareData.resourceType,
        resourceId: shareData.resourceId ?? null,
        payload: shareData.payload ?? {},
        contentUrl: String(shareData.contentUrl ?? "").trim(),
        grantedCapabilities: Array.isArray(shareData.grantedCapabilities)
            ? shareData.grantedCapabilities
            : [],
        page: {
            ...SHARE_GUEST_PAGE_DEFAULTS,
            ...(shareData.page ?? {}),
        },
        guestAccessToken: shareData.guestAccessToken ?? null,
        guestProfile: shareData.guestProfile ?? null,
        guestKeyring: shareData.guestKeyring ?? null,
        directAccess: shareData.directAccess === true,
    };

    if (shareData.directAccess === true && hasValidatedAccountSession) {
        // Logged-in recipients retain their full account session. The
        // renderer receives the scoped guest token separately for
        // share-only API calls, so notification navigation never swaps
        // localStorage credentials or appears to log the user out.
        const accountSession = {
            authenticated: true,
            accountId: priorSessionResult?.accountId ?? ownAccountId,
            role:
                priorSessionResult?.role ??
                localStorage.getItem("cognis_role") ??
                "user",
            isGuestSession: false,
            shareContext,
        };
        activeShareSession = {
            shareToken,
            session: accountSession,
            identity: sessionIdentity(),
        };
        if (!isLiveAccountShare(activeShareSession))
            startShareStatusMonitor(shareContext.shareId);
        else stopShareStatusMonitor();
        return accountSession;
    }

    if (!shareToken.startsWith("shr_")) {
        return { authenticated: false, reason: "recipient_restricted" };
    }
    const abortController = await activateGuestToken(
        shareData.guestAccessToken,
        shareData.guestProfile,
        shareData.guestKeyring,
        resolution,
    );
    if (!isCurrentResolution(resolution))
        return { authenticated: false, reason: "share_resolution_cancelled" };
    if (!abortController)
        return { authenticated: false, reason: "share_access_denied" };
    if (stageCtx.data) {
        stageCtx.data.shareAbortController = abortController;
    }

    window.addEventListener("beforeunload", restoreGuestToken, {
        signal: abortController?.signal,
    });

    const guestSession = {
        authenticated: true,
        accountId: null,
        role: "user",
        isGuestSession: true,
        shareContext,
    };
    activeGuestSession = {
        shareToken,
        session: guestSession,
        identity: sessionIdentity(),
    };
    activeShareSession = activeGuestSession;
    resolution.finishGuestActivation?.(true);
    startShareStatusMonitor(shareContext.shareId);
    return guestSession;
}
