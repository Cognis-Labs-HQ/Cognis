import { completeShareRequirements } from "./requirements.js";
/**
 * Resolves a received share while keeping password prompting and encrypted
 * keyring persistence in one reusable browser flow.
 *
 * Public exports:
 *   resolveReceivedShare(token, options) — resolves a share, prompting once
 *     on a password challenge and saving a verified password to the keyring.
 *   fetchProtectedShareResource(options) — loads a protected resource with a
 *     freshly validated keyring or prompted share password.
 *
 * Usage:
 *   const result = await resolveReceivedShare(token);
 *
 * @param {string} token Share token from a notification or share URL.
 * @param {{ useAccountKeyring?: boolean, signal?: AbortSignal }} [options] Share resolution options.
 * @returns {Promise<Response|null>} Final response, or null when cancelled.
 */

import { createI18n } from "/static/reuse/i18n.js";
import { apiFetch } from "/static/reuse/api-client.js";
import { openPopup } from "/static/reuse/popup.js";
import { escapeHtml } from "/static/reuse/escape-html.js";
import { uiCtx } from "/static/reuse/ui-ctx.js";
import { showToast } from "/static/reuse/toast.js";
import { bindCapability } from "/static/reuse/capabilities.js";

const log = bindCapability("ui:log");

async function promptForPassword({
    allowSave = true,
    showBrand = true,
    signal,
} = {}) {
    const i18n = await createI18n({
        componentStringBaseUrls: ["/static/gateways/share/languages"],
    });
    let passwordInput = null;
    let saveInput = null;
    const action = await openPopup({
        signal,
        title: i18n.translate("share.unlock.title"),
        body: `<div class="stack share-unlock-content">${showBrand ? '<div class="brandline share-unlock-brand"><img src="/static/assets/icons/cognis-icon.png" alt="" class="topbar-icon" /><strong>Cognis</strong></div>' : ""}<label class="stack"><span>${escapeHtml(i18n.translate("share.unlock.message"))}</span><input id="share-unlock-password" type="password" autocomplete="current-password" required /></label>${allowSave ? `<label><input id="share-unlock-save" type="checkbox" checked /> ${escapeHtml(i18n.translate("share.unlock.save_to_keyring"))}</label>` : ""}</div>`,
        actions: [
            {
                id: "unlock",
                label: i18n.translate("share.unlock.action"),
                variant: "confirm",
            },
            {
                id: "cancel",
                label: i18n.translate("share.unlock.cancel"),
                variant: "cancel",
            },
        ],
        onOpen(overlay) {
            passwordInput = overlay.querySelector("#share-unlock-password");
            saveInput = overlay.querySelector("#share-unlock-save");
            passwordInput?.focus();
        },
        onAction(actionId) {
            return actionId !== "unlock" || Boolean(passwordInput?.value);
        },
    });
    return action === "unlock"
        ? {
              password: passwordInput?.value || "",
              saveToKeyring: allowSave && saveInput?.checked !== false,
          }
        : null;
}

async function unlockKeyringForShare(i18n, shareId) {
    const requestUnlock = uiCtx.capabilities.get("keyring:requestUnlock");
    if (typeof requestUnlock !== "function") return false;
    return requestUnlock({
        request: {
            component: i18n.translate("share.keyring.request_component"),
            action: i18n.translate("share.keyring.request_action_access"),
            process: i18n
                .translate("share.keyring.request_process")
                .replace("{{shareId}}", shareId),
        },
    });
}

