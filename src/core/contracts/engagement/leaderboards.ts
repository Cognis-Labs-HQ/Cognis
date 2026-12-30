import { createHash } from "node:crypto";
import type {
    LeaderboardCapability,
    LeaderboardDefinition,
    LeaderboardObservation,
    LeaderboardActor,
    StandingsQuery,
    StandingRow,
    LeaderboardTableModel,
    ProgressEvidenceCapability,
    LeaderboardState,
} from "./leaderboard-types.js";
import type {
    ActivityScore,
    ActivityScoreInput,
    ScoringCapability,
} from "./scoring.js";
import { isDeepStrictEqual } from "node:util";

const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,199}$/;
const privileged = new Set(["admin", "owner"]);

export interface LeaderboardOptions {
    evidence:
        | ProgressEvidenceCapability
        | (() => ProgressEvidenceCapability | undefined);
    enabled?: () => boolean;
    scoring?: ScoringCapability;
    log?: (
        level: string,
        message: string,
        meta?: Record<string, unknown>,
    ) => void | Promise<void>;
    save?: (state: LeaderboardState) => Promise<void>;
    labels(locale: string): Promise<Record<string, string>>;
    validate(definition: LeaderboardDefinition): void;
    canRead(
        definition: LeaderboardDefinition,
        actor: LeaderboardActor,
    ): Promise<boolean>;
}

export function createLeaderboards(options: LeaderboardOptions) {
    return new LeaderboardService(options);
}

export type LeaderboardInstance = ReturnType<typeof createLeaderboards>;

class LeaderboardService implements LeaderboardCapability {
    private definitions = new Map<string, LeaderboardDefinition>();
    private observations = new Map<string, LeaderboardObservation>();
    private invalid = new Set<string>();
    private cohorts = new Map<string, string>();
    private participation = new Map<
        string,
        { optedIn: boolean; alias?: string }
    >();
    private archives = new Map<
        string,
        { seasonId: string; rows: StandingRow[] }[]
    >();
    private snapshots = new Map<string, Map<string, number>>();
    private persistence = Promise.resolve();

    constructor(private readonly policy: LeaderboardOptions) {}

    restoreState(state: LeaderboardState): void {
        this.definitions = new Map(state.definitions);
        this.observations = new Map(state.observations);
        this.invalid = new Set(state.invalid);
        this.cohorts = new Map(state.cohorts);
        this.participation = new Map(state.participation);
        this.archives = new Map(state.archives);
    }

    private state(): LeaderboardState {
        return structuredClone({
            definitions: [...this.definitions],
            observations: [...this.observations],
            invalid: [...this.invalid],
            cohorts: [...this.cohorts],
            participation: [...this.participation],
            archives: [...this.archives],
        });
    }

    private persist(change?: () => () => void): Promise<void> {
        const operation = this.persistence.then(async () => {
            const rollback = change?.();
            try {
                await this.policy.save?.(this.state());
            } catch (error) {
                rollback?.();
                throw error;
            }
        });
        const log = this.policy.log;
        this.persistence = operation.catch((error) => {
            log?.("error", "engagement_leaderboard_persistence_failed", {
                component: "engagement-leaderboards",
                operation: "persist",
                errorName: error instanceof Error ? error.name : "Unknown",
            });
        });
        return operation;
    }

    private updateMetadata<K, V>(
        map: Map<K, V>,
        key: K,
        value: V,
        createOnly = false,
    ): Promise<void> {
        return this.persist(() => {
            if (createOnly && map.has(key))
                throw new Error("definition_exists");
            const existed = map.has(key);
            const previous = map.get(key);
            map.set(key, value);
            return () => {
                if (existed) map.set(key, previous!);
                else map.delete(key);
            };
        });
    }

    private progressCapability(): ProgressEvidenceCapability {
        const progress =
            typeof this.policy.evidence === "function"
                ? this.policy.evidence()
                : this.policy.evidence;
        if (!progress) throw new Error("progress_unavailable");
        return progress;
    }

