import { apiFetch } from "/static/reuse/api-client.js";
import { registerAdapterReadiness } from "/static/reuse/adapter-readiness.js";

/** Publish an admin-only configuration check without exposing adapter values to callers. */
export function mountProvider(ctx) {
    registerAdapterReadiness(ctx, "notify", async (adapterId, signal) => {
        const response = await apiFetch(
            `/api/v1/gateways/notify/adapters/${encodeURIComponent(adapterId)}/config`,
            { signal },
        );
        if (!response.ok) return false;
        const payload = await response.json();
        return hasRequiredConfiguration(payload);
    });
}

// Senders return flat configuration values and redact stored secrets.
function hasRequiredConfiguration(payload) {
    if (
        !Array.isArray(payload?.requiredFields) ||
        !payload.data ||
        typeof payload.data !== "object" ||
        Array.isArray(payload.data)
    )
        return false;
    const secrets = new Set(
        Array.isArray(payload.configuredSecretFields)
            ? payload.configuredSecretFields
            : [],
    );
    return payload.requiredFields.every(
        (field) =>
            typeof field === "string" &&
            field.length > 0 &&
            (secrets.has(field) ||
                [payload.data, payload.envValues].some((source) => {
                    if (!source || !Object.hasOwn(source, field)) return false;
                    const value = source[field];
                    return typeof value === "string"
                        ? value.trim().length > 0
                        : typeof value === "boolean" || Number.isFinite(value);
                })),
    );
}
