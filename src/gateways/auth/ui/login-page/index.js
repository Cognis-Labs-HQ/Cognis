import { loginContinuationGuide } from "../guides.js";
import {
    bindLoginContinuationControls,
    createLoginContinuation,
    finishLoginContinuationPresentation,
    resetLoginContinuationPresentation,
    hideLoginContinuationControls,
    renderLoginHeading,
    renderLoginContinuationActions,
    reportLoginContinuationFailure,
    scopeLoginMount,
} from "./continuation.js";
import { bindCapability } from "/static/reuse/capabilities.js";
import { createLoginSubmitHandler } from "./submit.js";
import { renderInPageCallout } from "/static/reuse/in-page-callout.js";
import {
    loadAuthFooterPlugins,
    mountAuthFooter,
    renderAuthFooter,
} from "/static/reuse/auth-footer.js";
import { applyDocumentTitle, createI18n } from "/static/reuse/i18n.js";
import { createPageComposer } from "/static/reuse/page-composer/index.js";
import { beginPageLoading, mountWhenDirect } from "/static/reuse/page-entry.js";
import { escapeHtml } from "/static/reuse/escape-html.js";
import { createFormBuilder } from "/static/reuse/form-builder.js";
import { showToast as showGlobalToast } from "/static/reuse/toast.js";
import { openPopup } from "/static/reuse/popup.js";
import {
    loadAuthTypingSamples,
    runTypingShowcase,
} from "/static/reuse/auth-typing.js";
import {
    renderAuthBrandline,
    renderAuthLayout,
} from "/static/reuse/auth-layout.js";
import { navigateAfterLogin } from "./navigation.js";
import { uiCtx } from "/static/reuse/ui-ctx.js";
import { createLoginIntegrationLoader } from "./integrations.js";
import { reportClientError } from "/static/reuse/error-reporting.js";
import {
    beginSsoLogin,
    createSsoLoginButton,
    isStyledSsoMethod,
} from "./sso-buttons.js";
import { persistLoginSession as persistSession } from "/static/gateways/auth/login-client.js";
import { clearLoginSession } from "./session.js";
import {
    createLoginClientLoaders,
    createLoginReasonNotifier,
    createRouteScopedToast,
    isPublicRegistrationEnabled,
} from "./client-loaders.js";
import "/static/reuse/flow-registry.js";
import "/static/adapters/auth/keyring/keyring.js";
const log = bindCapability("ui:log");
const AUTH_SOURCE_PREFERENCE_KEY = "cognis_login_auth_source";

