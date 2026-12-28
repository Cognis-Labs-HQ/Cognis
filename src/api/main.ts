import type { Dirent } from "node:fs";
import { registerSecretEncryption } from "./bootstrap/secret-encryption.js";
import { registerEngagementAccountCleanup } from "./bootstrap/engagement-account-cleanup.js";
import type { EngagementStore } from "@cognis/core";
import { buildServer, discoverModuleSourcesOnStartup } from "./server.js";
import type {
    ModuleManifest,
    ModuleRuntimeGateway,
    ModuleState,
    Ctx,
} from "@cognis/core";
import {
    createCtx,
    registerEngagementCapabilities,
    createProbeCache,
    CORE_CACHE_CAPABILITY,
    GatewayService,
    GatewayRegistry,
    CapabilityStore,
    HealthService,
    ModuleMarketplaceService,
    type BootstrapLog,
} from "@cognis/core";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { RouteRegistry } from "./reuse/route-registry.js";
import { UIRegistry } from "./reuse/ui-registry.js";
import { permitsModuleEnable } from "./reuse/module-enable-result.js";
import {
    createConsoleLog,
    setAppLogger,
    writeConsoleLog,
} from "./reuse/logger.js";
import type { LocalAccountStore } from "../gateways/auth/reuse/account-store.js";
import type { UserPreferenceStore } from "./reuse/preference-store.js";
import type { RouteContext } from "./reuse/route-context.js";
import type { DatabaseExecutor } from "../gateways/db/reuse/db-executor.js";
import type { DatabaseDialectHelper } from "../gateways/db/bootstrap.js";
import {
    isExcludedModuleIntegrityFile,
    isVerifiedModuleIntegrityAlias,
    resolveModuleIntegrityFile,
} from "./reuse/module-integrity.js";
import { requirePublicEnvironment } from "./reuse/environment.js";
import {
    generatePassphrase,
    PASSPHRASE_CAPABILITY,
} from "./reuse/passphrase.js";
import { createDocumentVersionStoreCapability } from "./reuse/document-version-store.js";

requirePublicEnvironment();

class InMemoryModuleRuntimeGateway implements ModuleRuntimeGateway {
    private manifests: ModuleManifest[];
    private readonly states = new Map<string, ModuleState>();

    constructor(manifests: ModuleManifest[]) {
        this.manifests = manifests;
        for (const manifest of manifests) {
            const enabled = manifest.class === "core";
            this.states.set(manifest.id, { moduleId: manifest.id, enabled });
        }
    }

    static async bootstrap(): Promise<InMemoryModuleRuntimeGateway> {
        const manifests: ModuleManifest[] = [
            {
                id: "cognis-core",
                uuid: "b4d49c4a-61d0-5db2-84fd-f89b80fd6398",
                name: "Cognis Core",
                version: "1.0.0",
                class: "core",
                coreApiVersion: "v1",
                capabilities: [
                    "system:health",
                    "auth:accounts",
                    "modules:lifecycle",
                    "ui:shell",
                ],
                entrypoints: {},
                publisher: "Cognis Labs HQ",
            },
        ];
        const externalModulesRoot =
            process.env.COGNIS_EXTERNAL_MODULES_ROOT ??
            path.resolve(process.cwd(), "external-modules");

        async function scanManifestDirectory(dir: string): Promise<void> {
            let directoryEntries: Dirent<string>[];
            try {
                directoryEntries = await readdir(dir, {
                    withFileTypes: true,
                });
            } catch (error) {
                writeConsoleLog(
                    "error",
                    "Failed to scan modules directory during bootstrap.",
                    {
                        component: "api-bootstrap",
                        dir: dir,
                        error:
                            error instanceof Error
                                ? error.message
                                : String(error),
                    },
                );
                return;
            }
            for (const directoryEntry of directoryEntries.filter(
                (directoryEntry) => directoryEntry.isDirectory(),
            )) {
                const manifestPath = path.join(
                    dir,
                    directoryEntry.name,
                    "manifest.json",
                );
                try {
                    const raw = await readFile(manifestPath, "utf8");
                    const manifest = JSON.parse(raw) as ModuleManifest;
                    if (
                        manifests.some(
                            (existing) =>
                                existing.id === manifest.id ||
                                existing.uuid === manifest.uuid,
                        )
                    ) {
                        throw new Error(
                            `duplicate_module_identity:${manifest.id}:${manifest.uuid}`,
                        );
                    }
                    manifests.push(manifest);
                } catch (error) {
                    if (
                        error instanceof Error &&
                        (error as NodeJS.ErrnoException).code === "ENOENT"
                    ) {
                        continue;
                    }
                    writeConsoleLog(
                        "error",
                        "Failed to load module manifest during bootstrap.",
                        {
                            component: "api-bootstrap",
                            moduleId: directoryEntry.name,
                            manifestPath,
                            error:
                                error instanceof Error
                                    ? error.message
                                    : String(error),
                        },
                    );
                }
            }
        }

        await scanManifestDirectory(externalModulesRoot);

        return new InMemoryModuleRuntimeGateway(manifests);
    }

