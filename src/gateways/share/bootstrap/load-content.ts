import {
    registerBootstrapFlow,
    type BootstrapLog,
    type Ctx,
    type FlowApi,
} from "@cognis/core";

const flowId = "share:loadContent";

export interface ContentRequirement {
    id: string;
    challenge: object;
}

type ContentGate =
    | { status: "allowed" }
    | { status: "required"; requirement: ContentRequirement }
    | { status: "unavailable" };

interface ContentRequest {
    shareId: string;
    viewer: "guest" | "account";
    responses: Readonly<Record<string, unknown>>;
}

export function registerShareContentFlow(root: Ctx): void {
    registerBootstrapFlow(root, {
        id: flowId,
        stages: ["checkRequirements", "load"],
    });
}

function collectRequirements(results: unknown[]): ContentRequirement[] {
    const requirements = new Map<string, ContentRequirement>();
    for (const result of results) {
        const decision = result as ContentGate | undefined;
        if (decision?.status === "allowed") continue;
        const requirement =
            decision?.status === "required" && decision.requirement;
        if (
            !requirement ||
            typeof requirement.id !== "string" ||
            !/^[a-z][\w-]*:[a-zA-Z][\w:.-]*$/.test(requirement.id) ||
            !requirement.challenge ||
            typeof requirement.challenge !== "object" ||
            Array.isArray(requirement.challenge) ||
            requirements.has(requirement.id)
        )
            throw new Error("share_content_requirement_unavailable");
        requirements.set(requirement.id, requirement);
    }
    return [...requirements.values()];
}

export async function loadShareContent<T>(
    flow: FlowApi,
    request: ContentRequest,
    load: () => Promise<T>,
    log?: BootstrapLog,
): Promise<
    { value: T } | { reason: string; requirements?: ContentRequirement[] }
> {
    let outcome:
        | { value: T }
        | { reason: string; requirements?: ContentRequirement[] }
        | undefined;
    let loading = false;
    try {
        await flow.run(flowId, Object.freeze(request), {
            handlers: {
                async load({ stageResults }) {
                    const requirements = collectRequirements(
                        stageResults.checkRequirements,
                    );
                    if (requirements.length) {
                        outcome = {
                            reason: "share_requirements_pending",
                            requirements,
                        };
                        return;
                    }
                    loading = true;
                    outcome = { value: await load() };
                },
            },
        });
        if (outcome) return outcome;
        throw new Error("share_content_load_stage_unavailable");
    } catch (error) {
        if (loading) throw error;
        log?.("error", "share_content_requirements_unavailable", {
            component: "share-gateway",
            operation: "loadShareContent",
            errorName: error instanceof Error ? error.name : "UnknownError",
        });
        return { reason: "share_requirements_unavailable" };
    }
}
