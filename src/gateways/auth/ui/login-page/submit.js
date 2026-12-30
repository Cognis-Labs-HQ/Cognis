import { bindCapability } from "/static/reuse/capabilities.js";
import { beginPageLoading } from "/static/reuse/page-entry.js";

const log = bindCapability("ui:log");

/** Creates one guarded submit handler for primary sign-in and assurance verification. */
export function createLoginSubmitHandler({
    getState,
    beginAttempt = () => () => true,
    loadAssuranceClient,
    finalizeAuthenticatedSession,
    handleAuthResult,
    showToast,
    i18n,
}) {
    let pending = false;
    return async (event) => {
        event.preventDefault();
        if (pending || getState().applyingAssurance) return;
        const isCurrent = beginAttempt();
        pending = true;
        let finishLoading = () => {};
        const {
            isPasswordResetMode,
            submitPasswordReset,
            currentLoginAttemptId,
            pendingKeyringPassword,
        } = getState();
        try {
            if (isPasswordResetMode) {
                try {
                    await submitPasswordReset?.();
                } catch {
                    showToast(i18n.translate("ui.app.login.error.generic"), {
                        variant: "error",
                    });
                }
                return;
            }
            finishLoading = beginPageLoading();
            const form = event.target;
            const assuranceFields = form.querySelector(
                "#login-assurance-fields",
            );
            const inAssuranceMode =
                assuranceFields instanceof HTMLElement &&
                !assuranceFields.hidden;
            if (inAssuranceMode) {
                const assuranceClient = await loadAssuranceClient();
                if (!isCurrent()) return;
                if (!assuranceClient) {
                    showToast(i18n.translate("ui.app.login.error.generic"), {
                        variant: "error",
                    });
                    return;
                }
                const { response: response, body: body } =
                    await assuranceClient.verifyPrompt(currentLoginAttemptId);
                if (!isCurrent()) return;
                if (response.ok && body?.data) {
                    finishLoading();
                    await finalizeAuthenticatedSession(
                        body.data,
                        pendingKeyringPassword,
                    );
                    return;
                }
                showToast(
                    assuranceClient?.resolveErrorMessage(
                        body?.error?.message,
                    ) ?? i18n.translate("ui.app.login.error.generic"),
                    { variant: "error" },
                );
                return;
            }
            if (currentLoginAttemptId) return;
            const usernameElement = form.querySelector("#login-username");
            const passwordElement = form.querySelector("#login-password");
            const providerElement = form.querySelector("#login-provider");
            const payload = {
                username: usernameElement?.value ?? "",
                password: passwordElement?.value ?? "",
                provider: providerElement?.value ?? "local",
            };
            const response = await fetch("/api/v1/auth/login", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(payload),
            });
            const body = await response.json().catch(() => null);
            if (!isCurrent()) return;
            if (response.ok && body?.data) {
                finishLoading();
                await handleAuthResult(body.data, payload.password, isCurrent);
                return;
            }
            const errorKeyByCode = {
                session_unavailable: "ui.app.login.error.generic",
                tfa_unavailable:
                    "ui.app.login.error.verification_start_unavailable",
                login_attempt_unavailable:
                    "ui.app.login.error.verification_start_unavailable",
                account_disabled: "ui.app.login.reason.account_disabled",
                account_archived: "ui.app.login.reason.account_archived",
                account_deactivated: "ui.app.login.reason.account_deactivated",
            };
            const errorKey = errorKeyByCode[body?.error?.code];
            const errorMessage = errorKey
                ? i18n.translate(errorKey)
                : body?.error?.message ||
                  i18n.translate("ui.app.login.error.generic");
            showToast(errorMessage, { variant: "error" });
        } catch (error) {
            if (!isCurrent()) return;
            void log("error", "auth_login_submission_failed", {
                component: "auth",
                operation: "submitLogin",
                errorName: error?.name,
            });
            showToast(i18n.translate("ui.app.login.error.generic"), {
                variant: "error",
            });
        } finally {
            finishLoading();
            pending = false;
        }
    };
}

export function logResetFailure(error) {
    void log("error", "auth_reset_link_request_failed", {
        component: "auth",
        operation: "requestPasswordResetLink",
        errorName: error?.name,
    });
}

/** Report reset-request outcomes without disclosing account existence. */
export async function showResetLinkOutcome(
    response,
    { i18n, showToast, buildSupportMessage },
) {
    const body = response.status === 429 ? null : await response.json();
    if (response.status === 429 || body?.error?.code === "rate_limited") {
        showToast(i18n.translate("ui.app.login.login_link.rate_limited"), {
            variant: "warning",
        });
        return;
    }
    if (response.ok && body?.data?.outcome === "email_sent") {
        showToast(i18n.translate("ui.app.login.login_link.sent"), {
            variant: "success",
            permanent: true,
        });
        return;
    }
    if (response.ok && body?.data?.outcome === "contact_support") {
        showToast(buildSupportMessage(body.data.contactEmail), {
            variant: "info",
            permanent: true,
        });
        return;
    }
    showToast(i18n.translate("ui.app.login.error.generic"), {
        variant: "error",
    });
}
