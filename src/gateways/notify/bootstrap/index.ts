import { readGatewayManifestVersion } from "../../reuse/manifest-version.js";
import { listAccessRoles } from "@cognis/core";
import path from "node:path";
import { readJson, type GatewayBootstrapContext } from "../../shared.js";
import { CoreNotificationGateway } from "../gateway.js";
import type { UserPreferenceStore } from "../../../api/reuse/preference-store.js";
import {
    parseSecuritySettings,
    SECURITY_SETTINGS_KEY,
} from "../../../api/reuse/security-settings.js";
import { type RouteContext } from "../../../api/reuse/route-context.js";
import { createNotificationRoutes } from "../routes/index.js";
import { loadNotificationStores } from "./stores.js";
import { createGatewayUiRegistryHooks } from "../../reuse/ui-registry-hooks.js";
import { createGatewayAdapterRoutes } from "./adapter-routes.js";

/**
 * Standard gateway bootstrap entry point. Discovers notification adapters,
 * wires notification routes into the route registry, and
 * registers this gateway in the gateway registry. Core never calls anything
 * inside this module directly.
 */
export async function bootstrap(ctx: GatewayBootstrapContext): Promise<void> {
    const manifestVersion = await readGatewayManifestVersion(
        import.meta.url,
        "../manifest.json",
    );
    const routeContext =
        ctx.capabilities.get<RouteContext>("auth:routeContext");
    const { notificationStore, notificationPreferenceStore } =
        await loadNotificationStores(ctx);
    await notificationStore.ensureSchema();
    ctx.log?.("info", "Notification store schema ready.", {
        component: "notify-gateway",
    });

    const gateway = new CoreNotificationGateway(
        notificationPreferenceStore,
        notificationStore,
        ctx.log,
    );

    const notifyAdaptersRoot = path.join(ctx.adaptersRoot, "notify");
    await gateway.discoverSenders(notifyAdaptersRoot);
    await gateway.loadPersistedConfigs();
    gateway.registerCategory("system", "ui.reuse.system_notifications");
    ctx.log?.("info", "Notification senders discovered and configured.", {
        component: "notify-gateway",
        adaptersRoot: notifyAdaptersRoot,
        senderCount: gateway.listSenders().length,
    });

    ctx.capabilities.contribute("notify:isSenderEnabled", (senderId: string) =>
        gateway.isSenderEnabled(senderId),
    );
    ctx.capabilities.contribute(
        "notify:registerAlwaysOnSender",
        (senderId: string) => gateway.registerAlwaysOnSender(senderId),
    );
    ctx.capabilities.contribute(
        "notify:testSender",
        (
            senderId: string,
            recipient: string,
            config?: Record<string, unknown>,
        ) => gateway.testSender(senderId, recipient, config),
    );
    ctx.capabilities.contribute("notify:listSenders", () =>
        gateway.listSenders(),
    );
    await gateway.bootstrapAdapters(notifyAdaptersRoot, {
        ...createGatewayUiRegistryHooks(ctx.uiRegistry, "notify"),
        capabilities: ctx.capabilities,
        isGatewayActive: () =>
            ctx.gatewayRegistry.get("notify")?.status === "active",
        registerCapabilityProvider: (provider) =>
            ctx.uiRegistry?.registerCapabilityProvider(provider),
        resolveAssetUrl: (url) => ctx.uiRegistry?.resolveAssetUrl(url) ?? url,
        registerRoute: (handler, gatewayId) =>
            ctx.routeRegistry.register(handler, gatewayId ?? "notify"),
        requireAuth: (req, res, minimumRole) =>
            Boolean(routeContext?.requireAuth(req, res, minimumRole)),
        readJson: (req) => readJson(req) as Promise<Record<string, unknown>>,
        log: ctx.log,
    });
    const preferenceStore =
        ctx.capabilities.get<UserPreferenceStore>("preferences:store");
    const getTrustedDomains = async (): Promise<string[]> => {
        if (!preferenceStore) return [];
        const raw = await preferenceStore
            .get("__system__", SECURITY_SETTINGS_KEY)
            .catch(() => null);
        return parseSecuritySettings(raw)?.trustedDomains ?? [];
    };

    const uiDirectory = path.resolve(
        process.cwd(),
        "src",
        "gateways",
        "notify",
        "ui",
    );

    ctx.routeRegistry.register(
        createNotificationRoutes(gateway, notificationStore, {
            listRoles: () =>
                (
                    ctx.capabilities.get<typeof listAccessRoles>(
                        "auth:listAccessRoles",
                    ) ?? listAccessRoles
                )(),
            getTrustedDomains,
            log: ctx.log,
            routeContext,
        }),
        "notify",
    );
    ctx.routeRegistry.register(
        createGatewayAdapterRoutes(
            "notify",
            gateway,
            ctx.gatewayRegistry,
            routeContext,
        ),
        "notify",
    );
    ctx.log?.("info", "Notification gateway routes registered.", {
        component: "notify-gateway",
    });

    ctx.routeRegistry.registerPrefix("/api/v1/notify", "notify");
    ctx.uiRegistry?.registerCapabilityProvider({
        scriptUrl: "/static/gateways/notify/adapter-client.js",
        providesCapabilities: ["notify:adapterClient"],
        access: { minRole: "admin" },
    });
    ctx.uiRegistry?.registerCapabilityProvider({
        scriptUrl: "/static/gateways/notify/tutorials.js",
        providesCapabilities: ["notify:pageTutorials"],
        access: { minRole: "user" },
    });
    ctx.gatewayRegistry.register({
        id: "notify",
        name: "Notification Gateway",
        version: manifestVersion,
        description: "Dispatches notifications via pluggable adapter senders.",
        publisher: "Cognis Labs HQ",
        required: true,
        hasAdapters: true,
    });

    ctx.uiRegistry?.registerAdminSection({
        id: "notifications",
        label: "ui.reuse.notifications",
        scriptUrl: "/static/gateways/notify/admin-section.js",
        stringsBaseUrl: "/static/gateways/notify/languages",
    });
    ctx.uiRegistry?.registerAdminSection({
        id: "broadcasts",
        label: "gateway.notify.admin.broadcast_label",
        scriptUrl: "/static/gateways/notify/broadcast-admin-section.js",
        stringsBaseUrl: "/static/gateways/notify/languages",
    });
    ctx.uiRegistry?.registerNavbarPlugin({
        scriptUrl: "/static/gateways/notify/broadcast-navbar-plugin.js",
    });
    ctx.uiRegistry?.registerStaticDirectory("notify", uiDirectory);
    ctx.uiRegistry?.registerSettingsSection({
        id: "notifications",
        label: "ui.reuse.notifications",
        scriptUrl: "/static/gateways/notify/notification-prefs.js",
    });
    if (ctx.flow.exists("construct-settings-ui")) {
        ctx.flow.extend(
            "construct-settings-ui",
            "resolve-sections",
            { id: "notify-gateway:resolve-sections" },
            () => ({
                gatewayId: "notify",
                sectionId: "notifications",
                scriptUrl: "/static/gateways/notify/notification-prefs.js",
            }),
        );
    }
    /**
     * notify:dispatch — one-shot notification dispatch helper for other
     * components.
     */
    ctx.capabilities.contribute(
        "notify:dispatch",
        async (envelope: Parameters<typeof gateway.dispatch>[0]) => {
            const profileIdentity = ctx.capabilities.get<{
                resolveAccountId(handle: unknown): Promise<string | null>;
            }>("social:profile:identity");
            const recipientAccountId = await profileIdentity
                ?.resolveAccountId(envelope.recipientUsername)
                .catch(() => null);
            return gateway.dispatch({
                ...envelope,
                recipientUsername:
                    recipientAccountId ?? envelope.recipientUsername,
            });
        },
    );
    /**
     * notify:dispatchToRole — role-based notification fan-out helper for
     * admin/module flows.
     */
    ctx.capabilities.contribute(
        "notify:dispatchToRole",
        async (
            role: "admin" | "teacher" | "user",
            envelope: Omit<
                Parameters<typeof gateway.dispatch>[0],
                "recipientUsername"
            >,
        ) => {
            const accountStore = ctx.capabilities.get<{
                list(): Promise<
                    Array<{
                        accountId: string;
                        username: string;
                        role?: string;
                    }>
                >;
            }>("auth:accountStore");
            if (!accountStore) return { recipients: [], dispatched: [] };
            const users = await accountStore.list();
            const recipients = users
                .filter((user) => {
                    const userRole = user.role ?? "user";
                    if (role === "admin")
                        return userRole === "admin" || userRole === "owner";
                    if (role === "teacher") return userRole === "teacher";
                    return userRole === "user";
                })
                .map((user) => user.accountId);
            const dispatched: Array<{
                recipientUsername: string;
                result: Awaited<ReturnType<typeof gateway.dispatch>>;
            }> = [];
            for (const recipientUsername of recipients) {
                const result = await gateway.dispatch({
                    ...envelope,
                    recipientUsername,
                });
                dispatched.push({ recipientUsername, result });
            }
            return { recipients, dispatched };
        },
    );
    /**
     * notify:registerCategory — allows other components to register categories
     * through this gateway.
     */
    ctx.capabilities.contribute(
        "notify:registerCategory",
        (id: string, label: string) => gateway.registerCategory(id, label),
    );

    ctx.capabilities.contribute(
        "notify:setSenderEnabled",
        async (senderId: string, enabled: boolean) => {
            if (enabled) {
                await gateway.enableSender(senderId);
            } else {
                await gateway.disableSender(senderId);
            }
        },
    );
    ctx.capabilities.contribute(
        "notify:onSenderEnabledChange",
        (
            listenerId: string,
            listener: (
                senderId: string,
                enabled: boolean,
            ) => Promise<void> | void,
        ) => gateway.onSenderEnabledChange(listenerId, listener),
    );
    ctx.capabilities.contribute(
        "notify:updateSenderConfig",
        (senderId: string, patch: Record<string, unknown>) =>
            gateway.updateProviderConfig(senderId, patch),
    );
    ctx.capabilities.contribute(
        "notify:onSenderConfigChange",
        (
            listenerId: string,
            listener: (
                senderId: string,
                config: Record<string, unknown>,
            ) => Promise<void> | void,
        ) => gateway.onSenderConfigChange(listenerId, listener),
    );
    if (ctx.flow.exists("bootstrap-platform")) {
        ctx.flow.extend(
            "bootstrap-platform",
            "register-flows",
            { id: "notify-gateway:bootstrap-registration" },
            () => ({
                gatewayId: "notify",
                registeredFlowIds: ["login", "construct-login-ui"],
            }),
        );
    }
    ctx.log?.("info", "Notification gateway initialized.", {
        component: "notify-gateway",
        senderCount: gateway.listSenders().length,
    });
}
