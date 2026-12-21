// NOTE: This limiter keeps state in-process for single-instance deployments.
// In multi-instance setups (for example, behind a load balancer), use a shared
// store-backed limiter (such as Redis) to enforce global throttling.
export class MemoryRateLimiter {
    private readonly lastSeenAt = new Map<string, number>();

    constructor(
        private readonly minIntervalMs: number,
        private readonly now: () => number = () => Date.now(),
    ) {}

    private pruneExpiredEntries(): void {
        const now = this.now();
        for (const [key, lastSeenAt] of this.lastSeenAt.entries()) {
            if (now - lastSeenAt >= this.minIntervalMs) {
                this.lastSeenAt.delete(key);
            }
        }
    }

    remainingMs(key: string): number {
        const last = this.lastSeenAt.get(key.trim());
        return last === undefined
            ? 0
            : Math.max(0, last + this.minIntervalMs - this.now());
    }

    isThrottled(key: string): boolean {
        this.pruneExpiredEntries();
        return this.remainingMs(key) > 0;
    }

    record(key: string): void {
        this.pruneExpiredEntries();
        const normalizedKey = key.trim();
        if (!normalizedKey) return;
        this.lastSeenAt.set(normalizedKey, this.now());
    }
}
