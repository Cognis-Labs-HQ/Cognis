import { createButtonCooldowns } from "/static/reuse/button-countdown.js";
let metadataI18nPromise = null;

export async function getMetadata() {
    metadataI18nPromise ??= import("/static/reuse/i18n.js").then(
        ({ createI18n }) =>
            createI18n({
                componentStringBaseUrls: [
                    "/static/adapters/share/link/languages",
                ],
            }),
    );
    const metadataI18n = await metadataI18nPromise;
    return {
        name: metadataI18n.t("adapter.share.link.name"),
        description: metadataI18n.t("adapter.share.link.description"),
    };
}

/** Link sharing method page behavior. */
import { bindCapability } from "/static/reuse/capabilities.js";
import { apiFetch } from "/static/reuse/api-client.js";
import { openPopup } from "/static/reuse/popup.js";
import { showToast } from "/static/reuse/toast.js";

const emailCooldowns = createButtonCooldowns();
const log = bindCapability("ui:log");

export function acceptsShare(share) {
    return (
        !Array.isArray(share?.accessControls?.recipients) ||
        share.accessControls.recipients.length === 0
    );
}

export function buildCreateOptions(input) {
    return {
        ...input,
        recipients: [],
        ...(input.selectedAccess
            ? {
                  grantedCapabilities: input.selectedAccess.grantedCapabilities,
                  accessControls: {
                      permissions: input.selectedAccess.permissions,
                      recipients: [],
                  },
              }
            : {}),
    };
}

export function getEmptyLabel(labels) {
    return labels.empty;
}

export async function openEmailPopup({ share, labels, escapeHtml }) {
    let emailRecipients = [];

    function renderEmailTags() {
        return emailRecipients
            .map(
                (email) =>
                    `<span class="share-email-tag">${escapeHtml(email)}<button type="button" data-share-email-remove="${escapeHtml(email)}" aria-label="${escapeHtml(email)}">×</button></span>`,
            )
            .join("");
    }
    function handleEmailKeydown(event, page) {
        const input = event.target;
        if (
            !(input instanceof HTMLInputElement) ||
            input.id !== "share-email-input"
        )
            return false;
        if (event.key !== "Enter" && event.key !== ",") return false;
        event.preventDefault();
        const email = input.value.trim().replace(/,$/, "").toLowerCase();
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            emailRecipients = Array.from(new Set([...emailRecipients, email]));
            input.value = "";
            page.querySelector(".share-email-tags").innerHTML =
                renderEmailTags();
        }
        return true;
    }

    function handleEmailClick(target, page) {
        const remove = target.closest("[data-share-email-remove]");
        if (!(remove instanceof HTMLElement)) return false;
        emailRecipients = emailRecipients.filter(
            (email) => email !== remove.dataset.shareEmailRemove,
        );
        page.querySelector(".share-email-tags").innerHTML = renderEmailTags();
        return true;
    }

    const controller = new AbortController();
    const path = `/api/v1/share/tokens/${encodeURIComponent(share.id)}/email`;
    let operationId;
    async function sendBatch(overlay) {
        while (!controller.signal.aborted) {
            const response = await apiFetch(path, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(
                    operationId
                        ? { operationId }
                        : { poll: true, recipients: emailRecipients },
                ),
                signal: controller.signal,
            });
            if (response.status !== 202) {
                if (!response.ok) {
                    const payload = await response.json();
                    const failed = payload?.error?.failedRecipients;
                    if (operationId && !Array.isArray(failed)) {
                        // Never turn a lost result into a fresh send to the full batch.
                        if (response.status !== 404) return response;
                        emailRecipients = [];
                        overlay.querySelector(".share-email-tags").innerHTML =
                            renderEmailTags();
                    } else if (Array.isArray(failed)) {
                        emailRecipients = emailRecipients.filter((email) =>
                            failed.includes(email),
                        );
                        overlay.querySelector(".share-email-tags").innerHTML =
                            renderEmailTags();
                    }
                }
                operationId = undefined;
                return response;
            }
            const payload = await response.json();
            const id = payload?.data?.operationId;
            if (typeof id !== "string" || !id)
                throw new Error("missing_operation_id");
            operationId = id;
        }
    }

    const key = () =>
        JSON.stringify([share.id, ...[...emailRecipients].sort()]);
    await openPopup({
        title: labels.mail,
        body: () =>
            `<div class="share-email-popup"><label class="share-email-recipient-field"><span>${escapeHtml(labels.emailRecipients)}</span><input id="share-email-input" type="email" autocomplete="email" placeholder="${escapeHtml(labels.emailRecipientsPlaceholder)}" /></label><div class="share-email-tags"></div></div>`,
        actions: [
            {
                id: "send",
                label: labels.send,
                variant: "confirm",
            },
            {
                id: "cancel",
                label: labels.cancel,
                variant: "cancel",
            },
        ],
        onOpen: (overlay) => {
            overlay.addEventListener("keydown", (event) => {
                if (handleEmailKeydown(event, overlay)) {
                    event.stopPropagation();
                    emailCooldowns.bind(
                        overlay.querySelector('[data-popup-action="send"]'),
                        key(),
                    );
                }
            });
            overlay.addEventListener("click", (event) => {
                if (!(event.target instanceof HTMLElement)) return;
                if (handleEmailClick(event.target, overlay))
                    emailCooldowns.bind(
                        overlay.querySelector('[data-popup-action="send"]'),
                        key(),
                    );
            });
        },
        onAction: async (actionId, overlay) => {
            if (actionId !== "send") return true;
            if (emailRecipients.length === 0) {
                showToast(labels.emailRecipientsRequired, {
                    variant: "warning",
                });
                return false;
            }
            const button = overlay.querySelector('[data-popup-action="send"]');
            const fields = overlay.querySelector(".share-email-popup");
            let response;
            try {
                response = await emailCooldowns.run(button, key(), async () => {
                    fields.inert = true;
                    try {
                        return await sendBatch(overlay);
                    } finally {
                        fields.inert = Boolean(operationId);
                    }
                });
            } catch (error) {
                if (controller.signal.aborted) return false;
                log?.("error", "share_email_request_failed", {
                    component: "share-link",
                    operation: "send_share_email",
                    shareId: share.id,
                    polling: Boolean(operationId),
                    errorName:
                        error instanceof Error ? error.name : "UnknownError",
                });
                showToast(
                    operationId ? labels.emailUnknown : labels.emailFailed,
                    { variant: "error" },
                );
                return false;
            }
            if (!response || controller.signal.aborted) return false;
            const failure =
                operationId || !emailRecipients.length
                    ? labels.emailUnknown
                    : labels.emailFailed;
            showToast(response.ok ? labels.emailSent : failure, {
                variant: response.ok ? "success" : "error",
            });
            return response.ok;
        },
    });
    controller.abort();
}

