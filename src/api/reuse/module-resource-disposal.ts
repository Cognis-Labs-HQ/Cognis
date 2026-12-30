import type { RouteContext } from "./route-context.js";
import type { UIRegistry } from "./ui-registry.js";
import type { Ctx, BootstrapLog } from "@cognis/core";

export async function disposeModuleResources(
    disposers: Array<(() => void | Promise<void>) | undefined>,
    moduleId: string,
    log?: BootstrapLog,
): Promise<void> {
    for (const dispose of disposers.toReversed()) {
        try {
            await dispose?.();
        } catch (error) {
            log?.("error", "Module resource cleanup failed.", {
                component: "module-extension-routes",
                operation: "dispose_module_resources",
                moduleId,
                errorName: error instanceof Error ? error.name : "UnknownError",
            });
        }
    }
}

export function removeModuleRoutes<T extends { moduleId: string }>(
    handlers: T[],
    moduleId: string,
): void {
    for (let index = handlers.length - 1; index >= 0; index -= 1) {
        if (handlers[index].moduleId === moduleId) handlers.splice(index, 1);
    }
}

export interface ModuleContributions {
    hooks: Array<{ flowId: string; stageId: string; hookId: string }>;
    capabilities: string[];
    flows: string[];
    disposers: Array<() => void | Promise<void>>;
}

export function removeOwnedContributions(
    options: { routeContext: RouteContext; uiRegistry?: UIRegistry },
    moduleId: string,
    scope: ModuleContributions,
) {
    const systemCtx = options.routeContext.getCapability<Ctx>("system:ctx");
    for (const hook of scope.hooks)
        systemCtx?.removeFlowStageHook(hook.flowId, hook.stageId, hook.hookId);
    for (const capability of scope.capabilities)
        systemCtx?.removeCapability(capability);
    for (const flowId of scope.flows) systemCtx?.unregisterFlow(flowId);
    options.uiRegistry?.unregisterModuleContributions(moduleId);
}
