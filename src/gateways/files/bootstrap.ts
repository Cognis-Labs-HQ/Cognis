import { bootstrapAdapter } from "../reuse/adapter-bootstrap.js";
import { readGatewayManifestVersion } from "../reuse/manifest-version.js";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
    FileStorageGateway,
    NamespaceDefinition,
    NamespaceFileClientFactory,
} from "@cognis/core";
import type { GatewayBootstrapContext } from "../shared.js";
import type { DatabaseExecutor } from "../db/reuse/db-executor.js";
import type { RouteContext } from "../../api/reuse/route-context.js";
import { resolveRouteContext } from "../../api/reuse/route-context.js";
import { NamespaceRegistry } from "./reuse/namespace-registry.js";
import { DatabaseFileObjectStore } from "./reuse/file-object-store.js";
import { NamespaceFileService } from "./reuse/namespace-file-service.js";
import type { FileQuotaStore } from "./reuse/quota-store-contract.js";
import { createFileRoutes, createQuotaAdminRoutes } from "./routes/index.js";
import {
    createLockedAdapterAdminRoutes,
    loadAdapterAdminCatalog,
} from "../reuse/adapter-admin-catalog.js";

async function loadLocalFileGateway(
    fileStorePath: string,
    adaptersRoot: string,
    context: GatewayBootstrapContext,
): Promise<FileStorageGateway> {
    const localAdapterPath = path.resolve(
        adaptersRoot,
        "file",
        "local",
        "index.ts",
    );
    const localAdapterModule = await import(
        `${localAdapterPath}?t=${Date.now()}`
    );
    const LocalAdapterGatewayClass = localAdapterModule.LocalFileGateway as
        (new (rootPath: string) => FileStorageGateway) | undefined;
    if (!LocalAdapterGatewayClass) {
        throw new Error("local_file_adapter_missing_gateway_class");
    }
    const create = () => new LocalAdapterGatewayClass(fileStorePath);
    return localAdapterModule.defineContracts !== undefined
        ? bootstrapAdapter(
              "files",
              "local",
              context,
              localAdapterModule,
              create,
          )
        : create();
}

async function loadQuotaStore(
    getDatabase: () => DatabaseExecutor | undefined,
    adaptersRoot: string,
    context: GatewayBootstrapContext,
): Promise<FileQuotaStore> {
    const quotaAdapterPath = path.resolve(
        adaptersRoot,
        "file",
        "quota",
        "index.ts",
    );
    const quotaAdapterModule = await import(
        `${quotaAdapterPath}?t=${Date.now()}`
    );
    const DatabaseFileQuotaStoreClass =
        quotaAdapterModule.DatabaseFileQuotaStore as
            | (new (
                  getDatabase: () => DatabaseExecutor | undefined,
              ) => FileQuotaStore)
            | undefined;
    if (!DatabaseFileQuotaStoreClass) {
        throw new Error("file_quota_adapter_missing_store_class");
    }
    const create = () => new DatabaseFileQuotaStoreClass(getDatabase);
    return quotaAdapterModule.defineContracts !== undefined
        ? bootstrapAdapter(
              "files",
              "quota",
              context,
              quotaAdapterModule,
              create,
          )
        : create();
}

/**
 * Standard gateway bootstrap entry point for the files gateway. Wires the
 * local storage adapter, the namespace registry, ACL enforcement, and the
 * quota adapter together into a NamespaceFileService, then contributes:
 *
 *   files:registerNamespace — (definition) => void
 *       Claims a namespace id. Called once by each owning component's
 *       bootstrap. Throws on duplicate registration.
 *   files:namespace — ({ namespaceId, callerComponent }) => NamespaceFileClient
 *       Binds a component to one namespace so call sites pass only actor/key
 *       details while the files gateway keeps enforcing namespace ACLs.
 *   files:put / files:store / files:get / files:delete / files:list
 *       Namespace-scoped file operations for in-process/component use.
 *       Every call is ACL- and quota-checked before reaching storage.
 *   files:quota:provisionUser — (username) => Promise<void>
 *       Snapshots current namespace/global default quotas into per-user
 *       rows. Called by auth/registration flows when a new account is
 *       created so quotas are locked in at creation time.
 *
 * The files gateway bootstraps before the DB gateway (see
 * GatewayService.bootstrap ordering notes), so the DB executor is resolved
 * lazily on first use rather than at bootstrap time. File creation without a
 * namespace is not supported — the legacy bare file:write/file:read/
 * file:append capabilities remain for non-user-content structured logging
 * only (see the logging gateway).
 */
