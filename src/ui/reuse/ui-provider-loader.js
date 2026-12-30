/**
 * Loads every active host browser capability provider before dependent UI mounts.
 *
 * Public exports:
 * - `ensureUiProvidersLoaded()` — imports capability providers before page mounts.
 * - `ensureNavbarPluginsLoaded()` — imports navbar plugins after shell rendering.
 * - `invalidateUiProviders()` — clears readiness so changed lifecycle state is reloaded.
 * - `invalidateNavbarPlugins()` — clears navbar readiness after lifecycle changes.
 *
 * @example
 * ```js
 * import { ensureUiProvidersLoaded } from '/static/reuse/ui-provider-loader.js';
 * await ensureUiProvidersLoaded();
 * const files = uiCtx.capabilities.get('files:uiClient');
 * ```
 */

import { offlinePolicy } from "./offline-policy.js";

import { apiFetch } from "./api-client.js";
import { uiCtx } from "./ui-ctx.js";
import { createProviderLifecycle } from "./provider-lifecycle.js";
import "./navbar-contributions.js";
import { createComponentRecovery } from "./component-recovery.js";

const lifecycleCapability = "ui:providerLifecycle";
const providerLifecycle =
    uiCtx.capabilities.get(lifecycleCapability) ??
    createProviderLifecycle({
        uiCtx,
        onFailure: createComponentRecovery(uiCtx),
    });
uiCtx.capabilities.contribute(lifecycleCapability, providerLifecycle);

let providersLoaded = false;
let providerIdentity;
let providersLoadPromise = null;
let navbarPluginsLoaded = false;
let navbarPluginsLoadPromise = null;

async function importCatalog(
    endpoint,
    { preload = false, retryFailed = false } = {},
) {
    const response = await apiFetch(endpoint);
    if (response.status === 401) {
        await providerLifecycle.reconcile([], endpoint);
        return false;
    }
    if (!response.ok) {
        throw new Error(
            `UI provider discovery failed with HTTP ${response.status}`,
        );
    }
    const payload = await response.json();
    const providers = Array.isArray(payload.data) ? payload.data : [];
    if (endpoint === "/api/v1/ui/capability-providers")
        offlinePolicy.configure(
            providers
                .map((provider) => provider.offlineAccessGuard)
                .filter(Boolean),
        );
    await providerLifecycle.reconcile(providers, endpoint, {
        preload,
        retryFailed,
    });
    return true;
}

/**
 * Loads active provider scripts and resolves only when their capabilities exist.
 *
 * @returns {Promise<void>}
 */
export async function ensureUiProvidersLoaded({ force = false } = {}) {
    if (force && providersLoadPromise) await providersLoadPromise;
    if (force) providersLoaded = false;
    if (typeof localStorage === "undefined") return;
    const identity =
        globalThis.localStorage?.getItem("cognis_access_token") ?? null;
    if (identity !== providerIdentity) providersLoaded = false;
    if (providersLoaded) return;
    if (providersLoadPromise) return providersLoadPromise;
    providerIdentity = identity;
    providersLoadPromise = (async () => {
        providersLoaded = await importCatalog(
            "/api/v1/ui/capability-providers",
            { preload: true, retryFailed: force },
        );
    })().finally(() => {
        providersLoadPromise = null;
    });
    return providersLoadPromise;
}

/**
 * Loads navbar behavior after the dashboard shell has rendered its targets.
 *
 * @returns {Promise<void>}
 */
export async function ensureNavbarPluginsLoaded() {
    if (uiCtx.capabilities.get("session:isGuest")?.() === true) return;
    if (navbarPluginsLoaded) return;
    if (navbarPluginsLoadPromise) return navbarPluginsLoadPromise;
    if (typeof localStorage === "undefined") return;
    if (!localStorage.getItem("cognis_access_token")) return;
    navbarPluginsLoadPromise = (async () => {
        await ensureUiProvidersLoaded();
        if (uiCtx.capabilities.get("session:isGuest")?.() === true) return;
        navbarPluginsLoaded = await importCatalog("/api/v1/ui/navbar-plugins");
    })().finally(() => {
        navbarPluginsLoadPromise = null;
    });
    return navbarPluginsLoadPromise;
}

/**
 * Invalidates provider readiness after component lifecycle changes.
 *
 * @returns {void}
 */
export function invalidateUiProviders() {
    providersLoaded = false;
}

/**
 * Invalidates navbar readiness after component lifecycle changes.
 *
 * @returns {void}
 */
export function invalidateNavbarPlugins() {
    navbarPluginsLoaded = false;
}

uiCtx.capabilities.contribute(
    "ui:ensureProvidersLoaded",
    ensureUiProvidersLoaded,
);
uiCtx.capabilities.contribute(
    "ui:ensureNavbarPluginsLoaded",
    ensureNavbarPluginsLoaded,
);
