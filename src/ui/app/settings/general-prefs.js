import { createButtonCooldowns } from "../../reuse/button-countdown.js";
import { bindCapability } from "../../reuse/capabilities.js";

import { escapeHtml } from "../../reuse/escape-html.js";
import { uiCtx } from "../../reuse/ui-ctx.js";
import { isOffline } from "../../reuse/offline-state.js";
import { apiFetch } from "../../reuse/api-client.js";
import { openPopup } from "../../reuse/popup.js";
import { watchToken } from "../../reuse/validation-url.js";
import { showToast } from "../../reuse/toast.js";
import { matchesTrustedDomain } from "../../reuse/trusted-domains.js";

const log = bindCapability("ui:log");

/**
 * General preferences sub-module for the Settings page.
 *
 * Manages the user's email addresses: listing, adding, removing,
 * setting a primary address, and verifying new addresses via a TFA code.
 * Clicking the "Unverified" badge on an existing email re-triggers the
 * verification flow; cancelling that flow removes the email.
 * Trusted domains (configured in Administration > Security) are checked
 * before the verification flow begins.
 *
 * Public exports:
 *   initializeGeneralPreferences(root, options) — initialises email management in the given root element.
 *
 * Usage:
 *   const generalPrefs = initializeGeneralPreferences(root, { i18n, username, signal, onRender = () => {} });
 *   await generalPrefs.init();
 *
 * @param {Element} root
 * @param {{ i18n: object, username: string }} options
 * @returns {{ init: () => Promise<void> }}
 */
