import type {
    createLeaderboards,
    AccessRole,
    LeaderboardOptions,
} from "@cognis/core";
import { tableLabels } from "./localization.js";

export function studyLeaderboards(
    create: typeof createLeaderboards,
    progress: LeaderboardOptions["evidence"],
    enabled?: () => boolean,
    scoring?: LeaderboardOptions["scoring"],
    access?: {
        canRead(
            classId: string,
            accountId: string,
            role: AccessRole,
        ): Promise<boolean>;
    },
    log?: LeaderboardOptions["log"],
    save?: LeaderboardOptions["save"],
) {
    return create({
        evidence: progress,
        enabled,
        scoring,
        log,
        save,
        labels: tableLabels,
        validate(definition) {
            if (definition.kind === "classroom" && !definition.classroomId)
                throw new Error("classroom_required");
        },
        async canRead(definition, actor) {
            return (
                !!definition.classroomId &&
                !!(await access?.canRead(
                    definition.classroomId,
                    actor.accountId,
                    actor.role,
                ))
            );
        },
    });
}
