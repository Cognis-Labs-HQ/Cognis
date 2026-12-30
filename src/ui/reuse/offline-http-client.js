/**
 * Executes component-declared HTTP actions through scoped flows and offline storage.
 * Exports: registerOfflineHttpClient — register a bounded component read/write client.
 * @example const request = registerOfflineHttpClient(ctx, { owner, describe, request });
 * @param {object} ctx Lifecycle-scoped browser context.
 * @param {object} options Owning component's transport, request declarations and projections.
 * @returns {((path: string, options?: object) => Promise<Response>) & {hasCachedRead: (path: string) => boolean}} Scoped request executor and snapshot readiness.
 */

import { bindCapability } from "./capabilities.js";
import { captureAccountGuard } from "./offline-identity.js";
import { createOfflineReadCache } from "./offline-read-cache.js";
import { deliverOrQueue, recordQueuedActivity } from "./offline-delivery.js";
import { registerScopedUiActions } from "./scoped-actions.js";
import { isOffline } from "./offline-state.js";

const log = bindCapability("ui:log");

export function registerOfflineHttpClient(
    ctx,
    {
        owner,
        describe,
        request,
        project = (_path, payload) => payload,
        restoreRead,
    },
) {
    const outbox = ctx.capabilities.get("offline:outbox");
    if (!outbox) throw new Error("offline_delivery_unavailable");
    const assertDeliveryAccess = () => {
        if (
            ctx.capabilities.get("session:isOfflineValid")?.() !== true ||
            ctx.capabilities.get("offline:accessPolicy")?.allows() !== true
        )
            throw new Error("offline_delivery_unavailable");
    };
    const read = createOfflineReadCache({ signal: ctx.signal });
    function rememberAcknowledgedRead(operation, assertAccount) {
        assertAccount();
        ctx.signal.throwIfAborted();
        const snapshot = describe(
            operation.path,
            operation.method,
        )?.readSnapshot;
        if (snapshot) read.set(operation.path, snapshot(operation));
    }
    const send = async (operation, signal = ctx.signal) => {
        const assertAccount = captureAccountGuard();
        const descriptor = describe(operation.path, operation.method);
        if (!descriptor?.write) throw new Error("invalid_offline_action");
        const body = operation.binary
            ? Uint8Array.from(atob(operation.body), (character) =>
                  character.charCodeAt(0),
              )
            : operation.body == null
              ? undefined
              : JSON.stringify(operation.body);
        const response = await request(operation.path, {
            method: operation.method,
            signal,
            headers: { "content-type": operation.contentType },
            body,
        });
        // Preserve delivery timing when rebuilding a response across the scoped action.
        const headers = {};
        for (const name of ["Retry-After", "RateLimit-Reset"]) {
            const value = response.headers?.get?.(name);
            if (value) headers[name] = value;
        }
        if (!response.ok) {
            let payload;
            try {
                payload = await response.json();
            } catch (error) {
                void log(
                    "error",
                    "[offline] delivery response could not be read",
                    {
                        component: owner,
                        operation: "readDeliveryResponse",
                        status: response.status,
                        errorName: error.name,
                    },
                );
                payload = { error: { code: "delivery_failed" } };
            }
            throw Object.assign(
                new Error(payload.error?.code ?? "delivery_failed"),
                { status: response.status, payload, headers },
            );
        }
        const result = {
            headers,
            status: response.status,
            payload: response.status === 204 ? null : await response.json(),
        };
        rememberAcknowledgedRead(operation, assertAccount);
        return result;
    };
    outbox.register(owner, (operation) => send(operation), ctx.signal);
    const actions = registerScopedUiActions(ctx, owner.replaceAll(".", ":"), {
        request: async ({
            path,
            options = {},
            assertAccount,
            onReadSource,
        }) => {
            assertAccount();
            const method = (options.method ?? "GET").toUpperCase();
            const descriptor = describe(path, method);
            // Guest credentials and undeclared actions always use the owning transport.
            if (
                !descriptor ||
                options.accessToken ||
                new Headers(options.headers).has("authorization")
            )
                return request(path, options);
            if (options.bufferOffline === false) {
                if (isOffline())
                    throw new Error("offline_operation_unavailable");
                const { bufferOffline: _bufferOffline, ...onlineOptions } =
                    options;
                const response = await request(path, onlineOptions);
                if (response.ok && descriptor.readSnapshot)
                    rememberAcknowledgedRead(
                        {
                            path,
                            method,
                            body:
                                typeof options.body === "string"
                                    ? JSON.parse(options.body)
                                    : options.body,
                        },
                        assertAccount,
                    );
                return response;
            }
            const pending = () => outbox.pending(owner);
            if (method === "GET") {
                let payload;
                onReadSource("shared");
                try {
                    payload = await read(
                        path,
                        async () => {
                            assertAccount();
                            onReadSource("live");
                            const response = await request(path, options);
                            if (!response.ok)
                                throw Object.assign(new Error("read_failed"), {
                                    response,
                                    status: response.status,
                                });
                            return response.json();
                        },
                        undefined,
                        false,
                        onReadSource,
                    );
                } catch (error) {
                    if (
                        error?.message !== "offline_read_unavailable" ||
                        !restoreRead
                    )
                        throw error;
                    payload = await restoreRead(path, await pending(), (key) =>
                        read(key, () => {
                            throw error;
                        }),
                    );
                    if (payload === undefined) throw error;
                    onReadSource("cached");
                }
                return Response.json(
                    await project(path, payload, await pending(), ctx),
                );
            }
            if (isOffline()) assertDeliveryAccess();
            const id = crypto.randomUUID();
            let body = options.body == null ? null : options.body;
            if (descriptor.binary) {
                const bytes = new Uint8Array(
                    body instanceof Blob ? await body.arrayBuffer() : body,
                );
                assertAccount();
                if (bytes.byteLength > 350_000) {
                    // Large media may still be sent online, but cannot fit the bounded queue.
                    if (isOffline()) throw new Error("offline_outbox_full");
                    if ((await pending()).length) {
                        assertAccount();
                        await outbox.flush();
                        if ((await pending()).length)
                            throw new Error("offline_delivery_pending");
                    }
                    assertAccount();
                    return request(path, options);
                }
                body = btoa(
                    Array.from(bytes, (value) =>
                        String.fromCharCode(value),
                    ).join(""),
                );
            } else if (typeof body === "string") body = JSON.parse(body);
            if (descriptor.create)
                body = { ...body, operationId: body?.operationId ?? id };
            const contentType =
                new Headers(options.headers).get("content-type") ??
                "application/json";
            if (!descriptor.create) {
                const last = (await pending()).at(-1);
                if (
                    last?.payload.path === path &&
                    last.payload.method === method &&
                    last.payload.binary === Boolean(descriptor.binary) &&
                    last.payload.contentType === contentType &&
                    JSON.stringify(last.payload.body) === JSON.stringify(body)
                ) {
                    assertAccount();
                    assertDeliveryAccess();
                    return Response.json({ queued: true, data: null });
                }
            }
            const operation = {
                path,
                method,
                body,
                binary: Boolean(descriptor.binary),
                contentType,
                createdAt: new Date().toISOString(),
            };
            assertAccount();
            const result = await deliverOrQueue(
                ctx,
                owner,
                body?.operationId ?? id,
                operation,
                () => send(operation, options.signal),
                { signal: options.signal },
            );
            assertAccount();
            if (!result?.queued)
                return result.status === 204
                    ? new Response(null, { status: 204 })
                    : Response.json(result.payload, {
                          status: result.status,
                          headers: result.headers,
                      });
            void recordQueuedActivity(ctx, {
                id: body?.operationId ?? id,
                type: owner,
                occurredAt: operation.createdAt,
                meta: { action: method.toLowerCase() },
            });
            return Response.json(
                {
                    queued: true,
                    data: descriptor.optimistic?.(operation, ctx) ?? null,
                },
                { status: 202 },
            );
        },
    });
    const scopedRequest = async (path, options = {}) => {
        options.signal?.throwIfAborted();
        const assertIdentity = captureAccountGuard();
        const assertAccount = () => {
            options.signal?.throwIfAborted();
            assertIdentity();
        };
        let response;
        let source;
        try {
            response = await actions.request({
                signal: options.signal,
                path,
                options,
                assertAccount,
                onReadSource: (value) => {
                    source = value;
                },
            });
        } catch (error) {
            assertAccount();
            if (error.response) response = error.response;
            else if (error.status && error.payload)
                response = Response.json(error.payload, {
                    status: error.status,
                    headers: error.headers,
                });
            else throw error;
        }
        assertAccount();
        if (!source || response.status === 0) return response;
        const headers = new Headers(response.headers);
        headers.set("x-cognis-read-source", source);
        return new Response(response.clone().body, {
            status: response.status,
            statusText: response.statusText,
            headers,
        });
    };
    scopedRequest.hasCachedRead = read.has;
    return scopedRequest;
}