function initializeGeneralPreferences(
    root,
    { i18n, username, signal, onRender = () => {} },
) {
    let emails = [];
    const sends = createButtonCooldowns();
    const emailClient = () => uiCtx.capabilities.get("notify:emailClient");

    function requireEmailClient() {
        const client = emailClient();
        if (!client) throw new Error("email_delivery_unavailable");
        return client;
    }

    function updateEmailAvailability() {
        const available = Boolean(emailClient());
        const section = root
            .querySelector("#email-list")
            ?.closest(".components-section");
        if (section) section.hidden = !available;
        return available;
    }

    async function loadEmails() {
        if (signal?.aborted) return;
        const res = await emailClient()?.request(
            `/api/v1/notify/users/${encodeURIComponent(username)}/emails`,
        );
        if (!res?.ok) return;
        const payload = await res.json();
        signal?.throwIfAborted();
        emails = payload.data ?? [];
    }

    async function isDomainAllowed(address) {
        const trustedDomains = await requireEmailClient().trustedDomains();
        if (trustedDomains.length === 0) return true;
        const parts = address.split("@");
        if (parts.length !== 2) return false;
        return matchesTrustedDomain(parts[1], trustedDomains);
    }

    async function addEmail(address, button) {
        const res = await sends.run(
            button,
            address,
            () =>
                requireEmailClient().request(
                    `/api/v1/notify/users/${encodeURIComponent(username)}/emails`,
                    {
                        method: "POST",
                        signal,
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({ email: address }),
                    },
                ),
            signal,
        );
        if (!res || signal?.aborted) return;
        if (res.status === 409) {
            const payload = await res.json().catch(() => ({}));
            throw new Error(payload?.error?.code ?? "already_verified");
        }
        if (res.status === 429) throw new Error("rate_limited");
        if (res.status === 503) throw new Error("email_delivery_unavailable");
        if (!res.ok) throw new Error("add_failed");
        const payload = await res.json();
        return { ...payload.data, queued: payload.queued === true };
    }

    async function removeEmail(address) {
        const res = await requireEmailClient().request(
            `/api/v1/notify/users/${encodeURIComponent(username)}/emails/${encodeURIComponent(address)}`,
            { method: "DELETE" },
        );
        if (res.status === 409) {
            const payload = await res.json();
            const code = payload?.error?.code ?? "remove_failed";
            throw new Error(code);
        }
        if (!res.ok) throw new Error("remove_failed");
    }

    async function forceRemoveUnverifiedEmail(address) {
        await requireEmailClient().request(
            `/api/v1/notify/users/${encodeURIComponent(username)}/emails/${encodeURIComponent(address)}?force=true`,
            { method: "DELETE" },
        );
    }

    async function resendVerification(address, button) {
        const res = await sends.run(
            button,
            address,
            () =>
                requireEmailClient().request(
                    `/api/v1/notify/users/${encodeURIComponent(username)}/emails/${encodeURIComponent(address)}/resend`,
                    { method: "POST", signal },
                ),
            signal,
        );
        if (!res || signal?.aborted) return;
        if (res.status === 429) throw new Error("rate_limited");
        if (res.status === 503) throw new Error("email_delivery_unavailable");
        if (!res.ok) throw new Error("resend_failed");
        const payload = await res.json();
        return { ...payload.data, queued: payload.queued === true };
    }

    async function setPrimaryEmail(address) {
        const response = await requireEmailClient().request(
            `/api/v1/notify/users/${encodeURIComponent(username)}/emails/${encodeURIComponent(address)}/primary`,
            { method: "PUT" },
        );
        if (!response.ok) throw new Error("primary_failed");
    }

    async function submitAccountLifecycleAction(action, password) {
        const response = await apiFetch("/api/v1/auth/account-lifecycle", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action, password }),
        });
        if (response.status === 401) throw new Error("invalid_credentials");
        if (!response.ok) throw new Error("account_action_failed");
    }

    async function submitVerificationCode(address, code) {
        const res = await requireEmailClient().request(
            `/api/v1/notify/users/${encodeURIComponent(username)}/emails/${encodeURIComponent(address)}/verify`,
            {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ code }),
            },
        );
        if (res.status === 422) throw new Error("invalid_code");
        if (!res.ok) throw new Error("verify_failed");
    }

    function renderEmailList() {
        if (signal?.aborted) return;
        const listElement = root.querySelector("#email-list");
        if (!listElement) return;
        if (!emails.length) {
            listElement.innerHTML = `<li class="email-list-item"><span class="email-address">${i18n.translate("ui.app.settings.emails_none")}</span></li>`;
            onRender();
            return;
        }
        listElement.innerHTML = emails
            .map((entry) => {
                const escaped = escapeHtml(entry.email);
                const verifiedBadge = entry.verified
                    ? `<span class="email-badge-verified">${i18n.translate("ui.app.settings.emails_verified")}</span>`
                    : `<button class="email-badge-unverified" type="button" data-resend-verification="${escaped}">${i18n.translate("ui.app.settings.emails_unverified")}</button>`;
                const primaryBadge = entry.primary
                    ? `<span class="email-badge-primary">${i18n.translate("ui.app.settings.emails_primary")}</span>`
                    : `<button class="btn-animated" type="button" data-set-primary="${escaped}">${i18n.translate("ui.app.settings.emails_set_primary")}</button>`;
                const removeButton = entry.primary
                    ? ""
                    : `<button class="btn-animated" type="button" data-remove-email="${escaped}">${i18n.translate("ui.reuse.remove")}</button>`;
                return `<li class="email-list-item"><span class="email-address">${escaped}</span>${verifiedBadge}${primaryBadge}${removeButton}</li>`;
            })
            .join("");
        for (const badge of listElement.querySelectorAll?.(
            "[data-resend-verification]",
        ) ?? [])
            sends.bind(badge, badge.dataset.resendVerification, signal);
        onRender();
    }

    function showStatus(message, variant = "error") {
        showToast(message, { variant });
    }

    async function openVerifyPopup(address, watchTokenValue) {
        if (signal?.aborted) return;
        const escapedAddress = escapeHtml(address);
        let stopWatching = null;

        const action = await openPopup({
            signal,
            title: i18n.translate("ui.app.settings.emails_verify_title"),
            body: `
        <p class="email-verify-prompt">${i18n.translate("ui.app.settings.emails_verify_prompt").replace("{email}", escapedAddress)}</p>
        <div class="email-verify-row">
          <input id="popup-verify-input" type="text" inputmode="numeric"
            placeholder="${escapeHtml(i18n.translate("ui.app.settings.emails_verify_placeholder"))}" />
          <button id="popup-verify-btn" class="btn-confirm btn-animated" type="button">
            ${escapeHtml(i18n.translate("ui.app.settings.emails_verify_submit"))}
          </button>
        </div>
        <button data-popup-action="verified" type="button" style="display:none"></button>
      `,
            variant: "info",
            actions: [
                {
                    id: "cancel",
                    label: i18n.translate("ui.reuse.cancel"),
                    variant: "cancel",
                },
            ],
            onOpen(overlay) {
                overlay
                    .querySelector("#popup-verify-btn")
                    .addEventListener("click", async () => {
                        const input = overlay.querySelector(
                            "#popup-verify-input",
                        );
                        const code = input.value.trim();
                        if (!code) return;
                        try {
                            await submitVerificationCode(address, code);
                            overlay
                                .querySelector('[data-popup-action="verified"]')
                                .click();
                        } catch (error) {
                            const errorCode =
                                error instanceof Error
                                    ? error.message
                                    : "verify_failed";
                            showToast(
                                errorCode === "invalid_code"
                                    ? i18n.translate(
                                          "ui.app.settings.emails_verify_invalid",
                                      )
                                    : i18n.translate(
                                          "ui.app.settings.emails_verify_failed",
                                      ),
                                { variant: "error" },
                            );
                        }
                    });

                if (watchTokenValue) {
                    stopWatching = watchToken({
                        token: watchTokenValue,
                        apiFetch,
                        onConsumed() {
                            emailClient()
                                ?.request(
                                    `/api/v1/notify/users/${encodeURIComponent(username)}/emails`,
                                )
                                .then((res) => (res.ok ? res.json() : null))
                                .then((payload) => {
                                    const entry = (payload?.data ?? []).find(
                                        (emailEntry) =>
                                            emailEntry.email === address,
                                    );
                                    if (entry?.verified) {
                                        overlay
                                            .querySelector(
                                                '[data-popup-action="verified"]',
                                            )
                                            .click();
                                    }
                                    // If not verified, the token expired or was lost without the link being
                                    // used; stop polling silently and let the user enter the code manually
                                    // (fall through to manual code entry below).
                                })
                                .catch((error) => {
                                    if (!signal?.aborted)
                                        void log(
                                            "error",
                                            "email_verification_refresh_failed",
                                            {
                                                component: "settings",
                                                operation:
                                                    "refreshVerification",
                                                errorName: error?.name,
                                            },
                                        );
                                });
                        },
                    });
                }
            },
        });

        stopWatching?.();
        return action;
    }

    async function checkDomainAndNotify(address) {
        let allowed;
        try {
            allowed = await isDomainAllowed(address);
            if (signal?.aborted) return false;
        } catch (error) {
            if (signal?.aborted) return false;
            void log("error", "email_domain_policy_failed", {
                component: "settings",
                operation: "loadEmailDomainPolicy",
                errorName: error.name,
            });
            showStatus(i18n.translate("ui.app.settings.emails_add_failed"));
            return false;
        }
        if (!allowed) {
            showToast(
                i18n.translate("ui.app.settings.emails_domain_blocked_body"),
                {
                    variant: "warning",
                },
            );
            return false;
        }
        return true;
    }

    function bindEmailAddShortcut() {
        const input = root.querySelector("#email-add-input");
        input?.addEventListener(
            "input",
            () =>
                sends.bind(
                    root.querySelector("#email-add-btn"),
                    input.value.trim().toLowerCase(),
                    signal,
                ),
            { signal },
        );
        root.addEventListener(
            "keydown",
            (event) => {
                const target = event.target;
                if (!(target instanceof HTMLInputElement)) return;
                if (target.id !== "email-add-input") return;
                if (event.key !== "Enter") return;

                event.preventDefault();
                root.querySelector("#email-add-btn")?.click();
            },
            { signal },
        );
    }

    async function openDangerActionPopup(action) {
        if (!["archive", "deactivate", "delete"].includes(action)) return;
        const actionLabels = {
            archive: i18n.translate("ui.app.settings.danger_archive"),
            deactivate: i18n.translate("ui.app.settings.danger_deactivate"),
            delete: i18n.translate("ui.app.settings.danger_delete"),
        };
        const escapedActionLabel = escapeHtml(actionLabels[action] ?? action);
        await openPopup({
            title: i18n
                .translate("ui.app.settings.danger_popup_title")
                .replace("{action}", escapedActionLabel),
            body: `
        <p class="settings-danger-warning">${escapeHtml(i18n.translate(`ui.app.settings.danger_${action}_warning`))}</p>
        <label class="settings-danger-password-label">
          ${escapeHtml(i18n.translate("ui.app.settings.danger_password_label"))}
          <input id="account-danger-password" type="password" autocomplete="current-password" />
        </label>
      `,
            variant: "danger",
            actions: [
                {
                    id: "cancel",
                    label: i18n.translate("ui.reuse.cancel"),
                    variant: "neutral",
                },
                {
                    id: "confirm",
                    label: i18n.translate("ui.reuse.confirm"),
                    variant: "cancel",
                },
            ],
            onAction: async (result, overlay) => {
                if (result !== "confirm") return;
                const passwordInput = overlay.querySelector(
                    "#account-danger-password",
                );
                const password =
                    passwordInput instanceof HTMLInputElement
                        ? passwordInput.value
                        : "";
                if (!password) {
                    showToast(
                        i18n.translate(
                            "ui.app.settings.danger_password_required",
                        ),
                        { variant: "warning" },
                    );
                    return false;
                }
                try {
                    await submitAccountLifecycleAction(action, password);
                    showToast(
                        i18n.translate("ui.app.settings.danger_completed"),
                        {
                            variant: "success",
                        },
                    );
                    window.location.replace("/login");
                } catch (error) {
                    const code =
                        error instanceof Error ? error.message : "failed";
                    showToast(
                        code === "invalid_credentials"
                            ? i18n.translate(
                                  "ui.app.settings.danger_invalid_password",
                              )
                            : i18n.translate("ui.app.settings.danger_failed"),
                        { variant: "error" },
                    );
                    return false;
                }
            },
        });
    }

    function bindEmailActions() {
        root.addEventListener(
            "click",
            async (event) => {
                const target = event.target;
                if (!(target instanceof HTMLElement)) return;

                const removeAttribute = target.dataset.removeEmail;
                if (removeAttribute) {
                    try {
                        await removeEmail(removeAttribute);
                        await loadEmails();
                        renderEmailList();
                    } catch (error) {
                        const code =
                            error instanceof Error
                                ? error.message
                                : "remove_failed";
                        if (code === "cannot_remove_primary_email") {
                            showToast(
                                i18n.translate(
                                    "ui.app.settings.emails_remove_primary_body",
                                ),
                                {
                                    variant: "warning",
                                },
                            );
                        } else {
                            showStatus(
                                i18n.translate(
                                    "ui.app.settings.emails_remove_failed",
                                ),
                            );
                        }
                    }
                    return;
                }

                const setPrimaryAttribute = target.dataset.setPrimary;
                if (setPrimaryAttribute) {
                    try {
                        await setPrimaryEmail(setPrimaryAttribute);
                        await loadEmails();
                        renderEmailList();
                    } catch (error) {
                        showStatus(
                            i18n.translate("ui.app.settings.emails_add_failed"),
                        );
                    }
                    return;
                }

                const resendAttribute = target.dataset.resendVerification;
                if (
                    isOffline() &&
                    (resendAttribute || target.dataset.accountAction)
                )
                    return;
                if (resendAttribute) {
                    const allowed = await checkDomainAndNotify(resendAttribute);
                    if (!allowed) return;
                    try {
                        const result = await resendVerification(
                            resendAttribute,
                            target,
                        );
                        if (!result || signal?.aborted) return;
                        await openVerifyPopup(
                            resendAttribute,
                            result.watchToken,
                        );
                        await loadEmails();
                        renderEmailList();
                    } catch (error) {
                        if (signal?.aborted || error?.name === "AbortError")
                            return;
                        void log("error", "email_resend_failed", {
                            component: "settings",
                            operation: "resendEmail",
                            errorName: error?.name,
                        });
                        const code =
                            error instanceof Error
                                ? error.message
                                : "resend_failed";
                        if (code === "rate_limited") {
                            showStatus(
                                i18n.translate(
                                    "ui.app.settings.emails_verify_rate_limited",
                                ),
                                "warning",
                            );
                            await openVerifyPopup(resendAttribute);
                            await loadEmails();
                            renderEmailList();
                        } else if (code === "email_delivery_unavailable") {
                            showStatus(
                                i18n.translate(
                                    "ui.app.settings.emails_verify_unavailable",
                                ),
                            );
                        } else {
                            showStatus(
                                i18n.translate(
                                    "ui.app.settings.emails_add_failed",
                                ),
                            );
                        }
                    }
                    return;
                }

                const accountAction = target.dataset.accountAction;
                if (accountAction) {
                    await openDangerActionPopup(accountAction);
                    return;
                }

                if (target.id === "email-add-btn") {
                    const input = root.querySelector("#email-add-input");
                    if (!(input instanceof HTMLInputElement)) return;
                    const address = input.value.trim().toLowerCase();
                    if (!address) {
                        showToast(i18n.translate("ui.reuse.email_required"), {
                            variant: "warning",
                        });
                        return;
                    }
                    const allowed = await checkDomainAndNotify(address);
                    if (!allowed) return;
                    try {
                        const result = await addEmail(address, target);
                        if (!result || signal?.aborted) return;
                        if (result.verificationEmailFailed) {
                            showStatus(
                                i18n.translate(
                                    "ui.app.settings.emails_verify_failed",
                                ),
                            );
                            await loadEmails();
                            renderEmailList();
                            return;
                        }
                        input.value = "";
                        await loadEmails();
                        renderEmailList();
                        if (!result.queued && result.pendingVerification) {
                            const action = await openVerifyPopup(
                                address,
                                result.watchToken,
                            );
                            if (signal?.aborted) return;
                            if (action !== "verified") {
                                try {
                                    await forceRemoveUnverifiedEmail(address);
                                } catch (error) {
                                    if (!signal?.aborted)
                                        void log(
                                            "error",
                                            "email_cleanup_failed",
                                            {
                                                component: "settings",
                                                operation:
                                                    "removeUnverifiedEmail",
                                                errorName: error?.name,
                                            },
                                        );
                                }
                            }
                            await loadEmails();
                            renderEmailList();
                        }
                    } catch (error) {
                        if (signal?.aborted || error?.name === "AbortError")
                            return;
                        void log("error", "email_add_failed", {
                            component: "settings",
                            operation: "addEmail",
                            errorName: error?.name,
                        });
                        const code =
                            error instanceof Error
                                ? error.message
                                : "add_failed";
                        if (code === "already_verified") {
                            showStatus(
                                i18n.translate(
                                    "ui.app.settings.emails_already_verified",
                                ),
                            );
                        } else if (code === "email_taken") {
                            showStatus(
                                i18n.translate(
                                    "ui.app.settings.emails_email_taken",
                                ),
                            );
                        } else if (code === "rate_limited") {
                            showStatus(
                                i18n.translate(
                                    "ui.app.settings.emails_verify_rate_limited",
                                ),
                            );
                        } else if (code === "email_delivery_unavailable") {
                            showStatus(
                                i18n.translate(
                                    "ui.app.settings.emails_verify_unavailable",
                                ),
                            );
                        } else {
                            showStatus(
                                i18n.translate(
                                    "ui.app.settings.emails_add_failed",
                                ),
                            );
                        }
                    }
                    return;
                }
            },
            { signal },
        );
    }

    return {
        async init() {
            bindEmailAddShortcut();
            bindEmailActions();
            if (!updateEmailAvailability()) return;
            await loadEmails();
            renderEmailList();
        },
        async refresh() {
            if (!updateEmailAvailability()) return;
            await loadEmails();
            renderEmailList();
        },
    };
}
export { initializeGeneralPreferences };