    async scoreActivity(
        actor: LeaderboardActor,
        definitionId: string,
        criterionId: string,
        activity: ActivityScoreInput,
        recordedScore?: ActivityScore,
    ) {
        this.requireEnabled();
        if (!recordedScore && !this.policy.scoring)
            throw new Error("scoring_unavailable");
        if (
            actor.accountId !== activity.participantId &&
            !privileged.has(actor.role)
        )
            throw new Error("forbidden_actor");
        const definition = this.definitions.get(definitionId);
        if (!definition?.criteria.some(({ id }) => id === criterionId))
            throw new Error("criterion_not_found");
        const score = recordedScore ?? this.policy.scoring!.score(activity);
        await this.submitObservation(actor, {
            id:
                "xp-" +
                createHash("sha256")
                    .update(
                        JSON.stringify([
                            activity.participantId,
                            activity.activityId,
                            definitionId,
                            criterionId,
                        ]),
                    )
                    .digest("hex"),
            definitionId,
            participantId: activity.participantId,
            criterionId,
            value: score.xp,
            observedAt: activity.completedAt,
            evidenceEventIds: activity.events.map(({ id }) => id),
            seasonId: definition.season?.id,
            cohortId: this.cohorts.get(
                this.key(activity.participantId, definitionId),
            ),
        });
        return score;
    }
    private key(participantId: string, definitionId: string) {
        return `${definitionId}\0${participantId}`;
    }
    private requireEnabled() {
        if (this.policy.enabled?.() === false)
            throw new Error("adapter_disabled");
    }
    listDefinitions() {
        this.requireEnabled();
        return [...this.definitions.values()].map((definition) =>
            structuredClone(definition),
        );
    }

    resolveCohort(
        actor: LeaderboardActor,
        definitionId: string,
    ): string | undefined {
        this.requireEnabled();
        return this.cohorts.get(this.key(actor.accountId, definitionId));
    }

    async canAccessDefinition(
        actor: LeaderboardActor,
        definitionId: string,
        cohortId?: string,
    ): Promise<boolean> {
        this.requireEnabled();
        const definition = this.definitions.get(definitionId);
        if (!definition) return false;
        if (privileged.has(actor.role)) return true;
        if (
            cohortId &&
            this.cohorts.get(this.key(actor.accountId, definitionId)) !==
                cohortId
        )
            return false;
        if (definition.kind !== "event")
            return this.policy.canRead(definition, actor);
        return (
            this.participation.get(this.key(actor.accountId, definitionId))
                ?.optedIn === true
        );
    }

    async registerDefinition(input: LeaderboardDefinition): Promise<void> {
        this.requireEnabled();
        if (!IDENTIFIER_PATTERN.test(input.id) || !input.criteria.length)
            throw new Error("invalid_definition");
        if (this.definitions.has(input.id))
            throw new Error("definition_exists");
        if (
            input.minimumCohortSize !== undefined &&
            (!Number.isInteger(input.minimumCohortSize) ||
                input.minimumCohortSize < 1)
        )
            throw new Error("invalid_minimum_cohort_size");
        this.policy.validate(input);
        if (
            input.kind === "event" &&
            (!input.recurring || input.optIn !== true)
        )
            throw new Error("event_must_be_recurring_and_opt_in");
        const ids = new Set<string>();
        for (const criterion of input.criteria) {
            if (
                !IDENTIFIER_PATTERN.test(criterion.id) ||
                ids.has(criterion.id) ||
                !Object.keys(criterion.label).length ||
                !Number.isInteger(criterion.priority) ||
                criterion.minimumEvidence < 1
            )
                throw new Error("invalid_criterion");
            if (
                input.strategy === "weighted" &&
                !(Number.isFinite(criterion.weight) && criterion.weight! > 0)
            )
                throw new Error("weight_required");
            ids.add(criterion.id);
        }
        await this.updateMetadata(
            this.definitions,
            input.id,
            structuredClone({
                ...input,
                strategy: input.strategy ?? "lexicographic",
                minimumCohortSize: input.minimumCohortSize ?? 2,
                lateJoinPolicy: input.lateJoinPolicy ?? "allow",
            }),
            true,
        );
    }

