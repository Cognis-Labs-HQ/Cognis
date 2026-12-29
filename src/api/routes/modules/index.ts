import { DEFAULT_LOCALE } from "@cognis/core";
import { readResultLimit } from "../../reuse/result-limit.js";
import { withMarketplaceAssetUrls } from "./catalog-presentation.js";
import { createModuleMarketplaceStateRoute } from "./marketplace-state.js";
import { createModuleSourceRoutes } from "./sources.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { ModuleTasks, ModuleTaskError } from "./tasks.js";
import { createModuleSchedule, scheduledTarget } from "./schedule.js";
import { createHash } from "node:crypto";
import type {
    BootstrapLog,
    Ctx,
    ModuleManifest,
    ModuleMarketplaceService,
    ModuleService,
} from "@cognis/core";
import {
    resolveRouteContext,
    type RouteContext,
} from "../../reuse/route-context.js";
import { readJson } from "../../reuse/read-json.js";

export interface ModuleRouteHooks {
    validateInstallDependencies?: (
        manifest: ModuleManifest,
    ) => Promise<void> | void;
    beforeEnable?: (moduleId: string) => Promise<void> | void;
    onEnabled?: (moduleId: string) => Promise<void> | void;
    onDisabled?: (
        moduleId: string,
        options: { preserveEnabledState: boolean },
    ) => Promise<void> | void;
    getStatus?: (moduleId: string) => "enabled" | "disabled" | "available";
    log?: BootstrapLog;
    getIntegrityReport?: () => Promise<
        Array<{
            moduleId: string;
            file: string;
            expected: string | null;
            actual: string | null;
            status: "ok" | "mismatch" | "missing" | "missing_shasum";
        }>
    >;
    onImported?: (moduleId: string) => Promise<void> | void;
    beforeUninstall?: (
        moduleId: string,
        options: { deleteContent: boolean },
    ) => Promise<boolean | void> | boolean | void;
    onUninstalled?: (moduleId: string) => Promise<void> | void;
}

export class ModuleEnableValidationError extends Error {
    constructor(
        readonly code: string,
        message: string,
    ) {
        super(message);
    }
}

const PUBLIC_INSTALL_ERROR_CODES = new Set([
    "github_connection_timeout",
    "module_install_timeout",
    "invalid_module_asset_convention",
    "invalid_module_asset_path",
    "invalid_module_branch",
    "invalid_module_commit",
    "invalid_module_manifest",
    "invalid_module_repository_layout",
    "invalid_module_repository_path",
    "invalid_module_source",
    "missing_module_license_file",
    "module_dependency_disabled",
    "module_dependency_unavailable",
    "module_id_conflict",
    "module_uuid_mismatch",
    "unsupported_clone_url",
]);

function publicInstallErrorCode(error: unknown): string | undefined {
    const explicitCode = (error as { code?: unknown })?.code;
    if (
        typeof explicitCode === "string" &&
        PUBLIC_INSTALL_ERROR_CODES.has(explicitCode)
    ) {
        return explicitCode;
    }
    const message = error instanceof Error ? error.message : "";
    return PUBLIC_INSTALL_ERROR_CODES.has(message) ? message : undefined;
}

function sendRestartRequired(res: ServerResponse): void {
    res.writeHead(409, { "content-type": "application/json" });
    res.end(
        JSON.stringify({
            error: {
                code: "module_restart_required",
                message:
                    "Restart the server before performing another module action.",
            },
        }),
    );
}