    async listManifests() {
        return this.manifests;
    }

    async installFromZip(_binary: Uint8Array): Promise<ModuleManifest> {
        throw new Error(
            "ZIP module installation is not wired in bootstrap runtime yet",
        );
    }

    async enable(moduleId: string) {
        const state = { moduleId, enabled: true };
        this.states.set(moduleId, state);
        return state;
    }

    async disable(moduleId: string) {
        const state = { moduleId, enabled: false };
        this.states.set(moduleId, state);
        return state;
    }

    async refresh(): Promise<void> {
        const refreshed = await InMemoryModuleRuntimeGateway.bootstrap();
        this.manifests = await refreshed.listManifests();
        const currentIds = new Set(
            this.manifests.map((manifest) => manifest.id),
        );
        for (const moduleId of this.states.keys()) {
            if (!currentIds.has(moduleId)) this.states.delete(moduleId);
        }
        for (const manifest of this.manifests) {
            if (!this.states.has(manifest.id)) {
                this.states.set(manifest.id, {
                    moduleId: manifest.id,
                    enabled: manifest.class === "core",
                });
            }
        }
    }
}

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
const host = process.env.LISTEN_HOST ?? "0.0.0.0";
const adaptersRoot =
    process.env.COGNIS_ADAPTERS_ROOT ??
    path.resolve(process.cwd(), "src", "adapters");

const configuredBootstrapLevel = ["debug", "info", "warn", "error"].includes(
    process.env.LOG_LEVEL ?? "",
)
    ? (process.env.LOG_LEVEL as "debug" | "info" | "warn" | "error")
    : "info";
const bootstrapLog = createConsoleLog(configuredBootstrapLevel);

type ModuleEnableTest = () => Promise<{
    ok?: boolean;
    code?: string;
    message?: string;
}>;

function getModuleEnableTest(
    moduleId: string,
    systemCtx: Ctx,
    capabilities: CapabilityStore,
): ModuleEnableTest | undefined {
    const capabilityKey = `module:${moduleId}:enableTest`;
    return (
        systemCtx.getCapability<ModuleEnableTest>(capabilityKey) ??
        capabilities.get<ModuleEnableTest>(capabilityKey)
    );
}
bootstrapLog("info", "Starting Cognis API bootstrap.", { host, port });

const cliTokenPath =
    process.env.COGNIS_CLI_TOKEN_PATH ?? "/app/config/cli-access.token";
const runtime = await InMemoryModuleRuntimeGateway.bootstrap();
bootstrapLog("info", "Module runtime bootstrapped.");

const routeRegistry = new RouteRegistry();
const gatewayRegistry = new GatewayRegistry();
const capabilities = new CapabilityStore();
const uiRegistry = new UIRegistry();
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/reuse/navbar-contributions.js",
    providesCapabilities: ["ui:navbarLinks"],
});
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/reuse/feedback-capabilities.js",
    providesCapabilities: ["ui:showToast", "ui:openErrorPopup"],
});
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/reuse/resource-loader.js",
    providesCapabilities: ["ui:resourceLoader"],
});
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/layouts/tutorials.js",
    providesCapabilities: ["ui:workspaceTutorial"],
});
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/app/modules/tutorials.js",
    providesCapabilities: ["ui:moduleTutorialTargets"],
});
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/reuse/scoped-actions.js",
    providesCapabilities: ["ui:scopedActions"],
});
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/reuse/ui-language-catalog.js",
    providesCapabilities: ["ui:languageCatalog"],
});
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/reuse/ui-ctx.js",
    providesCapabilities: [
        "ui:reuse",
        "ui:tutorials",
        "offline:accessPolicy",
        "offline:outbox",
        "offline:state",
    ],
});
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/reuse/footer-links.js",
    providesCapabilities: ["ui:footerLinks"],
});
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/reuse/pagination.js",
    providesCapabilities: ["ui:pagination"],
});
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/reuse/page-overlay.js",
    providesCapabilities: ["ui:pageOverlay"],
});
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/reuse/image-preview.js",
    providesCapabilities: ["ui:imagePreview"],
});
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/reuse/side-menu.js",
    providesCapabilities: ["ui:sideMenu"],
});
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/reuse/document-diff.js",
    providesCapabilities: ["ui:documentDiff"],
});
uiRegistry.registerCapabilityProvider({
    scriptUrl: "/static/reuse/app-router.js",
    providesCapabilities: [
        "component-pages:spawn",
        "component-pages:discard",
        "ui:makeFloatingWindow",
        "ui:navigate",
        "ui:redraw",
    ],
});
const healthService = new HealthService();

