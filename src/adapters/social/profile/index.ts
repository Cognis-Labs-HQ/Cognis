import { registerAvatarReadFlow } from "./routes/visibility.js";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { IncomingMessage, ServerResponse } from "node:http";
import { DatabaseProfileStore } from "./store.js";
import { DatabaseUserPreferenceStore } from "./preference-store.js";
import { createProfileRoutes } from "./routes/index.js";
import { registerProfileMediaFlowHooks } from "./routes/media-flow-hooks.js";
import { createSocialRoutes } from "./routes/social.js";
import { createFollowersCapability } from "./follow-membership.js";
import { createProfileIdentityCapability } from "./identity.js";
import { createPostRoutes } from "./routes/posts.js";
import { createPreferencesRoutes } from "./routes/preferences.js";
import {
    AVAILABILITY_STATUSES,
    createAvailabilityRoutes,
    AvailabilityPresenceStore,
    readStoredManualAvailability,
    resolveEffectiveAvailability,
    type CalendarAvailability,
} from "./routes/availability/index.js";
import type { AccountLifecycleState, AccountRole } from "./store.js";
import type {
    SocialAdapter,
    SocialAdapterBootstrapCtx,
} from "../../../gateways/social/gateway.js";
import {
    createProfileFileClient,
    createProfileNamespaceClientRequest,
    type ProfileFileClient,
} from "./routes/profile-file-client.js";
import {
    resolveRouteContext,
    type RouteContext,
} from "../../../api/reuse/route-context.js";
import type { DatabaseExecutor } from "../../../gateways/db/reuse/db-executor.js";
import {
    CTX_CAPABILITY,
    type CapabilityContracts,
    type Ctx,
} from "@cognis/core";

const ADAPTER_UI_ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "ui",
);

let adapterReady = false;

export function createSocialAdapter(): SocialAdapter {
    return {
        adapterId: "profile",
        adapterName: "Profile",
        isConfigured: () => adapterReady,
    };
}

/**
 * Creates page-serving route handlers for the profile SPA pages. Owned by
 * the profile adapter so that removing the adapter also removes the profile
 * pages — core has no knowledge of them.
 *
 * When `isAdapterEnabled` is supplied and returns `false`, all profile page
 * routes return `false` so that the server's 404 handler takes over,
 * preventing access to the profile UI while the social gateway is disabled.
 */
export function createProfilePageRoutes(
    routeContext?: RouteContext,
    isAdapterEnabled?: () => boolean,
) {
    const ctx = resolveRouteContext(routeContext);
    return async (
        req: IncomingMessage,
        res: ServerResponse,
        url: URL,
    ): Promise<boolean> => {
        if (req.method && req.method !== "GET") return false;

        if (isAdapterEnabled && !isAdapterEnabled()) return false;

        if (url.pathname === "/profile") {
            const session = ctx.getCookieSession(req);
            if (!session) {
                res.writeHead(302, { location: "/login" });
                res.end();
                return true;
            }
            res.writeHead(302, {
                location: `/profile/${encodeURIComponent(session.sub)}`,
            });
            res.end();
            return true;
        }

        if (
            url.pathname.startsWith("/profile/") &&
            url.pathname.length > "/profile/".length
        ) {
            if (!ctx.getCookieSession(req)) {
                res.writeHead(302, { location: "/login" });
                res.end();
                return true;
            }
            try {
                const filePath = path.join(ADAPTER_UI_ROOT, "index.html");
                const file = await readFile(filePath);
                ctx.setPageSecurityHeaders(res);
                res.writeHead(200, {
                    "content-type": "text/html; charset=utf-8",
                    "cache-control": "no-store",
                });
                res.end(file);
            } catch {
                res.writeHead(404, { "content-type": "application/json" });
                res.end(
                    JSON.stringify({
                        error: {
                            code: "not_found",
                            message: "Asset not found.",
                        },
                    }),
                );
            }
            return true;
        }

        return false;
    };
}

