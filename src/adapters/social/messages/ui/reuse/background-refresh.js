import { bindCapability } from "/static/reuse/capabilities.js";
import { showToast } from "/static/reuse/toast.js";

const log = bindCapability("ui:log");

export function createBackgroundRefresh({ captureRoom, run, i18n, operation }) {
    let pending = null;
    let lastOwner = null;
    let failureReported = false;

    return function refresh() {
        if (pending?.isCurrent()) return pending.promise;
        const isCurrent = captureRoom();
        if (!isCurrent()) return Promise.resolve();
        if (!lastOwner?.()) failureReported = false;
        lastOwner = isCurrent;
        const promise = (async () => {
            try {
                await run(isCurrent);
                if (isCurrent()) failureReported = false;
            } catch (error) {
                if (!isCurrent()) return;
                void log("error", "messages_background_refresh_failed", {
                    component: "social-messages",
                    operation,
                    errorName: error?.name,
                });
                if (!failureReported) {
                    failureReported = true;
                    showToast(
                        i18n.translate("module.social.messages.update_failed"),
                        {
                            variant: "error",
                        },
                    );
                }
            }
        })().finally(() => {
            if (pending?.promise === promise) pending = null;
        });
        pending = { isCurrent, promise };
        return promise;
    };
}