export async function bootstrap(ctx: GatewayBootstrapContext): Promise<void> {
    const manifestVersion = await readGatewayManifestVersion(
        import.meta.url,
        "./manifest.json",
    );
    const mediaLocation = process.env.MEDIA_LOCATION ?? "/app/media";
    const fileStorePath = `${mediaLocation}/uploads`;
    const adaptersRoot =
        ctx.adaptersRoot ?? path.resolve(process.cwd(), "src", "adapters");
    const rawGateway = await loadLocalFileGateway(
        fileStorePath,
        adaptersRoot,
        ctx,
    );
    const getDatabase = () =>
        ctx.capabilities.get<DatabaseExecutor>("db:executor");
    const quotaStore = await loadQuotaStore(getDatabase, adaptersRoot, ctx);
    const objectStore = new DatabaseFileObjectStore(getDatabase);
    const registry = new NamespaceRegistry();
    const service = new NamespaceFileService(
        registry,
        rawGateway,
        objectStore,
        () => quotaStore,
    );

    registry.register({
        id: "default",
        ownerComponent: "core",
        acl: { visibility: "component-managed" },
    });
    registry.register({
        id: "user",
        ownerComponent: "core",
        acl: { visibility: "private-owner" },
    });

    ctx.capabilities.contribute(
        "files:registerNamespace",
        (definition: NamespaceDefinition) => {
            service.registerNamespace(definition);
        },
    );
    ctx.capabilities.contribute("files:namespace", ((request) =>
        service.createNamespaceClient(
            request.namespaceId,
            request.callerComponent,
        )) satisfies NamespaceFileClientFactory);
    ctx.capabilities.contribute("files:put", service.put.bind(service));
    ctx.capabilities.contribute("files:store", service.store.bind(service));
    ctx.capabilities.contribute("files:get", service.get.bind(service));
    ctx.capabilities.contribute("files:delete", service.delete.bind(service));
    ctx.capabilities.contribute("files:list", service.list.bind(service));
    ctx.capabilities.contribute(
        "files:quota:provisionUser",
        async (username: string) => {
            for (const namespace of registry.list()) {
                await quotaStore.ensureNamespaceDefault(namespace.id);
            }
            await quotaStore.provisionUser(username);
        },
    );

    // Retained for structured logging only (not user-uploaded content) — the
    // logging gateway consumes these directly rather than going through the
    // namespaced files:* surface.
    ctx.capabilities.contribute(
        "file:write",
        async (
            filePath: string,
            content: string | Uint8Array,
        ): Promise<void> => {
            await mkdir(path.dirname(filePath), { recursive: true });
            await writeFile(filePath, content);
        },
    );

    ctx.capabilities.contribute(
        "file:read",
        async (filePath: string): Promise<Buffer | null> => {
            try {
                return await readFile(filePath);
            } catch {
                return null;
            }
        },
    );

    ctx.capabilities.contribute(
        "file:append",
        async (filePath: string, content: string): Promise<void> => {
            await mkdir(path.dirname(filePath), { recursive: true });
            await appendFile(filePath, content, "utf8");
        },
    );

    const routeContext = resolveRouteContext(
        ctx.capabilities.get<RouteContext>("auth:routeContext"),
    );
    ctx.routeRegistry.register(
        createQuotaAdminRoutes(registry, () => quotaStore, routeContext),
        "files",
    );
    ctx.routeRegistry.register(
        createFileRoutes(service, routeContext),
        "files",
    );
    const adapterCatalog = await loadAdapterAdminCatalog(adaptersRoot, "file");
    ctx.routeRegistry.register(
        createLockedAdapterAdminRoutes("files", adapterCatalog, routeContext),
        "files",
    );

    ctx.routeRegistry.registerPrefix("/api/v1/files", "files");
    const uiDirectory = path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "ui",
    );
    ctx.uiRegistry?.registerStaticDirectory("files", uiDirectory);
    ctx.uiRegistry?.registerAdminSection({
        id: "file-namespace-quotas",
        label: "gateway.files.admin.title",
        scriptUrl: "/static/gateways/files/admin-section.js",
        stringsBaseUrl: "/static/gateways/files/languages",
    });
    ctx.uiRegistry?.registerCapabilityProvider({
        scriptUrl: "/static/gateways/files/provider.js",
        providesCapabilities: ["files:uiClient"],
    });
    ctx.uiRegistry?.registerCapabilityProvider({
        scriptUrl: "/static/gateways/files/tutorials.js",
        providesCapabilities: ["files:pageTutorials"],
        access: { minRole: "admin" },
    });
    ctx.gatewayRegistry.register({
        id: "files",
        name: "File Storage Gateway",
        version: manifestVersion,
        required: true,
        description:
            "Provides namespaced, ACL- and quota-enforced file storage for uploads, plus local file logging helpers.",
        publisher: "Cognis Labs HQ",
        hasAdapters: true,
    });
}
