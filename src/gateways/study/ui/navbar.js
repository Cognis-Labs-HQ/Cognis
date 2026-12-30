import {
    fetchStudyLanguages,
    fetchStudyPreferences,
} from "./navigation-client.js";
import { createI18n } from "/static/reuse/i18n.js";
import { registerSearchIndexing } from "./search/index.js";

export async function mountProvider(ctx) {
    const log = ctx.capabilities.get("ui:log");
    const flowId = "study:navigation:mount";
    ctx.registerFlow(flowId, ["load", "render"]);
    ctx.extendFlow(
        flowId,
        "load",
        { id: "study:navigation:load" },
        async (stage) => {
            const languages = await fetchStudyLanguages({ signal: ctx.signal });
            // Warm the lightweight hub preferences without blocking navigation on optional setup.
            void fetchStudyPreferences({ signal: ctx.signal }).catch(
                (error) => {
                    if (ctx.signal.aborted || error?.name === "AbortError")
                        return;
                    void log?.("error", "study_navigation_preferences_failed", {
                        component: "study-gateway",
                        operation: "warmNavigation",
                        errorName: error?.name,
                    });
                },
            );
            stage.data.languagesAvailable =
                Array.isArray(languages) && languages.length > 0;
            stage.data.i18n = await createI18n({
                componentStringBaseUrls: ["/static/gateways/study/languages"],
            });
        },
    );
    ctx.extendFlow(
        flowId,
        "render",
        { id: "study:navigation:render" },
        (stage) => {
            ctx.signal.throwIfAborted();
            const navbar = ctx.capabilities.get("ui:navbarLinks");
            if (!navbar) throw new Error("navbar_links_unavailable");
            const { i18n, languagesAvailable } = stage.data;
            stage.data.link = {
                href: "/study",
                label: i18n.translate("ui.reuse.study"),
                labelKey: "ui.reuse.study",
                disabled: !languagesAvailable,
                title: languagesAvailable
                    ? ""
                    : i18n.translate("gateway.study.no_languages"),
            };
            stage.data.releaseLink = navbar.contribute(
                "study",
                stage.data.link,
            );
        },
    );
    const { data } = await ctx.runFlow(flowId);
    let releaseSearch;
    try {
        releaseSearch = registerSearchIndexing();
    } catch (error) {
        data.releaseLink();
        throw error;
    }
    let revision = 0;
    const refresh = async () => {
        const current = ++revision;
        try {
            // Let all lifecycle subscribers invalidate their cached navigation data.
            await Promise.resolve();
            if (ctx.signal.aborted || current !== revision) return;
            const languages = await fetchStudyLanguages({ signal: ctx.signal });
            if (ctx.signal.aborted || current !== revision) return;
            data.link.disabled = !languages?.length;
            data.link.title = data.link.disabled
                ? data.i18n.translate("gateway.study.no_languages")
                : "";
            ctx.capabilities.get("ui:navbarLinks")?.render();
        } catch (error) {
            if (
                !ctx.signal.aborted &&
                current === revision &&
                error?.name !== "AbortError"
            )
                void log?.("error", "study_navbar_refresh_failed", {
                    component: "study-gateway",
                    operation: "refreshNavigation",
                    errorName: error?.name,
                });
        }
    };
    globalThis.window?.addEventListener(
        "cognis:module-lifecycle-changed",
        refresh,
        { signal: ctx.signal },
    );
    globalThis.__studyGatewayAvailable = true;
    return () => {
        data.releaseLink();
        releaseSearch?.();
        globalThis.__studyGatewayAvailable = false;
    };
}
