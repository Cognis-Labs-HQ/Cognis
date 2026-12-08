import { createI18n, extendI18n } from "/static/reuse/i18n.js";
import { openPopup } from "/static/reuse/popup.js";
import { escapeHtml } from "/static/reuse/escape-html.js";

export async function confirmGuestConsent(challenge, signal) {
    const i18n = await createI18n({
        componentStringBaseUrls: ["/static/gateways/share/languages"],
    });
    const links = await Promise.all(
        challenge.documents.map(async ({ path, titleKey, stringsBaseUrl }) => {
            const documentI18n = await extendI18n(i18n, stringsBaseUrl);
            return `<li><a href="${escapeHtml(path)}" target="_blank" rel="noopener noreferrer">${escapeHtml(documentI18n.t(titleKey))}</a></li>`;
        }),
    );
    if (signal?.aborted) return false;
    const action = await openPopup({
        signal,
        title: i18n.t("share.consent.title"),
        body: `<p>${escapeHtml(i18n.t("share.consent.message"))}</p>${links.length ? `<ul>${links.join("")}</ul>` : ""}`,
        actions: [
            {
                id: "accept",
                label: i18n.t("share.consent.accept"),
                variant: "confirm",
            },
            {
                id: "cancel",
                label: i18n.t("ui.reuse.cancel"),
                variant: "neutral",
            },
        ],
    });
    return action === "accept" && !signal?.aborted;
}
