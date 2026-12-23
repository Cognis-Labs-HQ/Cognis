/**
 * Authenticated fetch wrapper. Reads the Bearer token from localStorage
 * and attaches it as an Authorization header on every request.
 * `requestTargetsApi(path)` identifies relative and same-origin API URLs so
 * other reusable loaders can select this authenticated transport.
 *
 * Usage:
 *   const res = await apiFetch('/api/v1/users');
 *   const latest = await apiFetch('/api/v1/events', { limit: 1 });
 *   const res = await apiFetch('/api/v1/items', { method: 'POST', ... });
 *
 * @param {string} path
 * @param {RequestInit & { limit?: number, accessToken?: string, suppressAccessDeniedEvent?: boolean, suppressConnectionRecoveryToast?: boolean }} [options]
 * @returns {Promise<Response>}
 */

import { bindCapability } from "./capabilities.js";
import { isOffline, offlineEnabled, setOffline } from "./offline-state.js";
import { showToast } from "./toast.js";

const log = bindCapability("ui:log");

const RETRYABLE_SERVER_STATUS_CODES = new Set([502, 503, 504]);
const RETRYABLE_SERVER_STATUS_MESSAGE_REGULAR_EXPRESSION = new RegExp(
    `\\b(${[...RETRYABLE_SERVER_STATUS_CODES].join("|")})\\b`,
);
const CONNECTION_RECOVERY_POPUP_SUPPRESSION_WINDOW_MS = 5_000;
const CONNECTION_RECOVERY_POLL_INTERVAL_MS = 5_000;
const API_REQUEST_TIMEOUT_MS = 30_000;
const connectionRecoveryFailureMarker = Symbol("connectionRecoveryFailure");
const connectionRecoveryStatesKey = Symbol.for(
    "cognis.connectionRecoveryStates",
);
const connectionRecoveryStates =
    globalThis[connectionRecoveryStatesKey] ??
    (globalThis[connectionRecoveryStatesKey] = new Map());

let connectionRecoveryPrompt = "";
let connectionRestoredPrompt = "";

export function configureConnectionRecoveryPrompt(
    message,
    restoredMessage = "",
) {
    if (typeof message !== "string") return;
    const trimmedMessage = message.trim();
    if (!trimmedMessage) return;
    connectionRecoveryPrompt = trimmedMessage;
    connectionRestoredPrompt = String(restoredMessage).trim();
}

export function requestTargetsApi(path) {
    if (typeof path !== "string") return false;
    if (path.startsWith("/api/")) return true;
    try {
        const parsed = new URL(path, window.location.origin);
        return (
            parsed.origin === window.location.origin &&
            parsed.pathname.startsWith("/api/")
        );
    } catch {
        return false;
    }
}

function getConnectionRecoveryState() {
    const origin = window.location.origin;
    if (!connectionRecoveryStates.has(origin)) {
        connectionRecoveryStates.set(origin, {
            didShowToast: false,
            lastSignalAt: 0,
            pollTimer: null,
            pollDelayMs: CONNECTION_RECOVERY_POLL_INTERVAL_MS,
        });
    }
    return connectionRecoveryStates.get(origin);
}

function showConnectionRecoveryToast(state) {
    if (state.didShowToast || !connectionRecoveryPrompt) return;
    state.didShowToast = true;
    state.lastSignalAt = Date.now();
    showToast(connectionRecoveryPrompt, {
        variant: "warning",
        permanent: true,
    });
    scheduleConnectionRecoveryCheck(state);
}

function showConnectionRestoredToast() {
    if (!connectionRestoredPrompt) return;
    showToast(connectionRestoredPrompt, {
        variant: "info",
        onExpire: () => window.location.reload(),
    });
}

async function checkConnectionRecovery(state) {
    if (isOffline()) return;
    try {
        const response = await fetch("/api/v1/system/healthcheck", {
            cache: "no-store",
        });
        if (response.ok) {
            showConnectionRestoredToast();
            return;
        }
    } catch {}
    state.pollDelayMs = Math.min(15 * 60_000, state.pollDelayMs * 2);
    scheduleConnectionRecoveryCheck(state);
}

function scheduleConnectionRecoveryCheck(state) {
    if (isOffline() || !state.didShowToast || state.pollTimer !== null) return;
    state.pollTimer = setTimeout(() => {
        state.pollTimer = null;
        void checkConnectionRecovery(state);
    }, state.pollDelayMs);
}

let connectionConfirmation;
function confirmConnectionFailure() {
    if (connectionConfirmation) return connectionConfirmation;
    connectionConfirmation = probeConnectionFailure().finally(() => {
        connectionConfirmation = null;
    });
    return connectionConfirmation;
}

async function probeConnectionFailure() {
    try {
        const response = await fetch("/api/v1/system/healthcheck", {
            cache: "no-store",
            signal: globalThis.AbortSignal?.timeout?.(4000),
        });
        return isRetryableServerStatusCode(response.status);
    } catch {
        return true;
    }
}

async function signalConnectionFailure(error) {
    if (typeof window === "undefined") return;
    if (!isOffline() && !(await confirmConnectionFailure())) return;
    markConnectionRecoveryFailure(error);
    if (offlineEnabled()) {
        setOffline(true);
        log("info", "connection_lost", {
            component: "core",
            operation: "enterOffline",
        });
        return;
    }
    const state = getConnectionRecoveryState();
    showConnectionRecoveryToast(state);
    markConnectionRecoveryFailure(error);
}

