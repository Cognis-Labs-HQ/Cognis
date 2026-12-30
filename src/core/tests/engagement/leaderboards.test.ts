import assert from "node:assert/strict";
import test from "node:test";
import {
    createLeaderboards,
    type LeaderboardDefinition,
    type LeaderboardState,
} from "../../index.js";

const participant = { accountId: "player", role: "user" as const };
const definition: LeaderboardDefinition = {
    id: "ranked",
    kind: "event",
    recurring: true,
    optIn: true,
    minimumCohortSize: 1,
    criteria: [
        {
            id: "rating",
            label: { en: "Rating" },
            priority: 1,
            direction: "descending",
            valueType: "number",
            minimumEvidence: 1,
            tieBreak: "participantId",
            window: { kind: "allTime" },
            scope: "event",
        },
    ],
};
const observation = {
    id: "result",
    definitionId: "ranked",
    participantId: "player",
    criterionId: "rating",
    value: 1016,
    observedAt: "2026-09-01T00:00:00.000Z",
    evidenceEventIds: ["match"],
};

async function fixture(save: (state: LeaderboardState) => Promise<void>) {
    const service = createLeaderboards({
        evidence: {
            async listEvents() {
                return [
                    {
                        id: "match",
                        actorId: "player",
                        occurredAt: observation.observedAt,
                    },
                ];
            },
        },
        labels: async () => ({ you: "You", anonymous: "Player {number}" }),
        validate() {},
        canRead: async () => true,
        save,
    });
    await service.registerDefinition(definition);
    await service.setParticipation("player", "ranked", { optedIn: true });
    return service;
}

test("concurrent observations cannot score one match twice", async () => {
    let saved: LeaderboardState | undefined;
    const service = await fixture(async (state) => {
        saved = state;
    });
    const results = await Promise.allSettled([
        service.submitObservation(participant, observation),
        service.submitObservation(participant, {
            ...observation,
            id: "duplicate",
        }),
    ]);
    assert.equal(
        results.filter(({ status }) => status === "fulfilled").length,
        1,
    );
    assert.match(
        String(
            (
                results.find(
                    ({ status }) => status === "rejected",
                ) as PromiseRejectedResult
            ).reason,
        ),
        /evidence_already_scored/,
    );
    assert.equal(saved?.observations.length, 1);
    await service.submitObservation(participant, observation);
    assert.equal(saved?.observations.length, 1);
});

test("failed invalidation leaves a confirmed ranking intact and retryable", async () => {
    let reject = false;
    let saved: LeaderboardState | undefined;
    const service = await fixture(async (state) => {
        if (reject) throw new Error("storage_failed");
        saved = state;
    });
    await service.submitObservation(participant, observation);
    reject = true;
    await assert.rejects(
        service.invalidateObservation(participant, observation.id),
        /storage_failed/,
    );
    assert.equal(
        (
            await service.queryStandings({
                definitionId: "ranked",
                viewerId: "player",
            })
        ).total,
        1,
    );
    assert.deepEqual(saved?.invalid, []);
    reject = false;
    await service.invalidateObservation(participant, observation.id);
    assert.equal(
        (
            await service.queryStandings({
                definitionId: "ranked",
                viewerId: "player",
            })
        ).total,
        0,
    );
    assert.deepEqual(saved?.invalid, [observation.id]);
});
