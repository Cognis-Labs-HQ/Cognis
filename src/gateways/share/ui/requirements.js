import { uiCtx } from "/static/reuse/ui-ctx.js";

export async function completeShareRequirements(requirements, signal) {
    await uiCtx.capabilities.get("ui:ensureProvidersLoaded")?.();
    const responses = new Map();
    for (const requirement of requirements) {
        if (signal?.aborted) return null;
        const { stageResults } = await uiCtx.runFlow(
            "share:respondToContentRequirement",
            { requirement, signal },
        );
        const decisions = stageResults.respond.filter(Boolean);
        if (signal?.aborted) return null;
        if (decisions.length !== 1)
            throw new Error("share_requirements_unavailable");
        const [decision] = decisions;
        if (decision.status === "cancelled") return null;
        if (decision.status !== "ready" || decision.response === undefined)
            throw new Error("share_requirements_unavailable");
        responses.set(requirement.id, decision.response);
    }
    return Object.fromEntries(responses);
}
