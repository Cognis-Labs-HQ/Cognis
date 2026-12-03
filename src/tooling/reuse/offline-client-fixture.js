import { webcrypto } from "node:crypto";
import { createOfflineOutbox } from "../../ui/reuse/offline-outbox.js";
import { registerScopedUiActions } from "../../ui/reuse/scoped-actions.js";
import { uiCtx } from "../../ui/reuse/ui-ctx.js";
import { loadTestModule } from "./test-module.ts";

/** Exercise component clients against the public host delivery/cache contracts. */
export function createOfflineClientFixture(send, { window, withLock } = {}) {
    let disconnected = false;
    let cacheGeneration = 0;
    let actor = {
        account: "learner",
        instance: "instance:learner",
        session: "fixture-token",
    };
    const values = new Map();
    const logs = [];
    const log = (...entry) => logs.push(entry);
    const capabilities = new Map([
        ["ui:scopedActions", registerScopedUiActions],
        ["ui:log", log],
        ["session:isOfflineValid", () => true],
        ["offline:accessPolicy", { allows: () => true }],
    ]);
    const controller = new AbortController();
    const state = {
        isOffline: () => disconnected,
        offlineEnabled: () => true,
        offlineCacheGeneration: () => cacheGeneration,
    };
    const outbox = createOfflineOutbox({
        identity: () => actor,
        enabled: () => true,
        offline: state.isOffline,
        allowed: () => true,
        storage: () => ({
            getItem: (key) => values.get(key) ?? null,
            setItem: (key, value) => values.set(key, value),
        }),
        withLock:
            withLock ?? ((operation) => Promise.resolve().then(operation)),
        withDeliveryLock: (operation) => Promise.resolve().then(operation),
        log,
    });
    capabilities.set("offline:outbox", outbox);
    capabilities.set("offline:state", state);
    const ctx = {
        signal: controller.signal,
        registerFlow(id, stages) {
            const dispose = uiCtx.registerFlow(id, stages);
            controller.signal.addEventListener("abort", dispose, {
                once: true,
            });
            return dispose;
        },
        extendFlow(id, stage, hook, handler) {
            const added = uiCtx.extendFlow(id, stage, hook, handler);
            if (added)
                controller.signal.addEventListener(
                    "abort",
                    () => uiCtx.removeFlowHook(id, stage, hook.id),
                    { once: true },
                );
            return added;
        },
        runFlow: uiCtx.runFlow,
        removeFlowHook: uiCtx.removeFlowHook,
        capabilities: {
            get: (id) => capabilities.get(id) ?? uiCtx.capabilities.get(id),
            contribute(id, value) {
                if (capabilities.has(id)) return false;
                capabilities.set(id, value);
                return true;
            },
            remove(id, value) {
                return (
                    capabilities.get(id) === value && capabilities.delete(id)
                );
            },
        },
    };
    const dependency = {
        "./capabilities.js": { bindCapability: () => log },
        "./offline-state.js": state,
        "./offline-policy.js": { offlinePolicy: { allows: () => true } },
    };
    const globals = {
        ...(window ? { window } : {}),
        crypto: webcrypto,
        AbortSignal,
        structuredClone,
        Response,
        Headers,
        Blob,
        Uint8Array,
        atob,
        btoa,
        localStorage: {
            getItem: (key) =>
                key === "cognis_account"
                    ? actor.account
                    : key === "cognis_access_token"
                      ? actor.session
                      : null,
        },
    };
    const guard = loadTestModule(
        new URL("../../ui/reuse/offline-identity.js", import.meta.url),
        {},
        globals,
    );
    dependency["./offline-identity.js"] = guard;
    const delivery = loadTestModule(
        new URL("../../ui/reuse/offline-delivery.js", import.meta.url),
        dependency,
        globals,
    );
    const cache = loadTestModule(
        new URL("../../ui/reuse/offline-read-cache.js", import.meta.url),
        dependency,
        globals,
    );
    const http = loadTestModule(
        new URL("../../ui/reuse/offline-http-client.js", import.meta.url),
        {
            "./capabilities.js": { bindCapability: () => log },
            "./offline-read-cache.js": cache,
            "./offline-delivery.js": delivery,
            "./scoped-actions.js": { registerScopedUiActions },
            "./offline-state.js": state,
            "./offline-identity.js": guard,
        },
        globals,
    );
    const snapshots = loadTestModule(
        new URL("../../ui/reuse/offline-snapshot.js", import.meta.url),
        {
            "./capabilities.js": { bindCapability: () => log },
            "./offline-state.js": state,
        },
        globals,
    );
    return {
        logs,
        values,
        invalidateCache: () => {
            cacheGeneration++;
        },
        changeAccount: (account, session = "new-token") => {
            actor = { account, instance: `instance:${account}`, session };
        },
        controller,
        ctx,
        outbox,
        imports: {
            "/static/reuse/capabilities.js": { bindCapability: () => log },
            "/static/reuse/offline-snapshot.js": snapshots,
            "/static/reuse/offline-identity.js": guard,
            "/static/reuse/offline-http-client.js": http,
            "/static/reuse/ui-ctx.js": { uiCtx: ctx },
            "/static/reuse/api-client.js": { apiFetch: send },
            "/static/reuse/offline-state.js": state,
            "/static/reuse/offline-delivery.js": delivery,
            "/static/reuse/offline-read-cache.js": cache,
        },
        globals,
        disconnect: () => {
            disconnected = true;
        },
        reconnect: () => {
            disconnected = false;
        },
    };
}
