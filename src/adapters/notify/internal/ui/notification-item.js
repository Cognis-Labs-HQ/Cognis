import { DEFAULT_LOCALE } from "/static/reuse/locale-policy.js";
import { NOTIFICATIONS_CATEGORY } from "./search-categories.js";
import { escapeHtml } from "/static/reuse/escape-html.js";
import { formatRelativeTime } from "/static/reuse/timestamp.js";

export function localizeNotification(notification) {
    const localizedText = notification.metadata?.localizedText;
    if (!localizedText || typeof localizedText !== "object") {
        return notification;
    }
    const preferredLocales = [
        document.documentElement.lang,
        ...(navigator.languages ?? []),
        navigator.language,
        DEFAULT_LOCALE,
    ];
    for (const locale of preferredLocales) {
        const normalizedLocale = String(locale ?? "")
            .toLowerCase()
            .split("-")[0];
        const copy = localizedText[normalizedLocale];
        if (
            copy &&
            typeof copy.subject === "string" &&
            typeof copy.body === "string"
        ) {
            const { actions } = notification.metadata;
            const metadata =
                copy.actionLabels && Array.isArray(actions)
                    ? {
                          ...notification.metadata,
                          actions: actions.map((action) => {
                              const label = copy.actionLabels[action?.id];
                              return typeof label === "string"
                                  ? { ...action, label }
                                  : action;
                          }),
                      }
                    : notification.metadata;
            return {
                ...notification,
                metadata,
                subject: copy.subject,
                body: copy.body,
            };
        }
    }
    return notification;
}

export function renderNotificationItem(notification, i18n, actions) {
    const item = document.createElement("li");
    item.className = `notification-item ${notification.read ? "notification-item--read" : "notification-item--unread"}${notification.actionUrl ? " notification-item--linked" : ""}`;
    item.dataset.id = notification.id;
    item.dataset.searchCategory = NOTIFICATIONS_CATEGORY;
    item.dataset.searchLabel = notification.subject;
    item.dataset.searchText = [
        notification.subject,
        notification.senderName,
        notification.body,
    ]
        .filter(Boolean)
        .join(" ");
    item.innerHTML =
        '<span class="notification-item-dot" aria-hidden="true"></span>' +
        '<span class="notification-item-body">' +
        `<span class="notification-item-subject">${escapeHtml(notification.subject)}</span>` +
        `<span class="notification-item-sender">${escapeHtml(notification.senderName ?? i18n.translate("ui.reuse.system"))}</span>` +
        `<span class="notification-item-preview">${escapeHtml(notification.body)}</span>` +
        "</span>" +
        `<span class="notification-item-time" data-relative-time="${notification.createdAt}">${escapeHtml(formatRelativeTime(notification.createdAt))}</span>` +
        actions.renderActions(notification) +
        (notification.actionUrl
            ? '<span class="notification-item-link-arrow" aria-hidden="true">&#8250;</span>'
            : "") +
        `<button class="notification-dismiss" data-search-exclude="true" type="button" aria-label="${i18n.translate("ui.reuse.remove")}">&#215;</button>`;
    item.addEventListener("click", async (event) => {
        if (event.target.closest(".notification-dismiss")) return;
        const actionButton = event.target.closest("[data-notification-action]");
        if (actionButton instanceof HTMLElement) {
            actions.dispatchAction(
                notification,
                actionButton.dataset.notificationAction,
            );
            return;
        }
        if (!notification.read) {
            try {
                await actions.markRead(notification.id);
                item.classList.replace(
                    "notification-item--unread",
                    "notification-item--read",
                );
                notification.read = true;
                await actions.refreshCount();
            } catch {
                actions.reportError("adapter.notify.internal.error_mark_read");
            }
        }
        if (notification.actionUrl) actions.navigate(notification.actionUrl);
    });
    item.querySelector(".notification-dismiss").addEventListener(
        "click",
        async (event) => {
            event.stopPropagation();
            try {
                await actions.dismiss(notification.id);
                item.remove();
                actions.afterDismiss(notification.id);
            } catch {
                actions.reportError("adapter.notify.internal.error_dismiss");
            }
        },
    );
    return item;
}
