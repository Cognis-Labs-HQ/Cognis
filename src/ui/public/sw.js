/* Public assets only. API requests and authenticated documents stay network-only. */
const CACHE_VERSION = "v16";
const pendingLogs = [];
async function log(level, message, meta = {}) {
    if (level) pendingLogs.push({ level, message, meta: meta });
    if (pendingLogs.length > 64) pendingLogs.shift();
    const clients = await self.clients.matchAll({ type: "window" });
    const client = clients.find((entry) => entry.focused) ?? clients[0];
    if (!client) return;
    for (const entry of pendingLogs.splice(0))
        client.postMessage({ type: "COGNIS_LOG", entry });
}

const CACHE_PREFIX = "cognis-offline-";
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;
const RUNTIME_CACHE_NAME = `${CACHE_NAME}-runtime`;
const CONTROL_CACHE_NAME = `${CACHE_NAME}-control`;
const SHELL_URL = "/static/pages/offline.html";
const CATALOG_URL = "/__cognis_offline_catalog__";
const REQUIREMENTS_URL = "/__cognis_offline_requirements__";
const ACCESS_URL = "/__cognis_offline_access__";
const PREFERENCE_URL = "/__cognis_offline_preference__";
const IMMUTABLE_ASSET =
    /^\/assets\/(?:chunks\/|media\/)?[^/]+-[A-Z0-9]{8}\.(?:js|css|svg|png|webp|xml|ttf)$/;

async function offlineEnabled() {
    const cache = await caches.open(CONTROL_CACHE_NAME);
    const preference = await cache.match(PREFERENCE_URL);
    if (!preference || (await preference.json()).enabled !== true) return false;
    const requirements = await cache.match(REQUIREMENTS_URL);
    if (!requirements) return false;
    if (!(await requirements.json()).length) return true;
    const access = await cache.match(ACCESS_URL);
    return Boolean(access && (await access.json()).allowed === true);
}

let catalogPromise;
let catalogGeneration = 0;

function fetchAvailable(request, options = {}) {
    const timeout = AbortSignal.timeout(4000);
    const signal = request.signal
        ? AbortSignal.any([request.signal, timeout])
        : timeout;
    return fetch(request, { ...options, signal });
}

function cacheable(response) {
    return (
        response?.status === 200 &&
        !response.redirected &&
        !/private|no-store/i.test(response.headers.get("cache-control") ?? "")
    );
}

async function catalog() {
    if (!catalogPromise) {
        catalogPromise = (async () => {
            const cache = await caches.open(CONTROL_CACHE_NAME);
            const response = await cache.match(CATALOG_URL);
            return response ? response.json() : [];
        })().catch((error) => {
            catalogPromise = null;
            throw error;
        });
    }
    return catalogPromise;
}

function assetKey(request) {
    const url = new URL(
        typeof request === "string" ? request : request.url,
        self.location.origin,
    );
    if (
        !url.pathname.startsWith("/static/modules/") ||
        url.searchParams.has("revision")
    ) {
        url.searchParams.delete("v");
    }
    return url.href;
}

function routeAssets(route) {
    return [
        ...new Set([
            route.scriptUrl,
            ...(route.stylesheets ?? []),
            ...(route.capabilityScripts ?? []),
            ...(route.offline?.assets ?? []),
        ]),
    ].filter(
        (asset) =>
            typeof asset === "string" &&
            (asset.startsWith("/static/") || asset.startsWith("/assets/")),
    );
}

const QUOTA_RETRY_MS = 60_000;
const blockedControls = new Map();
let pressureReported = false;
let estimateUnavailable = false;
let assetWritesPausedUntil = 0;

// Keep optional public files separate from the boot manifest, module revisions
// and policy records. Cache.keys() returns insertion order across worker restarts.
const MAX_RUNTIME_FILES = 128;
const MAX_RUNTIME_BYTES = 1024 * 1024;
const CONTROL_RESERVE = 4 * MAX_RUNTIME_BYTES;
let runtimeWrite = Promise.resolve();

