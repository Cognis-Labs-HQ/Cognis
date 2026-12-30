import { registerShareContentFlow } from "./load-content.js";
import { registerGuestCredentialAccess } from "./credential-access.js";
import { requireBootstrapScope, type Ctx } from "@cognis/core";
import { registerGuestSessionStatus } from "./guest-session-status.js";
import { createShareMaintenance } from "./maintenance.js";
import type { RegisterNotificationAction } from "../../notify/contracts/action-delivery.js";
import { readGatewayManifestVersion } from "../../reuse/manifest-version.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { GatewayBootstrapContext } from "../../shared.js";
import type { DatabaseExecutor } from "../../db/reuse/db-executor.js";
import { createGatewayUiRegistryHooks } from "../../reuse/ui-registry-hooks.js";
import {
    resolveRouteContext,
    type RouteContext,
} from "../../../api/reuse/route-context.js";
import { ShareTokenStore } from "../gateway/store.js";
import { GuestProfileStore } from "../gateway/guest-profile-store.js";
import { ShareApprovalRequestStore } from "../gateway/approval-request-store.js";
import { CoreShareGateway } from "../gateway/index.js";
import { ShareAdapterConfigStore } from "../gateway/adapter-config-store.js";
import { registerShareBootstrapHooks } from "./flow-registrations.js";
import {
    registerShareApprovalFlow,
    requestShareApproval,
    type ShareApprovalInput,
} from "./approval.js";
import { createShareRoutes } from "./routes.js";
import {
    hasShareCapability,
    resolveShareDelegatedAccess,
    resolveShareGuestAccess,
    resolveShareGuestId,
    resolveShareGuestSessionId,
} from "../reuse/share-guest.js";

const GATEWAY_ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
);
const SHARE_ADAPTERS_ROOT = path.resolve(GATEWAY_ROOT, "../../adapters/share");

const GUEST_PROFILE_CLEANUP_INTERVAL_MS = 15 * 60 * 1000;

