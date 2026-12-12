import { registerBootstrapFlow, type Ctx, type FlowApi } from "@cognis/core";

const flowId = "share:guestSessionStatus";

export function registerGuestSessionStatus(root: Ctx): void {
    registerBootstrapFlow(root, { id: flowId, stages: ["resolve"] });
}

export async function isGuestSessionClosed(
    flow: FlowApi,
    resourceType: string,
    resourceId: string,
): Promise<boolean> {
    if (!flow.exists(flowId)) return false;
    const status = await flow.run(flowId, { resourceType, resourceId });
    return status.stageResults.resolve.some(
        (value) => (value as { closed?: unknown } | null)?.closed === true,
    );
}