async function hasHeadroom() {
    const storage = self.navigator?.storage;
    if (estimateUnavailable || !storage?.estimate) return true;
    try {
        const { quota, usage } = await storage.estimate();
        return (
            !Number.isFinite(quota - usage) ||
            quota - usage > CONTROL_RESERVE + MAX_RUNTIME_BYTES
        );
    } catch (error) {
        estimateUnavailable = true;
        await log("info", "offline_storage_estimate_unavailable", {
            component: "core",
            operation: "estimateStorage",
            errorName: error?.name,
        });
        // Enforce the entry and body limits in storeRuntime without an estimate.
        return true;
    }
}

async function trimRuntime(keep, except, routes) {
    const cache = await caches.open(RUNTIME_CACHE_NAME);
    const entries = await cache.keys();
    if (entries.length <= keep) return false;
    const protectedKeys = new Set(routes.flatMap(routeAssets).map(assetKey));
    let count = entries.length;
    for (const request of entries) {
        if (count <= keep) break;
        if (
            request.url !== except &&
            !protectedKeys.has(request.url) &&
            (await cache.delete(request))
        )
            count--;
    }
    return count < entries.length;
}

async function fitsRuntime(response) {
    if (Number(response.headers.get("content-length")) > MAX_RUNTIME_BYTES)
        return false;
    const reader = response.clone().body?.getReader();
    if (!reader) return true;
    let size = 0;
    while (true) {
        const { done, value } = await reader.read();
        if (done) return true;
        size += value.byteLength;
        if (size > MAX_RUNTIME_BYTES) {
            void reader.cancel();
            return false;
        }
    }
}

function storeRuntime(cache, key, response) {
    const write = async () => {
        if (
            Date.now() < assetWritesPausedUntil ||
            !(await fitsRuntime(response))
        ) {
            void response.body?.cancel();
            return;
        }
        const routes = await catalog();
        if (!(await hasHeadroom())) {
            assetWritesPausedUntil = Date.now() + QUOTA_RETRY_MS;
            await trimRuntime(0, key, routes);
            return;
        }
        // Earlier queued writes may have evicted or replaced the original hit.
        const previous = await cache.match(key);
        if (!previous) {
            const entries = await cache.keys();
            if (
                entries.length >= MAX_RUNTIME_FILES &&
                !(await trimRuntime(MAX_RUNTIME_FILES - 1, key, routes))
            )
                return;
        }
        await replacePublicAsset(cache, key, response, previous);
    };
    runtimeWrite = runtimeWrite.then(write, write);
    return runtimeWrite;
}

async function reclaimSpace(routes, generation, except) {
    assetWritesPausedUntil = Date.now() + QUOTA_RETRY_MS;
    if (generation !== catalogGeneration) return false;
    if (await trimRuntime(0, except, routes)) return true;
    return pruneModules(routes, generation);
}

// Only activation can leave older generations containing protected assets.
// Never touch a newer worker's staging caches or another worker's controls.
async function retainedCaches() {
    return (await caches.keys()).reverse().filter((name) => {
        const version = /^cognis-offline-v(\d+)(?:-runtime)?$/.exec(name);
        return version && Number(version[1]) < Number(CACHE_VERSION.slice(1));
    });
}

async function pruneModules(routes, generation, includeRetained = false) {
    const cache = await caches.open(CACHE_NAME);
    const allowed = new Set(routes.flatMap(routeAssets).map(assetKey));
    let removed = false;
    for (const request of await cache.keys()) {
        if (generation !== catalogGeneration) break;
        if (
            new URL(request.url).pathname.startsWith("/static/modules/") &&
            !allowed.has(request.url)
        )
            removed = (await cache.delete(request)) || removed;
    }
    if (includeRetained) {
        for (const name of await retainedCaches()) {
            const prior = await caches.open(name);
            for (const request of await prior.keys()) {
                if (generation !== catalogGeneration) return removed;
                if (!allowed.has(assetKey(request)))
                    await prior.delete(request);
            }
            if (!(await prior.keys()).length) await caches.delete(name);
        }
    }
    return removed;
}