export async function fetchProtectedShareResource({
    shareId,
    request,
    promptWhenLocked = true,
}) {
    const normalizedShareId = String(shareId ?? "").trim();
    const i18n = await createI18n({
        componentStringBaseUrls: ["/static/gateways/share/languages"],
    });
    const keyringUnlocked = promptWhenLocked
        ? await unlockKeyringForShare(i18n, normalizedShareId)
        : Boolean(uiCtx.capabilities.get("keyring:isUnlocked")?.());
    const keyring = uiCtx.capabilities.get("keyring:forComponent")?.(
        "Share Gateway",
    );
    const keyringId = `share:${normalizedShareId}`;
    const storedPassword = keyring?.get(keyringId);
    let response = await request(storedPassword);
    if (response.status !== 401 || !promptWhenLocked) return response;

    const entered = await promptForPassword({ allowSave: keyringUnlocked });
    if (!entered?.password) return response;
    response = await request(entered.password);
    if (response.ok && entered.saveToKeyring) {
        try {
            if (!uiCtx.capabilities.get("keyring:isUnlocked")?.()) {
                throw new Error("keyring_locked");
            }
            await keyring?.set(keyringId, entered.password, {
                label: i18n.translate("share.unlock.keyring_label"),
            });
        } catch {
            showToast(i18n.translate("share.error.keyring_locked"), {
                variant: "warning",
            });
        }
    }
    return response;
}

export async function resolveReceivedShare(
    token,
    { useAccountKeyring = false, signal } = {},
) {
    const normalizedToken = String(token ?? "").trim();
    if (!normalizedToken) return null;
    const keyringId = `share:${normalizedToken}`;
    const keyring = useAccountKeyring
        ? uiCtx.capabilities.get("keyring:forComponent")?.("Share Gateway")
        : null;
    const requirementResponses = Object.create(null);
    const request = async (password) => {
        const headers = new Headers();
        if (password) headers.set("x-cognis-share-password", password);
        const requestOptions = {
            headers,
            signal,
            suppressAccessDeniedEvent: true,
        };
        const path = `/api/v1/share/resolve/${encodeURIComponent(normalizedToken)}`;
        const submitRequirements = () => {
            const submissionHeaders = new Headers(headers);
            submissionHeaders.set("content-type", "application/json");
            return apiFetch(path, {
                ...requestOptions,
                headers: submissionHeaders,
                method: "POST",
                body: JSON.stringify({ requirementResponses }),
            });
        };
        let response = Object.keys(requirementResponses).length
            ? await submitRequirements()
            : await apiFetch(path, requestOptions);
        const seenRequirements = new Set();
        const submissions = new Map();
        while (response.status === 202 && !signal?.aborted) {
            const payload = await response.clone().json();
            const requirements = payload?.data?.requirements;
            if (!Array.isArray(requirements) || !requirements.length)
                return response;
            const signature = JSON.stringify(requirements);
            if (seenRequirements.has(signature)) return response;
            seenRequirements.add(signature);
            const decisions = await completeShareRequirements(
                requirements,
                signal,
            );
            if (!decisions || signal?.aborted) return response;
            for (const [id, decision] of decisions) {
                requirementResponses[id] = decision.response;
                submissions.set(id, decision.onSubmitted);
            }
            response = await submitRequirements();
            const passwordRequired =
                response.status === 401 &&
                (
                    await response
                        .clone()
                        .json()
                        .catch(() => null)
                )?.error?.code === "password_required";
            if (
                ((response.ok && response.status !== 202) ||
                    passwordRequired) &&
                !signal?.aborted
            ) {
                for (const onSubmitted of submissions.values()) {
                    try {
                        await onSubmitted?.();
                    } catch (error) {
                        void log("error", "share_requirement_feedback_failed", {
                            component: "share",
                            errorName: error?.name,
                        });
                    }
                }
            }
        }
        return response;
    };
    let response = await request(null);
    if (response.status !== 401) return response;
    let keyringUnlocked = false;
    if (useAccountKeyring) {
        const shareI18n = await createI18n({
            componentStringBaseUrls: ["/static/gateways/share/languages"],
        });
        keyringUnlocked = await unlockKeyringForShare(
            shareI18n,
            normalizedToken,
        );
        if (keyringUnlocked) {
            const keyringPassword = keyring?.get(keyringId);
            if (keyringPassword) {
                response = await request(keyringPassword);
                if (response.status !== 401) return response;
            }
        }
    }
    let entered = null;
    while (response.status === 401) {
        if (signal?.aborted) return null;
        entered = await promptForPassword({
            allowSave: useAccountKeyring && keyringUnlocked,
            signal,
        });
        if (!entered?.password) return null;
        response = await request(entered.password);
        if (response.status === 401) {
            const i18n = await createI18n({
                componentStringBaseUrls: ["/static/gateways/share/languages"],
            });
            showToast(i18n.translate("share.error.invalid_password"), {
                variant: "error",
            });
        }
    }
    if (response.ok) {
        try {
            const i18n = await createI18n({
                componentStringBaseUrls: ["/static/gateways/share/languages"],
            });
            const payload = await response.clone().json();
            const shareId = String(payload?.data?.shareId ?? "").trim();
            if (
                useAccountKeyring &&
                entered.saveToKeyring &&
                uiCtx.capabilities.get("keyring:isUnlocked")?.()
            ) {
                const metadata = {
                    label: i18n.translate("share.unlock.keyring_label"),
                    shareId,
                };
                const identifiers = [keyringId];
                if (shareId) identifiers.push(`share:${shareId}`);
                await Promise.all(
                    [...new Set(identifiers)].map((identifier) =>
                        Promise.resolve(
                            keyring?.set(
                                identifier,
                                entered.password,
                                metadata,
                            ),
                        ),
                    ),
                );
            }
        } catch {
            const i18n = await createI18n({
                componentStringBaseUrls: ["/static/gateways/share/languages"],
            });
            showToast(i18n.translate("share.error.keyring_locked"), {
                variant: "warning",
            });
        }
    }
    return response;
}

