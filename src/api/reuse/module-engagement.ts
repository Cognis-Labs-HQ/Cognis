import type {
    AchievementCapability,
    AchievementDefinition,
    ActivityScoreInput,
    EngagementLedgerCapability,
    FlowRunResult,
    ScoringCapability,
    ScoreModifier,
    createLeaderboards,
} from "@cognis/core";

export function moduleEngagement(
    moduleId: string,
    enabled: boolean,
    bootstrap: () => void,
    disposers: Array<() => void | Promise<void>>,
) {
    const providerId = "module:" + moduleId;
    let active = enabled;
    disposers.push(() => {
        active = false;
    });
    function requireActive() {
        if (!active) throw new Error("engagement_provider_inactive");
    }

    function owned(id: string) {
        if (typeof id !== "string" || !id.trim() || /[\u0000-\u001f]/.test(id))
            throw new Error("invalid_engagement_id");
        return providerId + ":" + id;
    }

    function activity(input: ActivityScoreInput) {
        requireActive();
        if (input.providerId !== undefined && input.providerId !== providerId)
            throw new Error("engagement_provider_mismatch");
        return {
            ...structuredClone(input),
            providerId,
            scopes: { ...input.scopes, providerId },
            events: input.events.map((event) => ({
                ...event,
                id: owned(event.id),
                activityType: owned(event.activityType),
            })),
        };
    }

    return function resolve(key: string, capability: unknown): unknown {
        if (!active || !capability) return undefined;
        switch (key) {
            case "engagement:ledger": {
                const ledger = capability as EngagementLedgerCapability;
                return {
                    history(participantId: string) {
                        requireActive();
                        return ledger.history(participantId, providerId);
                    },
                    summary(participantId: string) {
                        requireActive();
                        return ledger.summary(participantId, providerId);
                    },
                    invalidate(participantId: string, activityId: string) {
                        requireActive();
                        return ledger.invalidate(
                            participantId,
                            providerId,
                            activityId,
                        );
                    },
                    redeemBooster(
                        participantId: string,
                        modifier: ScoreModifier,
                    ) {
                        requireActive();
                        return ledger.redeemBooster(participantId, {
                            ...modifier,
                            id: owned(modifier.id),
                            source: "booster",
                            consumable: true,
                            scopes: { ...modifier.scopes, providerId },
                        });
                    },
                };
            }
            case "engagement:scoring": {
                const scoring = capability as ScoringCapability;
                return {
                    score(input: ActivityScoreInput) {
                        return scoring.score(activity(input));
                    },
                };
            }
            case "engagement:achievements": {
                const registry = capability as AchievementCapability;
                return {
                    register(definition: AchievementDefinition) {
                        requireActive();
                        bootstrap();
                        const dispose = registry.register({
                            ...definition,
                            id: owned(definition.id),
                            providerId,
                        });
                        disposers.push(dispose);
                        return dispose;
                    },
                };
            }
            case "engagement:recordActivity": {
                const record = capability as (
                    input: ActivityScoreInput,
                ) => Promise<FlowRunResult>;
                return async (input: ActivityScoreInput) => {
                    const result = await record(activity(input));
                    // Flow data also contains the host store and unrelated receipts.
                    return structuredClone(result.stageResults.persist[0]);
                };
            }
            case "engagement:leaderboards": {
                const create = capability as typeof createLeaderboards;
                return (options: Parameters<typeof create>[0]) => {
                    requireActive();
                    return create({
                        ...options,
                        enabled: () => active && (options.enabled?.() ?? true),
                    });
                };
            }
            default:
                return undefined;
        }
    };
}