// Cache Storage can require space for a second copy even on replacement.
// Keep reads available, and back off only the control that actually failed.
async function writeControl(
    cache,
    key,
    value,
    routes,
    generation = catalogGeneration,
) {
    const body = JSON.stringify(value);
    const previous = await cache.match(key);
    if (previous && (await previous.text()) === body) return;
    const blocked = blockedControls.get(key);
    const put = () => cache.put(key, Response.json(value));
    try {
        if (blocked && Date.now() < blocked.until) throw blocked.error;
        try {
            await put();
        } catch (error) {
            if (error?.name !== "QuotaExceededError") throw error;
            if (!(await reclaimSpace(routes ?? (await catalog()), generation)))
                throw error;
            if (routes && generation !== catalogGeneration) return;
            await put();
        }
        blockedControls.delete(key);
        if (!blockedControls.size && Date.now() >= assetWritesPausedUntil)
            pressureReported = false;
    } catch (error) {
        if (
            error?.name === "QuotaExceededError" &&
            (!blocked || Date.now() >= blocked.until)
        )
            blockedControls.set(key, {
                error,
                until: Date.now() + QUOTA_RETRY_MS,
            });
        // Missing requirements deny navigation if an updated guard cannot be saved.
        if (key === REQUIREMENTS_URL) await cache.delete(REQUIREMENTS_URL);
        throw error;
    }
}

async function refreshCatalog(waitUntil) {
    const generation = ++catalogGeneration;
    const response = await fetchAvailable("/api/v1/ui/offline-routes", {
        credentials: "omit",
        cache: "no-store",
    });
    if (!response.ok) throw new Error("offline_catalog_unavailable");
    const payload = await response.json();
    const routes = (payload.data ?? []).filter(
        (route) =>
            route.public === true && Array.isArray(route.offline?.assets),
    );
    if (generation !== catalogGeneration) return [];
    const control = await caches.open(CONTROL_CACHE_NAME);
    await writeControl(
        control,
        REQUIREMENTS_URL,
        payload.offlineGuards,
        routes,
        generation,
    );
    if (generation !== catalogGeneration) return [];
    await writeControl(control, CATALOG_URL, routes, routes, generation);
    if (generation !== catalogGeneration) return [];
    catalogPromise = Promise.resolve(routes);
    const cleanup = pruneModules(routes, generation, Boolean(waitUntil));
    if (waitUntil) waitUntil(cleanup);
    else await cleanup;
    return routes;
}

let connectionProbe;
let connectionUnavailable = false;
async function announceOffline() {
    if (connectionUnavailable) return;
    connectionProbe ??= fetchAvailable(
        new Request(`${self.location.origin}/api/v1/system/healthcheck`),
        { cache: "no-store" },
    )
        .then(
            (response) => [502, 503, 504].includes(response.status),
            () => true,
        )
        .finally(() => {
            connectionProbe = null;
        });
    if (!(await connectionProbe)) return;
    connectionUnavailable = true;
    for (const client of await self.clients.matchAll()) {
        client.postMessage({ type: "COGNIS_OFFLINE" });
    }
}

self.addEventListener("install", (event) => {
    event.waitUntil(
        (async () => {
            const response = await fetchAvailable(
                "/static/offline-manifest.json",
                {
                    cache: "no-store",
                    credentials: "omit",
                },
            );
            if (!response.ok)
                throw new Error("offline_boot_manifest_unavailable");
            const assets = await response.json();
            const existing = await caches.keys();
            const cache = await caches.open(CACHE_NAME);
            const previousCaches = await Promise.all(
                existing
                    .filter(
                        (name) =>
                            name.startsWith(CACHE_PREFIX) &&
                            !name.endsWith("-control"),
                    )
                    .map((name) => caches.open(name)),
            );
            const bootAssets = [
                ...new Set([
                    SHELL_URL,
                    "/manifest.webmanifest",
                    "/static/assets/icons/cognis-icon-192.png",
                    "/static/assets/icons/cognis-icon-384.png",
                    "/static/assets/icons/cognis-icon-512.png",
                    "/static/assets/icons/cognis-header-512.png",
                    ...assets,
                ]),
            ];
            let nextAsset = 0;
            let stopped = false;
            try {
                const results = await Promise.allSettled(
                    Array.from(
                        { length: Math.min(4, bootAssets.length) },
                        async () => {
                            while (!stopped && nextAsset < bootAssets.length) {
                                const asset = bootAssets[nextAsset++];
                                let retained;
                                if (
                                    IMMUTABLE_ASSET.test(
                                        new URL(asset, self.location.origin)
                                            .pathname,
                                    )
                                ) {
                                    for (const previous of previousCaches) {
                                        const response = await previous.match(
                                            assetKey(asset),
                                        );
                                        if (cacheable(response)) {
                                            retained = response;
                                            break;
                                        }
                                    }
                                }
                                const resource =
                                    retained ??
                                    (await fetchAvailable(asset, {
                                        credentials: "omit",
                                        cache: "reload",
                                    }));
                                // Built-in component templates can have alternate
                                // URLs or belong to a component that is unavailable.
                                if (
                                    resource.status === 404 &&
                                    /^\/static\/(?:adapters|gateways)\/.+\.html$/.test(
                                        new URL(asset, self.location.origin)
                                            .pathname,
                                    )
                                )
                                    continue;
                                if (!cacheable(resource))
                                    throw new Error(
                                        `offline_boot_asset_unavailable: ${asset} (HTTP ${resource.status})`,
                                    );
                                try {
                                    await cache.put(asset, resource);
                                } catch (error) {
                                    stopped = true;
                                    throw error;
                                }
                            }
                        },
                    ),
                );
                const failed = results.find(
                    (result) => result.status === "rejected",
                );
                if (failed) throw failed.reason;
                // A positive receipt lets opt-out work by deletion even at quota.
                const control = await caches.open(CONTROL_CACHE_NAME);
                if (!(await control.match(CATALOG_URL)))
                    await writeControl(control, PREFERENCE_URL, {
                        enabled: true,
                    });
                await refreshCatalog();
            } catch (error) {
                // A partial build must not fill storage or displace the active worker.
                for (const name of [
                    CACHE_NAME,
                    CONTROL_CACHE_NAME,
                    RUNTIME_CACHE_NAME,
                ])
                    if (!existing.includes(name)) await caches.delete(name);
                throw error;
            }
        })(),
    );
});

