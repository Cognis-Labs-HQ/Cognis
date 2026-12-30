export function createLoginClientLoaders({
    loadClient,
    i18n,
    root,
    getAttemptId = () => null,
    isAttemptCurrent = () => true,
}) {
    let clientPromise = null;
    let clientRoot = null;
    let clientAttemptId = null;
    let clientIntegrationId = null;
    return {
        loadAssuranceClient(integrationId) {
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
                clientPromise = null;
            }
            if (!clientPromise) {
                const scopedRoot = {
                    querySelector(selector) {
                        const mountedRoot =
                            root.querySelector?.("#login-form") ?? root;
                        return mountedRoot === currentRoot &&
                            clientIntegrationId === integrationId &&
                            isAttemptCurrent(attemptId)
                            ? currentRoot.querySelector(selector)
                            : null;
                    },
                };
                const pending = Promise.resolve().then(() =>
                    loadClient(integrationId, (module) =>
                        module.createLoginAssuranceClient({
                            baseI18n: i18n,
                            root: scopedRoot,
                        }),
                    ),
                );
                clientPromise = pending;
                pending.then(
                    (client) => {
                        if (!client && clientPromise === pending)
                            clientPromise = null;
                    },
                    () => {
                        if (clientPromise === pending) clientPromise = null;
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
