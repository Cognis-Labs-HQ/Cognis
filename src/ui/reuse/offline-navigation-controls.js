import { bindCapability } from "./capabilities.js";
import { offlineRouteAvailable } from "./offline-navigation.js";
import { isOffline } from "./offline-state.js";
import { findMatchingRoute, internalNavigationPath } from "./route-path.js";

const log = bindCapability("ui:log");

/** Refresh navigation controls when route availability or connectivity changes. */
export function installOfflineNavigationControls(
    loadRoutes,
    recoverActivePage,
) {
    let pending = false;
    let updateRequested = false;
    const update = async () => {
        if (pending) {
            updateRequested = true;
            return;
        }
        pending = true;
        try {
            const routes = await loadRoutes();
            for (const link of document.querySelectorAll(
                "a[href], button[data-navigation-path], [data-online-only]",
            )) {
                const onlineOnly = link.hasAttribute("data-online-only");
                const path = internalNavigationPath(
                    link.getAttribute("href") ?? link.dataset.navigationPath,
                );
                if (path === null && !onlineOnly) continue;
                const disabled =
                    isOffline() &&
                    (onlineOnly ||
                        !offlineRouteAvailable(
                            findMatchingRoute(routes, path),
                            path,
                        ));
                if (disabled && !link.dataset.offlineDisabled) {
                    link.setAttribute("aria-disabled", "true");
                    link.dataset.offlineDisabled = "true";
                    if (link.tagName === "BUTTON") {
                        link.dataset.offlineWasDisabled = String(link.disabled);
                        link.disabled = true;
                    }
                } else if (!disabled && link.dataset.offlineDisabled) {
                    link.removeAttribute("aria-disabled");
                    delete link.dataset.offlineDisabled;
                    if (link.tagName === "BUTTON") {
                        link.disabled =
                            link.dataset.offlineWasDisabled === "true";
                        delete link.dataset.offlineWasDisabled;
                    }
                }
            }
        } finally {
            pending = false;
            if (updateRequested) {
                updateRequested = false;
                void update();
            }
        }
    };
    window.addEventListener("cognis:offline-data-changed", () => void update());
    window.addEventListener(
        "cognis:offline-routes-prepared",
        () => void update(),
    );
    for (const type of [
        "cognis:connectivity-changed",
        "cognis:offline-policy-changed",
    ])
        window.addEventListener(type, () => {
            void recoverActivePage(update).catch(
                (error) =>
                    void log("error", "offline_route_recovery_failed", {
                        operation: "recoverActivePage",
                        errorName: error?.name,
                    }),
            );
        });
    if (typeof MutationObserver !== "undefined")
        new MutationObserver(() => {
            if (isOffline()) void update();
        }).observe(document.body, { childList: true, subtree: true });
    void update();
}
