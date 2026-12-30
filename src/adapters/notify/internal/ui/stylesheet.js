const CSS_HREF = "/static/gateways/notify-internal/notifications.css";

function waitForNotificationStyles(link, signal, log) {
    return new Promise((resolve) => {
        const finish = () => {
            link.removeEventListener("load", finish);
            link.removeEventListener("error", failed);
            signal.removeEventListener("abort", finish);
            resolve();
        };
        const failed = () => {
            void log?.(
                "error",
                "notify_internal_notification_styles_failed_to_load",
                { component: "notify-internal", operation: "loadStyles" },
            );
            finish();
        };
        link.addEventListener("load", finish, { once: true });
        link.addEventListener("error", failed, { once: true });
        signal.addEventListener("abort", finish, { once: true });
        if (signal.aborted) finish();
    });
}

export function loadNotificationStyles(signal, log) {
    const existing = document.querySelector(`link[href="${CSS_HREF}"]`);
    if (existing?.sheet) return Promise.resolve();
    if (existing) return waitForNotificationStyles(existing, signal, log);
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = CSS_HREF;
    const stylesReady = waitForNotificationStyles(link, signal, log);
    document.head.appendChild(link);
    return stylesReady;
}