export function renderPage({ labels, state, escapeHtml, gatewayFields }) {
    const accessOptions = Array.isArray(state.linkAccessOptions)
        ? state.linkAccessOptions
        : [];
    const accessControl =
        accessOptions.length > 1
            ? `<label><span>${escapeHtml(labels.accessMode || labels.permission || "Access")}</span><select id="share-links-access-mode">${accessOptions.map((option) => `<option value="${escapeHtml(option.id)}"${option.id === state.linkAccessId ? " selected" : ""}>${escapeHtml(option.label)}</option>`).join("")}</select></label>`
            : "";
    return `<div class="share-links-create-form" data-share-page="link">
      <label><span>${escapeHtml(labels.label)}</span><input id="share-links-label" type="text" value="${escapeHtml(state.label)}" placeholder="${escapeHtml(labels.labelPlaceholder)}" /></label>
      ${accessControl}
      <label><span>${escapeHtml(labels.expiryLabel)}</span><input id="share-links-expiry" type="datetime-local" value="${escapeHtml(state.expiresAt)}" /></label>
      ${gatewayFields.password}
      <div class="share-links-form-actions"><button id="share-links-create-btn" class="btn-confirm btn-animated" type="button">${escapeHtml(state.editingShareId ? labels.updateLinkShare || "Update Link Share" : labels.createLinkShare || "Create Link Share")}</button>${state.editingShareId ? `<button type="button" class="btn-cancel" data-share-cancel-edit aria-label="${escapeHtml(labels.cancel)}">×</button>` : ""}</div>
    </div>`;
}