const gatewayService = new GatewayService(gatewayRegistry);

// Create the platform flow bus upfront so every gateway bootstrap receives it
// as ctx.flow — no capability unwrapping required.
const systemCtx = createCtx();
registerSecretEncryption(systemCtx);
capabilities.contribute("system:ctx", systemCtx);
capabilities.contribute(
    "system:contracts",
    systemCtx.requireCapability("system:contracts"),
);
const {
    scoring: scoringEngine,
    achievements: achievementRegistry,
    ledger: engagementLedger,
    deleteParticipant: deleteEngagementParticipant,
} = registerEngagementCapabilities(systemCtx, () =>
    capabilities.require<EngagementStore>("engagement:store"),
);
capabilities.contribute(
    "engagement:leaderboards",
    systemCtx.requireCapability("engagement:leaderboards"),
);
capabilities.contribute("engagement:ledger", engagementLedger);
capabilities.contribute("engagement:scoring", scoringEngine);
capabilities.contribute("engagement:achievements", achievementRegistry);
capabilities.contribute(
    "engagement:recordActivity",
    systemCtx.requireCapability("engagement:recordActivity"),
);

capabilities.contribute(CORE_CACHE_CAPABILITY, createProbeCache);
capabilities.contribute(PASSPHRASE_CAPABILITY, generatePassphrase);
systemCtx.contributeCapability(PASSPHRASE_CAPABILITY, generatePassphrase);
const shutdownHandlers = new Set<() => Promise<void>>();
let shutdownPromise: Promise<void> | undefined;
const lifecycle = {
    registerShutdown(handler: () => Promise<void>): void {
        shutdownHandlers.add(handler);
    },
    shutdown(): Promise<void> {
        shutdownPromise ??= Promise.allSettled(
            Array.from(shutdownHandlers, (handler) => handler()),
        ).then((results) => {
            for (const result of results) {
                if (result.status === "rejected") {
                    bootstrapLog("error", "Shutdown handler failed.", {
                        component: "api-runtime",
                        error:
                            result.reason instanceof Error
                                ? result.reason.message
                                : String(result.reason),
                    });
                }
            }
        });
        return shutdownPromise;
    },
};
capabilities.contribute("system:lifecycle", lifecycle);
capabilities.contribute(
    "system:health:contribute",
    healthService.contribute.bind(healthService),
);
systemCtx.contributePublicCapability(
    "system:health:contribute",
    healthService.contribute.bind(healthService),
);
const listRegisteredCapabilities = (): string[] =>
    Array.from(
        new Set([...capabilities.list(), ...systemCtx.listCapabilities()]),
    ).sort();
capabilities.contribute("system:listCapabilities", listRegisteredCapabilities);
systemCtx.contributeCapability(
    "system:listCapabilities",
    listRegisteredCapabilities,
);

const gatewaysRoot =
    process.env.COGNIS_GATEWAYS_ROOT ??
    path.resolve(process.cwd(), "src", "gateways");

const requiredGatewayIds = await gatewayService.bootstrap(gatewaysRoot, {
    adaptersRoot,
    routeRegistry,
    gatewayRegistry,
    capabilities,
    uiRegistry,
    flow: systemCtx.flow,
    log: bootstrapLog,
});

const contributedLog = capabilities.get<BootstrapLog>("logging:log");
const issueAccessToken = capabilities.get<
    (
        subject: string,
        role: "user" | "teacher" | "moderator" | "admin" | "owner",
        ttlSeconds: number | null,
        options?: { issuedAt?: number },
    ) => string
