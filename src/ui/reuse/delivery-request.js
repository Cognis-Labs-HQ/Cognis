/** Keep the original request inside one UI action. Continuations carry no
 * credentials from the form, message content or recipient list. */
export async function requestDelivery(request, path, options, assertCurrent) {
    const headers = {
        ...options.headers,
        prefer: "respond-async",
        "content-type": "application/json",
    };
    let body = options.body;
    while (true) {
        options.signal?.throwIfAborted();
        assertCurrent?.();
        const response = await request(path, { ...options, headers, body });
        options.signal?.throwIfAborted();
        assertCurrent?.();
        if (response.status !== 202) return response;
        const payload = await response.json();
        const operationId = payload?.data?.operationId;
        if (typeof operationId !== "string" || !operationId)
            throw new Error("invalid_delivery_operation");
        body = JSON.stringify({ operationId });
    }
}