    async submitObservation(
        actor: LeaderboardActor,
        observation: LeaderboardObservation,
    ): Promise<void> {
        this.requireEnabled();
        const definition = this.definitions.get(observation.definitionId);
        const criterion = definition?.criteria.find(
            (item) => item.id === observation.criterionId,
        );
        if (
            !definition ||
            !criterion ||
            !IDENTIFIER_PATTERN.test(observation.id) ||
            !Number.isFinite(observation.value) ||
            !Number.isFinite(Date.parse(observation.observedAt)) ||
            !observation.evidenceEventIds.length
        )
            throw new Error("invalid_observation");
        if (
            actor.accountId !== observation.participantId &&
            !privileged.has(actor.role)
        )
            throw new Error("forbidden_actor");
        if (
            definition.kind === "event" &&
            !this.participation.get(
                this.key(observation.participantId, definition.id),
            )?.optedIn
        )
            throw new Error("participant_not_opted_in");
        if (definition.season && observation.seasonId !== definition.season.id)
            throw new Error("wrong_season");
        const expectedCohort = this.cohorts.get(
            this.key(observation.participantId, definition.id),
        );
        if (expectedCohort && observation.cohortId !== expectedCohort)
            throw new Error("wrong_cohort");
        const uniqueEvidence = [...new Set(observation.evidenceEventIds)];
        if (uniqueEvidence.length < criterion.minimumEvidence)
            throw new Error("insufficient_evidence");
        const evidenceTimes: string[] = [];
        for (const eventId of uniqueEvidence) {
            const events = await this.progressCapability().listEvents(actor, {
                eventId,
            });
            const event = events.find(
                (candidate) =>
                    candidate.id === eventId &&
                    candidate.actorId === observation.participantId,
            );
            if (!event) throw new Error("evidence_not_found");
            const occurredAt = Date.parse(event.occurredAt);
            if (
                !Number.isFinite(occurredAt) ||
                (definition.season &&
                    (occurredAt < Date.parse(definition.season.startsAt) ||
                        occurredAt >= Date.parse(definition.season.endsAt)))
            )
                throw new Error("evidence_outside_window");
            evidenceTimes.push(event.occurredAt);
        }
        const normalized = {
            ...observation,
            evidenceEventIds: uniqueEvidence,
            observedAt: evidenceTimes.sort().at(-1)!,
        };
        if (
            definition.lateJoinPolicy !== "allow" &&
            definition.season &&
            Date.parse(normalized.observedAt) >
                Date.parse(definition.season.startsAt) &&
            ![...this.observations.values()].some(
                (candidate) =>
                    candidate.definitionId === definition.id &&
                    candidate.participantId === observation.participantId &&
                    candidate.seasonId === observation.seasonId,
            )
        )
            throw new Error(
                definition.lateJoinPolicy === "nextSeason"
                    ? "participant_waiting_for_next_season"
                    : "late_join_denied",
            );
        await this.persist(() => {
            const existing = this.observations.get(observation.id);
            if (existing) {
                if (!isDeepStrictEqual(existing, normalized))
                    throw new Error("observation_id_conflict");
                return () => {};
            }
            // Evidence reads happen asynchronously; enforce uniqueness again
            // under the same serialized write as insertion.
            const duplicate = [...this.observations.values()].some(
                (candidate) =>
                    !this.invalid.has(candidate.id) &&
                    candidate.definitionId === definition.id &&
                    candidate.criterionId === criterion.id &&
                    candidate.evidenceEventIds.some((eventId) =>
                        uniqueEvidence.includes(eventId),
                    ),
            );
            if (duplicate) throw new Error("evidence_already_scored");
            this.observations.set(observation.id, structuredClone(normalized));
            return () => {
                this.observations.delete(observation.id);
            };
        });
        await this.policy.log?.("info", "Submitted leaderboard observation.", {
            component: "engagement-leaderboards",
            operation: "submit_observation",
            definitionId: definition.id,
            observationId: observation.id,
            participantId: observation.participantId,
        });
    }

    async invalidateEvidence(
        actor: LeaderboardActor,
        eventId: string,
    ): Promise<void> {
        this.requireEnabled();
        for (const observation of this.observations.values())
            if (observation.evidenceEventIds.includes(eventId))
                await this.invalidateObservation(actor, observation.id);
    }

    async invalidateObservation(
        actor: LeaderboardActor,
        observationId: string,
    ): Promise<void> {
        this.requireEnabled();
        const observation = this.observations.get(observationId);
        if (!observation) throw new Error("observation_not_found");
        if (
            actor.accountId !== observation.participantId &&
            !privileged.has(actor.role)
        )
            throw new Error("forbidden_actor");
        await this.persist(() => {
            const wasInvalid = this.invalid.has(observationId);
            this.invalid.add(observationId);
            return () => {
                if (!wasInvalid) this.invalid.delete(observationId);
            };
        });
        await this.policy.log?.(
            "info",
            "Invalidated leaderboard observation.",
            {
                component: "engagement-leaderboards",
                operation: "invalidate_observation",
                observationId,
                accountId: actor.accountId,
            },
        );
    }