export async function bootstrap(ctx: GatewayBootstrapContext): Promise<void> {
    const manifestVersion = await readGatewayManifestVersion(
        import.meta.url,
        "../manifest.json",
    );
    const databaseExecutor =
        ctx.capabilities.get<DatabaseExecutor>("db:executor");
    if (!databaseExecutor) {
        return;
    }
    const routeContext = resolveRouteContext(
        ctx.capabilities.get<RouteContext>("auth:routeContext"),
    );
    const store = new ShareTokenStore(databaseExecutor, ctx.log);
    const guestProfileStore = new GuestProfileStore(databaseExecutor);
    const approvalRequestStore = new ShareApprovalRequestStore(
        databaseExecutor,
    );
    const adapterConfigStore = new ShareAdapterConfigStore(databaseExecutor);
    const gateway = new CoreShareGateway(
        store,
        guestProfileStore,
        approvalRequestStore,
        undefined,
        ctx.capabilities.get.bind(ctx.capabilities),
        adapterConfigStore,
    );
    const registerEmailAction =
        ctx.capabilities.get<RegisterNotificationAction>(
            "notify:registerEmailPurpose",
        );
    const emailPurpose = registerEmailAction
        ? await registerEmailAction("shareLinks", (variables) => ({
              subject: `${variables.senderName} shared ${variables.resourceName} with you`,
              body: `${variables.senderName} shared the ${variables.resourceTypeLabel} “${variables.resourceName}” with you.\n\nOpen the shared item:\n${variables.url}`,
              senderName: "Cognis Share",
              actionUrl: variables.url,
              actionLabel: "Open Shared Item",
          }))
        : undefined;
    ctx.capabilities.get<(id: string, label: string) => void>(
        "notify:registerCategory",
    )?.("share", "ui.reuse.share");
    const dispatchNotification =
        ctx.capabilities.get<
            (notification: Record<string, unknown>) => Promise<unknown>
        >("notify:dispatch");
    const notifyExpiredShares = async (signal: AbortSignal): Promise<void> => {
        if (!dispatchNotification) return;
        const expiredShares = await gateway.claimExpiredNotifications();
        for (const share of expiredShares) {
            if (signal.aborted) return;
            const accountIds = new Set([
                share.ownerAccountId,
                ...share.accessControls.recipients
                    .filter((recipient) => recipient.type === "user")
                    .map((recipient) => recipient.id),
            ]);
            const results = await Promise.allSettled(
                Array.from(accountIds).map((accountId) =>
                    dispatchNotification({
                        category: "share",
                        recipientUsername: accountId,
                        subject: "A share expired",
                        body: `${share.label || "A shared item"} has expired.`,
                        actionUrl: "/shares",
                        senderName: "Cognis Share",
                        metadata: { shareId: share.id },
                    }),
                ),
            );
            const failures = results.filter(
                (result): result is PromiseRejectedResult =>
                    result.status === "rejected",
            );
            if (failures.length > 0) {
                ctx.log?.(
                    "error",
                    "Failed to deliver one or more expired share notifications; delivery will be retried.",
                    {
                        component: "share-gateway",
                        operation: "notify_expired_shares",
                        shareId: share.id,
                        errors: failures.map((failure) =>
                            failure.reason instanceof Error
                                ? failure.reason.message
                                : String(failure.reason),
                        ),
                    },
                );
                continue;
            }
            if (signal.aborted) return;
            await gateway.markExpirationNotificationSent(share.id);
        }
    };
    await gateway.ensureSchema();
    await adapterConfigStore.ensureSchema();
    await gateway.discoverAdapters(SHARE_ADAPTERS_ROOT, ctx);
    await gateway.loadAdapterConfigs();

    ctx.capabilities.contribute(
        "share:mintToken",
        gateway.issueToken.bind(gateway),
    );
    ctx.capabilities.contribute(
        "share:listTokens",
        gateway.listTokens.bind(gateway),
    );
    ctx.capabilities.contribute(
        "share:listReceivedTokens",
        gateway.listReceivedTokens.bind(gateway),
    );
    ctx.capabilities.contribute(
        "share:listByResource",
        gateway.listByResource.bind(gateway),
    );
    ctx.capabilities.contribute(
        "share:resolveUserAccess",
        gateway.resolveUserAccess.bind(gateway),
    );
    ctx.capabilities.contribute(
        "share:unlockUserAccess",
        gateway.unlockUserAccess.bind(gateway),
    );
    ctx.capabilities.contribute(
        "share:deleteToken",
        gateway.deleteToken.bind(gateway),
    );
    ctx.capabilities.contribute(
        "share:removeUserRecipient",
        async (input: { shareId: string; recipientAccountId: string }) => {
            const result = await gateway.removeUserRecipient(input);
            ctx.log?.("info", "Removed recipient from user share.", {
                component: "share-gateway",
                operation: "remove_user_recipient",
                shareId: input.shareId,
                recipientAccountId: input.recipientAccountId,
                result,
            });
            return result;
        },
    );
    ctx.capabilities.contribute(
        "share:deleteResourceShares",
        async (input: {
            ownerAccountId: string;
            resourceType: string;
            resourceId: string;
        }) => {
            const deletedCount = await gateway.deleteResourceShares(input);
            ctx.log?.("info", "Deleted shares for removed resource.", {
                component: "share-gateway",
                operation: "delete_resource_shares",
                ...input,
                deletedCount,
            });
            return deletedCount;
        },
    );
    ctx.capabilities.contribute(
        "share:updateToken",
        gateway.updateToken.bind(gateway),
    );
    ctx.capabilities.contribute(
        "share:resolveToken",
        gateway.resolveToken.bind(gateway),
    );
    ctx.capabilities.contribute(
        "share:inspectToken",
        gateway.inspectToken.bind(gateway),
    );
    ctx.capabilities.contribute(
        "share:getTokenById",
        gateway.getTokenById.bind(gateway),
    );
    ctx.capabilities.contribute(
        "share:getGuestProfile",
        gateway.getGuestProfile.bind(gateway),
    );
    ctx.capabilities.contribute(
        "share:buildAbsoluteUrl",
        gateway.buildAbsoluteUrl.bind(gateway),
    );

    registerGuestCredentialAccess(ctx, gateway);
    const getActiveGuestGrant = async (shareId: string) => {
        const record = await gateway.getTokenById(shareId);
        return record && !gateway.isTokenExpired(record) ? record : null;
    };
    ctx.capabilities.contribute("share:resolveGuestId", resolveShareGuestId);
    ctx.capabilities.contribute(
        "share:resolveGuestSessionId",
        resolveShareGuestSessionId,
    );
    ctx.capabilities.contribute("share:hasCapability", hasShareCapability);
    ctx.capabilities.contribute(
        "share:resolveGuestAccess",
        (
            options: Omit<
                NonNullable<Parameters<typeof resolveShareGuestAccess>[0]>,
                "getTokenById" | "getGuestProfile"
            >,
        ) =>
            resolveShareGuestAccess({
                ...options,
                getTokenById: getActiveGuestGrant,
                getGuestProfile: gateway.getGuestProfile.bind(gateway),
            }),
    );
    ctx.capabilities.contribute(
        "share:resolveDelegatedAccess",
        (
            options: Omit<
                NonNullable<Parameters<typeof resolveShareDelegatedAccess>[0]>,
                "getTokenById" | "getGuestProfile" | "runDelegationFlow"
            >,
        ) =>
            resolveShareDelegatedAccess({
                ...options,
                getTokenById: getActiveGuestGrant,
                getGuestProfile: gateway.getGuestProfile.bind(gateway),
                runDelegationFlow: (flowInput) =>
                    ctx.flow.run("resolve-share-delegated-access", flowInput),
            }),
    );
    ctx.capabilities.contribute(
        "share:listPendingApprovalsForAccount",
        gateway.listPendingApprovalsForAccount.bind(gateway),
    );
    registerShareApprovalFlow({ ctx, gateway });
    ctx.capabilities.contribute(
        "share:requestApproval",
        (request: ShareApprovalInput) => requestShareApproval({ ctx, request }),
    );

    const root = ctx.capabilities.require<Ctx>("system:ctx");
    registerShareContentFlow(root);
    registerGuestSessionStatus(root);
    await registerShareBootstrapHooks({ ctx, gateway });

    ctx.routeRegistry.register(
        createShareRoutes({
            emailPurpose,
            gateway,
            routeContext,
            uiRoot: path.join(GATEWAY_ROOT, "ui"),
            flow: ctx.flow,
            log: ctx.log,
        }),
        "share",
    );

    const uiHooks = createGatewayUiRegistryHooks(ctx.uiRegistry, "share");
    uiHooks.registerStaticDirectory("share", GATEWAY_ROOT);
    const shareViewStylesheets = [
        "/static/styles/page-builder.css",
        "/static/styles/reuse/layout.css",
        "/static/styles/reuse/page-sections.css",
        "/static/gateways/share/ui/app/share-layout.css",
    ];
    for (const adapter of gateway.listAdapters()) {
        if (!adapter.deliveryPage) continue;
        uiHooks.registerSpaRoute({
            id: adapter.deliveryPage.id,
            pattern: adapter.deliveryPage.pattern,
            base: "/share",
            scriptUrl: adapter.deliveryPage.scriptUrl,
            stylesheets: shareViewStylesheets,
            ...(adapter.deliveryPage.access
                ? { access: adapter.deliveryPage.access }
                : {}),
        });
    }
    uiHooks.registerSpaRoute({
        id: "shares-page",
        pattern: "^/shares$",
        base: "/shares",
        scriptUrl: "/static/gateways/share/ui/app/shares/index.js",
        stylesheets: [
            "/static/styles/page-builder.css",
            "/static/styles/reuse/page-sections.css",
            "/static/styles/reuse/graph.css",
            "/static/gateways/share/ui/app/shares/index.css",
        ],
        access: { minRole: "user" },
    });
    for (const adapter of gateway.listAdapters()) {
        uiHooks.registerAdapterStaticDirectory(
            adapter.id,
            path.join(SHARE_ADAPTERS_ROOT, adapter.id),
        );
        for (const plugin of adapter.navbarPlugins ?? []) {
            uiHooks.registerNavbarPlugin(
                plugin.scriptUrl,
                () => gateway.isAdapterEnabled(adapter.id),
                plugin.providesCapabilities,
            );
        }
    }
    uiHooks.registerNavbarPlugin(
        "/static/gateways/share/ui/approval-poller.js",
    );
    uiHooks.registerNavbarPlugin(
        "/static/gateways/share/ui/received-share-action.js",
    );
    uiHooks.registerNavbarPlugin(
        "/static/gateways/share/ui/navbar.js",
        undefined,
        ["share:uiClient"],
    );
    ctx.uiRegistry?.registerCapabilityProvider({
        scriptUrl: "/static/gateways/share/ui/provider.js",
        providesCapabilities: ["share:uiGateway"],
    });

    ctx.routeRegistry.registerPrefix("/api/v1/share", "share");
    ctx.gatewayRegistry.register({
        id: "share",
        name: "Share Gateway",
        version: manifestVersion,
        description: "Public share token orchestration for Cognis resources.",
        publisher: "Cognis Labs HQ",
    });

    const maintenance = createShareMaintenance(
        ctx.capabilities.require<Ctx>("system:ctx"),
        [
            { operation: "notify_expired_shares", run: notifyExpiredShares },
            {
                operation: "purge_expired_share_tokens",
                run: () => gateway.purgeExpiredShareTokens(),
            },
            {
                operation: "purge_expired_guest_profiles",
                run: () => gateway.purgeExpiredGuestProfiles(),
            },
            {
                operation: "purge_expired_approval_requests",
                run: () => gateway.purgeExpiredApprovalRequests(),
            },
        ],
        ctx.log,
        GUEST_PROFILE_CLEANUP_INTERVAL_MS,
    );
    requireBootstrapScope().registerDisposer(maintenance);
    void maintenance.run();
}