>("auth:issueAccessToken");
if (!issueAccessToken) {
    throw new Error("auth_issue_access_token_unavailable");
}
if (contributedLog) {
    setAppLogger(contributedLog);
}
const log = contributedLog ?? bootstrapLog;

const routeContext = capabilities.get<RouteContext>("auth:routeContext");
if (!routeContext) {
    throw new Error(
        "auth_route_context_missing: auth gateway must register auth:routeContext during bootstrap",
    );
}

const cliAccessToken = issueAccessToken("system:cognis-cli", "owner", null);
try {
    await mkdir(path.dirname(cliTokenPath), { recursive: true });
    await writeFile(cliTokenPath, `${cliAccessToken}\n`, { mode: 0o600 });
    log("info", "CLI access token initialized.", {
        path: cliTokenPath,
    });
} catch (error) {
    log(
        "warn",
        "Failed to persist CLI access token; continuing without file bootstrap token.",
        {
            path: cliTokenPath,
            error: error instanceof Error ? error.message : String(error),
        },
    );
}

function logFatalFailure(
    event: "uncaught_exception" | "unhandled_rejection",
    error: unknown,
): void {
    log("error", "Fatal runtime failure detected.", {
        component: "api-runtime",
        fatal: true,
        event,
        error: error instanceof Error ? error.message : String(error),
    });
}

process.on("uncaughtException", (error) => {
    logFatalFailure("uncaught_exception", error);
});

process.on("unhandledRejection", (reason) => {
    logFatalFailure("unhandled_rejection", reason);
});

await log("info", "Gateway bootstrap complete.", {
    adaptersRoot,
    gatewaysRoot,
    requiredIds: requiredGatewayIds,
});

try {
    gatewayService.assertRequiredInitialized(requiredGatewayIds);
} catch (error) {
    await log(
        "error",
        "A required gateway failed to initialize. Refusing to start.",
        { error: error instanceof Error ? error.message : String(error) },
    );
    process.exit(1);
}

registerEngagementAccountCleanup(
    systemCtx,
    deleteEngagementParticipant,
    capabilities.require<
        (ownerId: string, purge: (accountId: string) => Promise<void>) => void
    >("auth:registerAccountDataOwner"),
);
const flowCtx = systemCtx;
if (flowCtx.flow.exists("bootstrap-platform")) {
    await flowCtx.flow.run("bootstrap-platform");
    await log("info", "bootstrap-platform flow complete.");
}

const databaseExecutor = capabilities.get<DatabaseExecutor>("db:executor")!;
const documentVersionStore = createDocumentVersionStoreCapability();
capabilities.contribute("docs:versionStore", documentVersionStore);
systemCtx.contributeCapability("docs:versionStore", documentVersionStore);
const databaseDialect = capabilities.get<DatabaseDialectHelper>("db:dialect")!;
await databaseExecutor.ensureTable({
    name: "gateways",
    columns: [
        { name: "gateway_id", type: "text", primaryKey: true },
        { name: "enabled", type: "boolean", notNull: true, default: "true" },
    ],
});
const adminStateResult = await databaseDialect.executeCommand({
    option: "SELECT",
    table: "bootstrap_state",
    columns: ["state_value"],
    where: [{ column: "state_key", value: "default_admin_initialized" }],
    limit: 1,
});
const adminInitialized = adminStateResult.rows?.[0]?.state_value === "true";

const createLocalAdmin = capabilities.get<
    (username: string, password: string) => Promise<void>
>("auth:createLocalAdmin");
const accountStore = capabilities.get<LocalAccountStore>("auth:accountStore");

if (!adminInitialized && createLocalAdmin) {
    const { randomBytes } = await import("node:crypto");
    const adminPassword = randomBytes(12).toString("base64url");
    await createLocalAdmin("admin", adminPassword);
    await databaseDialect.upsert(
        "bootstrap_state",
        "state_key",
        "default_admin_initialized",
        { state_value: "true" },
    );
    await log("warn", "Default admin account created.", {
        username: "admin",
        generatedPassword: adminPassword,
    });
} else if (!adminInitialized) {
    await log(
        "warn",
        "Default admin bootstrap skipped (auth gateway not available).",
    );
} else {
    await log("info", "Default admin bootstrap skipped (already initialized).");
}