    async assignCohort(
        participantId: string,
        definitionId: string,
        cohortId: string,
    ): Promise<void> {
        this.requireEnabled();
        if (!this.definitions.has(definitionId))
            throw new Error("definition_not_found");
        await this.updateMetadata(
            this.cohorts,
            this.key(participantId, definitionId),
            cohortId,
        );
        await this.policy.log?.("info", "Assigned leaderboard cohort.", {
            component: "engagement-leaderboards",
            operation: "assign_cohort",
            participantId,
            definitionId,
            cohortId,
        });
    }

    async setParticipation(
        participantId: string,
        definitionId: string,
        options: { optedIn: boolean; alias?: string },
    ): Promise<void> {
        this.requireEnabled();
        const definition = this.definitions.get(definitionId);
        if (!definition) throw new Error("definition_not_found");
        if (
            options.optedIn &&
            definition.lateJoinPolicy !== "allow" &&
            definition.season &&
            Date.now() > Date.parse(definition.season.startsAt)
        )
            throw new Error(
                definition.lateJoinPolicy === "nextSeason"
                    ? "participant_waiting_for_next_season"
                    : "late_join_denied",
            );
        await this.updateMetadata(
            this.participation,
            this.key(participantId, definitionId),
            { ...options },
        );
        await this.policy.log?.("info", "Changed leaderboard participation.", {
            component: "engagement-leaderboards",
            operation: "set_participation",
            participantId,
            definitionId,
            optedIn: options.optedIn,
        });
    }