// Carry complete public responses into the new generation before retiring old
// storage. Controls and module access receipts always come from the new worker.
async function preservePublicAssets() {
    const destination = await caches.open(CACHE_NAME);
    const routes = await catalog();
    const allowedModules = new Set(routes.flatMap(routeAssets).map(assetKey));
    const preserved = new Set();
    for (const name of (await caches.keys()).reverse()) {
        if (
            !name.startsWith(CACHE_PREFIX) ||
            name === CACHE_NAME ||
            name === RUNTIME_CACHE_NAME ||
            name === CONTROL_CACHE_NAME
        )
            continue;
        if (!name.endsWith("-control")) {
            const source = await caches.open(name);
            const entries = await source.keys();
            const retained = new Set();
            for (const request of entries) {
                const url = new URL(request.url);
                const key = assetKey(request);
                const protectedAsset = allowedModules.has(key);
                if (
                    preserved.has(key) ||
                    url.origin !== self.location.origin ||
                    (!/^\/(?:static|assets)\//.test(url.pathname) &&
                        url.pathname !== "/manifest.webmanifest") ||
                    (url.pathname.startsWith("/static/modules/") &&
                        !protectedAsset)
                )
                    continue;
                // Installation already populated every hashed output in this
                // build. Copying retired bundles accumulates every past release.
                if (IMMUTABLE_ASSET.test(url.pathname) && !protectedAsset)
                    continue;
                if (await destination.match(key)) continue;
                const response = await source.match(request);
                if (!cacheable(response)) continue;
                try {
                    if (protectedAsset) {
                        try {
                            await destination.put(key, response.clone());
                        } catch (error) {
                            if (error?.name !== "QuotaExceededError")
                                throw error;
                            await reclaimSpace(routes, catalogGeneration);
                            await destination.put(key, response);
                        }
                    } else {
                        const runtime = await caches.open(RUNTIME_CACHE_NAME);
                        if (!(await runtime.match(request)))
                            await storeRuntime(runtime, request.url, response);
                    }
                } catch (error) {
                    if (error?.name !== "QuotaExceededError") throw error;
                    assetWritesPausedUntil = Date.now() + QUOTA_RETRY_MS;
                    if (protectedAsset) {
                        retained.add(request);
                        preserved.add(key);
                    }
                }
            }
            if (retained.size) {
                for (const entry of entries)
                    if (!retained.has(entry)) await source.delete(entry);
                continue;
            }
        }
        await caches.delete(name);
    }
}

self.addEventListener("activate", (event) => {
    event.waitUntil(
        (async () => {
            await preservePublicAssets();
            await self.clients.claim();
        })(),
    );
});

let policyWrite = Promise.resolve();

