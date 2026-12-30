import { bindCapability } from "./capabilities.js";
import { createI18n } from "./i18n.js";
import { openPopup } from "./popup.js";
import { escapeHtml } from "./escape-html.js";
import { offlinePolicy } from "./offline-policy.js";
import { uiCtx } from "./ui-ctx.js";
import {
    isOffline,
    offlineWorkerRequest,
    enableOfflineAutoRefresh,
} from "./offline-state.js";

const log = bindCapability("ui:log");

if (!uiCtx.capabilities.get("offline:registerSessionRoutes")) {
    const sessionRoutes = new Map();
    uiCtx.capabilities.contribute(
        "offline:registerSessionRoutes",
        (ids, signal, { available = () => true } = {}) => {
            signal.throwIfAborted();
            if (typeof available !== "function")
                throw new TypeError("invalid_offline_route_predicate");
            const owner = { signal, available };
            for (const id of ids) sessionRoutes.set(id, owner);
            const dispose = () => {
                for (const id of ids)
                    if (sessionRoutes.get(id) === owner)
                        sessionRoutes.delete(id);
            };
            signal.addEventListener("abort", dispose, { once: true });
            return dispose;
        },
    );
    uiCtx.capabilities.contribute(
        "offline:isSessionRouteAvailable",
        (route, path) => {
            const owner = sessionRoutes.get(route?.id);
            return Boolean(
                owner &&
                !owner.signal.aborted &&
                (!isOffline() || owner.available(route, path) === true),
            );
        },
    );
}

export function offlineRouteAvailable(route, path) {
    if (isOffline() && !offlinePolicy.allows()) return false;
    const supported =
        (route?.public !== true && route?.offline?.session === true) ||
        uiCtx.capabilities.get("offline:isSessionRouteAvailable")?.(
            route,
            path,
        ) === true ||
        (route?.public === true &&
            Boolean(route.offline) &&
            route.offlineAvailable === true);
    return (
        supported &&
        (!isOffline() ||
            route?.public === true ||
            uiCtx.capabilities.get("offline:areRouteAssetsReady")?.(route) !==
                false)
    );
}

if (!uiCtx.flowExists("offline:prepareNavigation")) {
    uiCtx.registerFlow("offline:prepareNavigation", ["validate", "report"]);
}
uiCtx.extendFlow(
    "offline:prepareNavigation",
    "validate",
    { id: "ui:offlineValidate" },
    ({ input }) => ({
        allowed:
            !input.signal?.aborted &&
            (!isOffline() ||
                (offlinePolicy.allows() &&
                    offlineRouteAvailable(input.route, input.path))),
    }),
);
uiCtx.extendFlow(
    "offline:prepareNavigation",
    "report",
    { id: "ui:offlineReport" },
    async ({ input, stageResults }) => {
        const allowed = stageResults.validate[0].allowed;
        if (!allowed && !input.signal?.aborted) {
            void log("info", "[offline] navigation unavailable", {
                component: "ui",
                operation: "prepareNavigation",
            });
        }
        return { allowed };
    },
);

export async function allowOfflineRoute(route, path, signal) {
    const result = await uiCtx.runFlow("offline:prepareNavigation", {
        route,
        path,
        signal,
    });
    return result.stageResults.report[0].allowed;
}

uiCtx.capabilities.contribute(
    "offline:isRouteAvailable",
    offlineRouteAvailable,
);

uiCtx.extendFlow(
    "logout",
    "clearSession",
    { id: "ui:clearOfflineRoutes" },
    () => {
        void offlineWorkerRequest("COGNIS_INVALIDATE_OFFLINE_ROUTES").catch(
            (error) =>
                void log("error", "[offline] account cleanup failed", {
                    component: "ui",
                    operation: "clearOfflineRoutes",
                    errorName: error?.name,
                    code: error?.message,
                }),
        );
    },
);
uiCtx.extendFlow(
    "complete-login",
    "setup-account-services",
    { id: "ui:refreshOfflineRoutes" },
    () => {
        // Public cache maintenance must not hold authenticated navigation open.
        void offlineWorkerRequest("COGNIS_INVALIDATE_OFFLINE_ROUTES")
            .then(
                () =>
                    !isOffline() &&
                    offlineWorkerRequest("COGNIS_REFRESH_OFFLINE_ROUTES"),
            )
            .catch(
                (error) =>
                    void log(
                        "error",
                        "[offline] login cache maintenance failed",
                        {
                            operation: "refreshAfterLogin",
                            code: error?.message,
                        },
                    ),
            );
        return { scheduled: true };
    },
);

let recoveryPromise;
const recoveryFlow = "offline:recoverNavigation";
if (!uiCtx.flowExists(recoveryFlow)) {
    uiCtx.registerFlow(recoveryFlow, ["notify", "restore", "recover"]);
    uiCtx.extendFlow(
        recoveryFlow,
        "notify",
        { id: "ui:offlineRecovery" },
        async ({ input }) => {
            if (input.notify === false) return;
            const i18n = await createI18n();
            await openPopup({
                title: i18n.translate("ui.reuse.offline_mode_active"),
                body: `<p>${escapeHtml(i18n.translate("ui.reuse.offline_page_unavailable"))}</p>`,
                actions: [
                    {
                        id: "back",
                        label: i18n.translate("ui.reuse.back"),
                        variant: "neutral",
                    },
                ],
            });
        },
    );
    uiCtx.extendFlow(
        recoveryFlow,
        "restore",
        { id: "ui:offlineRecovery" },
        async ({ input, data }) => {
            try {
                data.restored = (await input.restore()) === true;
            } catch (error) {
                data.restored = false;
                void log("info", "[offline] previous page unavailable", {
                    operation: "restorePreviousPage",
                    errorName: error?.name,
                });
            }
        },
    );
    uiCtx.extendFlow(
        recoveryFlow,
        "recover",
        { id: "ui:offlineRecovery" },
        async ({ input, data }) => {
            if (!data.restored) {
                enableOfflineAutoRefresh();
                await input.fallback?.();
            }
            return { restored: data.restored };
        },
    );
}

/** Show unavailable-page feedback once, restore the previous view or wait for guarded recovery. */
export function recoverOfflineNavigation({ restore, notify = true, fallback }) {
    if (recoveryPromise) return recoveryPromise;
    recoveryPromise = uiCtx
        .runFlow(recoveryFlow, { restore, notify, fallback })
        .then((result) => result.data.restored)
        .finally(() => {
            recoveryPromise = null;
        });
    return recoveryPromise;
}
