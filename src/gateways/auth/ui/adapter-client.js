import { apiFetch } from "/static/reuse/api-client.js";
import { registerAdapterReadiness } from "/static/reuse/adapter-readiness.js";

/** Publish an admin-only configuration check without exposing adapter values to callers. */
export function mountProvider(ctx) {
    registerAdapterReadiness(ctx, "auth", async (adapterId, signal) => {
        const response = await apiFetch(
            `/api/v1/gateways/auth/adapters/${encodeURIComponent(adapterId)}/config`,
            { signal },
        );
        if (!response.ok) return false;
        const payload = await response.json();
        return payload?.configured === true;
    });
}