self.addEventListener("message", (event) => {
    const reply = event.ports?.[0];
    const task = (async () => {
        if (event.data?.type === "COGNIS_FLUSH_LOGS") {
            await log();
            return null;
        }
        if (event.data?.type === "COGNIS_OFFLINE_REQUIREMENTS") {
            const response = await (
                await caches.open(CONTROL_CACHE_NAME)
            ).match(REQUIREMENTS_URL);
            if (!response) throw new Error("offline_requirements_unavailable");
            return response.json();
        }
        const access = event.data?.type === "COGNIS_OFFLINE_ACCESS";
        if (access || event.data?.type === "COGNIS_OFFLINE_PREFERENCE") {
            const key = access ? ACCESS_URL : PREFERENCE_URL;
            const enabled = access
                ? event.data.allowed === true
                : event.data.enabled !== false;
            policyWrite = policyWrite
                .catch(() => {})
                .then(async () => {
                    const cache = await caches.open(CONTROL_CACHE_NAME);
                    if (!enabled) return cache.delete(key);
                    await writeControl(
                        cache,
                        key,
                        access ? { allowed: true } : { enabled: true },
                    );
                });
            await policyWrite;
            return null;
        }
        if (event.data?.type === "COGNIS_OFFLINE_ROUTES") {
            if (!(await offlineEnabled())) return [];
            const cache = await caches.open(CACHE_NAME);
            const routes = await catalog();
            return Promise.all(
                routes.map(async (route) => ({
                    ...route,
                    offlineAvailable: (
                        await Promise.all(
                            routeAssets(route).map((asset) =>
                                matchPublicAsset(cache, assetKey(asset)),
                            ),
                        )
                    ).every(Boolean),
                })),
            );
        }
        if (event.data?.type === "COGNIS_INVALIDATE_OFFLINE_ROUTES") {
            catalogGeneration += 1;
            catalogPromise = Promise.resolve([]);
            const generation = catalogGeneration;
            const control = await caches.open(CONTROL_CACHE_NAME);
            await control.delete(CATALOG_URL);
            // Order revocation after any older policy write.
            policyWrite = policyWrite
                .catch(() => {})
                .then(() => control.delete(ACCESS_URL));
            await policyWrite;
            event.waitUntil(pruneModules([], generation, true));
            return [];
        }
        if (event.data?.type === "COGNIS_REFRESH_OFFLINE_ROUTES") {
            connectionUnavailable = false;
            return refreshCatalog((task) => event.waitUntil(task));
        }
        return null;
    })();
    event.waitUntil(
        task
            .then((result) => reply?.postMessage({ result }))
            .catch(async (error) => {
                const storagePressure = error?.name === "QuotaExceededError";
                reply?.postMessage({
                    error: "offline_catalog_unavailable",
                    storagePressure,
                });
                if (storagePressure) {
                    if (pressureReported) return;
                    pressureReported = true;
                }
                await log(
                    storagePressure ? "warn" : "error",
                    "offline_catalog_operation_failed",
                    {
                        component: "core",
                        operation: "offlineCatalog",
                        errorName: error?.name,
                    },
                );
            }),
    );
});

// Compare complete bodies before replacing a known-good response. Cache.put is
// atomic: truncated downloads and failed writes leave the previous entry intact.
async function replacePublicAsset(cache, key, response, previous) {
    if (previous) {
        const priorModified = Date.parse(
            previous.headers.get("last-modified") ?? "",
        );
        const nextModified = Date.parse(
            response.headers.get("last-modified") ?? "",
        );
        if (
            Number.isFinite(priorModified) &&
            Number.isFinite(nextModified) &&
            nextModified < priorModified
        )
            return;
        const next = new Uint8Array(await response.clone().arrayBuffer());
        const prior = new Uint8Array(await previous.clone().arrayBuffer());
        if (
            next.length === prior.length &&
            next.every((byte, index) => byte === prior[index])
        )
            return;
    }
    try {
        await cache.put(key, response.clone());
    } catch (error) {
        if (error?.name !== "QuotaExceededError") throw error;
        const generation = catalogGeneration;
        if (
            !(await reclaimSpace(await catalog(), generation, key)) ||
            generation !== catalogGeneration
        )
            throw error;
        await cache.put(key, response);
    }
    if (!blockedControls.size && Date.now() >= assetWritesPausedUntil)
        pressureReported = false;
}

