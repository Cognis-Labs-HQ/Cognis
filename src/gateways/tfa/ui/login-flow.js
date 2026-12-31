import {
    startButtonCountdown,
    responseCooldownSeconds,
} from "/static/reuse/button-countdown.js";
import { bindCapability } from "/static/reuse/capabilities.js";
import { redirectToRequiredTfaSetup } from "/static/reuse/auth-setup-route.js";
import { extendI18n } from "/static/reuse/i18n.js";
import { ensurePageStylesheet } from "/static/reuse/page-styles.js";
import { showToast } from "/static/reuse/toast.js";

const log = bindCapability("ui:log");

const CHALLENGE_REQUEST_TIMEOUT_MS = 15_000;

function setActiveTfaInputPresentation(i18n, method, tfaCodeInput) {
    if (!(tfaCodeInput instanceof HTMLInputElement)) {
        return;
    }
    const placeholderKey =
        method?.loginUi?.placeholderKey ?? "ui.app.login.tfa.code_placeholder";
    const placeholderText = i18n.translate(placeholderKey);
    tfaCodeInput.placeholder = placeholderText;
    tfaCodeInput.setAttribute("aria-label", placeholderText);
    tfaCodeInput.setAttribute(
        "inputmode",
        method?.loginUi?.inputMode ?? "numeric",
    );
    const maxLength = method?.challenge?.maxLength;
    if (Number.isInteger(maxLength) && maxLength > 0) {
        tfaCodeInput.setAttribute("maxlength", String(maxLength));
    } else {
        tfaCodeInput.removeAttribute("maxlength");
    }
}

function getMethodById(methods, methodId) {
    return (
        (Array.isArray(methods) ? methods : []).find(
            (method) => method?.id === methodId,
        ) ?? null
    );
}

function parseChallengeResendTimestamp(method) {
    const resendAvailableAt = String(
        method?.challenge?.resendAvailableAt ?? "",
    ).trim();
    if (resendAvailableAt) {
        const parsedTime = Date.parse(resendAvailableAt);
        if (Number.isFinite(parsedTime)) {
            return parsedTime;
        }
    }
    const retryAfterSeconds = Number.parseInt(
        String(method?.challenge?.retryAfterSeconds ?? ""),
        10,
    );
    if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
        return Date.now() + retryAfterSeconds * 1000;
    }
    return null;
}

export function renderTfaMethodTabs(
    i18n,
    methods,
    onMethodChanged,
    root = document,
    onMethodActivated,
) {
    const tabsElement = root.querySelector("#login-tfa-method-nav");
    const methodInput = root.querySelector("#login-tfa-method");
    const tfaCodeInput = root.querySelector("#login-tfa-code");
    if (
        !(tabsElement instanceof HTMLElement) ||
        !(methodInput instanceof HTMLInputElement)
    ) {
        return;
    }
    tabsElement.replaceChildren();
    methodInput.value = "";
    setActiveTfaInputPresentation(i18n, null, tfaCodeInput);
    const normalizedMethods = Array.isArray(methods) ? methods : [];
    normalizedMethods.forEach((method, index) => {
        const tabLink = document.createElement("a");
        tabLink.href = "#";
        tabLink.textContent = method.loginUi?.nameKey
            ? i18n.translate(method.loginUi.nameKey)
            : method.name;
        tabLink.addEventListener("click", (event) => {
            event.preventDefault();
            methodInput.value = method.id;
            tabsElement.querySelectorAll("a").forEach((entry) => {
                entry.classList.toggle("active", entry === tabLink);
            });
            setActiveTfaInputPresentation(i18n, method, tfaCodeInput);
            onMethodChanged?.(method);
            onMethodActivated?.(method);
        });
        if (index === 0) {
            tabLink.classList.add("active");
            methodInput.value = method.id;
            setActiveTfaInputPresentation(i18n, method, tfaCodeInput);
            onMethodChanged?.(method);
        }
        tabsElement.appendChild(tabLink);
    });
    tabsElement.hidden = normalizedMethods.length <= 1;
}