    async queryStandings(
        query: StandingsQuery,
    ): Promise<{ rows: StandingRow[]; total: number }> {
        this.requireEnabled();
        const labels = await this.policy.labels("en");
        const definition = this.definitions.get(query.definitionId);
        if (!definition) throw new Error("definition_not_found");
        const now = Date.parse(query.now ?? new Date().toISOString());
        const criteria = [...definition.criteria].sort(
            (leftEntry, rightEntry) =>
                leftEntry.priority - rightEntry.priority ||
                leftEntry.id.localeCompare(rightEntry.id),
        );
        const values = new Map<string, Map<string, LeaderboardObservation[]>>();
        const accessByParticipant = new Map<string, boolean>();
        for (const observation of this.observations.values()) {
            if (
                this.invalid.has(observation.id) ||
                observation.definitionId !== definition.id ||
                (query.cohortId && observation.cohortId !== query.cohortId) ||
                (query.seasonId && observation.seasonId !== query.seasonId)
            )
                continue;
            if (definition.kind !== "event") {
                if (!accessByParticipant.has(observation.participantId))
                    accessByParticipant.set(
                        observation.participantId,
                        await this.policy.canRead(definition, {
                            accountId: observation.participantId,
                            role: "user",
                        }),
                    );
                if (!accessByParticipant.get(observation.participantId))
                    continue;
            }
            const criterion = criteria.find(
                (item) => item.id === observation.criterionId,
            )!;
            if (
                criterion.window.kind === "rolling" &&
                Date.parse(observation.observedAt) <
                    now - criterion.window.durationMs
            )
                continue;
            if (
                criterion.window.kind === "season" &&
                observation.seasonId !== definition.season?.id
            )
                continue;
            const participant =
                values.get(observation.participantId) ?? new Map();
            participant.set(criterion.id, [
                ...(participant.get(criterion.id) ?? []),
                observation,
            ]);
            values.set(observation.participantId, participant);
        }
        const eligible = [...values].filter(
            ([participantId, grouped]) =>
                criteria.every(
                    (criterion) =>
                        (grouped
                            .get(criterion.id)
                            ?.flatMap(
                                (observation) => observation.evidenceEventIds,
                            ).length ?? 0) >= criterion.minimumEvidence,
                ) &&
                (definition.kind !== "event" ||
                    this.participation.get(
                        this.key(participantId, definition.id),
                    )?.optedIn),
        );
        if (
            new Set(
                eligible.map(
                    ([id]) =>
                        this.cohorts.get(this.key(id, definition.id)) ??
                        "default",
                ),
            ).size &&
            eligible.length < (definition.minimumCohortSize ?? 2)
        )
            return { rows: [], total: 0 };
        const raw = eligible.map(([participantId, grouped]) => {
            const criterionValues = Object.fromEntries(
                criteria.map((criterion) => [
                    criterion.id,
                    grouped
                        .get(criterion.id)!
                        .reduce(
                            (sum, observation) => sum + observation.value,
                            0,
                        ),
                ]),
            );
            const vector = criteria.map(
                (criterion) =>
                    criterionValues[criterion.id] *
                    (criterion.direction === "descending" ? -1 : 1),
            );
            const score =
                definition.strategy === "weighted"
                    ? criteria.reduce(
                          (sum, criterion) =>
                              sum +
                              criterionValues[criterion.id] *
                                  criterion.weight! *
                                  (criterion.direction === "descending"
                                      ? 1
                                      : -1),
                          0,
                      )
                    : vector;
            const updatedAt = [...grouped.values()]
                .flat()
                .map((observation) => observation.observedAt)
                .sort()
                .at(-1)!;
            const evidenceTimes = Object.fromEntries(
                criteria.map((criterion) => {
                    const times = grouped
                        .get(criterion.id)!
                        .map((observation) =>
                            Date.parse(observation.observedAt),
                        );
                    return [
                        criterion.id,
                        {
                            earliest: Math.min(...times),
                            latest: Math.max(...times),
                        },
                    ];
                }),
            );
            return {
                participantId,
                criterionValues,
                vector,
                score,
                updatedAt,
                evidenceTimes,
            };
        });
        const compareRank = (
            leftEntry: (typeof raw)[number],
            rightEntry: (typeof raw)[number],
        ) => {
            if (definition.strategy === "weighted") {
                const scoreDifference =
                    (rightEntry.score as number) - (leftEntry.score as number);
                if (scoreDifference) return scoreDifference;
            } else {
                for (let index = 0; index < leftEntry.vector.length; index += 1)
                    if (leftEntry.vector[index] !== rightEntry.vector[index])
                        return (
                            leftEntry.vector[index] - rightEntry.vector[index]
                        );
            }
            for (const criterion of criteria) {
                const tieBreak = criterion.tieBreak;
                if (tieBreak === "participantId") continue;
                const field =
                    tieBreak === "earliestEvidence" ? "earliest" : "latest";
                const difference =
                    leftEntry.evidenceTimes[criterion.id][field] -
                    rightEntry.evidenceTimes[criterion.id][field];
                if (difference)
                    return tieBreak === "earliestEvidence"
                        ? difference
                        : -difference;
            }
            return 0;
        };
        raw.sort(
            (leftEntry, rightEntry) =>
                compareRank(leftEntry, rightEntry) ||
                leftEntry.participantId.localeCompare(rightEntry.participantId),
        );
        const snapshotKey = [
            definition.id,
            query.seasonId ?? definition.season?.id ?? "all",
            query.cohortId ?? "all",
        ].join("\0");
        const previous = this.snapshots.get(snapshotKey) ?? new Map();
        let groupRank = 0;
        const rows = raw.map((item, index) => {
            const previousItem = raw[index - 1];
            const tiedWithPrevious =
                !!previousItem && compareRank(item, previousItem) === 0;
            if (!tiedWithPrevious) groupRank = index + 1;
            const rank = groupRank;
            const participant = this.participation.get(
                this.key(item.participantId, definition.id),
            );
            const tiedWithNext =
                !!raw[index + 1] && compareRank(item, raw[index + 1]) === 0;
            return {
                rank,
                participant: {
                    ...(item.participantId === query.viewerId
                        ? { id: item.participantId }
                        : {}),
                    alias:
                        participant?.alias ??
                        (item.participantId === query.viewerId
                            ? labels.you
                            : labels.anonymous.replace(
                                  "{{ number }}",
                                  String(index + 1),
                              )),
                    generatedAlias: participant?.alias ? undefined : index + 1,
                    isViewer: item.participantId === query.viewerId,
                },
                criteria: item.criterionValues,
                score: item.score,
                tied: tiedWithPrevious || tiedWithNext,
                movement: previous.has(item.participantId)
                    ? previous.get(item.participantId)! - rank
                    : null,
                updatedAt: item.updatedAt,
                plating:
                    rank === 1
                        ? ("gold" as const)
                        : rank === 2
                          ? ("silver" as const)
                          : rank === 3
                            ? ("bronze" as const)
                            : undefined,
            };
        });
        this.snapshots.set(
            snapshotKey,
            new Map(
                raw.map((item, index) => [
                    item.participantId,
                    rows[index].rank,
                ]),
            ),
        );
        const offset = query.offset ?? 0;
        if (
            !Number.isInteger(offset) ||
            offset < 0 ||
            (query.limit !== undefined &&
                (!Number.isInteger(query.limit) || query.limit < 1))
        )
            throw new Error("invalid_pagination");
        return {
            rows: rows.slice(
                offset,
                query.limit === undefined ? undefined : offset + query.limit,
            ),
            total: rows.length,
        };
    }

