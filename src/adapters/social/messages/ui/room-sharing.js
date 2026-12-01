import { bindCapability } from "/static/reuse/capabilities.js";
import { escapeHtml } from "/static/reuse/escape-html.js";
import { openPopup } from "/static/reuse/popup.js";
import { showToast } from "/static/reuse/toast.js";
import { uiCtx } from "/static/reuse/ui-ctx.js";

const log = bindCapability("ui:log");

export function canOpenMessagesShare() {
    return typeof uiCtx.capabilities.get("share:openPopup") === "function";
}

export function renderMessageShareButton(message, i18n) {
    if (message.contentType !== "text/plain" || !message.text) return "";
    return `<button class="btn-neutral messages-message-share-btn" type="button" data-share-message>${escapeHtml(i18n.t("module.social.messages.share.message"))}</button>`;
}

export async function openMessagesShare({
    roomId,
    messageId,
    i18n,
    signal,
    isCurrent,
}) {
    const openSharePopup = uiCtx.capabilities.get("share:openPopup");
    if (!openSharePopup || signal?.aborted || !isCurrent()) return;
    const kind = messageId ? "message" : "room";
    const title = i18n.t(`module.social.messages.share.${kind}`);
    const choice = await openPopup({
        title,
        body: `<p>${escapeHtml(i18n.t(`module.social.messages.share.${kind}.confirm`))}</p>`,
        actions: [
            {
                id: "continue",
                label: i18n.t("module.social.messages.share.links"),
                variant: "confirm",
            },
            {
                id: "cancel",
                label: i18n.t("ui.reuse.cancel"),
                variant: "cancel",
            },
        ],
        signal,
    });
    if (choice !== "continue" || signal?.aborted || !isCurrent()) return;
    try {
        await openSharePopup({
            title,
            resourceType: messageId ? "messages-message" : "messages-room",
            resourceId: messageId ?? roomId,
            grantedCapabilities: ["messages:read"],
            supportsReadOnly: true,
            allowedPermissions: ["read"],
            linkAccessOptions: [
                {
                    id: "read",
                    permissions: ["read"],
                    grantedCapabilities: ["messages:read"],
                },
            ],
            allowedMethodIds: ["link"],
        });
    } catch (error) {
        void log("error", "messages_share_popup_failed", {
            errorName: error instanceof Error ? error.name : "Error",
        });
        if (!signal?.aborted && isCurrent()) {
            showToast(i18n.t("module.social.messages.share.failed"), {
                variant: "error",
            });
        }
    }
}
