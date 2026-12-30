import { openPopup } from "../popup.js";
import { escapeHtml } from "../escape-html.js";

/** Resolve one localized discard decision. */
export async function confirmPopupDiscard(i18n, signal) {
    const decision = await openPopup({
        signal,
        title: i18n.translate("ui.reuse.unsaved_changes"),
        body: `<p>${escapeHtml(i18n.translate("ui.reuse.close_form_warning"))}</p>`,
        variant: "warning",
        actions: [
            {
                id: "discard",
                label: i18n.translate("ui.reuse.discard"),
                variant: "cancel",
            },
            {
                id: "keep",
                label: i18n.translate("ui.reuse.cancel"),
                variant: "confirm",
            },
        ],
    });
    return decision === "discard";
}