async function lookupAsset(cache, key) {
    const cached = await cache.match(key);
    if (!cached) {
        for (const name of await retainedCaches()) {
            const prior = await caches.open(name);
            const response = await prior.match(key);
            if (response) return { cache: prior, cached: response };
        }
    }
    return { cache, cached };
}

async function matchPublicAsset(cache, key) {
    return (
        (await lookupAsset(cache, key)).cached ??
        (await caches.open(RUNTIME_CACHE_NAME)).match(key)
    );
}

// Revalidate ordinary mutable assets on demand, at most once per minute.
// Bound metadata and coalesce overlapping reads; failed refreshes retain the snapshot.
const assetRefreshes = new Map();
const ASSET_REFRESH_INTERVAL = 60_000;
const MAX_ASSET_REFRESHES = 256;
const assetLoads = new Map();

async function waitForCatalog(pending, signal) {
    if (!signal) return (await pending).clone();
    return new Promise((resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
        pending
            .then((response) => response.clone())
            .then(resolve, reject)
            .finally(() => signal.removeEventListener("abort", abort));
        if (signal.aborted) abort();
    });
}

async function assetResponse(request, moduleAsset, event) {
    if (request.headers?.has("range"))
        return fetch(request, { cache: "no-store" });
    const control = await caches.open(CONTROL_CACHE_NAME);
    const preference = await control.match(PREFERENCE_URL);
    if (!preference || (await preference.json()).enabled !== true)
        return fetch(request);
    const generation = catalogGeneration;
    if (request.headers?.has("authorization")) return fetch(request);
    const parameters = new URL(request.url).searchParams;
    if ([...parameters.keys()].some((key) => !["v", "revision"].includes(key)))
        return fetch(request);
    const cacheKey = assetKey(request);
    let { cache, cached } = await lookupAsset(
        await caches.open(CACHE_NAME),
        cacheKey,
    );
    const optional = !cached && !moduleAsset;
    if (optional) {
        cache = await caches.open(RUNTIME_CACHE_NAME);
        cached = await cache.match(cacheKey);
    }
    // Only content-hashed production files are immutable, never arbitrary ?v= URLs.
    const immutable = IMMUTABLE_ASSET.test(new URL(request.url).pathname);
    if (cached && immutable) return cached;
    const mutableCatalog =
        !moduleAsset &&
        /\/languages\/[^/]+\/strings\.xml$/.test(new URL(request.url).pathname);
    if (mutableCatalog) request.signal?.throwIfAborted();
    const previousSnapshot = optional ? undefined : cached?.clone();
    let cacheWrite;
    const refresh = async () => {
        try {
            const response = await fetchAvailable(
                cached && !mutableCatalog
                    ? request
                    : new Request(request.url, { headers: request.headers }),
                moduleAsset
                    ? { cache: "no-store", credentials: "omit" }
                    : { cache: "no-cache", credentials: "omit" },
            );
            if ([502, 503, 504].includes(response.status))
                throw new Error("server_unavailable");
            if (
                [401, 403].includes(response.status) ||
                /private|no-store/i.test(
                    response.headers.get("cache-control") ?? "",
                )
            )
                event.waitUntil(cache.delete(cacheKey));
            if (mutableCatalog && cacheable(response))
                await response.clone().arrayBuffer();
            if (
                Date.now() >= assetWritesPausedUntil &&
                cacheable(response) &&
                (!moduleAsset ||
                    (generation === catalogGeneration &&
                        parameters.has("revision") &&
                        response.headers.get("x-cognis-module-revision") ===
                            parameters.get("revision")))
            ) {
                const store = optional ? storeRuntime : replacePublicAsset;
                cacheWrite = store(
                    cache,
                    cacheKey,
                    response.clone(),
                    previousSnapshot,
                ).catch((error) => {
                    if (error?.name === "QuotaExceededError") {
                        assetWritesPausedUntil = Date.now() + QUOTA_RETRY_MS;
                        if (pressureReported) return;
                        pressureReported = true;
                        return log("warn", "public_asset_cache_paused", {
                            component: "core",
                            operation: "cachePublicAsset",
                            errorName: error.name,
                        });
                    }
                    return log("error", "public_asset_cache_write_failed", {
                        component: "core",
                        operation: "cachePublicAsset",
                        errorName: error?.name,
                    });
                });
                event.waitUntil(cacheWrite);
            }
            return response;
        } catch (error) {
            if (request.signal?.aborted && !mutableCatalog) throw error;
            if (!cached) await announceOffline();
            if (cached && (!moduleAsset || generation === catalogGeneration)) {
                event.waitUntil(
                    log("info", "cached_public_asset_retained", {
                        component: "core",
                        operation: "loadPublicAsset",
                        errorName: error?.name,
                    }),
                );
                return cached;
            }
            throw error;
        }
    };
    if (
        !cached ||
        mutableCatalog ||
        request.cache === "reload" ||
        request.cache === "no-cache"
    ) {
        const loadKey = JSON.stringify([
            cacheKey,
            generation,
            [...(request.headers ?? [])],
        ]);
        let pending = assetLoads.get(loadKey);
        if (!pending) {
            if (assetLoads.size >= MAX_ASSET_REFRESHES)
                return mutableCatalog
                    ? waitForCatalog(refresh(), request.signal)
                    : refresh();
            pending = refresh();
            assetLoads.set(loadKey, pending);
            const release = () => {
                if (assetLoads.get(loadKey) === pending)
                    assetLoads.delete(loadKey);
            };
            event.waitUntil(
                pending
                    .then(() => cacheWrite)
                    .then(() => {
                        if (
                            !assetRefreshes.has(cacheKey) &&
                            assetRefreshes.size < MAX_ASSET_REFRESHES
                        )
                            assetRefreshes.set(cacheKey, {
                                at: Date.now(),
                                pending: false,
                            });
                    })
                    .finally(release)
                    .catch((error) => {
                        return log("error", "shared_public_asset_load_failed", {
                            component: "core",
                            operation: "loadPublicAsset",
                            errorName: error?.name,
                        });
                    }),
            );
        }
        return mutableCatalog
            ? waitForCatalog(pending, request.signal)
            : (await pending).clone();
    }
    const previous = assetRefreshes.get(cacheKey);
    if (
        !previous ||
        (!previous.pending &&
            Date.now() - previous.at >= ASSET_REFRESH_INTERVAL)
    ) {
        if (assetRefreshes.size >= MAX_ASSET_REFRESHES) {
            const removable = [...assetRefreshes].find(
                ([, entry]) => !entry.pending,
            );
            if (removable) assetRefreshes.delete(removable[0]);
        }
        if (assetRefreshes.size < MAX_ASSET_REFRESHES || previous) {
            const entry = { at: Date.now(), pending: true };
            assetRefreshes.set(cacheKey, entry);
            event.waitUntil(
                refresh()
                    .catch((error) => {
                        return log("error", "public_asset_refresh_deferred", {
                            component: "core",
                            operation: "refreshPublicAsset",
                            errorName: error?.name,
                        });
                    })
                    .finally(() => {
                        entry.pending = false;
                    }),
            );
        }
    }
    return cached;
}