export async function resolveAccountShare(
    shareId,
    { passwordProtected = false } = {},
) {
    const normalizedShareId = String(shareId ?? "").trim();
    if (!normalizedShareId) return null;
    const i18n = await createI18n({
        componentStringBaseUrls: ["/static/gateways/share/languages"],
    });
    const keyring = uiCtx.capabilities.get("keyring:forComponent")?.(
        "Share Gateway",
    );
    const keyringId = `share:${normalizedShareId}`;
    const request = (password) =>
        apiFetch(
            `/api/v1/share/account/${encodeURIComponent(normalizedShareId)}/resolve`,
            {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ password: password || undefined }),
                suppressAccessDeniedEvent: true,
            },
        );
    let response = passwordProtected ? null : await request(null);
    if (passwordProtected) {
        response = new Response(null, { status: 401 });
    }
    if (response.status !== 401) {
        return response.ok ? response.json() : response;
    }
    const keyringUnlocked = await unlockKeyringForShare(
        i18n,
        normalizedShareId,
    );
    if (keyringUnlocked) {
        const storedPassword = keyring?.get(keyringId);
        if (storedPassword) {
            response = await request(storedPassword);
            if (response.status !== 401) {
                return response.ok ? response.json() : response;
            }
        }
    }
    while (response.status === 401) {
        const entered = await promptForPassword({
            allowSave: keyringUnlocked,
            showBrand: false,
        });
        if (!entered?.password) return null;
        response = await request(entered.password);
        if (response.status === 401) {
            const i18n = await createI18n({
                componentStringBaseUrls: ["/static/gateways/share/languages"],
            });
            showToast(i18n.translate("share.error.invalid_password"), {
                variant: "error",
            });
        }
        if (response.ok && entered.saveToKeyring) {
            await keyring?.set(keyringId, entered.password, {
                label: i18n.translate("share.unlock.keyring_label"),
                shareId: normalizedShareId,
            });
        }
    }
    if (!response.ok) return response;
    return response.json();
}

uiCtx.capabilities.contribute(
    "share:fetchProtectedResource",
    fetchProtectedShareResource,
);
