const componentId = /^[a-z0-9][a-z0-9_-]*$/;

export function adapterUrl({ gatewayId, adapterId } = {}) {
    if (
        typeof gatewayId !== "string" ||
        typeof adapterId !== "string" ||
        !componentId.test(gatewayId) ||
        !componentId.test(adapterId)
    )
        return null;
    const query = new URLSearchParams({
        gateway: gatewayId,
        adapter: adapterId,
    });
    return `/administration?${query}#components`;
}
