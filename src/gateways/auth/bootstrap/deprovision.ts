import {
    requireBootstrapScope,
    type CapabilityContracts,
    type Ctx,
    type FlowStageContext,
} from "@cognis/core";
import type { AuthBootstrapHookContext } from "./index.js";
import type {
    DeprovisionOutcome,
    DeprovisionOutcomes,
} from "../contracts/deprovision-outcome.js";

const outcomeId = "auth:deprovisionOutcome";

interface Operation {
    input: object;
    username: string;
    action: unknown;
    reason?: "protected_founder_account" | "protected_admin_account";
    started: boolean;
    outcome?: Readonly<DeprovisionOutcome>;
}

export function registerDeprovisionFlow({
    ctx,
    accountStore,
}: Pick<AuthBootstrapHookContext, "ctx" | "accountStore">): void {
    const root = ctx.capabilities.require<Ctx>("system:ctx");
    const scope = requireBootstrapScope(root);
    const contracts =
        root.requireCapability<CapabilityContracts>("system:contracts");
    let operations = new WeakMap<object, Operation>();
    let latest = new WeakMap<object, object>();

    const current = () =>
        ctx.gatewayRegistry.get("auth")?.status !== "disabled" &&
        root.getCapability("system:contracts") === contracts &&
        contracts.describe(outcomeId) === declaration &&
        root.getCapability(outcomeId) === outcomes &&
        ctx.capabilities.get(outcomeId) === outcomes;
    const operationFor = (input: unknown, stageResults: object) => {
        const operation = operations.get(stageResults);
        return operation &&
            operation.input === input &&
            latest.get(operation.input) === stageResults &&
            current()
            ? operation
            : undefined;
    };
    const read: DeprovisionOutcomes["read"] = (input, stageResults) =>
        operationFor(input, stageResults)?.outcome;
    const outcomes: DeprovisionOutcomes = Object.freeze({
        read,
        deletedAccount(input: unknown, stageResults: object) {
            const outcome = read(input, stageResults);
            return outcome?.persisted && outcome.action === "delete"
                ? outcome.username
                : undefined;
        },
    });

    contracts.define(outcomeId, {
        version: 1,
        kind: "object",
        members: { read: "function", deletedAccount: "function" },
        description:
            "Read an immutable Auth-owned outcome bound to the original deprovision input and invocation identity.",
    });
    const publish = () => {
        if (ctx.capabilities.has(outcomeId) || root.hasCapability(outcomeId))
            throw new Error("deprovision_outcome_conflict");
        ctx.capabilities.contribute(outcomeId, outcomes);
        root.contributePublicCapability(outcomeId, outcomes);
    };
    publish();
    const declaration = contracts.describe(outcomeId);
    const unpublish = () => {
        operations = new WeakMap();
        latest = new WeakMap();
        if (ctx.capabilities.get(outcomeId) === outcomes)
            ctx.capabilities.remove(outcomeId);
        if (root.getCapability(outcomeId) === outcomes)
            root.removeCapability(outcomeId);
    };
    unpublish.reactivate = publish;
    scope.registerDisposer(unpublish);

    const unavailable = () => {
        const log = ctx.log;
        log?.("error", "auth_deprovision_outcome_unavailable", {
            component: "auth-gateway",
            operation: "deprovisionUser",
        });
        return {
            persisted: false,
            reason: "account_policy_unavailable",
            status: 503,
        } as const;
    };
    const acceptsEnvelope = (stage: FlowStageContext) =>
        Object.isFrozen(stage) && current();
    ctx.flow.extend(
        "deprovision-user",
        "authorize-request",
        { id: "auth-gateway:authorize-deprovision" },
        (stage) => {
            if (
                !acceptsEnvelope(stage) ||
                !stage.input ||
                typeof stage.input !== "object"
            )
                return { authorized: false, reason: unavailable().reason };
            const input = stage.input as Record<string, unknown>;
            const reason = input.targetIsFounder
                ? "protected_founder_account"
                : input.callerRole === "admin" &&
                    (input.targetRole === "admin" ||
                        input.targetRole === "owner")
                  ? "protected_admin_account"
                  : undefined;
            latest.set(input, stage.stageResults);
            operations.set(stage.stageResults, {
                input,
                username: String(input.username ?? ""),
                action: input.action,
                reason,
                started: false,
            });
            return reason
                ? { authorized: false, reason }
                : { authorized: true };
        },
    );
    ctx.flow.extend(
        "deprovision-user",
        "persist-state",
        { id: "auth-gateway:apply-deprovision" },
        async (stage) => {
            const operation = acceptsEnvelope(stage)
                ? operationFor(stage.input, stage.stageResults)
                : undefined;
            if (!operation || operation.started) return unavailable();
            operation.started = true;
            const { username, action, reason } = operation;
            if (reason) {
                operation.outcome = Object.freeze({
                    persisted: false,
                    reason,
                    status: 403,
                });
            } else if (
                !username ||
                (action !== "delete" &&
                    action !== "disable" &&
                    action !== "archive")
            ) {
                operation.outcome = Object.freeze({
                    persisted: false,
                    reason: "bad_request",
                    status: 400,
                });
            } else {
                if (action === "delete") await accountStore.delete(username);
                else if (action === "disable")
                    await accountStore.setEnabled?.(username, false);
                operation.outcome = Object.freeze({
                    persisted: true,
                    username,
                    action,
                });
            }
            return operation.outcome;
        },
    );
    ctx.flow.extend(
        "deprovision-user",
        "cleanup-dependencies",
        { id: "auth-gateway:revoke-tokens" },
        (stage) => {
            const operation = acceptsEnvelope(stage)
                ? operationFor(stage.input, stage.stageResults)
                : undefined;
            if (!operation) return { cleaned: false };
            const outcome = operation.outcome;
            if (!outcome?.persisted) return { cleaned: false };
            const revokeTokens = ctx.capabilities.get<
                (subject: string) => number
            >("auth:revokeAccessTokensForSubject");
            const revokedTokenCount = revokeTokens?.(outcome.username) ?? 0;
            operation.outcome = Object.freeze({
                ...outcome,
                revokedTokenCount,
            });
            return { cleaned: true, revokedTokenCount };
        },
    );
}