    async requestTableModel(
        query: StandingsQuery,
        locale: string,
        standings?: { rows: StandingRow[]; total: number },
    ): Promise<LeaderboardTableModel> {
        const definition = this.definitions.get(query.definitionId);
        if (!definition) throw new Error("definition_not_found");
        const result = standings ?? (await this.queryStandings(query));
        const localized = await this.policy.labels(locale);
        const labels = {
            rank: localized.rank,
            participant: localized.participant,
            score: localized.score,
            ties: localized.ties,
            movement: localized.movement,
            updatedAt: localized.updated,
        };
        return {
            caption: localized.caption,
            columns: [
                { id: "rank", label: labels.rank },
                { id: "participant", label: labels.participant },
                ...definition.criteria.map((criterion) => ({
                    id: criterion.id,
                    label:
                        criterion.label[locale] ||
                        criterion.label.en ||
                        (() => {
                            throw new Error("missing_translation");
                        })(),
                })),
                { id: "score", label: labels.score },
                { id: "ties", label: labels.ties },
                { id: "movement", label: labels.movement },
                { id: "updatedAt", label: labels.updatedAt },
            ],
            rows: result.rows.map((source) => {
                const row = source.participant.generatedAlias
                    ? {
                          ...source,
                          participant: {
                              ...source.participant,
                              alias: source.participant.isViewer
                                  ? localized.you
                                  : localized.anonymous.replace(
                                        "{{ number }}",
                                        String(
                                            source.participant.generatedAlias,
                                        ),
                                    ),
                          },
                      }
                    : source;
                return {
                    ...row,
                    rankLabel: `${row.plating ? `${localized[row.plating]} ${localized.medal}, ` : ""}${localized.rank_word} ${row.rank}`,
                    screenReaderLabel: `${row.participant.alias}, ${localized.rank_word} ${row.rank}${row.tied ? `, ${localized.tied_word}` : ""}`,
                };
            }),
            total: result.total,
        };
    }

    async rollover(
        definitionId: string,
        nextSeason: { id: string; startsAt: string; endsAt: string },
    ): Promise<void> {
        this.requireEnabled();
        const definition = this.definitions.get(definitionId);
        if (!definition?.season || !definition.recurring)
            throw new Error("rollover_not_supported");
        const season = definition.season;
        const { rows } = await this.queryStandings({
            definitionId,
            viewerId: "",
            seasonId: season.id,
            now: season.endsAt,
        });
        const snapshotKey = [definitionId, season.id, "all"].join("\0");
        const rankedParticipants = rows.length
            ? Array.from(
                  this.snapshots.get(snapshotKey) ?? [],
                  ([participantId, rank]) => ({ participantId, rank }),
              )
            : [];
        await this.persist(() => {
            const previous = this.state();
            for (const item of rankedParticipants.slice(
                0,
                definition.promotion?.count ?? 0,
            )) {
                if (definition.promotion)
                    this.cohorts.set(
                        this.key(item.participantId, definitionId),
                        definition.promotion.targetCohortId,
                    );
            }
            for (const item of rankedParticipants.slice(
                Math.max(
                    0,
                    rankedParticipants.length -
                        (definition.relegation?.count ?? 0),
                ),
            )) {
                if (definition.relegation)
                    this.cohorts.set(
                        this.key(item.participantId, definitionId),
                        definition.relegation.targetCohortId,
                    );
            }
            this.archives.set(definitionId, [
                ...(this.archives.get(definitionId) ?? []),
                { seasonId: season.id, rows },
            ]);
            this.definitions.set(definitionId, {
                ...definition,
                season: nextSeason,
            });
            return () => this.restoreState(previous);
        });
        await this.policy.log?.("info", "Rolled over leaderboard season.", {
            component: "engagement-leaderboards",
            operation: "rollover",
            definitionId,
            previousSeasonId: season.id,
            nextSeasonId: nextSeason.id,
        });
    }
    archivedResults(definitionId: string) {
        this.requireEnabled();
        return structuredClone(this.archives.get(definitionId) ?? []);
    }
}
