import type { Ctx, CapabilityContracts } from "@cognis/core";

type RegisterAccountDataOwner = (
    ownerId: string,
    purge: (accountId: string) => Promise<void>,
) => void;

/** Wire the host-owned ledger to confirmed account deletion, after providers release in-flight activity. */
export function registerEngagementAccountCleanup(
    ctx: Ctx,
    deleteParticipant: (accountId: string) => Promise<void>,
    registerAccountDataOwner: RegisterAccountDataOwner,
): void {
    const registered = ctx.flow.extend(
        "deprovision-user",
        "cleanup-dependencies",
        { id: "core-engagement:delete-account", order: 1000 },
        async ({ input, stageResults }) => {
            const accountId = ctx
                .requireCapability<CapabilityContracts>("system:contracts")
                .resolve<{
                    deletedAccount(
                        input: unknown,
                        stageResults: object,
                    ): string | undefined;
                }>("auth:deprovisionOutcome", 1)
                .deletedAccount(input, stageResults);
            if (typeof accountId !== "string" || !accountId.trim())
                return { cleaned: false };
            await deleteParticipant(accountId.trim().toLowerCase());
            return { cleaned: true };
        },
    );
    if (!registered) throw new Error("engagement_account_cleanup_unavailable");
    // Reconciliation also clears orphaned data when Auth detects a replaced
    // account instance. Existing first-use data is not purged.
    registerAccountDataOwner("core-engagement", deleteParticipant);
}
