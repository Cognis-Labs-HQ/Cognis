import {
    runBootstrapScope,
    type BootstrapDisposer,
} from "../ctx/bootstrap-scope.js";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { FlowApi } from "../ctx/types.js";

/** Host components may delegate only their own module integration namespaces. */
export interface ModuleNamespaceRequest {
    moduleId: string;
    kind: "apiRoute" | "ctxRegistration";
    id: string;
}

export type ModuleNamespacePolicy = (
    request: ModuleNamespaceRequest,
) => boolean;

export interface GatewayManifest {
    id: string;
    uuid?: string;
    name: string;
    version: string;
    description?: string;
    publisher?: string;
    /**
     * When true this gateway must successfully initialize before the server
     * starts accepting connections.
     */
    required?: boolean;
    /**
     * Gateway IDs that this gateway depends on. All listed IDs must be present
     * in the GatewayRegistry after the bootstrap phase.
     */
    requires?: string[];
    /**
     * When true, the gateway exposes a GET /api/v1/gateways/:id/adapters
     * endpoint and the admin UI will offer an adapters view for it.
     */
    hasAdapters?: boolean;
}

export interface GatewayEntry extends GatewayManifest {
    status: "active" | "disabled";
}

export class GatewayRegistry {
    private readonly bootstrapFailures = new Set<string>();

    /** Failed initialization is policy evidence, never executable authority. */
    hasBootstrapFailure(id: string): boolean {
        return this.bootstrapFailures.has(id);
    }

    markBootstrapFailure(id: string): void {
        this.bootstrapFailures.add(id);
    }

    clearBootstrapFailure(id: string): void {
        this.bootstrapFailures.delete(id);
    }

    private readonly transitions = new Map<string, Promise<boolean>>();
    private readonly bootstrapDisposers = new Map<
        string,
        BootstrapDisposer[]
    >();

    retainBootstrapDisposer(id: string, dispose: BootstrapDisposer): void {
        const disposers = this.bootstrapDisposers.get(id) ?? [];
        disposers.push(dispose);
        this.bootstrapDisposers.set(id, disposers);
    }

    private readonly gateways = new Map<string, GatewayEntry>();
    private readonly moduleNamespacePolicies = new Map<
        string,
        ModuleNamespacePolicy
    >();

    registerModuleNamespacePolicy(
        gatewayId: string,
        policy: ModuleNamespacePolicy,
    ): () => void {
        if (!this.gateways.has(gatewayId))
            throw new Error("gateway_not_registered");
        this.moduleNamespacePolicies.set(gatewayId, policy);
        return () => {
            if (this.moduleNamespacePolicies.get(gatewayId) === policy)
                this.moduleNamespacePolicies.delete(gatewayId);
        };
    }

    allowsModuleNamespace(
        request: ModuleNamespaceRequest,
        ownerGatewayId?: string,
    ): boolean {
        for (const [gatewayId, policy] of this.moduleNamespacePolicies) {
            if (
                (!ownerGatewayId || ownerGatewayId === gatewayId) &&
                this.gateways.get(gatewayId)?.status === "active" &&
                policy(request) === true
            )
                return true;
        }
        return false;
    }

    register(manifest: GatewayManifest): void {
        this.gateways.set(manifest.id, { ...manifest, status: "active" });
    }

    list(): GatewayEntry[] {
        return Array.from(this.gateways.values());
    }

    get(id: string): GatewayEntry | undefined {
        return this.gateways.get(id);
    }

    enable(id: string): Promise<boolean> {
        return this.transition(id, true);
    }

    disable(id: string): Promise<boolean> {
        return this.transition(id, false);
    }

    private async transition(id: string, enabled: boolean): Promise<boolean> {
        const previous = this.transitions.get(id);
        const operation = (async () => {
            if (previous) await previous;
            const entry = this.gateways.get(id);
            if (!entry) return false;
            const status = enabled ? "active" : "disabled";
            if (entry.status === status) return true;
            const disposers = this.bootstrapDisposers.get(id) ?? [];
            if (enabled) {
                const activated: BootstrapDisposer[] = [];
                try {
                    for (const dispose of disposers) {
                        activated.push(dispose);
                        await dispose.reactivate?.();
                    }
                    entry.status = status;
                } catch (error) {
                    await Promise.allSettled(
                        activated
                            .reverse()
                            .map((dispose) => Promise.resolve().then(dispose)),
                    );
                    throw error;
                }
            } else {
                entry.status = status;
                const failures: unknown[] = [];
                for (const dispose of [...disposers].reverse()) {
                    try {
                        await dispose();
                    } catch (error) {
                        failures.push(error);
                    }
                }
                if (failures.length)
                    throw new AggregateError(
                        failures,
                        "gateway_cleanup_failed",
                    );
            }
            return true;
        })();
        this.transitions.set(id, operation);
        try {
            return await operation;
        } finally {
            if (this.transitions.get(id) === operation)
                this.transitions.delete(id);
        }
    }