function markConnectionRecoveryFailure(value) {
    if (!value || (typeof value !== "object" && typeof value !== "function")) {
        return value;
    }
    try {
        value[connectionRecoveryFailureMarker] = true;
    } catch {}
    return value;
}

function parseRetryableStatusCodeFromMessage(message) {
    if (typeof message !== "string") return null;
    const normalizedMessage = message.trim();
    if (!normalizedMessage) return null;
    const statusMatch = normalizedMessage.match(
        RETRYABLE_SERVER_STATUS_MESSAGE_REGULAR_EXPRESSION,
    );
    if (!statusMatch) return null;
    return Number(statusMatch[1]);
}

function isRetryableServerStatusCode(status) {
    return RETRYABLE_SERVER_STATUS_CODES.has(Number(status));
}

function isRecentConnectionRecoverySignal() {
    const connectionRecoveryState = getConnectionRecoveryState();
    return (
        connectionRecoveryState.lastSignalAt > 0 &&
        Date.now() - connectionRecoveryState.lastSignalAt <=
            CONNECTION_RECOVERY_POPUP_SUPPRESSION_WINDOW_MS
    );
}

function isMarkedConnectionRecoveryFailure(value) {
    const seen = new Set();
    let currentValue = value;
    while (
        currentValue &&
        (typeof currentValue === "object" || typeof currentValue === "function")
    ) {
        if (seen.has(currentValue)) return false;
        seen.add(currentValue);
        if (currentValue[connectionRecoveryFailureMarker] === true) {
            return true;
        }
        currentValue = currentValue.cause;
    }
    return false;
}

export function shouldSuppressConnectionRecoveryPopup(error) {
    if (
        isOffline() &&
        (["offline_operation_unavailable", "offline_read_unavailable"].includes(
            error?.message,
        ) ||
            (error?.name === "TypeError" &&
                /fetch|network|import|module/i.test(error?.message ?? "")) ||
            isMarkedConnectionRecoveryFailure(error) ||
            isRetryableServerStatusCode(error?.status) ||
            isRetryableServerStatusCode(
                parseRetryableStatusCodeFromMessage(error?.message),
            ))
    )
        return true;
    if (!isRecentConnectionRecoverySignal()) return false;
    if (isMarkedConnectionRecoveryFailure(error)) return true;
    if (isRetryableServerStatusCode(error?.status)) return true;
    return isRetryableServerStatusCode(
        parseRetryableStatusCodeFromMessage(error?.message),
    );
}

export async function apiFetch(path, options = {}) {
    const {
        accessToken,
        limit,
        suppressAccessDeniedEvent = false,
        suppressConnectionRecoveryToast = false,
        timeoutMs: timeoutMs = API_REQUEST_TIMEOUT_MS,
        ...requestOptions
    } = options ?? {};
    if (limit !== undefined) {
        const url = new URL(path, window.location.origin);
        if (
            !Number.isSafeInteger(limit) ||
            limit < 1 ||
            url.searchParams.has("limit")
        ) {
            throw new RangeError("invalid_result_limit");
        }
        url.searchParams.set("limit", String(limit));
        path =
            url.origin === window.location.origin &&
            !url.pathname.startsWith("//")
                ? url.pathname + url.search + url.hash
                : url.href;
    }
    const token = String(
        accessToken ?? localStorage.getItem("cognis_access_token") ?? "",
    ).trim();
    const headers = new Headers(requestOptions.headers);
    if (token) {
        headers.set("authorization", `Bearer ${token}`);
    }
    const timeoutSignal = globalThis.AbortSignal?.timeout?.(timeoutMs);
    const signal = requestOptions.signal
        ? (globalThis.AbortSignal?.any?.([
              requestOptions.signal,
              timeoutSignal,
          ]) ?? requestOptions.signal)
        : timeoutSignal;
    if (isOffline() && requestTargetsApi(path)) {
        throw markConnectionRecoveryFailure(
            new Error("offline_operation_unavailable"),
        );
    }
    try {
        const response = await fetch(path, {
            ...requestOptions,
            headers,
            signal,
        });
        if (
            (response.status === 401 || response.status === 403) &&
            !suppressAccessDeniedEvent &&
            requestTargetsApi(path) &&
            typeof window !== "undefined"
        ) {
            window.dispatchEvent(
                new CustomEvent("cognis:api-access-denied", {
                    detail: { path, status: response.status },
                }),
            );
        }
        if (
            !suppressConnectionRecoveryToast &&
            (offlineEnabled() || token) &&
            requestTargetsApi(path) &&
            RETRYABLE_SERVER_STATUS_CODES.has(response.status)
        ) {
            await signalConnectionFailure(response);
        }
        return response;
    } catch (error) {
        if (
            !suppressConnectionRecoveryToast &&
            (offlineEnabled() || token) &&
            requestTargetsApi(path) &&
            error?.name !== "AbortError"
        ) {
            if (!requestOptions.signal?.aborted)
                await signalConnectionFailure(error);
        }
        throw error;
    }
}
