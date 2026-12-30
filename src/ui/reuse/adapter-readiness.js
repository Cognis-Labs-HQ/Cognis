/**
 * Expose a gateway's readiness check through its scoped browser actions.
 * @example registerAdapterReadiness(ctx, "example", readConfiguration)
 * @param {object} ctx Gateway provider context.
 * @param {string} gatewayId Capability owner.
 * @param {Function} check Gateway-owned request and response normalization.
 * @returns {void} Registers the client for the provider lifetime.
 */
export function registerAdapterReadiness(ctx, gatewayId, check) {
    const register = ctx.capabilities.get("ui:scopedActions");
    if (!register) throw new Error("scoped_actions_unavailable");
    const namespace = `${gatewayId}:adapterClient`;
    const client = register(ctx, namespace, {
        async isConfigured({ adapterId, signal }) {
            if (
                typeof adapterId !== "string" ||
                !/^[a-z0-9][a-z0-9_-]*$/.test(adapterId)
            )
                return false;
            const lifetime = signal
                ? AbortSignal.any([ctx.signal, signal])
                : ctx.signal;
            return (await check(adapterId, lifetime)) === true;
        },
    });
    ctx.capabilities.contribute(namespace, client);
}
