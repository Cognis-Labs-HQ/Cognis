import type { BootstrapLog } from "../shared.js";
import type { DatabaseTfaStore } from "./reuse/tfa-store.js";

export type NotifyDispatch = (envelope: {
    category: string;
    recipientUsername: string;
    subject: string;
    body: string;
    metadata?: Record<string, unknown>;
}) => Promise<unknown>;

export async function notifyLowRecoveryCodeCount(
    store: Pick<DatabaseTfaStore, "countUnusedRecoveryCodes">,
    accountId: string,
    threshold: number,
    dispatchNotification?: NotifyDispatch,
    log?: BootstrapLog,
): Promise<void> {
    if (typeof dispatchNotification !== "function") {
        return;
    }
    const remainingCount = await store.countUnusedRecoveryCodes(accountId);
    if (remainingCount > threshold) {
        return;
    }
    try {
        await dispatchNotification({
            category: "security",
            recipientUsername: accountId,
            subject: "Recovery Codes Running Low",
            body: `You have ${remainingCount} recovery code(s) remaining. Generate a new set in Settings > Security.`,
            metadata: {
                component: "tfa-gateway",
                event: "recovery_codes_low",
                remainingCount,
            },
        });
    } catch (error) {
        log?.("error", "Failed to dispatch low recovery-code notification.", {
            component: "tfa-gateway",
            operation: "notify_low_recovery_codes",
            accountId,
            remainingCount,
            errorName: error instanceof Error ? error.name : undefined,
        });
    }
}