self.addEventListener("fetch", (event) => {
    const request = event.request;
    const url = new URL(request.url);
    if (
        request.method !== "GET" ||
        url.origin !== self.location.origin ||
        url.pathname.startsWith("/api/")
    )
        return;
    if (request.mode === "navigate") {
        event.respondWith(
            fetchAvailable(request)
                .then((response) => {
                    if ([502, 503, 504].includes(response.status))
                        throw new Error("server_unavailable");
                    return response;
                })
                .catch(async (error) => {
                    if (request.signal?.aborted) throw error;
                    if (!(await offlineEnabled())) throw error;
                    await announceOffline();
                    const cache = await caches.open(CACHE_NAME);
                    const shell = await cache.match(SHELL_URL);
                    if (shell) return shell;
                    throw error;
                }),
        );
        return;
    }
    if (url.pathname.startsWith("/static/modules/")) {
        event.respondWith(
            (async () => {
                const allowed = (await catalog()).some((route) =>
                    routeAssets(route).some(
                        (asset) => assetKey(asset) === assetKey(url.href),
                    ),
                );
                if (!allowed) return fetch(request, { cache: "no-store" });
                return assetResponse(request, true, event);
            })(),
        );
        return;
    }
    if (
        url.pathname.startsWith("/static/") ||
        url.pathname.startsWith("/assets/") ||
        url.pathname === "/manifest.webmanifest"
    ) {
        event.respondWith(assetResponse(request, false, event));
    }
});