export function createModuleRoutes(
    moduleService: ModuleService,
    hooks?: ModuleRouteHooks,
    routeContext?: RouteContext,
    marketplace?: ModuleMarketplaceService,
    tasks = new ModuleTasks(),
) {
    const ctx = resolveRouteContext(routeContext);
    const sourceRoutes = marketplace
        ? createModuleSourceRoutes(marketplace, ctx, hooks?.log)
        : null;
    const restartRequiredModules = new Set<string>();
    const stateRoute = marketplace
        ? createModuleMarketplaceStateRoute({
              moduleService,
              marketplace,
              ctx,
              restartRequiredModules,
              getTasks: () => tasks.snapshot(),
              getStatus: hooks?.getStatus,
              log: hooks?.log,
          })
        : undefined;
    type CatalogModule = Parameters<ModuleMarketplaceService["install"]>[0];
    function enqueueInstall(
        service: ModuleMarketplaceService,
        module: CatalogModule,
        installedModules: ModuleManifest[],
        branch: string | undefined,
        action: string,
        origin:
            | { accountId: string; wasEnabled: boolean }
            | { target: { version?: string; commit: string } },
    ) {
        const installed = installedModules.find(
            (entry) => entry.uuid === module.uuid,
        );
        const moduleId = installed?.id ?? module.id ?? "";
        const scheduled = "target" in origin;
        const metadata = {
            component: "api-modules",
            ...(scheduled
                ? { operation: action, scheduled, moduleId }
                : {
                      method: "POST",
                      path: "/api/v1/modules/install",
                      accountId: origin.accountId,
                  }),
            moduleUuid: module.uuid,
        };
        return tasks.enqueue(
            { moduleUuid: module.uuid, moduleId, action, scheduled },
            async () => {
                const enabled =
                    installed && hooks?.getStatus?.(installed.id) === "enabled";
                let disabled = false;
                let replaced = false;
                try {
                    const manifest = await service.install(
                        module,
                        branch,
                        async (candidate) => {
                            if (installed && candidate.id !== installed.id)
                                throw new Error("module_id_conflict");
                            if (
                                scheduled &&
                                origin.target.version !== candidate.version
                            )
                                throw new Error("invalid_module_commit");
                            await hooks?.validateInstallDependencies?.(
                                candidate,
                            );
                            if (enabled) {
                                await moduleService.disable(moduleId);
                                disabled = true;
                                await hooks?.onDisabled?.(moduleId, {
                                    preserveEnabledState: true,
                                });
                            }
                        },
                        scheduled ? origin.target.commit : undefined,
                    );
                    replaced = true;
                    const restartRequired = Boolean(
                        installed &&
                        (enabled || (!scheduled && origin.wasEnabled)),
                    );
                    if (restartRequired)
                        restartRequiredModules.add(manifest.uuid);
                    await hooks?.onImported?.(manifest.id);
                    hooks?.log?.("info", "External module installed.", {
                        ...metadata,
                        moduleId: manifest.id,
                        restartRequired,
                    });
                    return { ...manifest, restartRequired };
                } catch (error) {
                    if (disabled && !replaced) {
                        const integrity =
                            (await hooks?.getIntegrityReport?.()) ?? [];
                        if (
                            !integrity.some(
                                (entry) =>
                                    entry.moduleId === moduleId &&
                                    entry.status !== "ok",
                            )
                        ) {
                            await hooks?.beforeEnable?.(moduleId);
                            await moduleService.enable(moduleId, {
                                acknowledgeExternalDisclaimer: true,
                            });
                            await hooks?.onEnabled?.(moduleId);
                        }
                    }
                    throw error;
                }
            },
            (error) => {
                const code = publicInstallErrorCode(error);
                hooks?.log?.("error", "External module installation failed.", {
                    ...metadata,
                    ...(code ? { code } : {}),
                    error:
                        error instanceof Error ? error.message : String(error),
                });
                return new ModuleTaskError(
                    code ?? "module_install_failed",
                    "Module installation failed.",
                    422,
                );
            },
            installedModules,
        );
    }
    const tick =
        marketplace &&
        createModuleSchedule(
            marketplace,
            tasks,
            async (module) => {
                const installedModules = await moduleService.list();
                const installed = installedModules.find(
                    (entry) =>
                        entry.uuid === module.uuid &&
                        entry.id === module.id &&
                        entry.class !== "core",
                );
                if (!installed || restartRequiredModules.has(module.uuid))
                    return;
                const target = scheduledTarget(module, installed.version);
                if (!target) return;
                enqueueInstall(
                    marketplace,
                    module,
                    installedModules,
                    module.installedBranch,
                    "update",
                    { target },
                );
            },
            hooks?.log,
            Date.now(),
            ctx.getCapability<Ctx>("system:ctx"),
        );
    const handle = async (
        req: IncomingMessage,
        res: ServerResponse,
        url: URL,
    ): Promise<boolean> => {
        const logMetadata = {
            component: "api-modules",
            method: req.method ?? "GET",
            path: url.pathname,
        };
        if (sourceRoutes && (await sourceRoutes(req, res, url))) return true;
        if (stateRoute && (await stateRoute(req, res, url))) return true;
        const channelMatch = url.pathname.match(
            /^\/api\/v1\/modules\/catalog\/([^/]+)\/channel$/,
        );
        if (marketplace && channelMatch && req.method === "PUT") {
            const claims = ctx.requireAuth(req, res, "admin");
            if (!claims) return true;
            const body = await readJson(req);
            if (typeof body.branch !== "string" || !body.branch.trim()) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "invalid_module_branch",
                            message: "Select a valid module release channel.",
                        },
                    }),
                );
                return true;
            }
            await marketplace.saveSelectedBranch(
                decodeURIComponent(channelMatch[1]),
                body.branch,
            );
            res.writeHead(204);
            res.end();
            return true;
        }
        const assetMatch = url.pathname.match(
            /^\/api\/v1\/modules\/catalog\/assets\/([a-f0-9]{64})$/,
        );
        const stringsMatch = url.pathname.match(
            /^\/api\/v1\/modules\/catalog\/strings\/([^/]+)\/([a-z]{2})\/strings\.xml$/,
        );
        if (marketplace && stringsMatch && req.method === "GET") {
            const claims = ctx.requireAuth(req, res, "admin");
            if (!claims) return true;
            const moduleUuid = decodeURIComponent(stringsMatch[1]);
            const module = (await marketplace.listCachedModules()).find(
                (entry) => entry.uuid === moduleUuid,
            );
            const strings = module?.assetIds?.strings;
            let locale = stringsMatch[2];
            const assetId = strings?.[locale];
            let asset = assetId
                ? await marketplace.getAsset(assetId)
                : undefined;
            if (
                !asset &&
                locale !== DEFAULT_LOCALE &&
                strings?.[DEFAULT_LOCALE]
            ) {
                locale = DEFAULT_LOCALE;
                asset = await marketplace.getAsset(strings[DEFAULT_LOCALE]);
            }
            if (!asset) {
                res.writeHead(404, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "module_strings_not_found",
                            message: "Module strings not found.",
                        },
                    }),
                );
                return true;
            }
            res.writeHead(200, {
                "content-type": asset.contentType,
                "content-language": locale,
                "cache-control": "private, max-age=3600",
                "x-content-type-options": "nosniff",
            });
            res.end(asset.body);
            return true;
        }
        if (marketplace && assetMatch && req.method === "GET") {
            const claims = ctx.requireAuth(req, res, "admin");
            if (!claims) return true;
            const asset = await marketplace.getAsset(assetMatch[1]);
            if (!asset) {
                res.writeHead(404, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "module_asset_not_found",
                            message: "Module asset not found.",
                        },
                    }),
                );
                return true;
            }
            res.writeHead(200, {
                "content-type": asset.contentType,
                "cache-control": "private, max-age=3600",
                "x-content-type-options": "nosniff",
            });
            res.end(asset.body);
            return true;
        }
        if (url.pathname === "/api/v1/modules/tasks" && req.method === "GET") {
            if (!ctx.requireAuth(req, res, "admin")) return true;
            const limit = readResultLimit(url, res);
            if (limit === null) return true;
            const body = JSON.stringify({
                data: tasks.snapshot().slice(0, limit),
            });
            const etag =
                '"' + createHash("sha256").update(body).digest("hex") + '"';
            const headers = {
                etag,
                "cache-control": "private, no-cache",
                "content-type": "application/json",
            };
            if (req.headers["if-none-match"] === etag) {
                res.writeHead(304, headers);
                res.end();
            } else {
                res.writeHead(200, headers);
                res.end(body);
            }
            return true;
        }
        const installJobMatch = url.pathname.match(
            /^\/api\/v1\/modules\/(?:tasks|install)\/([a-f0-9-]+)$/,
        );
        if (installJobMatch && req.method === "GET") {
            const claims = ctx.requireAuth(req, res, "admin");
            if (!claims) return true;
            tasks.read(res, installJobMatch[1]);
            return true;
        }
        if (
            marketplace &&
            url.pathname === "/api/v1/modules/catalog" &&
            (req.method === "GET" || req.method === "POST")
        ) {
            const claims = ctx.requireAuth(req, res, "admin");
            if (!claims) return true;
            const body = req.method === "POST" ? await readJson(req) : {};
            const sourceUuids = Array.isArray(body.sourceUuids)
                ? body.sourceUuids.filter(
                      (value): value is string => typeof value === "string",
                  )
                : undefined;
            const force = body.forceRefresh === true;
            const scan = async () => {
                const recommendations =
                    await marketplace.listRecommendedModuleUuids(force);
                const report =
                    req.method === "POST"
                        ? await marketplace.discoverWithReport(
                              sourceUuids,
                              force,
                          )
                        : {
                              modules: await marketplace.listCachedModules(),
                              sourceFailures: [],
                          };
                return { ...report, recommendations };
            };
            const discovery =
                req.method === "POST"
                    ? await tasks.trackRefresh(body.automatic === true, scan)
                    : await scan();
            const recommended = new Set(discovery.recommendations);
            const { modules, sourceFailures } = discovery;
            hooks?.log?.(
                "info",
                req.method === "POST"
                    ? "Module source scan completed."
                    : "Listed cached module discoveries.",
                {
                    ...logMetadata,
                    accountId: claims.sub,
                    sourceUuids,
                    catalogModulesFound: modules.length,
                },
            );
            const data = await Promise.all(
                modules.map((module) =>
                    withMarketplaceAssetUrls(
                        {
                            ...module,
                            restartRequired: restartRequiredModules.has(
                                module.uuid,
                            ),
                            recommended: recommended.has(module.uuid),
                        },
                        marketplace,
                        hooks?.log,
                    ),
                ),
            );
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data, meta: { sourceFailures } }));
            return true;
        }
        if (
            marketplace &&
            url.pathname === "/api/v1/modules/install" &&
            req.method === "POST"
        ) {
            const claims = ctx.requireAuth(req, res, "admin");
            if (!claims) return true;
            const body = await readJson(req);
            const requestedModule = body.module as CatalogModule;
            if (
                !requestedModule ||
                typeof requestedModule.uuid !== "string" ||
                !requestedModule.uuid ||
                (requestedModule.id !== undefined &&
                    typeof requestedModule.id !== "string")
            ) {
                res.writeHead(400);
                res.end();
                return true;
            }
            const action =
                typeof body.action === "string" &&
                [
                    "update",
                    "change-channel",
                    "force-update",
                    "upgrade",
                    "downgrade",
                ].includes(body.action)
                    ? body.action
                    : "install";
            const installedModules = await moduleService.list();
            if (restartRequiredModules.has(requestedModule.uuid)) {
                sendRestartRequired(res);
                return true;
            }
            const installedModule = installedModules.find(
                (entry) => entry.uuid === requestedModule.uuid,
            );
            const collidingModule = installedModules.find(
                (entry) =>
                    entry.id === (body.module as { id?: string }).id &&
                    entry.uuid !== requestedModule.uuid,
            );
            if (collidingModule) {
                const conflict = {
                    moduleId: collidingModule.id,
                    installedModuleUuid: collidingModule.uuid,
                    requestedModuleUuid: requestedModule.uuid,
                };
                hooks?.log?.(
                    "error",
                    "Module installation rejected due to an ID conflict.",
                    {
                        ...logMetadata,
                        operation: "install_module",
                        accountId: claims.sub,
                        ...conflict,
                    },
                );
                res.writeHead(409, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "module_id_conflict",
                            message:
                                "A different module already uses this module ID.",
                            conflict,
                        },
                    }),
                );
                return true;
            }
            if (
                installedModule &&
                action === "install" &&
                hooks?.getStatus?.(installedModule.id) === "enabled"
            ) {
                res.writeHead(409, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "module_enabled",
                            message: "Disable the module before updating it.",
                        },
                    }),
                );
                return true;
            }
            const job = enqueueInstall(
                marketplace,
                requestedModule,
                installedModules,
                typeof body.branch === "string" ? body.branch : undefined,
                action,
                {
                    accountId: claims.sub,
                    wasEnabled:
                        action === "install" && body.wasEnabled === true,
                },
            );
            await tasks.respond(res, job, true);
            return true;
        }
        const uninstallMatch = url.pathname.match(
            /^\/api\/v1\/modules\/([^/]+)\/uninstall$/,
        );
        if (marketplace && uninstallMatch && req.method === "DELETE") {
            const claims = ctx.requireAuth(req, res, "admin");
            if (!claims) return true;
            const moduleUuid = decodeURIComponent(uninstallMatch[1]);
            const body: Record<string, unknown> = await readJson(req).catch(
                () => ({}),
            );
            const deleteContent = body?.deleteContent === true;
            const installedModules = await moduleService.list();
            const manifest = installedModules.find(
                (entry) => entry.uuid === moduleUuid,
            );
            if (restartRequiredModules.has(moduleUuid)) {
                sendRestartRequired(res);
                return true;
            }
            const enabled = () =>
                manifest && hooks?.getStatus?.(manifest.id) === "enabled";
            const disableFirst = "Disable the module before uninstalling it.";
            if (enabled()) {
                res.writeHead(409, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "module_enabled",
                            message: disableFirst,
                        },
                    }),
                );
                return true;
            }
            const job = tasks.enqueue(
                {
                    moduleUuid,
                    moduleId: manifest?.id ?? "",
                    action: "uninstall",
                    scheduled: false,
                },
                async () => {
                    // A related enable can restore this dependent while the uninstall waits.
                    if (enabled())
                        throw new ModuleTaskError(
                            "module_enabled",
                            disableFirst,
                        );
                    if (manifest) {
                        const cleanupSupported = await hooks?.beforeUninstall?.(
                            manifest.id,
                            {
                                deleteContent,
                            },
                        );
                        if (deleteContent && cleanupSupported === false) {
                            throw new ModuleTaskError(
                                "module_content_cleanup_unavailable",
                                "This module must provide an uninstallModule hook before Cognis can delete its external content.",
                            );
                        }
                    }
                    await marketplace.uninstall(moduleUuid);
                    if (manifest) await hooks?.onUninstalled?.(manifest.id);
                    hooks?.log?.("warn", "External module deleted.", {
                        ...logMetadata,
                        accountId: claims.sub,
                        moduleId: manifest?.id,
                        moduleUuid,
                        deleteContent,
                    });
                },
                (error) => {
                    hooks?.log?.("error", "module_uninstall_failed", {
                        ...logMetadata,
                        moduleUuid,
                        errorName:
                            error instanceof Error
                                ? error.name
                                : "UnknownError",
                    });
                    return new ModuleTaskError(
                        "module_uninstall_failed",
                        "Module uninstall failed.",
                        422,
                    );
                },
                installedModules,
            );
            await tasks.respond(
                res,
                job,
                req.headers.prefer === "respond-async",
                204,
            );
            return true;
        }
        if (url.pathname === "/api/v1/modules" && req.method === "GET") {
            const claims = ctx.requireAuth(req, res, "admin");
            if (!claims) return true;
            const manifests = (await moduleService.list()).filter(
                (manifest) => manifest.class !== "core",
            );
            const data = manifests.map((manifest) => ({
                ...manifest,
                restartRequired: restartRequiredModules.has(manifest.uuid),
                status: hooks?.getStatus?.(manifest.id) ?? "available",
            }));
            hooks?.log?.("debug", "Listed modules.", {
                ...logMetadata,
                accountId: claims.sub,
                count: data.length,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data }));
            return true;
        }
        if (
            url.pathname === "/api/v1/modules/integrity" &&
            req.method === "GET"
        ) {
            const claims = ctx.requireAuth(req, res, "admin");
            if (!claims) return true;
            const data = (await hooks?.getIntegrityReport?.()) ?? [];
            hooks?.log?.("debug", "Generated module integrity report.", {
                ...logMetadata,
                accountId: claims.sub,
                count: data.length,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data }));
            return true;
        }
        if (url.pathname === "/api/v1/modules/import/github") {
            if (req.method !== "POST") return false;
            const claims = ctx.requireAuth(req, res, "admin");
            if (!claims) return true;
            const body = await readJson(req);
            const repositoryUrl = String(body.repositoryUrl ?? "").trim();
            const versionTag = String(body.versionTag ?? "").trim();
            if (!repositoryUrl || !versionTag) {
                res.writeHead(400, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "invalid_body",
                            message:
                                "repositoryUrl and versionTag are required",
                        },
                    }),
                );
                return true;
            }
            const manifest = await moduleService.importFromGithub({
                repositoryUrl,
                versionTag,
            });
            await hooks?.onImported?.(manifest.id);
            hooks?.log?.("info", "Module imported from GitHub.", {
                ...logMetadata,
                accountId: claims.sub,
                moduleId: manifest.id,
                repositoryUrl,
                versionTag,
            });
            res.writeHead(200, { "content-type": "application/json" });
            res.end(JSON.stringify({ data: manifest }));
            return true;
        }

        const match = url.pathname.match(
            /^\/api\/v1\/modules\/([^/]+)\/(enable|disable)$/,
        );
        if (!match || req.method !== "POST") return false;

        const claims = ctx.requireAuth(req, res, "admin");
        if (!claims) return true;

        const moduleId = decodeURIComponent(match[1]);
        const action = match[2];
        const acknowledged =
            req.headers["x-cognis-external-module-disclaimer"] === "accepted" ||
            url.searchParams.get("acknowledgeExternalDisclaimer") === "true";
        const integrityAcknowledgement = String(
            req.headers["x-cognis-module-integrity-risk"] ?? "",
        );

        const installedModules = await moduleService.list();
        const lifecycleManifest = installedModules.find(
            (manifest) => manifest.id === moduleId,
        );
        if (
            lifecycleManifest &&
            restartRequiredModules.has(lifecycleManifest.uuid)
        ) {
            sendRestartRequired(res);
            return true;
        }

        const job = tasks.enqueue(
            {
                moduleUuid: lifecycleManifest?.uuid ?? moduleId,
                moduleId,
                action,
                scheduled: false,
            },
            async () => {
                if (action === "enable") {
                    const integrityFailures = (
                        (await hooks?.getIntegrityReport?.()) ?? []
                    ).filter(
                        (entry) =>
                            entry.moduleId === moduleId &&
                            entry.status !== "ok",
                    );
                    const integrityToken = createHash("sha256")
                        .update(JSON.stringify(integrityFailures))
                        .digest("hex");
                    if (
                        integrityFailures.length &&
                        integrityAcknowledgement !==
                            `accepted:${integrityToken}`
                    ) {
                        throw new ModuleTaskError(
                            "module_integrity_acknowledgement_required",
                            "Module files have missing or mismatched SHASUMs.",
                            409,
                            { integrityFailures, integrityToken },
                        );
                    }
                    if (integrityFailures.length) {
                        hooks?.log?.(
                            "warn",
                            "Module integrity risk acknowledged before enablement.",
                            {
                                ...logMetadata,
                                accountId: claims.sub,
                                moduleId,
                                integrityFailures,
                            },
                        );
                    }
                    if (
                        !acknowledged &&
                        (await moduleService.requiresExternalAcknowledgement?.(
                            moduleId,
                        ))
                    ) {
                        throw new ModuleTaskError(
                            "external_module_acknowledgement_required",
                            "External module disclaimer acknowledgement is required.",
                            400,
                        );
                    }
                    try {
                        await hooks?.beforeEnable?.(moduleId);
                    } catch (error) {
                        hooks?.log?.(
                            "error",
                            "Module enable validation failed.",
                            {
                                ...logMetadata,
                                accountId: claims.sub,
                                moduleId,
                                error:
                                    error instanceof Error
                                        ? error.message
                                        : String(error),
                            },
                        );
                        const validationError =
                            error instanceof ModuleEnableValidationError
                                ? error
                                : new ModuleEnableValidationError(
                                      "module_validation_failed",
                                      "Module validation failed.",
                                  );
                        throw new ModuleTaskError(
                            validationError.code,
                            validationError.message,
                        );
                    }
                }

                let result;
                try {
                    result =
                        action === "enable"
                            ? await moduleService.enable(moduleId, {
                                  acknowledgeExternalDisclaimer: acknowledged,
                              })
                            : await moduleService.disable(moduleId);
                } catch (error) {
                    hooks?.log?.("error", `Module ${action} failed.`, {
                        ...logMetadata,
                        accountId: claims.sub,
                        moduleId,
                        error:
                            error instanceof Error
                                ? error.message
                                : String(error),
                    });
                    throw error;
                }

                if (action === "enable") await hooks?.onEnabled?.(moduleId);
                if (action === "disable") {
                    await hooks?.onDisabled?.(moduleId, {
                        preserveEnabledState:
                            req.headers["x-cognis-module-lifecycle"] ===
                            "temporary-update",
                    });
                }
                hooks?.log?.(
                    action === "disable" ? "warn" : "info",
                    `Module ${action}d.`,
                    {
                        ...logMetadata,
                        accountId: claims.sub,
                        moduleId,
                        acknowledgedExternalDisclaimer: acknowledged,
                    },
                );

                return result;
            },
            (error) => {
                hooks?.log?.("error", "module_lifecycle_task_failed", {
                    ...logMetadata,
                    moduleId,
                    action,
                    errorName:
                        error instanceof Error ? error.name : "UnknownError",
                });
                return new ModuleTaskError(
                    "module_action_failed",
                    "Module action failed.",
                    422,
                );
            },
            installedModules,
        );
        await tasks.respond(res, job, req.headers.prefer === "respond-async");
        return true;
    };
    return Object.assign(handle, { tick });
}
