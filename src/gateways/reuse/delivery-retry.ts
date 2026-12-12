import type { ServerResponse } from "node:http";

/** Seconds supplied by the delivery owner, including when a request is still in flight. */
export function deliveryRetrySeconds(error: unknown): number | undefined {
    if (!error || typeof error !== "object" || !("retryAfterSeconds" in error))
        return;
    const seconds = error.retryAfterSeconds;
    return typeof seconds === "number" &&
        Number.isSafeInteger(seconds) &&
        seconds > 0
        ? seconds
        : undefined;
}

export function deliveryHeaders(seconds?: number, limited = false) {
    return {
        "content-type": "application/json",
        ...(seconds
            ? { [limited ? "Retry-After" : "RateLimit-Reset"]: String(seconds) }
            : {}),
    };
}

/** Return a common retry response without exposing provider errors. */
export function respondDeliveryLimit(
    res: ServerResponse,
    error: unknown,
): boolean {
    const retryAfterSeconds = deliveryRetrySeconds(error);
    if (!retryAfterSeconds) return false;
    res.writeHead(429, deliveryHeaders(retryAfterSeconds, true));
    res.end(
        JSON.stringify({ error: { code: "rate_limited", retryAfterSeconds } }),
    );
    return true;
}
