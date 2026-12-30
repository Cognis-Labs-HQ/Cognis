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

import {
    resolveDestination,
    createPrimaryAction,
    claimPrimaryActivation,
} from "./reuse/primary-action.js";

export function renderNotificationItem(notification, i18n, actions) {
    const linked = resolveDestination(notification.actionUrl) !== null;
    const item = document.createElement("li");
    item.className = `notification-item ${notification.read ? "notification-item--read" : "notification-item--unread"}${linked ? " notification-item--linked" : ""}`;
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
    const primary = createPrimaryAction({
        actionUrl: notification.actionUrl,
        subject: notification.subject,
        buttonLabel:
            notification.read || linked
                ? null
                : i18n.translate("adapter.notify.internal.mark_read"),
        content:
            '<span class="notification-item-dot" aria-hidden="true"></span>' +
            '<span class="notification-item-body">' +
            `<span class="notification-item-subject">${escapeHtml(notification.subject)}</span>` +
            `<span class="notification-item-sender">${escapeHtml(notification.senderName ?? i18n.translate("ui.reuse.system"))}</span>` +
            `<span class="notification-item-preview">${escapeHtml(notification.body)}</span>` +
            "</span>" +
            `<span class="notification-item-time" data-relative-time="${notification.createdAt}">${escapeHtml(formatRelativeTime(notification.createdAt))}</span>` +
            (linked
                ? '<span class="notification-item-link-arrow" aria-hidden="true">&#8250;</span>'
                : ""),
    });
    item.appendChild(primary);
    item.insertAdjacentHTML(
        "beforeend",
        actions.renderActions(notification) +
            `<button class="notification-dismiss" data-search-exclude="true" type="button" aria-label="${escapeHtml(i18n.translate("ui.reuse.remove"))}">&#215;</button>`,
    );
    const isCurrent = () => item.isConnected && actions.isCurrent();
    item.addEventListener("auxclick", (event) => {
        if (primary.contains(event.target))
            claimPrimaryActivation(event, primary, isCurrent);
    });
    item.addEventListener("click", async (event) => {
        if (event.target.closest(".notification-dismiss")) return;
        const actionButton = event.target.closest("[data-notification-action]");
        if (actionButton instanceof HTMLElement) {
            event.stopPropagation();
            if (!isCurrent()) return;
            actions.dispatchAction(
                notification,
                actionButton.dataset.notificationAction,
            );
            return;
        }
        if (!claimPrimaryActivation(event, primary, isCurrent)) return;
        if (!notification.read) {
            const accepted = await actions.change(
                "read",
                notification.id,
                item,
            );
            if (!accepted && !item.isConnected) return;
        }
        if (linked) actions.navigate(notification.actionUrl);
    });
    item.querySelector(".notification-dismiss").addEventListener(
        "click",
        async (event) => {
            event.stopPropagation();
            if (!item.isConnected || !actions.isCurrent()) return;
            await actions.change("dismiss", notification.id, item);
        },
    );
    return item;
}