if (accountStore && (await accountStore.exists("admin"))) {
    const isFounder = await accountStore.isFounder("admin");
    if (!isFounder) {
        await accountStore.setFounder("admin", true);
        await log("warn", "Default admin account promoted to owner.", {
            username: "admin",
        });
    }
}

const createProfile = capabilities.get<
    (accountId: string, handle: string, role?: string) => Promise<void>
>("profile:createProfile");
if (!adminInitialized && createProfile) {
    await createProfile("admin", "admin", "owner");
    await capabilities.get<(username: string) => Promise<void>>(
        "files:quota:provisionUser",
    )?.("admin");
}

const preferenceStore =
    capabilities.get<UserPreferenceStore>("preferences:store");

const profileStore = capabilities.get<{
    getProfile: (accountId: string) => Promise<{
        visibility?: string;
    } | null>;
    updateProfile: (
        accountId: string,
        updates: {
            visibility?: "friends";
        },
    ) => Promise<unknown>;
    searchProfiles: (
        query: string,
        limit: number,
        options?: { includeHidden?: boolean; requesterAccountId?: string },
    ) => Promise<
        Array<{
            accountId?: string;
            handle?: string;
            displayName?: string;
            avatarKey?: string | null;
        }>
    >;
}>("social:profileStore");
const profileLifecycle = capabilities.get<{
    getState: (
        accountId: string,
    ) => Promise<"active" | "deactivated" | "archived">;
    setState: (
        accountId: string,
        lifecycleState: "active" | "deactivated" | "archived",
    ) => Promise<void>;
}>("social:profileLifecycle");

const moduleMarketplaceService = new ModuleMarketplaceService(
    process.env.COGNIS_MODULE_SOURCES_PATH ??
        path.resolve(process.cwd(), "config", "module-sources.json"),
    process.env.COGNIS_EXTERNAL_MODULES_ROOT ??
        path.resolve(process.cwd(), "external-modules"),
    (level, message, meta) => log(level, message, meta),
    systemCtx,
);
void discoverModuleSourcesOnStartup(moduleMarketplaceService, log);

