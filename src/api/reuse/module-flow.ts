import type { FlowApi } from "@cognis/core";
import {
    PRIVILEGED_FLOW_IDS,
    type ModulePrivilege,
} from "./module-assurance.js";

export function moduleFlow(
    baseFlow: FlowApi,
    scope: {
        flows: string[];
        hooks: Array<{ flowId: string; stageId: string; hookId: string }>;
    },
    moduleEnabled: boolean,
    privilege: ModulePrivilege,
    requireActiveBootstrap: () => void,
): FlowApi {
    return {
        exists: baseFlow.exists.bind(baseFlow),
        async run(flowId, input, options) {
            if (flowId.startsWith("engagement:"))
                throw new Error("module_engagement_capability_required");
            return baseFlow.run(flowId, input, options);
        },
        extend(flowId, stageId, hook, handler) {
            requireActiveBootstrap();
            if (!moduleEnabled && !scope.flows.includes(flowId)) {
                throw new Error("module_disabled_flow_not_owned");
            }
            if (flowId.startsWith("engagement:"))
                throw new Error("module_engagement_capability_required");
            if (PRIVILEGED_FLOW_IDS.has(flowId) && !privilege.requested) {
                throw new Error("module_privileged_access_required");
            }
            const registered = baseFlow.extend(flowId, stageId, hook, handler);
            if (registered) {
                scope.hooks.push({
                    flowId,
                    stageId,
                    hookId: hook.id,
                });
            }
            return registered;
        },
    };
}
