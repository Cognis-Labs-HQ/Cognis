import { replaceMountScope } from "/static/reuse/mount-scope.js";

export function createLoginClientLoaders({
    loadClient,
    i18n,
    root,
    signal,
    log,
    getAttemptId = () => null,
    isAttemptCurrent = () => true,
}) {
    let clientPromise = null;
    let clientLifetime = null;
    let clientRoot = null;
    let clientAttemptId = null;
    let clientIntegrationId = null;

    const disposeAssuranceClient = () => {
        clientLifetime?.abort();
        clientLifetime = null;
        clientPromise = null;
    };

    const rejectLifecycle = (integrationId) => {
        void log?.("error", "auth_login_lifecycle_unsupported", {
            component: "auth",
            operation: "loadAssuranceClient",
            integrationId,
            code: "tfa_login_lifecycle_unsupported",
        });
        throw new Error("tfa_login_lifecycle_unsupported");
    };

    return {
        disposeAssuranceClient,
        loadAssuranceClient(integrationId) {
            if (signal?.aborted || !integrationId) return Promise.resolve(null);
            const currentRoot = root.querySelector?.("#login-form") ?? root;
            const attemptId = getAttemptId();
            if (
                currentRoot !== clientRoot ||
                clientAttemptId !== attemptId ||
                clientIntegrationId !== integrationId
            ) {
                clientAttemptId = attemptId;
                clientRoot = currentRoot;
                clientIntegrationId = integrationId;
                disposeAssuranceClient();
            }
            if (!clientPromise) {
                clientLifetime = replaceMountScope(clientLifetime, signal);
                const clientSignal = clientLifetime.signal;
                const scopedRoot = {
                    querySelector(selector) {
                        const mountedRoot =
                            root.querySelector?.("#login-form") ?? root;
                        return !clientSignal.aborted &&
                            mountedRoot === currentRoot &&
                            isAttemptCurrent(attemptId)
                            ? currentRoot.querySelector(selector)
                            : null;
                    },
                };
                const pending = Promise.resolve().then(() =>
                    loadClient(integrationId, async (module) => {
                        if (clientSignal.aborted) return null;
                        const declaresLifecycle =
                            "loginLifecycleVersion" in module;
                        if (
                            declaresLifecycle &&
                            module.loginLifecycleVersion !== 1
                        )
                            rejectLifecycle(integrationId);
                        const client = await module.createLoginAssuranceClient({
                            baseI18n: i18n,
                            root: scopedRoot,
                            signal: clientSignal,
                            lifecycleVersion: 1,
                        });
                        if (clientSignal.aborted) return null;
                        if (
                            declaresLifecycle &&
                            (client?.lifecycle?.version !== 1 ||
                                client.lifecycle.signal !== clientSignal ||
                                typeof client.refreshPrompt !== "function")
                        )
                            rejectLifecycle(integrationId);
                        return client;
                    }),
                );
                clientPromise = pending;
                pending.then(
                    (client) => {
                        if (!client && clientPromise === pending)
                            disposeAssuranceClient();
                    },
                    () => {
                        if (clientPromise === pending) disposeAssuranceClient();
                    },
                );
            }
            return clientPromise;
        },
    };
}

export function createRouteScopedToast(showToast, signal) {
    const dismissers = new Set();
    const dismissAll = () => {
        for (const dismiss of dismissers) dismiss();
        dismissers.clear();
    };
    signal?.addEventListener("abort", dismissAll, { once: true });
    return (message, options = {}) => {
        const originalOnDismiss = options.onDismiss;
        let dismiss = null;
        dismiss = showToast(message, {
            ...options,
            onDismiss: () => {
                dismissers.delete(dismiss);
                originalOnDismiss?.();
            },
        });
        dismissers.add(dismiss);
        if (signal?.aborted) dismiss();
        return dismiss;
    };
}

export function showLoginReasonToast({ reason, i18n, showToast }) {
    const key = {
        session_timeout_changed: "ui.app.login.reason.session_timeout_changed",
        session_expired: "ui.app.login.reason.session_expired",
        account_disabled: "ui.app.login.reason.account_disabled",
        session_unavailable: "ui.app.login.error.generic",
        tfa_unavailable: "ui.app.login.error.generic",
        account_archived: "ui.app.login.reason.account_archived",
        account_deactivated: "ui.app.login.reason.account_deactivated",
        account_deleted: "ui.app.login.reason.account_deleted",
        sso_callback_failed: "ui.app.login.reason.sso_callback_failed",
        sso_provider_unavailable:
            "ui.app.login.reason.sso_provider_unavailable",
    }[reason];
    if (!key) return null;
    return showToast(i18n.translate(key), {
        variant: "error",
        permanent: true,
    });
}

export function createLoginReasonNotifier(options) {
    let shown = false;
    return () => {
        if (shown) return false;
        shown = Boolean(showLoginReasonToast(options));
        return shown;
    };
}

export async function isPublicRegistrationEnabled() {
    try {
        return (await loadRegistrationConfig()).registrationsEnabled;
    } catch {
        return false;
    }
}
import { loadRegistrationConfig } from "../login-client.js";