/**
 * Profile Adapter for the Social Gateway. Owns user profiles, social graph,
 * posts, file storage, and per-user preferences. Contributes the following
 * capabilities to the shared CapabilityStore so other adapters and the core
 * API can consume them without holding direct references:
 *
 *   profile:createProfile   — (accountId, handle, role?, displayName?) => void
 *                              Called by auth and user routes on register/login
 *                              to ensure a profile row exists.
 *   profile:setRoleByHandle — (handle, role) => void
 *                              Called by user:role route when this adapter is
 *                              present so profile rows stay in sync.
 *   preferences:store       — DatabaseUserPreferenceStore for per-user settings.
 *   social:profileStore     — DatabaseProfileStore for cross-adapter lookup
 *                              (e.g. messages adapter handle resolution).
 *
 * Profile API routes are always registered. Avatar/banner routes return
 * `503 file_storage_unavailable` when the files gateway's namespaced
 * capabilities are absent. Avatar/banner uploads register the "profile"
 * namespace and only activate when files:namespace is present.
 */
export async function bootstrapSocialAdapter(
    ctx: SocialAdapterBootstrapCtx,
): Promise<void> {
    const routeContext =
        ctx.capabilities.get<RouteContext>("auth:routeContext");
    const databaseExecutor =
        ctx.capabilities.get<DatabaseExecutor>("db:executor");

    if (!databaseExecutor) {
        ctx.log?.(
            "warn",
            "Profile adapter: no database executor available — profile features disabled.",
            { component: "social-profile-adapter" },
        );
        return;
    }

    const profileStore = new DatabaseProfileStore(databaseExecutor);
    await profileStore.ensureSchema();
    const deleteAccountActivity = async (accountId: string) => {
        await databaseExecutor.transaction(async (transactionDatabase) => {
            for (const column of ["follower_id", "following_id"]) {
                await transactionDatabase.executeCommand({
                    option: "DELETE",
                    table: "account_follows",
                    where: [{ column, value: accountId }],
                });
            }
            for (const column of ["blocker_id", "blocked_id"]) {
                await transactionDatabase.executeCommand({
                    option: "DELETE",
                    table: "account_blocks",
                    where: [{ column, value: accountId }],
                });
            }
            for (const table of ["posts", "account_profiles"]) {
                await transactionDatabase.executeCommand({
                    option: "DELETE",
                    table,
                    where: [{ column: "account_id", value: accountId }],
                });
            }
            await transactionDatabase.executeCommand({
                option: "DELETE",
                table: "user_preferences",
                where: [{ column: "account_id", value: accountId }],
            });
        });
        ctx.log?.("info", "Deleted user profile and social activity.", {
            component: "social-profile-adapter",
            operation: "delete_user_activity",
            accountId,
        });
    };
    ctx.capabilities.get<
        (ownerId: string, purge: (accountId: string) => Promise<void>) => void
    >("auth:registerAccountDataOwner")?.("profile", deleteAccountActivity);
    ctx.flow?.extend(
        "deprovision-user",
        "cleanup-dependencies",
        { id: "social-profile:delete-user-activity" },
        async (stageCtx) => {
            const username = stageCtx.ctx
                .requireCapability<CapabilityContracts>("system:contracts")
                .resolve<{
                    deletedAccount(
                        input: unknown,
                        stageResults: object,
                    ): string | undefined;
                }>("auth:deprovisionOutcome", 1)
                .deletedAccount(stageCtx.input, stageCtx.stageResults);
            if (typeof username !== "string" || !username.trim()) {
                return { cleaned: false };
            }
            const accountId = username.trim().toLowerCase();
            await deleteAccountActivity(accountId);
            return { cleaned: true, accountId };
        },
    );
    ctx.log?.("info", "Profile store schema ready.", {
        component: "social-profile-adapter",
    });

    const preferenceStore = new DatabaseUserPreferenceStore(databaseExecutor);
    await preferenceStore.ensureSchema();
    const availabilityPresenceStore = new AvailabilityPresenceStore();
    /**
     * preferences:store — per-user settings persistence consumed by shared UI
     * and gateways.
     */
    ctx.capabilities.contribute("preferences:store", preferenceStore);
    /**
     * social:profileStore — profile/search/social-graph storage exported to
     * peer adapters and modules.
     */
    ctx.capabilities.contribute("social:profileStore", profileStore);
    const profileIdentity = createProfileIdentityCapability(profileStore, () =>
        ctx.isAdapterEnabled("profile"),
    );
    ctx.capabilities.contribute("social:profile:identity", profileIdentity);
    const followers = createFollowersCapability(profileStore);
    ctx.capabilities.contribute("social:profile:followers", followers);
    const systemCtx = ctx.capabilities.require<Ctx>(CTX_CAPABILITY);
    registerAvatarReadFlow(systemCtx);
    systemCtx.contributePublicCapability(
        "social:profile:identity",
        profileIdentity,
    );
    systemCtx.contributeCapability("social:profile:followers", followers);
    ctx.capabilities.contribute("social:getAvailabilityStatuses", () => [
        ...AVAILABILITY_STATUSES,
    ]);
    ctx.capabilities.contribute(
        "social:getUserAvailability",
        async (accountId: string) => {
            const profile = await profileStore.getProfile(accountId);
            if (!profile) return null;
            const calendarResolver = ctx.capabilities.get<
                (
                    targetAccountId: string,
                ) => Promise<CalendarAvailability | null>
            >("calendar:getCurrentAvailability");
            const calendarAvailability = calendarResolver
                ? await calendarResolver(accountId)
                : null;
            const manualAvailability = readStoredManualAvailability(
                await preferenceStore.get(accountId, "availability"),
            );
            const effectiveAvailability = resolveEffectiveAvailability(
                manualAvailability,
                calendarAvailability,
            );
            const idle = availabilityPresenceStore.isIdle(accountId);
            return {
                handle: profile.handle,
                status: idle ? "idle" : effectiveAvailability.status,
                manualStatus: manualAvailability?.status ?? "free",
                source: idle ? "presence" : effectiveAvailability.source,
            };
        },
    );
    /**
     * social:profileLifecycle — profile-owned lifecycle boundary for account
     * archive/deactivate/reactivate transitions consumed by auth and admin
     * routes without mutating the profile store directly.
     */
    ctx.capabilities.contribute("social:profileLifecycle", {
        getState: async (accountId: string): Promise<AccountLifecycleState> =>
            (await profileStore.getProfile(accountId))?.lifecycleState ??
            "active",
        setState: async (
            accountId: string,
            lifecycleState: AccountLifecycleState,
        ): Promise<void> => {
            const existingProfile = await profileStore.getProfile(accountId);
            if (!existingProfile) {
                await profileStore.createProfile(accountId, accountId);
            }
            const updatedProfile = await profileStore.updateProfile(accountId, {
                lifecycleState,
            });
            if (!updatedProfile) {
                throw new Error(
                    `Unable to persist lifecycle state for account ${accountId}`,
                );
            }
        },
    });
    ctx.capabilities.contribute("social:profile:fileResources", {
        namespaceId: "profile",
    });
    ctx.log?.("info", "Profile preference store schema ready.", {
        component: "social-profile-adapter",
    });

    /**
     * profile:createProfile — creates a profile row for an account during
     * auth/registration flows.
     */
    ctx.capabilities.contribute(
        "profile:createProfile",
        async (
            accountId: string,
            handle: string,
            role?: string,
            displayName?: string,
        ): Promise<void> => {
            const getUsername =
                ctx.capabilities.get<
                    (accountId: string) => Promise<string | null>
                >("auth:getUsername");
            const username = await getUsername?.(accountId);
            if (!username) throw new Error("account_username_unavailable");
            await profileStore.createProfile(
                accountId,
                username,
                (role as AccountRole) ?? "user",
                displayName,
            );
        },
    );

    /**
     * profile:setRoleByHandle — synchronizes profile role metadata with account
     * role changes.
     */
    ctx.capabilities.contribute(
        "profile:setRoleByHandle",
        async (handle: string, role: string): Promise<void> => {
            await profileStore.setRoleByHandle(handle, role as AccountRole);
        },
    );

    ctx.capabilities.contribute(
        "profile:setRole",
        async (accountId: string, role: string): Promise<void> => {
            const profile = await profileStore.getProfile(accountId);
            if (!profile) return;
            await profileStore.setRoleByHandle(
                profile.handle,
                role as AccountRole,
            );
        },
    );

    /**
     * profile:getRole — reads profile-owned role metadata without exposing the
     * profile store to consumers.
     */
    ctx.capabilities.contribute(
        "profile:getRole",
        async (accountId: string): Promise<AccountRole | undefined> =>
            (await profileStore.getProfile(accountId))?.role,
    );
    ctx.capabilities.contribute(
        "profile:getHandle",
        async (accountId: string): Promise<string | undefined> =>
            (await profileStore.getProfile(accountId))?.handle,
    );

    const registerNamespace = ctx.capabilities.get<
        (definition: {
            id: string;
            ownerComponent: string;
            acl: { visibility: string };
        }) => void
    >("files:registerNamespace");
    const createNamespaceClient =
        ctx.capabilities.get<
            (request: {
                namespaceId: string;
                callerComponent: string;
            }) => Parameters<typeof createProfileFileClient>[0]
        >("files:namespace");

    let fileGateway: ProfileFileClient | undefined;
    if (registerNamespace && createNamespaceClient) {
        registerNamespace({
            id: "profile",
            ownerComponent: "social-profile",
            acl: { visibility: "component-managed" },
        });
        fileGateway = createProfileFileClient(
            createNamespaceClient(createProfileNamespaceClientRequest()),
        );
    }

    ctx.capabilities.contribute(
        "profile:applyExternalProfile",
        async (
            accountId: string,
            externalProfile: {
                handle?: string;
                displayName?: string;
                bio?: string;
                location?: string;
                website?: string;
                profileVisibility?: string;
                avatar?: { content: Uint8Array; contentType?: string };
                banner?: { content: Uint8Array; contentType?: string };
            },
        ): Promise<void> => {
            const updates: Parameters<typeof profileStore.updateProfile>[1] =
                {};
            const handle = String(externalProfile.handle ?? "")
                .trim()
                .replace(/^@/, "");
            if (handle) {
                const getUsername =
                    ctx.capabilities.get<
                        (accountId: string) => Promise<string | null>
                    >("auth:getUsername");
                const username = await getUsername?.(accountId);
                if (!username) throw new Error("account_username_unavailable");
                updates.handle = username;
            }
            if (
                externalProfile.profileVisibility === "hidden" ||
                externalProfile.profileVisibility === "private" ||
                externalProfile.profileVisibility === "friends" ||
                externalProfile.profileVisibility === "community"
            ) {
                updates.visibility = externalProfile.profileVisibility;
            }
            for (const field of [
                "displayName",
                "bio",
                "location",
                "website",
            ] as const) {
                const value = externalProfile[field];
                if (typeof value === "string" && value.trim()) {
                    updates[field] = value.trim();
                }
            }
            if (
                fileGateway &&
                externalProfile.avatar?.content instanceof Uint8Array
            ) {
                const stored = await fileGateway.store(
                    accountId,
                    externalProfile.avatar.content,
                    externalProfile.avatar.contentType,
                );
                updates.avatarKey = stored.key;
            }
            if (
                fileGateway &&
                externalProfile.banner?.content instanceof Uint8Array
            ) {
                const stored = await fileGateway.store(
                    accountId,
                    externalProfile.banner.content,
                    externalProfile.banner.contentType,
                );
                updates.bannerKey = stored.key;
            }
            await profileStore.updateProfile(accountId, updates);
        },
    );

    const dispatchNotification =
        ctx.capabilities.get<
            (envelope: {
                category: string;
                recipientUsername: string;
                subject: string;
                body: string;
                senderName?: string;
                actionUrl?: string;
                metadata?: Record<string, unknown>;
            }) => Promise<unknown>
        >("notify:dispatch");
    const registerNotificationCategory = ctx.capabilities.get<
        (id: string, label: string) => void
    >("notify:registerCategory");
    if (registerNotificationCategory) {
        registerNotificationCategory("social", "ui.app.profile.section.social");
    }
    const onMessagesProfileChanged = ctx.capabilities.get<
        (input: {
            accountId: string;
            handle?: string | null;
            displayName?: string | null;
            displayNameChanged?: boolean;
            avatarChanged?: boolean;
        }) => Promise<void>
    >("social:messages:onProfileChanged");

    if (fileGateway) {
        registerProfileMediaFlowHooks({
            flow: ctx.flow,
            profileStore,
            fileGateway,
            log: ctx.log,
            onProfileChanged: onMessagesProfileChanged ?? undefined,
        });
    }

    ctx.registerRoute(
        createProfileRoutes(
            profileStore,
            fileGateway ?? undefined,
            () => ctx.isGatewayEnabled(),
            ctx.log,
            onMessagesProfileChanged ?? undefined,
            routeContext,
        ),
        "social",
    );

    if (!fileGateway) {
        ctx.log?.(
            "warn",
            "Profile adapter: files:* capabilities not found — avatar/banner uploads unavailable.",
        );
    }

    ctx.registerRoute(
        createProfilePageRoutes(routeContext, () => ctx.isGatewayEnabled()),
        "social",
    );
    ctx.registerRoute(
        createSocialRoutes(profileStore, routeContext, {
            dispatchNotification: dispatchNotification ?? undefined,
        }),
        "social",
    );
    ctx.registerRoute(createPostRoutes(profileStore, routeContext), "social");
    ctx.registerRoute(
        createPreferencesRoutes(preferenceStore, routeContext),
        "social",
    );
    ctx.registerRoute(
        createAvailabilityRoutes(
            profileStore,
            preferenceStore,
            async (accountId) => {
                const resolver = ctx.capabilities.get<
                    (
                        targetAccountId: string,
                    ) => Promise<CalendarAvailability | null>
                >("calendar:getCurrentAvailability");
                return resolver ? resolver(accountId) : null;
            },
            routeContext,
            availabilityPresenceStore,
        ),
        "social",
    );
    ctx.log?.("info", "Profile adapter routes registered.", {
        component: "social-profile-adapter",
        hasFileGateway: Boolean(fileGateway),
    });

    const uiDirectory = path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        "ui",
    );
    ctx.registerAdapterStaticDirectory?.("social", "profile", uiDirectory);
    ctx.registerSpaRoute?.({
        id: "social-profile-page",
        requiredCapabilities: ["social:profileRequest"],
        pattern: "^/profile(?:/[^/]+)?$",
        base: "/profile",
        scriptUrl: "/static/adapters/social/profile/app.js",
        stylesheets: [
            "/static/styles/page-builder.css",
            "/static/styles/reuse/page-sections.css",
            "/static/adapters/social/profile/profile.css",
            "/static/adapters/social/profile/crop.css",
            "/static/styles/reuse/char-counter.css",
        ],
        isEnabled: () => ctx.isGatewayEnabled() && ctx.isAdapterEnabled(),
    });
    ctx.registerCapabilityProvider?.({
        scriptUrl: "/static/adapters/social/profile/provider.js",
        providesCapabilities: [
            "ui:profileAvatarRenderer",
            "social:profileUiClient",
            "social:profileRequest",
        ],
        isEnabled: () => ctx.isGatewayEnabled() && ctx.isAdapterEnabled(),
    });
    ctx.registerNavbarPlugin("/static/adapters/social/profile/navbar.js");
    ctx.registerAuthTypingMessage?.({
        id: "profile-social-space",
        textKey: "ui.app.login.typing.sample.5",
        ownerType: "adapter",
        ownerId: "social-profile",
    });

    ctx.log?.("info", "Profile adapter: initialized.", {
        component: "social-profile-adapter",
        hasFileGateway: Boolean(fileGateway),
    });

    adapterReady = true;
}
