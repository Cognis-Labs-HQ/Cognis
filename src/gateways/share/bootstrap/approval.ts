import type { GatewayBootstrapContext } from "../../shared.js";
import type { CoreShareGateway } from "../gateway/index.js";
import { CTX_CAPABILITY, type Ctx } from "@cognis/core";

import {
    approvalTargets,
    decideShareApproval,
    type ShareApprovalSummary,
} from "../reuse/approval-policy.js";

const APPROVAL_FLOW_ID = "request-share-approval";
const APPROVAL_TIMEOUT_SECONDS = 60;
const APPROVAL_POLL_INTERVAL_MS = 1_000;

export interface ShareApprovalInput {
    resourceType: string;
    resourceId: string;
    requesterAccountId: string;
    requesterDisplayName?: string;
    action?: string;
    target?: string;
    targetAccountIds?: string[];
    requiresExplicitApproval?: boolean;
}

export interface ShareApprovalResult {
    approved: boolean;
    requiresApproval: boolean;
    reason?: string;
}

function firstStageResult<T>(
    stageResults: Record<string, unknown[]>,
    stageId: string,
): T | null {
    return (stageResults[stageId]?.[0] as T | undefined) ?? null;
}

export function registerShareApprovalFlow(input: {
    ctx: Pick<GatewayBootstrapContext, "flow" | "capabilities" | "log">;
    gateway: Pick<
        CoreShareGateway,
        "createApprovalRequestBatch" | "resolveApprovalStatus"
    >;
}): void {
    const systemCtx = input.ctx.capabilities.get<Ctx>(CTX_CAPABILITY);
    if (!input.ctx.flow.exists(APPROVAL_FLOW_ID)) {
        systemCtx?.registerFlow({
            id: APPROVAL_FLOW_ID,
            description:
                "Resolves approvers, persists requests, waits for responses, and decides a Share approval request.",
            stages: [
                "resolve-targets",
                "create-request",
                "wait-for-responses",
                "decide",
            ],
        });
    }

    input.ctx.flow.extend(
        APPROVAL_FLOW_ID,
        "resolve-targets",
        { id: "share-gateway:resolve-approval-targets" },
        async (stageCtx) => {
            const request = stageCtx.input as ShareApprovalInput;
            if (request.targetAccountIds) {
                return {
                    targetAccountIds: approvalTargets(
                        request.targetAccountIds,
                        request.requesterAccountId,
                    ),
                };
            }
            if (!input.ctx.flow.exists("resolve-share-approval-targets")) {
                return { targetAccountIds: [] };
            }
            const result = await input.ctx.flow.run(
                "resolve-share-approval-targets",
                request,
            );
            const resolved = (
                result.stageResults["resolve-targets"] as
                    | Array<{
                          targetAccountIds?: string[];
                          requesterDisplayName?: string;
                      } | null>
                    | undefined
            )?.find((entry) => Array.isArray(entry?.targetAccountIds));
            return {
                requesterDisplayName: resolved?.requesterDisplayName,
                targetAccountIds: approvalTargets(
                    resolved?.targetAccountIds ?? [],
                    request.requesterAccountId,
                ),
            };
        },
    );
    input.ctx.flow.extend(
        APPROVAL_FLOW_ID,
        "create-request",
        { id: "share-gateway:create-approval-request" },
        async (stageCtx) => {
            const request = stageCtx.input as ShareApprovalInput;
            const resolved = firstStageResult<{
                targetAccountIds: string[];
                requesterDisplayName?: string;
            }>(stageCtx.stageResults, "resolve-targets");
            if (!resolved?.targetAccountIds.length)
                return { requiresApproval: false };
            const created = await input.gateway.createApprovalRequestBatch({
                ...request,
                requesterDisplayName: String(
                    resolved.requesterDisplayName ??
                        request.requesterDisplayName ??
                        request.requesterAccountId,
                ),
                approvalAction: String(request.action ?? "").trim(),
                approvalTarget:
                    String(request.target ?? "").trim() || request.resourceType,
                targetAccountIds: resolved.targetAccountIds,
                ttlSeconds: APPROVAL_TIMEOUT_SECONDS,
                requiresExplicitApproval:
                    request.requiresExplicitApproval === true,
            });
            input.ctx.log?.(
                "info",
                "Requested approval for a shared resource.",
                {
                    component: "share-gateway",
                    operation: "request_share_approval",
                    resourceType: request.resourceType,
                    resourceId: request.resourceId,
                    requesterAccountId: request.requesterAccountId,
                    targetAccountIds: resolved.targetAccountIds,
                },
            );
            return {
                requiresApproval: true,
                mintRequestId: created.mintRequestId,
            };
        },
    );
    input.ctx.flow.extend(
        APPROVAL_FLOW_ID,
        "wait-for-responses",
        { id: "share-gateway:wait-for-approval-responses" },
        async (stageCtx) => {
            const created = firstStageResult<{
                requiresApproval: boolean;
                mintRequestId?: string;
            }>(stageCtx.stageResults, "create-request");
            const mintRequestId = created?.mintRequestId;
            if (!created?.requiresApproval || !mintRequestId) return null;
            const request = stageCtx.input as ShareApprovalInput;
            const deadline = Date.now() + APPROVAL_TIMEOUT_SECONDS * 1000;
            const resolveStatus = () =>
                input.gateway.resolveApprovalStatus(
                    mintRequestId,
                    request.requiresExplicitApproval === true,
                );
            let summary = await resolveStatus();
            while (
                !summary.allResponded &&
                !summary.anyDeclined &&
                Date.now() < deadline
            ) {
                await new Promise((resolve) =>
                    setTimeout(resolve, APPROVAL_POLL_INTERVAL_MS),
                );
                summary = await resolveStatus();
            }
            return summary;
        },
    );
    input.ctx.flow.extend(
        APPROVAL_FLOW_ID,
        "decide",
        { id: "share-gateway:decide-approval" },
        (stageCtx): ShareApprovalResult => {
            const created = firstStageResult<{ requiresApproval: boolean }>(
                stageCtx.stageResults,
                "create-request",
            );
            if (!created?.requiresApproval) {
                return { approved: true, requiresApproval: false };
            }
            const request = stageCtx.input as ShareApprovalInput;
            const summary = firstStageResult<ShareApprovalSummary>(
                stageCtx.stageResults,
                "wait-for-responses",
            );
            return {
                ...decideShareApproval(
                    summary,
                    request.requiresExplicitApproval === true,
                ),
                requiresApproval: true,
            };
        },
    );
}

export async function requestShareApproval(input: {
    ctx: Pick<GatewayBootstrapContext, "flow" | "capabilities" | "log">;
    request: ShareApprovalInput;
}): Promise<ShareApprovalResult> {
    const result = await input.ctx.flow.run(APPROVAL_FLOW_ID, input.request);
    return (
        firstStageResult<ShareApprovalResult>(
            result.stageResults,
            "decide",
        ) ?? {
            approved: false,
            requiresApproval: false,
            reason: "share_approval_unavailable",
        }
    );
}