async function mountLoginPage(root, { signal }) {
    const i18n = await createI18n({
        componentStringBaseUrls: ["/static/gateways/auth/languages"],
    });
    if (signal.aborted) return;
    const showToast = createRouteScopedToast(showGlobalToast, signal);
    applyDocumentTitle(i18n, "ui.page.title.login");
    await loadAuthFooterPlugins().catch(() => {
        showToast(i18n.t("ui.app.login.error.generic"), { variant: "error" });
    });
    let currentLoginAttemptId = null;
    let pendingKeyringPassword = "";
    let lastAssurancePayload = null;
    let applyingAssurance = null;
    let passwordResetTokenHandled = false;
    let submitPasswordReset = null;
    const {
        loadConfig: loadLoginUiConfig,
        loadClient: loadLoginIntegrationClient,
    } = createLoginIntegrationLoader();
    const { loadAssuranceClient, disposeAssuranceClient } =
        createLoginClientLoaders({
            signal,
            log,
            loadClient: loadLoginIntegrationClient,
            i18n,
            root,
            getAttemptId: () => currentLoginAttemptId,
            isAttemptCurrent: (id) => continuation.isAttemptCurrent(id),
        });

    const reportContinuationFailure = (error) =>
        reportLoginContinuationFailure(
            {
                root,
                log,
                i18n,
                showToast,
                hasAttempt: () => Boolean(currentLoginAttemptId),
            },
            error,
        );
    const continuation = createLoginContinuation({
        ctx: uiCtx,
        signal,
        apply: (data, isCurrent) => {
            const canApply = () => isCurrent() && !isPasswordResetMode;
            const password =
                data.loginAttemptId === currentLoginAttemptId
                    ? pendingKeyringPassword
                    : "";
            if (canApply()) return handleAuthResult(data, password, canApply);
        },
        onError: reportContinuationFailure,
        onExpired: restoreLoginForm,
        onCancelFailed: async () => {
            const client = await loadAssuranceClient(
                lastAssurancePayload?.loginIntegrationId,
            );
            return client?.refreshPrompt?.() ?? true;
        },
        onCancelError(error) {
            void log("error", "auth_login_cancellation_failed", {
                component: "auth",
                operation: "cancelLogin",
                errorName: error?.name,
            });
            showToast(i18n.t("ui.app.login.error.cancel_unavailable"), {
                variant: "error",
            });
        },
        onCancelled: () => {
            disposeAssuranceClient();
            window.location.replace("/login");
        },
    });

    const typingSamples = await loadAuthTypingSamples(i18n);
    const loginReason = new URL(window.location.href).searchParams.get(
        "reason",
    );
    if (loginReason === "account_deleted") {
        await uiCtx.capabilities.get("keyring:clearAccountState")?.();
    }
    const publicRegistrationEnabled = await isPublicRegistrationEnabled();
    let isPasswordResetMode = false;
    const renderLoginReasonToast = createLoginReasonNotifier({
        reason: loginReason,
        i18n,
        showToast,
    });

    function hideCredentialProviderSelector() {
        const providerToggle = document.querySelector("#auth-provider-toggle");
        if (providerToggle instanceof HTMLElement) {
            providerToggle.hidden = true;
        }
    }

    async function loadLoginMethods() {
        try {
            const flowConfig = await loadLoginUiConfig();
            const methods = flowConfig.methods;

            const providerInput = document.querySelector("#login-provider");
            const toggleContainer = document.querySelector(
                "#auth-provider-toggle",
            );
            const ssoContainer = document.querySelector("#sso-buttons");

            if (toggleContainer) {
                toggleContainer.replaceChildren();
                toggleContainer.hidden = true;
            }
            ssoContainer?.replaceChildren();

            const credentialProviders = methods.filter(
                (method) => method.id === "local" || method.credential === true,
            );
            const ssoProviders = methods.filter(
                (method) =>
                    method.id !== "local" &&
                    method.credential !== true &&
                    isStyledSsoMethod(method),
            );

            const updateSignupCallout = (method) => {
                const signupCallout = document.querySelector(
                    "#login-signup-callout",
                );
                if (signupCallout instanceof HTMLElement) {
                    signupCallout.hidden =
                        isPasswordResetMode || method?.id !== "local";
                }
            };

            const renderProviderActions = (method) => {
                const actions = document.querySelector(
                    "#login-provider-actions",
                );
                if (!actions) return;
                actions.replaceChildren();
                if (method?.forgotPassword !== true) return;
                const link = document.createElement("a");
                link.href = "#";
                link.id = "login-request-link";
                link.className = "auth-text-action";
                link.textContent = i18n.t("ui.app.login.login_link.action");
                actions.appendChild(link);
            };

            if (credentialProviders.length > 1 && toggleContainer) {
                toggleContainer.hidden = false;
                toggleContainer.setAttribute(
                    "aria-label",
                    i18n.t("ui.app.login.provider.toggle.aria"),
                );
                const methodButtons = new Map();
                const selectCredentialProvider = (method) => {
                    if (providerInput) providerInput.value = method.id;
                    localStorage.setItem(AUTH_SOURCE_PREFERENCE_KEY, method.id);
                    renderProviderActions(method);
                    updateSignupCallout(method);
                    methodButtons.forEach((button, methodId) => {
                        const active = methodId === method.id;
                        button.classList.toggle(
                            "auth-provider-btn--active",
                            active,
                        );
                        button.setAttribute("aria-pressed", String(active));
                    });
                };
                credentialProviders.forEach((method) => {
                    const button = document.createElement("button");
                    button.type = "button";
                    button.dataset.loginProviderId = method.id;
                    if (method.id === "local" || method.id === "ldap") {
                        const methodLabelKey = `ui.app.login.provider.${method.id}`;
                        const translatedMethodName = i18n.t(methodLabelKey);
                        button.textContent =
                            translatedMethodName &&
                            translatedMethodName !== methodLabelKey
                                ? translatedMethodName
                                : method.name;
                    } else {
                        button.textContent = method.name;
                    }
                    button.className = "auth-provider-btn";
                    button.setAttribute(
                        "aria-pressed",
                        String(method.id === "local"),
                    );
                    button.addEventListener("click", () => {
                        selectCredentialProvider(method);
                    });
                    if (method.id === "local") {
                        button.classList.add("auth-provider-btn--active");
                    }
                    methodButtons.set(method.id, button);
                    toggleContainer.appendChild(button);
                });
                const overflowButton = document.createElement("button");
                overflowButton.type = "button";
                overflowButton.textContent = "…";
                overflowButton.className =
                    "auth-provider-btn auth-provider-overflow-btn";
                overflowButton.setAttribute(
                    "aria-label",
                    i18n.t("ui.app.login.provider.toggle.aria"),
                );
                overflowButton.hidden = true;
                overflowButton.addEventListener("click", async () => {
                    await openPopup({
                        title: i18n.t("ui.app.login.provider.toggle.aria"),
                        body: `<div class="auth-provider-overflow-list">${credentialProviders
                            .map(
                                (method) =>
                                    `<button type="button" class="auth-provider-overflow-option" data-login-provider-id="${escapeHtml(method.id)}">${escapeHtml(method.name)}</button>`,
                            )
                            .join("")}</div>`,
                        actions: [
                            {
                                id: "cancel",
                                label: i18n.t("ui.reuse.cancel"),
                                variant: "cancel",
                            },
                        ],
                        onOpen: (overlay, close) => {
                            overlay
                                .querySelectorAll("[data-login-provider-id]")
                                .forEach((option) =>
                                    option.addEventListener("click", () => {
                                        const method = credentialProviders.find(
                                            (entry) =>
                                                entry.id ===
                                                option.dataset.loginProviderId,
                                        );
                                        if (method) {
                                            selectCredentialProvider(method);
                                            close();
                                        }
                                    }),
                                );
                        },
                    });
                });
                toggleContainer.appendChild(overflowButton);

                const fitCredentialProviderButtons = () => {
                    const minimumButtonWidth = 96;
                    const gap = 10;
                    const availableSlots = Math.max(
                        1,
                        Math.floor(
                            (toggleContainer.clientWidth + gap) /
                                (minimumButtonWidth + gap),
                        ),
                    );
                    const needsOverflow =
                        credentialProviders.length > availableSlots;
                    const visibleIds = new Set(
                        credentialProviders
                            .slice(
                                0,
                                needsOverflow
                                    ? Math.max(1, availableSlots - 1)
                                    : credentialProviders.length,
                            )
                            .map((method) => method.id),
                    );
                    const selectedId = providerInput?.value;
                    if (selectedId && !visibleIds.has(selectedId)) {
                        const lastVisibleId = [...visibleIds].at(-1);
                        if (lastVisibleId !== "local")
                            visibleIds.delete(lastVisibleId);
                        visibleIds.add(selectedId);
                    }
                    methodButtons.forEach((button, methodId) => {
                        button.hidden = !visibleIds.has(methodId);
                    });
                    overflowButton.hidden = !needsOverflow;
                };
                fitCredentialProviderButtons();
                new ResizeObserver(fitCredentialProviderButtons).observe(
                    toggleContainer,
                );
            }
            const preferredProviderId = localStorage.getItem(
                AUTH_SOURCE_PREFERENCE_KEY,
            );
            const initialProvider =
                credentialProviders.find(
                    (method) => method.id === preferredProviderId,
                ) ??
                credentialProviders.find((method) => method.id === "local") ??
                credentialProviders[0];
            if (providerInput && initialProvider) {
                providerInput.value = initialProvider.id;
            }
            renderProviderActions(initialProvider);
            updateSignupCallout(initialProvider);

            if (credentialProviders.length > 1 && initialProvider) {
                document
                    .querySelectorAll(".auth-provider-btn")
                    .forEach((button) => {
                        const active =
                            button.dataset.loginProviderId ===
                            initialProvider.id;
                        button.classList.toggle(
                            "auth-provider-btn--active",
                            active,
                        );
                        button.setAttribute("aria-pressed", String(active));
                    });
            }

            if (ssoProviders.length > 0 && ssoContainer) {
                ssoProviders.forEach((method) => {
                    ssoContainer.appendChild(
                        createSsoLoginButton(method, () =>
                            beginSsoLogin(method, i18n),
                        ),
                    );
                });
            }
        } catch (error) {
            reportClientError({
                component: "login-page",
                operation: "load_login_methods",
                error: error instanceof Error ? error.message : String(error),
            });
            showToast(i18n.t("ui.app.login.error.generic"), {
                variant: "error",
            });
        }
    }

    async function finalizeAuthenticatedSession(data, password = "") {
        persistSession(data);
        await uiCtx.runFlow("complete-login", {
            accountPassword: password,
        });
        await navigateAfterLogin(data.accountId);
    }

    async function handleAuthResult(
        data,
        password = "",
        isCurrent = continuation.begin(),
    ) {
        if (!isCurrent()) return;
        if (data.loginIntegrationId) {
            const preparation = {};
            applyingAssurance = preparation;
            try {
                if (data.loginUrl === "/login") {
                    continuation.setAttempt(data.loginAttemptId);
                    currentLoginAttemptId = data.loginAttemptId;
                    lastAssurancePayload = data;
                    pendingKeyringPassword = password;
                    const cancel = root.querySelector(
                        "#login-continuation-cancel",
                    );
                    if (cancel) cancel.hidden = false;
                }
                const assuranceClient = await loadAssuranceClient(
                    data.loginIntegrationId,
                );
                if (!isCurrent()) return;
                if (!assuranceClient)
                    throw new Error("login_assurance_unavailable");
                if (data.loginUrl === "/login") {
                    hideCredentialProviderSelector();
                    const sso = root.querySelector("#sso-buttons");
                    if (sso) sso.hidden = true;
                    const attemptId = await assuranceClient.showChallenge(data);
                    if (!isCurrent()) return;
                    if (attemptId !== data.loginAttemptId)
                        throw new Error("login_assurance_unavailable");
                    currentLoginAttemptId = attemptId;
                    finishLoginContinuationPresentation(root);
                } else {
                    persistSession(data);
                    await uiCtx.runFlow("complete-login", {
                        accountPassword: password,
                    });
                    if (isCurrent())
                        assuranceClient.handleSetupRequired(
                            () => undefined,
                            data,
                        );
                }
            } catch (error) {
                if (data.loginUrl !== "/login") throw error;
                if (isCurrent()) reportContinuationFailure(error);
            } finally {
                if (applyingAssurance === preparation) applyingAssurance = null;
            }
            return;
        }
        await finalizeAuthenticatedSession(data, password);
    }

    function buildSupportMessage(contactEmail) {
        if (contactEmail) {
            return escapeHtml(
                i18n.t("ui.app.login.login_link.contact_support_email"),
            ).replace("{email}", escapeHtml(contactEmail));
        }
        return escapeHtml(i18n.t("ui.app.login.login_link.contact_support"));
    }

    function replaceCredentialFieldsContent(html) {
        const credentialFields = document.querySelector(
            "#login-credential-fields",
        );
        if (!credentialFields) return false;
        credentialFields.innerHTML = html;
        return true;
    }

    function renderCredentialFields() {
        return `
          <label>
            <span>${escapeHtml(i18n.t("ui.app.login.form.username"))}</span>
            <input id="login-username" autocomplete="username" placeholder="${escapeHtml(i18n.t("ui.app.login.form.username"))}" required />
          </label>
          <label>
            <span>${escapeHtml(i18n.t("ui.app.login.form.password"))}</span>
            <input id="login-password" type="password" autocomplete="current-password" placeholder="${escapeHtml(i18n.t("ui.app.login.form.password"))}" required />
          </label>
          <div id="login-provider-actions"></div>
        `;
    }

    function restoreLoginForm() {
        replaceCredentialFieldsContent(renderCredentialFields());
        resetPasswordResetMode();
        continuation.invalidate();
        currentLoginAttemptId = null;
        applyingAssurance = null;
        lastAssurancePayload = null;
        pendingKeyringPassword = "";
        resetLoginContinuationPresentation(root, i18n);
        loadLoginMethods();
        document.querySelector("#login-username")?.focus();
    }

    function switchToLoginLinkEmailForm() {
        if (
            !replaceCredentialFieldsContent(`
            <label>
                <span>${escapeHtml(i18n.t("ui.app.login.login_link.email"))}</span>
                <input id="login-link-email" type="email" autocomplete="email"
                    placeholder="${escapeHtml(i18n.t("ui.app.login.login_link.email"))}"
                    required />
            </label>
            <div class="auth-reset-actions">
                <button type="button" id="login-link-back" class="btn-animated auth-secondary-action">
                    ${escapeHtml(i18n.t("ui.app.login.login_link.back"))}
                </button>
                <button type="submit" id="login-link-submit" class="btn-animated">
                    ${escapeHtml(i18n.t("ui.app.login.login_link.submit"))}
                </button>
            </div>
        `)
        ) {
            return;
        }
        enterPasswordResetMode();
        const backLink = document.querySelector("#login-link-back");
        const emailInput = document.querySelector("#login-link-email");
        emailInput?.focus();
        submitPasswordReset = async () => {
            try {
                await requestPasswordResetLink();
            } catch {
                showToast(i18n.t("ui.app.login.error.generic"), {
                    variant: "error",
                });
            }
        };
        backLink?.addEventListener("click", () => {
            restoreLoginForm();
        });
    }

    function showLoginLinkUnavailable(contactEmail) {
        if (
            !replaceCredentialFieldsContent(`
            <p class="auth-link-unavailable-message">${buildSupportMessage(contactEmail)}</p>
            <button type="button" id="login-link-back" class="btn-animated auth-secondary-action">
                ${escapeHtml(i18n.t("ui.app.login.login_link.back"))}
            </button>
        `)
        ) {
            return;
        }
        enterPasswordResetMode();
        submitPasswordReset = null;
        document
            .querySelector("#login-link-back")
            ?.addEventListener("click", () => {
                restoreLoginForm();
            });
    }

    function enterPasswordResetMode() {
        isPasswordResetMode = true;
        continuation.invalidate();
        currentLoginAttemptId = null;
        lastAssurancePayload = null;
        pendingKeyringPassword = "";
        hideLoginContinuationControls(root);
        const heading = document.querySelector(".auth-heading");
        if (heading)
            heading.textContent = i18n.t("ui.app.login.login_link.title");
        const loginSubmit = document.querySelector("#login-form-submit");
        if (loginSubmit) loginSubmit.hidden = true;
        const signupCallout = document.querySelector("#login-signup-callout");
        if (signupCallout) signupCallout.hidden = true;
    }

    function resetPasswordResetMode() {
        isPasswordResetMode = false;
        submitPasswordReset = null;
    }

    async function handleRequestLinkClick() {
        const isCurrent = continuation.begin();
        const res = await fetch("/api/v1/auth/login-link-status", { signal });
        const body = await res.json().catch(() => null);
        if (!isCurrent()) return;
        if (body?.data?.available === true) {
            switchToLoginLinkEmailForm();
        } else {
            showLoginLinkUnavailable(body?.data?.contactEmail ?? "");
        }
    }

    async function requestPasswordResetLink() {
        const emailElement = document.querySelector("#login-link-email");
        const email = String(emailElement?.value ?? "")
            .trim()
            .toLowerCase();
        if (!email) {
            showToast(i18n.t("ui.app.login.login_link.email_required"), {
                variant: "warning",
            });
            emailElement?.focus();
            return;
        }
        const response = await fetch("/api/v1/auth/request-login-link", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email }),
        });
        const body = await response.json().catch(() => null);
        if (response.status === 429 || body?.error?.code === "rate_limited") {
            showToast(i18n.t("ui.app.login.login_link.rate_limited"), {
                variant: "warning",
            });
            return;
        }
        if (response.ok && body?.data?.outcome === "email_sent") {
            showToast(i18n.t("ui.app.login.login_link.sent"), {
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
        showToast(i18n.t("ui.app.login.error.generic"), { variant: "error" });
    }

    function showPasswordResetLinkInvalid() {
        if (
            !replaceCredentialFieldsContent(`
            ${renderInPageCallout({
                variant: "danger",
                title: i18n.t("ui.reuse.error"),
                body: i18n.t("ui.app.login.login_link.invalid"),
            })}
            <div class="auth-reset-actions">
                <button type="button" id="login-link-invalid-back" class="btn-animated auth-secondary-action">
                    ${escapeHtml(i18n.t("ui.app.login.login_link.go_back"))}
                </button>
            </div>
        `)
        ) {
            return;
        }
        enterPasswordResetMode();
        submitPasswordReset = null;
        document
            .querySelector("#login-link-invalid-back")
            ?.addEventListener("click", () => {
                window.history.replaceState({}, "", "/login");
                restoreLoginForm();
            });
    }

    function renderPasswordResetForm(token, showBackButton = true) {
        const backButtonHtml = showBackButton
            ? `<button type="button" id="login-link-back" class="btn-animated auth-secondary-action">
                    ${escapeHtml(i18n.t("ui.app.login.login_link.back"))}
                </button>`
            : "";
        if (
            !replaceCredentialFieldsContent(`
            <label>
                <span>${escapeHtml(i18n.t("ui.app.login.form.password"))}</span>
                <input id="login-link-password" type="password" autocomplete="new-password"
                    placeholder="${escapeHtml(i18n.t("ui.app.login.form.password"))}"
                    required />
            </label>
            <label>
                <span>${escapeHtml(i18n.t("ui.app.register.confirm_password"))}</span>
                <input id="login-link-confirm-password" type="password" autocomplete="new-password"
                    placeholder="${escapeHtml(i18n.t("ui.app.register.confirm_password"))}"
                    required />
            </label>
            <div class="auth-reset-actions">
                ${backButtonHtml}
                <button type="submit" id="login-link-submit" class="btn-animated">
                    ${escapeHtml(i18n.t("ui.app.login.login_link.submit"))}
                </button>
            </div>
        `)
        ) {
            return;
        }
        enterPasswordResetMode();
        submitPasswordReset = async () => {
            const nextPassword = String(
                document.querySelector("#login-link-password")?.value ?? "",
            ).trim();
            const confirmPassword = String(
                document.querySelector("#login-link-confirm-password")?.value ??
                    "",
            ).trim();
            if (!nextPassword || !confirmPassword) {
                showToast(i18n.t("ui.app.login.login_link.password_required"), {
                    variant: "warning",
                });
                return;
            }
            if (nextPassword !== confirmPassword) {
                showToast(i18n.t("ui.app.register.error.password_mismatch"), {
                    variant: "error",
                });
                return;
            }
            const response = await fetch("/api/v1/auth/consume-login-link", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ token, password: nextPassword }),
            });
            const body = await response.json().catch(() => null);
            if (response.ok && body?.data?.updated === true) {
                window.history.replaceState({}, "", "/login");
                showToast(i18n.t("ui.app.login.login_link.reset_success"), {
                    variant: "success",
                    permanent: true,
                });
                restoreLoginForm();
                return;
            }
            showToast(
                body?.error?.message
                    ? String(body.error.message)
                    : i18n.t("ui.app.login.login_link.invalid"),
                {
                    variant: "error",
                    permanent: true,
                },
            );
        };
        if (showBackButton) {
            document
                .querySelector("#login-link-back")
                ?.addEventListener("click", () => {
                    window.history.replaceState({}, "", "/login");
                    restoreLoginForm();
                });
        }
    }

    async function consumePasswordResetToken() {
        if (passwordResetTokenHandled) return;
        const params = new URL(window.location.href).searchParams;
        const loginToken = String(
            params.get("passwordResetToken") ?? "",
        ).trim();
        if (!loginToken) return;
        try {
            passwordResetTokenHandled = true;
            const checkResponse = await fetch(
                `/api/v1/auth/check-login-link?token=${encodeURIComponent(loginToken)}`,
            );
            if (!checkResponse.ok) {
                passwordResetTokenHandled = false;
                showPasswordResetLinkInvalid();
                return;
            }
            renderPasswordResetForm(loginToken, false);
        } catch (error) {
            passwordResetTokenHandled = false;
            throw error;
        }
    }

    function renderLoginShell() {
        const brandlineHtml = renderAuthBrandline(
            i18n.t("ui.shared.brand.name"),
            i18n.t("ui.app.login.hero.tagline"),
        );
        const mobileBrandlineHtml = renderAuthBrandline(
            i18n.t("ui.shared.brand.name"),
            i18n.t("ui.app.login.hero.tagline"),
            "auth-brandline--panel-mobile",
        );
        const introPanelHtml = `
      ${brandlineHtml}
      <p class="auth-intro">${escapeHtml(i18n.t("ui.app.login.hero.subtitle"))}</p>
      <div class="cognis-ad-frame" aria-live="polite">
        <span id="typing-text"></span><span class="typing-cursor" aria-hidden="true">_</span>
      </div>
    `;
        const signupCalloutHtml = publicRegistrationEnabled
            ? `<div id="login-signup-callout">${renderInPageCallout({
                  variant: "info",
                  title: i18n.t("ui.app.login.not_registered.title"),
                  body: i18n.t("ui.app.login.not_registered.body"),
                  footerHtml: `<a href="/register" class="in-page-callout__link">${escapeHtml(i18n.t("ui.app.login.not_registered.link"))}</a>`,
              })}</div>`
            : "";
        const loginFormBuilder = createFormBuilder(
            { i18n, escapeHtml },
            {
                formId: "login-form",
                formClassName: "auth-form",
                includeSubmitButton: false,
                fields: [],
                trustedContentHtml: `
        <input type="hidden" id="login-provider" value="local" />
        <div id="login-credential-fields">${renderCredentialFields()}</div>
        <div id="login-assurance-fields" hidden></div>
        ${signupCalloutHtml}
        <button type="submit" id="login-form-submit">${escapeHtml(i18n.t("ui.app.login.form.submit"))}</button>
      `,
            },
        );
        const formPanelHtml = `
      ${mobileBrandlineHtml}
      ${renderLoginHeading(i18n, escapeHtml)}
      <div id="auth-provider-toggle" class="auth-provider-toggle" hidden></div>
      ${loginFormBuilder.render()}
      ${renderLoginContinuationActions(i18n, escapeHtml)}
      <div id="sso-buttons" class="sso-buttons"></div>
      ${renderAuthFooter()}
    `;
        return renderAuthLayout({
            introPanelAriaLabel: i18n.t("ui.app.login.intro.aria"),
            introPanelHtml,
            formPanelAriaLabel: i18n.t("ui.app.login.title"),
            formPanelHtml,
        });
    }

    const composer = createPageComposer(root, {
        signal,
        allowCustomization: false,
        i18n,
        preferenceKey: "login-layout",
        pageContext: {
            title: i18n.t("ui.app.login.title"),
            subtitle: i18n.t("ui.app.login.page_subtitle"),
        },
        showTopbar: false,
        showNavbar: false,
        showFooter: false,
        showThemeToggle: true,
        frameless: true,
        persistLayoutPreferences: false,
        toolbar: [],
        tutorials: [loginContinuationGuide],
        elements: [
            {
                id: "login-shell",
                label: i18n.t("ui.app.login.title"),
                pinned: true,
                gridSize: {
                    default: [12, 6],
                    min: [8, 5],
                    max: ["full", "fill"],
                },
                render: () => renderLoginShell(),
                onRender: () => {
                    disposeAssuranceClient();
                    if (signal.aborted) return;
                    mountAuthFooter(root, { i18n, signal });
                    resetPasswordResetMode();
                    const isCurrent = continuation.begin();
                    if (lastAssurancePayload !== null) {
                        handleAuthResult(
                            lastAssurancePayload,
                            pendingKeyringPassword,
                            isCurrent,
                        ).catch((error) => {
                            void log(
                                "error",
                                "auth_login_prompt_restore_failed",
                                {
                                    component: "auth",
                                    operation: "restoreLoginPrompt",
                                    errorName: error?.name,
                                },
                            );
                            if (isCurrent())
                                showToast(
                                    i18n.t("ui.app.login.error.generic"),
                                    { variant: "error" },
                                );
                        });
                    } else {
                        loadLoginMethods();
                        runTypingShowcase(typingSamples);
                    }
                    bindLoginContinuationControls(root, {
                        continuation,
                        canResume: () => !isPasswordResetMode,
                        tutorials: uiCtx.capabilities.get("ui:tutorials"),
                        guide: loginContinuationGuide,
                        log,
                        i18n,
                        showToast,
                    });
                    renderLoginReasonToast();
                    document
                        .querySelector("#login-form")
                        ?.addEventListener("click", (event) => {
                            if (
                                !(event.target instanceof Element) ||
                                !event.target.closest("#login-request-link")
                            ) {
                                return;
                            }
                            event.preventDefault();
                            handleRequestLinkClick().catch(() => {
                                showToast(
                                    i18n.t("ui.app.login.error.generic"),
                                    {
                                        variant: "error",
                                    },
                                );
                            });
                        });
                    consumePasswordResetToken()
                        .then(async () => {
                            if (
                                isCurrent() &&
                                !isPasswordResetMode &&
                                !passwordResetTokenHandled &&
                                lastAssurancePayload === null
                            )
                                await continuation.resume();
                        })
                        .catch(() => {
                            window.history.replaceState({}, "", "/login");
                            showToast(
                                i18n.t("ui.app.login.login_link.invalid"),
                                {
                                    variant: "error",
                                    permanent: true,
                                },
                            );
                        });
                    document.querySelector("#login-form")?.addEventListener(
                        "submit",
                        createLoginSubmitHandler({
                            getState: () => ({
                                isPasswordResetMode,
                                submitPasswordReset,
                                currentLoginAttemptId,
                                pendingKeyringPassword,
                                applyingAssurance:
                                    Boolean(applyingAssurance) ||
                                    continuation.isCancelling(),
                            }),
                            beginAttempt: continuation.begin,
                            loadAssuranceClient: () =>
                                loadAssuranceClient(
                                    lastAssurancePayload?.loginIntegrationId,
                                ),
                            finalizeAuthenticatedSession,
                            handleAuthResult,
                            showToast,
                            i18n,
                        }),
                    );
                },
            },
        ],
    });

    if (!signal.aborted) await composer.init();
}
export const mount = scopeLoginMount(mountLoginPage);
await mountWhenDirect(mount);