export function switchToTfaPrompt(
    i18n,
    payload,
    root = document,
    onMethodChanged,
    onMethodActivated,
) {
    const credentialFields = root.querySelector("#login-credential-fields");
    const tfaFields = root.querySelector("#login-assurance-fields");
    const usernameInput = root.querySelector("#login-username");
    const passwordInput = root.querySelector("#login-password");
    const tfaCodeInput = root.querySelector("#login-tfa-code");
    if (
        !(credentialFields instanceof HTMLElement) ||
        !(tfaFields instanceof HTMLElement)
    ) {
        return null;
    }
    credentialFields.hidden = true;
    tfaFields.hidden = false;
    if (usernameInput instanceof HTMLInputElement) {
        usernameInput.required = false;
        usernameInput.disabled = true;
    }
    if (passwordInput instanceof HTMLInputElement) {
        passwordInput.required = false;
        passwordInput.disabled = true;
    }
    if (tfaCodeInput instanceof HTMLInputElement) {
        tfaCodeInput.required = true;
        tfaCodeInput.value = "";
        tfaCodeInput.focus();
    }
    renderTfaMethodTabs(
        i18n,
        payload.methods ?? [],
        onMethodChanged,
        root,
        onMethodActivated,
    );
    return payload.loginAttemptId ?? null;
}

function resolveTranslatedMessage(i18n, key) {
    if (typeof key !== "string" || !key.trim()) {
        return null;
    }
    const translated = i18n.translate(key);
    if (translated && translated !== key) {
        return translated;
    }
    return null;
}

function resolveTranslatedTfaErrorMessage(i18n, message) {
    const normalizedMessage = String(message ?? "").trim();
    const messageKeyByCode = {
        session_unavailable: "ui.app.login.error.generic",
        account_archived: "ui.app.login.reason.account_archived",
        account_disabled: "ui.app.login.reason.account_disabled",

        invalid_verification_code: "ui.app.login.tfa.error_invalid",
        invalid_recovery_code: "ui.app.login.tfa.error_invalid",
        code_required: "ui.app.login.tfa.error_invalid",
        recovery_code_required: "ui.app.login.tfa.error_invalid",
        method_not_configured: "ui.app.login.tfa.error_invalid",
        tfa_method_unavailable: "ui.app.login.tfa.error_invalid",
    };
    const mappedMessage = resolveTranslatedMessage(
        i18n,
        messageKeyByCode[normalizedMessage],
    );
    if (mappedMessage) {
        return mappedMessage;
    }
    return (
        resolveTranslatedMessage(i18n, normalizedMessage) ||
        i18n.translate("ui.app.login.tfa.error_invalid")
    );
}

