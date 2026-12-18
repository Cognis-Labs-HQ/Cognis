import type { BootstrapLog, ModuleMarketplaceService } from "@cognis/core";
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
) {
    let previousHour = Math.floor(now / 3_600_000);
    let running = false;
    return async (time = Date.now()) => {
        const hour = Math.floor(time / 3_600_000);
        if (running || hour <= previousHour) return;
        running = true;
        try {
            const settings = await marketplace.getSettings();
            const due = (interval?: number) =>
                interval &&
                Math.floor(hour / interval) >
                    Math.floor(previousHour / interval);
            const check = due(settings.checkHours);
            const update = due(settings.applyHours);
            previousHour = hour;
            if (check) {
                const job = tasks.enqueue(
                    {
                        moduleUuid: "",
                        moduleId: "",
                        action: "check",
                        scheduled: true,
                    },
                    async () => {
                        const sources = await marketplace.listSources();
                        if (!sources.length) return;
                        const report = await marketplace.discoverWithReport(
                            sources.map((source) => source.uuid),
                            true,
                        );
                        if (report.sourceFailures.length)
                            throw new Error("module_source_refresh_failed");
                        log?.("info", "module_scheduled_check_completed", {
                            component: "api-modules",
                            operation: "check",
                            count: report.modules.length,
                        });
                    },
                    (error) => {
                        log?.("warn", "module_scheduled_check_failed", {
                            component: "api-modules",
                            operation: "check",
                            errorName:
                                error instanceof Error
                                    ? error.name
                                    : "UnknownError",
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
            if (update) {
                const excluded = new Set(
                    (await marketplace.getSettings()).excludedModuleUuids,
                );
                for (const module of await marketplace.listCachedModules()) {
                    if (module.installed && !excluded.has(module.uuid))
                        await apply(module);
                }
            }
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
}