    patch(id: string, updates: Partial<GatewayManifest>): void {
        const entry = this.gateways.get(id);
        if (!entry) return;
        Object.assign(entry, updates);
    }

    assertRequiredInitialized(requiredIds: readonly string[]): void {
        for (const id of requiredIds) {
            if (!this.gateways.has(id) || this.hasBootstrapFailure(id)) {
                throw new Error(
                    `Required gateway "${id}" did not initialize successfully.`,
                );
            }
        }
    }
}

export type BootstrapLog = (
    level: "debug" | "info" | "warn" | "error",
    message: string,
    meta?: Record<string, unknown>,
) => void;

export class CapabilityStore {
    private readonly store = new Map<string, unknown>();

    contribute(key: string, value: unknown): void {
        this.store.set(key, value);
    }

    remove(key: string): boolean {
        return this.store.delete(key);
    }

    has(key: string): boolean {
        return this.store.has(key);
    }

    get<T>(key: string): T | undefined {
        return this.store.get(key) as T | undefined;
    }

    require<T>(key: string): T {
        if (!this.store.has(key)) {
            throw new Error(`Required capability "${key}" is not available.`);
        }
        return this.store.get(key) as T;
    }

    list(): string[] {
        return Array.from(this.store.keys()).sort();
    }
}

/**
 * Minimum context fields consumed by GatewayService.bootstrap(). The full
 * GatewayBootstrapContext in src/api/bootstrap/gateway.ts extends this with
 * API-specific fields (routeRegistry, uiRegistry, etc.) that individual
 * gateways consume but the orchestrator itself does not.
 */
export interface GatewayBootstrapBase {
    gatewayRegistry: GatewayRegistry;
    capabilities: CapabilityStore;
    adaptersRoot?: string;
    /**
     * Direct access to the platform flow API. Use `ctx.flow.exists()` and
     * `ctx.flow.extend()` to check for and inject stage hooks without
     * acquiring a Ctx capability handle or checking for its presence.
     *
     * @example
     * ```ts
     * if (ctx.flow.exists("construct-settings-ui")) {
     *     ctx.flow.extend("construct-settings-ui", "resolve-sections", {
     *         id: "my-gateway:settings-section",
     *     }, () => ({ sectionId: "my-section", scriptUrl: "/static/..." }));
     * }
     * ```
     */
    flow: FlowApi;
    log?: BootstrapLog;
}

type GatewayDirectoryManifest = {
    id?: string;
    uuid?: string;
    required?: boolean;
    requires?: string[];
};

/**
 * Discovers and bootstraps all gateways under a root directory, validates
 * cross-gateway dependencies, and exposes runtime registry management.
 * Analogous to ModuleService for the gateway subsystem.
 */
export class GatewayService {
    constructor(private readonly registry: GatewayRegistry) {}

    list(): GatewayEntry[] {
        return this.registry.list();
    }

    get(id: string): GatewayEntry | undefined {
        return this.registry.get(id);
    }

    enable(id: string): Promise<boolean> {
        return this.registry.enable(id);
    }

    disable(id: string): Promise<boolean> {
        return this.registry.disable(id);
    }

    assertRequiredInitialized(requiredIds: readonly string[]): void {
        this.registry.assertRequiredInitialized(requiredIds);
    }