export async function createTfaLoginClient({ baseI18n, root = document } = {}) {
    await ensurePageStylesheet("/static/gateways/tfa/login.css");
    let i18n = await extendI18n(baseI18n, ["/static/gateways/tfa/languages"]);
    let promptGeneration = 0;
    let promptController;
    return {
        i18n,
        async switchToTfaPrompt(payload, onAuthenticated) {
            const generation = ++promptGeneration;
            promptController?.abort();
            promptController = new AbortController();
            const promptSignal = promptController.signal;
            const promptI18n = await extendI18n(i18n, [
                ...new Set(
                    (payload?.methods ?? [])
                        .map((method) => method.stringsBaseUrl)
                        .filter(Boolean),
                ),
            ]);
            if (generation !== promptGeneration) return null;
            i18n = promptI18n;
            const fields = root.querySelector("#login-assurance-fields");
            const isCurrentPrompt = () =>
                generation === promptGeneration &&
                fields?.isConnected !== false;
            const challengesInFlight = new Set();
            const methods = Array.isArray(payload?.methods)
                ? payload.methods
                : [];
            const loginAttemptId = String(payload?.loginAttemptId ?? "").trim();
            const challengeStateByMethodId = new Map(
                methods
                    .filter(
                        (method) =>
                            typeof method?.id === "string" && method.challenge,
                    )
                    .map((method) => [method.id, method.challenge]),
            );
            let stopCountdown;
            let resendLocked = false;
            let deliveryToastShownOnce = false;
            let invalidResendLinkTypeWarned = false;
            const isSelectedMethod = (methodId) => {
                const methodInput = root.querySelector("#login-tfa-method");
                return (
                    isCurrentPrompt() &&
                    methodInput instanceof HTMLInputElement &&
                    methodInput.value === methodId
                );
            };

            const getResendActionLink = () => {
                const resendLink = root.querySelector(
                    "#login-tfa-resend-action",
                );
                // Missing and invalid-type resend link states are both treated as unavailable for resilient no-op handling.
                if (resendLink && !(resendLink instanceof HTMLAnchorElement)) {
                    if (!invalidResendLinkTypeWarned) {
                        invalidResendLinkTypeWarned = true;
                        log("warn", "invalid_resend_control", {
                            component: "tfa",
                            operation: "resolveResendControl",
                        });
                    }
                    return null;
                }
                return resendLink;
            };

            const syncDisabledResendState = () => {
                const resendLink = getResendActionLink();
                if (!resendLink) {
                    return null;
                }
                const locked =
                    resendLocked ||
                    challengesInFlight.has(
                        root.querySelector("#login-tfa-method")?.value,
                    );
                resendLink.classList.toggle(
                    "auth-text-action--disabled",
                    locked,
                );
                resendLink.setAttribute(
                    "aria-disabled",
                    locked ? "true" : "false",
                );
                return resendLink;
            };

            const showDeliveryToastOnce = ({
                skipDeliveryToast = false,
                deliveryStatus,
            } = {}) => {
                if (
                    deliveryToastShownOnce ||
                    skipDeliveryToast ||
                    !["queued", "sent"].includes(deliveryStatus)
                ) {
                    return;
                }
                deliveryToastShownOnce = true;
                showToast(
                    i18n.translate(`ui.app.login.tfa.resend_${deliveryStatus}`),
                    {
                        variant: "success",
                    },
                );
            };

            const setResendStateForMethod = (
                method,
                { skipDeliveryToast = false } = {},
            ) => {
                if (!isSelectedMethod(method?.id)) return;
                setActiveTfaInputPresentation(
                    i18n,
                    method,
                    root.querySelector("#login-tfa-code"),
                );
                stopCountdown?.();
                const resendLink = getResendActionLink();
                if (!resendLink) {
                    return;
                }
                const supportsResend = method?.loginUi?.supportsResend === true;
                const resendAt = parseChallengeResendTimestamp(method);
                resendLink.hidden = !supportsResend;
                if (!supportsResend) {
                    resendLocked = false;
                    syncDisabledResendState();
                    return;
                }
                resendLink.textContent = i18n.translate(
                    "ui.app.login.tfa.resend_action",
                );
                if (!resendAt || resendAt <= Date.now()) {
                    resendLocked = false;
                    syncDisabledResendState();
                    return;
                }
                // Resolve relative delays once so switching tabs cannot restart a cooldown.
                challengeStateByMethodId.set(method.id, {
                    ...method.challenge,
                    resendAvailableAt: new Date(resendAt).toISOString(),
                });
                if (method.challenge?.message !== "email_rate_limited")
                    showDeliveryToastOnce({
                        skipDeliveryToast,
                        deliveryStatus: method.challenge?.deliveryStatus,
                    });
                stopCountdown = startButtonCountdown(
                    resendLink,
                    (resendAt - Date.now()) / 1000,
                    {
                        signal: promptSignal,
                        format: (seconds) =>
                            i18n
                                .translate(
                                    "ui.app.login.tfa.resend_rate_limited",
                                )
                                .replace("{seconds}", String(seconds)),
                        setDisabled: (locked) => {
                            resendLocked = locked;
                            syncDisabledResendState();
                        },
                    },
                );
            };

            const resolveMethod = (methodId) => {
                const method = getMethodById(methods, methodId);
                if (!method) {
                    return null;
                }
                return {
                    ...method,
                    challenge: challengeStateByMethodId.get(method.id) ?? null,
                };
            };

            const sendChallenge = async (methodId) => {
                if (
                    !isCurrentPrompt() ||
                    resendLocked ||
                    challengesInFlight.has(methodId) ||
                    !isSelectedMethod(methodId)
                ) {
                    return;
                }
                if (!methodId || !loginAttemptId) {
                    log("warn", "challenge_context_unavailable", {
                        component: "tfa",
                        operation: "beginLoginChallenge",
                        hasMethod: Boolean(methodId),
                        hasLoginAttempt: Boolean(loginAttemptId),
                    });
                    return;
                }
                challengesInFlight.add(methodId);
                syncDisabledResendState();
                const selectedMethod = () =>
                    resolveMethod(
                        root.querySelector("#login-tfa-method")?.value,
                    );
                try {
                    const { response, body } = await this.resendCode(
                        {
                            loginAttemptId,
                            methodId,
                        },
                        { signal: promptSignal },
                    );
                    if (!isCurrentPrompt()) return;
                    const resolvedMethod = resolveMethod(methodId);
                    if (response.ok) {
                        if (
                            body?.data?.tfaDeliveryFailed === true &&
                            typeof body.data.token === "string" &&
                            typeof onAuthenticated === "function"
                        ) {
                            showToast(
                                i18n.translate(
                                    "ui.app.login.tfa.delivery_failed_fallback",
                                ),
                                { variant: "warning" },
                            );
                            await onAuthenticated(body.data);
                            return;
                        }
                        if (resolvedMethod) {
                            challengeStateByMethodId.set(
                                resolvedMethod.id,
                                body?.data?.challenge ?? {},
                            );
                        }
                        if (
                            isSelectedMethod(methodId) &&
                            body?.data?.challenge?.message !==
                                "email_rate_limited"
                        ) {
                            deliveryToastShownOnce = false;
                            showDeliveryToastOnce({
                                deliveryStatus:
                                    body?.data?.challenge?.deliveryStatus,
                            });
                        }
                        setResendStateForMethod(resolveMethod(methodId), {
                            skipDeliveryToast: true,
                        });
                        return;
                    }
                    if (response.status !== 429 && isSelectedMethod(methodId)) {
                        showToast(
                            i18n.translate(
                                "ui.app.login.tfa.challenge_unavailable",
                            ),
                            { variant: "error" },
                        );
                    }
                    if (resolvedMethod) {
                        challengeStateByMethodId.set(resolvedMethod.id, {
                            ...resolvedMethod.challenge,
                            message: body?.error?.code,
                            maxLength:
                                body?.error?.maxLength ??
                                resolvedMethod.challenge?.maxLength,
                            retryAfterSeconds:
                                body?.error?.retryAfterSeconds ??
                                body?.error?.details?.retryAfterSeconds ??
                                responseCooldownSeconds(response),
                            resendAvailableAt:
                                body?.error?.resendAvailableAt ??
                                body?.error?.details?.resendAvailableAt,
                        });
                        setResendStateForMethod(resolveMethod(methodId), {
                            skipDeliveryToast: true,
                        });
                    } else {
                        resendLocked = false;
                        syncDisabledResendState();
                    }
                } catch (error) {
                    if (!isCurrentPrompt()) return;
                    log("error", "challenge_request_failed", {
                        component: "tfa",
                        operation: "beginLoginChallenge",
                        methodId,
                        errorName: error?.name,
                    });
                    if (isSelectedMethod(methodId)) {
                        setResendStateForMethod(resolveMethod(methodId), {
                            skipDeliveryToast: true,
                        });
                        showToast(
                            i18n.translate(
                                "ui.app.login.tfa.challenge_unavailable",
                            ),
                            {
                                variant: "error",
                            },
                        );
                    }
                    resendLocked = false;
                    syncDisabledResendState();
                } finally {
                    challengesInFlight.delete(methodId);
                    if (isCurrentPrompt()) syncDisabledResendState();
                }
            };

            if (
                fields instanceof HTMLElement &&
                fields.childElementCount === 0
            ) {
                const placeholderText = i18n.translate(
                    "ui.app.login.tfa.code_placeholder",
                );
                fields.innerHTML = `
                  <div id="login-tfa-method-nav" class="auth-provider-toggle"></div>
                  <input type="hidden" id="login-tfa-method" value="" />
                  <input id="login-tfa-code" autocomplete="one-time-code" inputmode="numeric" placeholder="${placeholderText}" aria-label="${placeholderText}" />
                  <a href="#" id="login-tfa-resend-action" class="auth-text-action auth-text-action--stacked" hidden></a>
                `;
            }
            const resendLink = getResendActionLink();
            resendLink?.addEventListener(
                "click",
                async (event) => {
                    event.preventDefault();
                    await sendChallenge(
                        root.querySelector("#login-tfa-method")?.value,
                    );
                },
                { signal: promptSignal },
            );
            const activateMethod = async (method) => {
                if (
                    method?.loginUi?.challengeOnSelect === true &&
                    !challengeStateByMethodId.has(method.id)
                ) {
                    await sendChallenge(method.id);
                }
            };
            const attemptId = switchToTfaPrompt(
                i18n,
                payload,
                root,
                (method) => setResendStateForMethod(resolveMethod(method.id)),
                activateMethod,
            );
            void activateMethod(methods[0]);
            return attemptId;
        },

        async resendCode(payload, { signal } = {}) {
            let request = { ...payload, poll: true };
            while (true) {
                const response = await fetch("/api/v1/auth/tfa/login/resend", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify(request),
                    signal: signal
                        ? AbortSignal.any([
                              signal,
                              AbortSignal.timeout(CHALLENGE_REQUEST_TIMEOUT_MS),
                          ])
                        : AbortSignal.timeout(CHALLENGE_REQUEST_TIMEOUT_MS),
                });
                const body = await response.json().catch((error) => {
                    if (!signal?.aborted)
                        void log("error", "tfa_challenge_response_invalid", {
                            component: "tfa",
                            operation: "resendCode",
                            status: response.status,
                            errorName: error?.name,
                        });
                    return null;
                });
                if (response.status !== 202) return { response, body };
                const operationId = body?.data?.operationId;
                if (typeof operationId !== "string" || !operationId)
                    throw new Error("challenge_not_found");
                signal?.throwIfAborted();
                request = { ...payload, operationId };
            }
        },
        async verifyCode(payload) {
            const response = await fetch("/api/v1/tfa/login/verify", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(payload),
            });
            const body = await response.json().catch(() => null);
            return { response, body };
        },
        /**
         * Handles a login response where TFA setup is required before full access
         * is granted. Persists the partial session using the provided callback and
         * redirects the user to the Security settings page to complete TFA setup.
         *
         * @param {(data: object) => void} persistSession - Callback that writes
         *   the session data (token, accountId, etc.) to persistent storage.
         * @param {object} data - Login response data containing the partial access
         *   token and account metadata returned when tfaSetupRequired is true.
         */
        handleSetupRequired(persistSession, data) {
            redirectToRequiredTfaSetup(persistSession, data);
        },
        resolveErrorMessage(message) {
            return resolveTranslatedTfaErrorMessage(i18n, message);
        },
    };
}

export async function createLoginAssuranceClient({ baseI18n, root }) {
    const client = await createTfaLoginClient({ baseI18n, root });
    return {
        showChallenge: (data, onAuthenticated) =>
            client.switchToTfaPrompt(data, onAuthenticated),
        handleSetupRequired: (finish, data) =>
            client.handleSetupRequired(finish, data),
        resolveErrorMessage: (message) => client.resolveErrorMessage(message),
        verifyPrompt(loginAttemptId) {
            const method = root.querySelector("#login-tfa-method");
            const code = root.querySelector("#login-tfa-code");
            return client.verifyCode({
                loginAttemptId,
                methodId:
                    method instanceof HTMLInputElement ? method.value : "",
                code: code instanceof HTMLInputElement ? code.value.trim() : "",
            });
        },
    };
}
