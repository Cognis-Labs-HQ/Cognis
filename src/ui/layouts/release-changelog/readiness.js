/**
 * Registers release notes as an awaited page-readiness blocker.
 * Public export: registerReleaseChangelogReadiness — owns a page-lifetime blocking hook.
 * @example registerReleaseChangelogReadiness(uiCtx, {i18n, signal});
 * @param {object} ctx Browser flow/capability context.
 * @param {object} options Localizer and shell lifetime.
 * @returns {Function} Registration cleanup.
 */
import { maybeShowReleaseChangelogPopup } from "./popup.js";

import { registerPageReadinessBlocker } from "../../reuse/page-readiness.js";
const checked = new WeakMap();

const registrations = new WeakMap();

export function registerReleaseChangelogReadiness(ctx, { i18n, signal }) {
    registrations.get(ctx)?.();
    const lifetime = new AbortController();
    const check = async (active) => {
        active.throwIfAborted();
        const account = globalThis.localStorage?.getItem("cognis_account");
        if (
            !account ||
            checked.get(ctx) === account ||
            ctx.capabilities.get("session:isGuest")?.() === true
        )
            return;
        try {
            await maybeShowReleaseChangelogPopup(i18n, { signal: active });
            active.throwIfAborted();
            if (
                !pending &&
                globalThis.localStorage?.getItem("cognis_account") === account
            )
                checked.set(ctx, account);
        } catch (error) {
            if (active.aborted) throw error;
            ctx.capabilities.get("ui:log")?.(
                "error",
                "release_changelog_check_failed",
                {
                    component: "ui",
                    operation: "releaseChangelogReadiness",
                    errorName: error?.name,
                },
            );
        }
    };
    let pending = false;
    let running;
    function run(active) {
        if (!running)
            running = check(active).finally(() => {
                running = undefined;
                if (pending && !lifetime.signal.aborted) refresh();
            });
        return running;
    }
    function refresh() {
        checked.delete(ctx);
        pending = Boolean(running);
        if (!pending)
            void run(lifetime.signal).catch((error) => {
                if (!lifetime.signal.aborted) throw error;
            });
    }
    const activated = ({ detail }) => {
        if (
            detail?.action === "enable" ||
            (detail?.status === "enabled" && detail.action !== "install")
        )
            refresh();
    };
    const unregister = registerPageReadinessBlocker(
        ctx,
        { id: "layout:releaseChangelog", order: 0, signal: lifetime.signal },
        ({ input }) => run(input.signal),
    );
    for (const event of [
        "cognis:component-lifecycle-changed",
        "cognis:module-lifecycle-changed",
    ])
        globalThis.window?.addEventListener(event, activated, {
            signal: lifetime.signal,
        });
    function dispose() {
        lifetime.abort();
        unregister();
        signal?.removeEventListener("abort", dispose);
        if (registrations.get(ctx) === dispose) registrations.delete(ctx);
    }
    registrations.set(ctx, dispose);
    signal?.addEventListener("abort", dispose, { once: true });
    if (signal?.aborted) dispose();
    return dispose;
}