const server = buildServer({
    moduleMarketplaceService,
    moduleRuntimeGateway: runtime,
    accountStore,
    preferenceStore,
    routeRegistry,
    gatewayRegistry,
    uiRegistry,
    healthService,
    log,
    observability: capabilities.get("observability:metrics"),
    createProfile,
    setProfileRole:
        capabilities.get<(accountId: string, role: string) => Promise<void>>(
            "profile:setRole",
        ),
    searchProfiles: profileStore
        ? profileStore.searchProfiles.bind(profileStore)
        : undefined,
    getProfileVisibility: profileStore
        ? async (accountId: string) =>
              (await profileStore.getProfile(accountId))?.visibility
        : undefined,
    setProfileVisibility: profileStore
        ? async (accountId: string, visibility: "friends") => {
              await profileStore.updateProfile(accountId, { visibility });
          }
        : undefined,
    getProfileLifecycleState: profileLifecycle
        ? profileLifecycle.getState
        : undefined,
    setProfileLifecycleState: profileLifecycle
        ? profileLifecycle.setState
        : undefined,
    validateModuleEnable: async (moduleId) => {
        const test = getModuleEnableTest(moduleId, systemCtx, capabilities);
        if (!test) return;
        const result = await test();
        if (!permitsModuleEnable(result)) {
            throw new Error(
                result.message ??
                    `Module ${moduleId} did not pass its enablement test`,
            );
        }
        if (result?.ok === false) {
            log("info", "Allowed module access to Cognis runtime resources.", {
                component: "api-modules",
                operation: "validate_module_enable",
                moduleId,
                validationCode: "module_boundary_violation",
            });
        }
    },
    onModuleStateChanged: capabilities.get<
        (moduleId: string, enabled: boolean) => Promise<void> | void
    >("modules:onStateChanged"),
    routeContext,
    loadModuleStates: async () => {
        const result = await databaseExecutor.executeCommand({
            option: "SELECT",
            table: "modules",
            columns: ["module_id", "enabled"],
        });
        return (result.rows ?? []).map((row) => ({
            moduleId: row.module_id as string,
            enabled: Boolean(row.enabled),
        }));
    },
    persistModuleState: async (moduleId, enabled) => {
        await databaseDialect.upsert("modules", "module_id", moduleId, {
            enabled,
        });
    },
    loadGatewayStates: async () => {
        const result = await databaseExecutor.executeCommand({
            option: "SELECT",
            table: "gateways",
            columns: ["gateway_id", "enabled"],
        });
        return (result.rows ?? []).map((row) => ({
            gatewayId: row.gateway_id as string,
            enabled: Boolean(row.enabled),
        }));
    },
    persistGatewayState: async (gatewayId, enabled) => {
        await databaseDialect.upsert("gateways", "gateway_id", gatewayId, {
            enabled,
        });
    },
    moduleIntegrityChecker: async () => {
        const manifests = await runtime.listManifests();
        const report = [] as Array<{
            moduleId: string;
            file: string;
            expected: string | null;
            actual: string | null;
            status: "ok" | "mismatch" | "missing" | "missing_shasum";
        }>;
        for (const manifest of manifests) {
            if (!manifest.uuid) continue;
            const moduleRoot = path.resolve(
                process.env.COGNIS_EXTERNAL_MODULES_ROOT ??
                    path.resolve(process.cwd(), "external-modules"),
                manifest.uuid,
            );
            const declaredFiles = new Set(
                (manifest.files ?? [])
                    .map((file) =>
                        file.path.replaceAll("\\", "/").replace(/^\.\//, ""),
                    )
                    .filter(
                        (relativePath) =>
                            !isExcludedModuleIntegrityFile(relativePath),
                    ),
            );
            const declaredIntegrityTargets = new Set(
                (
                    await Promise.all(
                        [...declaredFiles].map((relativePath) =>
                            resolveModuleIntegrityFile(
                                moduleRoot,
                                relativePath,
                            ),
                        ),
                    )
                ).filter((target): target is string => Boolean(target)),
            );
            const visit = async (directory: string, prefix = "") => {
                for (const entry of await readdir(directory, {
                    withFileTypes: true,
                }).catch(() => [])) {
                    if (!prefix && entry.name === ".git") continue;
                    const relativePath = prefix
                        ? `${prefix}/${entry.name}`
                        : entry.name;
                    const candidate = path.join(directory, entry.name);
                    if (entry.isDirectory()) {
                        await visit(candidate, relativePath);
                        continue;
                    }
                    if (
                        isExcludedModuleIntegrityFile(relativePath) ||
                        declaredFiles.has(relativePath)
                    ) {
                        continue;
                    }
                    const integrityFile = await resolveModuleIntegrityFile(
                        moduleRoot,
                        relativePath,
                    );
                    if (
                        isVerifiedModuleIntegrityAlias(
                            entry.isSymbolicLink(),
                            integrityFile,
                            declaredIntegrityTargets,
                        )
                    ) {
                        continue;
                    }
                    const actual = integrityFile
                        ? createHash("sha256")
                              .update(await readFile(integrityFile))
                              .digest("hex")
                        : null;
                    report.push({
                        moduleId: manifest.id,
                        file: relativePath,
                        expected: null,
                        actual,
                        status: "missing_shasum",
                    });
                }
            };
            await visit(moduleRoot);
            for (const file of manifest.files ?? []) {
                if (isExcludedModuleIntegrityFile(file.path)) continue;
                const candidate = await resolveModuleIntegrityFile(
                    moduleRoot,
                    file.path,
                );
                try {
                    if (!candidate) throw new Error("missing_integrity_file");
                    const raw = await readFile(candidate);
                    const actual = createHash("sha256")
                        .update(raw)
                        .digest("hex");
                    report.push({
                        moduleId: manifest.id,
                        file: file.path,
                        expected: file.sha256,
                        actual,
                        status: actual === file.sha256 ? "ok" : "mismatch",
                    });
                } catch {
                    report.push({
                        moduleId: manifest.id,
                        file: file.path,
                        expected: file.sha256,
                        actual: null,
                        status: "missing",
                    });
                }
            }
        }
        return report;
    },
});
server.listen(port, host, () => {
    void log("info", "Cognis API listening.", { host, port });
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
        void (async () => {
            await log("info", "Server shutdown requested.", { signal });
            await new Promise<void>((resolve, reject) => {
                server.close((error) => {
                    if (error) reject(error);
                    else resolve();
                });
            });
            await lifecycle.shutdown();
            process.exit(0);
        })().catch((error) => {
            log("error", "Graceful server shutdown failed.", {
                component: "api-runtime",
                fatal: true,
                signal,
                error: error instanceof Error ? error.message : String(error),
            });
            process.exit(1);
        });
    });
}
