import {
    createCtx,
    type Ctx,
    type BootstrapLog,
    type ModuleMarketplaceService,
} from "@cognis/core";
import { ModuleTasks, ModuleTaskError } from "./tasks.js";

type CatalogModule = Parameters<ModuleMarketplaceService["install"]>[0];

export function scheduledTarget(module: CatalogModule, current: string) {
    if (!module.installed || !module.installedBranch) return;
    const channel = [...module.branches, ...module.releases].find(
        (entry) => entry.name === module.installedBranch,
    );
    if (
        !channel?.commit ||
        channel.commit === module.installedCommit ||
        !channel.version
    )
        return;
    // Unattended installs need an unambiguous, non-decreasing version.
    const numeric = /^v?\d+(?:\.\d+)*$/;
    if (!numeric.test(channel.version) || !numeric.test(current)) return;
    const difference = channel.version
        .replace(/^v/, "")
        .localeCompare(current.replace(/^v/, ""), "en", { numeric: true });
    if (difference < 0 || (difference === 0 && !module.installedCommit)) return;
    return channel;
}

export function createModuleSchedule(
    marketplace: ModuleMarketplaceService,
    tasks: ModuleTasks,
    apply: (module: CatalogModule) => Promise<void>,
    log?: BootstrapLog,
    now = Date.now(),
    ctx: Ctx = createCtx(),
) {
    const owned: string[] = [];
    for (const [id, stages] of Object.entries({
        "modules:schedule": ["plan", "check", "apply", "after"],
        "modules:schedule:check": ["sources", "discover", "after"],
        "modules:schedule:apply": ["select", "enqueue", "after"],
    })) {
        if (ctx.hasFlow(id)) continue;
        ctx.registerFlow({ id, stages });
        owned.push(id);
    }

    async function checkCatalog(hour: number) {
        const job = tasks.enqueue(
            {
                moduleUuid: "",
                moduleId: "",
                action: "check",
                scheduled: true,
            },
            async () => {
                let sources: string[] = [];
                await ctx.runFlow(
                    "modules:schedule:check",
                    { hour },
                    {
                        handlers: {
                            sources: async () => {
                                sources = (await marketplace.listSources()).map(
                                    (source) => source.uuid,
                                );
                            },
                            discover: async () => {
                                if (!sources.length) return;
                                const report =
                                    await marketplace.discoverWithReport(
                                        sources,
                                        true,
                                    );
                                if (report.sourceFailures.length)
                                    throw new Error(
                                        "module_source_refresh_failed",
                                    );
                                log?.(
                                    "info",
                                    "module_scheduled_check_completed",
                                    {
                                        component: "api-modules",
                                        operation: "check",
                                        count: report.modules.length,
                                    },
                                );
                            },
                        },
                    },
                );
            },
            (error) => {
                log?.("warn", "module_scheduled_check_failed", {
                    component: "api-modules",
                    operation: "check",
                    errorName:
                        error instanceof Error ? error.name : "UnknownError",
                });
                return new ModuleTaskError(
                    "module_source_refresh_failed",
                    "Module check failed.",
                    422,
                );
            },
        );
        await job?.finished;
    }

    async function applyUpdates(hour: number) {
        let selected: CatalogModule[] = [];
        await ctx.runFlow(
            "modules:schedule:apply",
            { hour },
            {
                handlers: {
                    select: async () => {
                        const excluded = new Set(
                            (await marketplace.getSettings())
                                .excludedModuleUuids,
                        );
                        selected = (
                            await marketplace.listCachedModules()
                        ).filter(
                            (module) =>
                                module.installed && !excluded.has(module.uuid),
                        );
                    },
                    enqueue: async () => {
                        for (const module of selected) await apply(module);
                    },
                },
            },
        );
    }

    let previousHour = Math.floor(now / 3_600_000);
    let running = false;
    const tick = async (time = Date.now()) => {
        const hour = Math.floor(time / 3_600_000);
        if (running || hour <= previousHour) return;
        running = true;
        try {
            await ctx.runFlow(
                "modules:schedule",
                { hour },
                {
                    handlers: {
                        plan: async ({ data }) => {
                            const settings = await marketplace.getSettings();
                            const due = (interval?: number) =>
                                Boolean(
                                    interval &&
                                    Math.floor(hour / interval) >
                                        Math.floor(previousHour / interval),
                                );
                            data.check = due(settings.checkHours);
                            data.apply = due(settings.applyHours);
                            previousHour = hour;
                        },
                        check: async ({ data }) => {
                            if (data.check) await checkCatalog(hour);
                        },
                        apply: async ({ data }) => {
                            if (data.apply) await applyUpdates(hour);
                        },
                    },
                },
            );
        } catch (error) {
            log?.("error", "module_schedule_failed", {
                component: "api-modules",
                operation: "schedule",
                errorName: error instanceof Error ? error.name : "UnknownError",
            });
        } finally {
            running = false;
        }
    };
    return Object.assign(tick, {
        dispose() {
            for (const id of owned) ctx.unregisterFlow(id);
        },
    });
}
