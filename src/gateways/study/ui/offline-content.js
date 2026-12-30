import { bindCapability } from "/static/reuse/capabilities.js";
import { isOffline } from "/static/reuse/offline-state.js";
import { uiCtx } from "/static/reuse/ui-ctx.js";
import { openPopup } from "/static/reuse/popup.js";
import { escapeHtml } from "/static/reuse/escape-html.js";

const log = bindCapability("ui:log");

export function isOfflineContentMiss(error) {
    return isOffline() && error?.message === "offline_read_unavailable";
}

export async function readStudySnapshot(load, empty) {
    try {
        return await load();
    } catch (error) {
        if (!isOfflineContentMiss(error)) throw error;
        return structuredClone(empty);
    }
}

const notices = new WeakSet();

/** Keep a cache miss distinct from access denial and show the notice after the page can mount. */
export function showOfflineContentNotice(i18n, signal) {
    if (signal && notices.has(signal)) return;
    if (signal) notices.add(signal);
    void uiCtx
        .runFlow("defer-page-action", {
            action: async () => {
                if (signal?.aborted || !isOffline()) return;
                try {
                    await openPopup({
                        title: i18n.translate("ui.reuse.study"),
                        body: escapeHtml(
                            i18n.translate(
                                "ui.reuse.offline_no_cached_content",
                            ),
                        ),
                        actions: [
                            {
                                id: "close",
                                label: i18n.translate("ui.reuse.close"),
                                variant: "neutral",
                            },
                        ],
                    });
                } catch (error) {
                    void log("info", "[study] offline notice unavailable", {
                        operation: "showOfflineContent",
                        errorName: error?.name,
                    });
                }
            },
        })
        .catch(
            (error) =>
                void log(
                    "info",
                    "[study] offline notice could not be scheduled",
                    {
                        operation: "scheduleOfflineContent",
                        errorName: error?.name,
                    },
                ),
        );
}
