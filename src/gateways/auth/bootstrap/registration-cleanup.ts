import type { GatewayBootstrapContext } from "../../shared.js";

const RETRY_DELAY_MS = 30_000;
const MAX_RETRY_DELAY_MS = 5 * 60_000;

/** Re-evaluates the validation policy before each destructive cleanup attempt. */
export function scheduleRegistrationCleanup({
    accountId,
    delayMs,
    shouldDelete,
    revoke,
    remove,
    log,
}: {
    accountId: string;
    delayMs: number;
    shouldDelete(): Promise<boolean>;
    revoke(): void;
    remove(): Promise<unknown>;
    log?: GatewayBootstrapContext["log"];
}): void {
    let retryDelay = RETRY_DELAY_MS;
    function schedule(delay: number) {
        const timer = setTimeout(async () => {
            try {
                if (!(await shouldDelete())) return;
                revoke();
                await remove();
                log?.("info", "registration_unverified_account_removed", {
                    component: "auth",
                    accountId,
                });
            } catch (error) {
                log?.("warn", "registration_account_cleanup_retry", {
                    component: "auth",
                    accountId,
                    errorName:
                        error instanceof Error ? error.name : "UnknownError",
                    retryDelayMs: retryDelay,
                });
                schedule(retryDelay);
                retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY_MS);
            }
        }, delay);
        timer.unref();
    }
    schedule(delayMs);
}