    /**
     * Discovers all gateway subdirectories under `gatewaysRoot`, reads each
     * directory's `manifest.json` to determine which gateways are required, then
     * dynamically imports and calls each gateway's `bootstrap(ctx)` function.
     *
     * Gateways are bootstrapped after every dependency declared in `requires`.
     * Among otherwise-ready gateways, files and logging retain priority so the
     * configured logger becomes available to later gateways as early as their
     * dependency graph permits.
     *
     * Returns the list of gateway IDs declared as `required: true` in their
     * manifests. The caller should verify all returned IDs appear in the gateway
     * registry and refuse to start if any are absent.
     */
    async bootstrap<T extends GatewayBootstrapBase>(
        gatewaysRoot: string,
        ctx: T,
    ): Promise<readonly string[]> {
        let entries: string[];
        try {
            const directoryEntries = await readdir(gatewaysRoot, {
                withFileTypes: true,
            });
            entries = directoryEntries
                .filter(
                    (directoryEntry) =>
                        directoryEntry.isDirectory() &&
                        directoryEntry.name !== "tests",
                )
                .map((directoryEntry) => directoryEntry.name);
        } catch {
            return [];
        }

        const requiredIds: string[] = [];
        const adapterGatewayIds = new Set<string>();
        if (ctx.adaptersRoot) {
            try {
                const adapterFamilies = await readdir(ctx.adaptersRoot, {
                    withFileTypes: true,
                });
                for (const adapterFamily of adapterFamilies) {
                    if (!adapterFamily.isDirectory()) continue;
                    const familyRoot = path.join(
                        ctx.adaptersRoot,
                        adapterFamily.name,
                    );
                    const adapterEntries = await readdir(familyRoot, {
                        withFileTypes: true,
                    });
                    for (const adapterEntry of adapterEntries) {
                        if (!adapterEntry.isDirectory()) continue;
                        try {
                            const adapterManifest = JSON.parse(
                                await readFile(
                                    path.join(
                                        familyRoot,
                                        adapterEntry.name,
                                        "manifest.json",
                                    ),
                                    "utf8",
                                ),
                            ) as { gateway?: string };
                            if (adapterManifest.gateway) {
                                adapterGatewayIds.add(adapterManifest.gateway);
                            }
                        } catch {}
                    }
                }
            } catch {}
        }
        const gatewayManifests = new Map<
            string,
            { required: boolean; requires: string[] }
        >();
        const directoryManifests = new Map<string, GatewayDirectoryManifest>();
        for (const entry of entries) {
            try {
                const raw = await readFile(
                    path.join(gatewaysRoot, entry, "manifest.json"),
                    "utf8",
                );
                directoryManifests.set(
                    entry,
                    JSON.parse(raw) as GatewayDirectoryManifest,
                );
            } catch {}
        }
        entries = entries.filter((entry) => directoryManifests.has(entry));
        const compareBootstrapPriority = (
            leftEntry: string,
            rightEntry: string,
        ) => {
            if (leftEntry === "files") return -1;
            if (rightEntry === "files") return 1;
            if (leftEntry === "logging") return -1;
            if (rightEntry === "logging") return 1;
            if (leftEntry === "db") return -1;
            if (rightEntry === "db") return 1;
            return leftEntry.localeCompare(rightEntry);
        };
        const directoryByGatewayId = new Map<string, string>();
        for (const entry of entries) {
            const manifest = directoryManifests.get(entry);
            directoryByGatewayId.set(manifest?.id ?? entry, entry);
            if (manifest?.uuid) directoryByGatewayId.set(manifest.uuid, entry);
        }
        const pendingEntries = new Set(entries);
        const orderedEntries: string[] = [];
        while (pendingEntries.size > 0) {
            const readyEntries = [...pendingEntries]
                .filter((entry) =>
                    (directoryManifests.get(entry)?.requires ?? []).every(
                        (dependencyId) => {
                            const dependencyDirectory =
                                directoryByGatewayId.get(dependencyId);
                            return (
                                dependencyDirectory === undefined ||
                                !pendingEntries.has(dependencyDirectory)
                            );
                        },
                    ),
                )
                .sort(compareBootstrapPriority);
            if (readyEntries.length === 0) {
                throw new Error(
                    `Gateway dependency cycle detected: ${[...pendingEntries].sort().join(", ")}`,
                );
            }
            const nextEntry = readyEntries[0];
            pendingEntries.delete(nextEntry);
            orderedEntries.push(nextEntry);
        }

        const completionHooks: Array<{ id: string; run: () => Promise<void> }> =
            [];
        for (const entry of orderedEntries) {
            const gatewayDirectory = path.join(gatewaysRoot, entry);
            const manifest = directoryManifests.get(entry) ?? {};

            const gatewayId = manifest.id ?? entry;
            if (manifest.required === true) {
                requiredIds.push(gatewayId);
            }

            gatewayManifests.set(gatewayId, {
                required: manifest.required === true,
                requires: Array.isArray(manifest.requires)
                    ? manifest.requires
                    : [],
            });

            const bootstrapUrl = pathToFileURL(
                path.join(gatewayDirectory, "bootstrap.ts"),
            ).href;

            try {
                const moduleExports = (await import(bootstrapUrl)) as {
                    bootstrap?: (ctx: unknown) => Promise<void>;
                    completeBootstrap?: (ctx: unknown) => Promise<void>;
                };
                if (typeof moduleExports.bootstrap === "function") {
                    await runBootstrapScope(
                        ctx.capabilities.get<object>("system:ctx") ??
                            ctx.capabilities,
                        `gateway:${gatewayId}`,
                        () => moduleExports.bootstrap!(ctx),
                        (dispose) =>
                            ctx.gatewayRegistry.retainBootstrapDisposer(
                                gatewayId,
                                dispose,
                            ),
                    );
                } else throw new Error("gateway_bootstrap_unavailable");
                if (moduleExports.completeBootstrap)
                    completionHooks.push({
                        id: gatewayId,
                        run: () => moduleExports.completeBootstrap!(ctx),
                    });
                else ctx.gatewayRegistry.clearBootstrapFailure(gatewayId);
            } catch (error) {
                ctx.gatewayRegistry.markBootstrapFailure(gatewayId);
                const message =
                    error instanceof Error ? error.message : String(error);
                void ctx.log?.("error", "Gateway bootstrap failed.", {
                    gatewayId,
                    required: manifest.required === true,
                    error: message,
                });
                if (manifest.required === true) {
                    throw new Error(
                        `Required gateway "${gatewayId}" failed during bootstrap: ${message}`,
                        { cause: error },
                    );
                }
            }

            const manifestRequires = Array.isArray(manifest.requires)
                ? manifest.requires
                : [];
            if (ctx.gatewayRegistry.get(gatewayId)) {
                ctx.gatewayRegistry.patch(gatewayId, {
                    requires: manifestRequires,
                    uuid: manifest.uuid,
                });
            }
            if (adapterGatewayIds.has(gatewayId)) {
                ctx.gatewayRegistry.patch(gatewayId, { hasAdapters: true });
            }

            // After the logging gateway runs, pull the contributed log function
            // into the context so all subsequent gateways can use it.
            if (gatewayId === "logging") {
                const contributed =
                    ctx.capabilities.get<BootstrapLog>("logging:log");
                if (contributed) {
                    (ctx as GatewayBootstrapBase).log = contributed;
                }
            }
        }

        // Complete owner registrations after optional providers have bootstrapped.
        for (const hook of completionHooks) {
            try {
                await runBootstrapScope(
                    ctx.capabilities.get<object>("system:ctx") ??
                        ctx.capabilities,
                    `gateway:${hook.id}`,
                    hook.run,
                    (dispose) =>
                        ctx.gatewayRegistry.retainBootstrapDisposer(
                            hook.id,
                            dispose,
                        ),
                );
                ctx.gatewayRegistry.clearBootstrapFailure(hook.id);
            } catch (error) {
                ctx.gatewayRegistry.markBootstrapFailure(hook.id);
                throw error;
            }
        }

        // Validate cross-gateway dependencies now that all gateways have
        // bootstrapped and registered themselves.
        for (const [gatewayId, meta] of gatewayManifests) {
            for (const dependencyReference of meta.requires) {
                const dependencyDirectory =
                    directoryByGatewayId.get(dependencyReference);
                const dependencyId = dependencyDirectory
                    ? (directoryManifests.get(dependencyDirectory)?.id ??
                      dependencyDirectory)
                    : dependencyReference;
                if (!ctx.gatewayRegistry.get(dependencyId)) {
                    const message = `Gateway "${gatewayId}" requires gateway "${dependencyId}" but it is not registered.`;
                    if (meta.required) {
                        throw new Error(message);
                    }
                    void ctx.log?.("warn", message, {
                        gatewayId,
                        depId: dependencyId,
                    });
                }
            }
        }

        return requiredIds;
    }
}
