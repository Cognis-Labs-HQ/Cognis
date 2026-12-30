import type {
    RegisterNotificationAction,
    SendEmailAction,
} from "../../notify/contracts/action-delivery.js";
import { readGatewayManifestVersion } from "../../reuse/manifest-version.js";
import path from "node:path";
import { type GatewayBootstrapContext } from "../../shared.js";
import type { DatabaseExecutor } from "../../db/reuse/db-executor.js";
import {
    CTX_CAPABILITY,
    requireBootstrapScope,
    type Ctx,
    type LocalAccountStore,
} from "@cognis/core";
import type { UserPreferenceStore } from "../../../api/reuse/preference-store.js";
import {
    parseSecuritySettings,
    SECURITY_SETTINGS_KEY,
} from "../../../api/reuse/security-settings.js";
import type { RouteContext } from "../../../api/reuse/route-context.js";
import { CoreRegistrationGateway } from "../gateway.js";
import {
    createRegistrationRoutes,
    type RegistrationProvider,
} from "./registration-routes.js";
import {
    registerRegistrationPreflight,
    REGISTRATION_PREFLIGHT_FLOW,
} from "./preflight.js";
import { createGatewayAdapterRoutes } from "./adapter-admin-routes.js";
import { authorizeAccountCreation } from "./account-creation-gate.js";
import { createRegistrationPageRoutes } from "./page-routes.js";
import { createGatewayUiRegistryHooks } from "../../reuse/ui-registry-hooks.js";

export async function bootstrap(ctx: GatewayBootstrapContext): Promise<void> {
    const manifestVersion = await readGatewayManifestVersion(
        import.meta.url,
        "../manifest.json",
    );
    const routeContext =
        ctx.capabilities.get<RouteContext>("auth:routeContext");
    const databaseExecutor =
        ctx.capabilities.require<DatabaseExecutor>("db:executor");
    const accountStore =
        ctx.capabilities.get<LocalAccountStore>("auth:accountStore");
    if (!accountStore) return;
    ctx.capabilities.require("auth:onboarding");

    const registerEmailAction =
        ctx.capabilities.get<RegisterNotificationAction>(
            "notify:registerEmailPurpose",
        );
    const invitePurpose = registerEmailAction
        ? await registerEmailAction("invite", (variables) => ({
              subject: "You are invited to Cognis",
              body: `${variables.inviterDisplayName} invited you to join Cognis.`,
              actionUrl: variables.inviteUrl,
              actionLabel: "Accept invitation",
          }))
        : undefined;
    const canSendInviteEmail = () =>
        Boolean(
            invitePurpose &&
            ctx.capabilities.get<() => boolean>("notify:emailAvailable")?.(),
        );
    const sendInviteEmail = invitePurpose
        ? async (
              recipient: string,
              inviterDisplayName: string,
              inviteUrl: string,
          ) => {
              const send =
                  ctx.capabilities.get<SendEmailAction>("notify:sendEmail");
              if (!send) throw new Error("email_delivery_unavailable");
              await send({
                  purpose: invitePurpose,
                  interactive: true,
                  recipientEmail: recipient,
                  variables: { inviterDisplayName, inviteUrl },
              });
          }
        : undefined;

    const createProfile = ctx.capabilities.get<
        (
            accountId: string,
            handle: string,
            role?: string,
            displayName?: string,
        ) => Promise<void>
    >("profile:createProfile");
    const provisionQuota = ctx.capabilities.get<
        (username: string) => Promise<void>
    >("files:quota:provisionUser");
    const createProfileAndQuota = createProfile
        ? async (
              accountId: string,
              handle: string,
              role?: string,
              displayName?: string,
          ): Promise<void> => {
              await createProfile(accountId, handle, role, displayName);
              await provisionQuota?.(accountId);
          }
        : undefined;
    const gateway = new CoreRegistrationGateway(databaseExecutor);
    await gateway.ensureSchema();
    ctx.log?.("info", "Registration gateway schema ready.", {
        component: "registration-gateway",
    });
    const registrationAdaptersRoot = path.join(
        ctx.adaptersRoot,
        "registration",
    );
    await gateway.discoverAdapters(
        registrationAdaptersRoot,
        {
            dbExecutor: databaseExecutor,
            accountStore,
            log: ctx.log,
            canSendInviteEmail,
            sendInviteEmail:
                sendInviteEmail ??
                (async () => {
                    throw new Error("email_delivery_unavailable");
                }),
            createProfile: createProfileAndQuota,
            async isEmailRegistered(email: string) {
                return (
                    (await ctx.capabilities.get<
                        (email: string) => Promise<boolean>
                    >("notify:isEmailRegistered")?.(email)) ?? false
                );
            },
            get upsertVerifiedPrimaryEmail() {
                return ctx.capabilities.get<
                    (accountId: string, email: string) => Promise<void>
                >("notify:upsertVerifiedPrimaryEmail");
            },
        },
        ctx,
    );
    await gateway.loadPersistedConfigs();
    ctx.log?.("info", "Registration adapters discovered and configured.", {
        component: "registration-gateway",
        adaptersRoot: registrationAdaptersRoot,
        adapterCount: gateway.listAdapters().length,
    });

    const preferenceStore =
        ctx.capabilities.get<UserPreferenceStore>("preferences:store");

    async function getTrustedDomains(): Promise<string[]> {
        if (!preferenceStore) return [];
        const raw = await preferenceStore
            .get("__system__", SECURITY_SETTINGS_KEY)
            .catch(() => null);
        return parseSecuritySettings(raw)?.trustedDomains ?? [];
    }

    function isGatewayEnabled(): boolean {
        return ctx.gatewayRegistry.get("registration")?.status !== "disabled";
    }

    const listProviders = (includeRegistered = false) =>
        ctx.capabilities.get<
            (options: { includeRegistered: boolean }) => RegistrationProvider[]
        >("auth:listRegistrationProviders")?.({ includeRegistered }) ?? [];
    const preflight = registerRegistrationPreflight({
        ctx,
        gateway,
        accountStore,
        isGatewayEnabled,
    });
    const publishPreflightRoute = () =>
        ctx.routeRegistry.register(preflight, "registration");
    let removePreflightRoute = publishPreflightRoute();
    const unpublishPreflightRoute = () => {
        removePreflightRoute();
    };
    unpublishPreflightRoute.reactivate = () => {
        removePreflightRoute = publishPreflightRoute();
    };
    requireBootstrapScope(
        ctx.capabilities.require<Ctx>(CTX_CAPABILITY),
    ).registerDisposer(unpublishPreflightRoute);
    ctx.routeRegistry.register(
        createRegistrationRoutes(
            gateway,
            accountStore,
            getTrustedDomains,
            isGatewayEnabled,
            ctx.log,
            routeContext,
            () => listProviders(true),
        ),
        "registration",
    );
    ctx.routeRegistry.register(
        createRegistrationPageRoutes(
            accountStore,
            isGatewayEnabled,
            routeContext,
        ),
        "registration",
    );
    ctx.log?.("info", "Registration gateway routes registered.", {
        component: "registration-gateway",
    });
    const uiDirectory = path.resolve(
        process.cwd(),
        "src",
        "gateways",
        "registration",
        "ui",
    );
    ctx.uiRegistry?.registerAdminSection({
        id: "registration",
        label: "ui.reuse.registration",
        isEnabled: isGatewayEnabled,
        scriptUrl: "/static/gateways/registration/admin-section.js",
        stringsBaseUrl: "/static/gateways/registration/languages",
    });
    ctx.uiRegistry?.registerStaticDirectory("registration", uiDirectory);
    const uiHooks = createGatewayUiRegistryHooks(
        ctx.uiRegistry,
        "registration",
    );
    uiHooks.registerSpaRoute({
        id: "registration-invite-page",
        pattern: "^/invite$",
        base: "/invite",
        scriptUrl: "/static/gateways/registration/app/invite/index.js",
        stylesheets: [
            "/static/styles/page-builder.css",
            "/static/styles/reuse/page-sections.css",
            "/static/gateways/registration/app/invite/index.css",
        ],
        isEnabled: isGatewayEnabled,
    });
    for (const adapter of gateway.listAdapters()) {
        ctx.uiRegistry?.registerAdapterStaticDirectory?.(
            "registration",
            adapter.id,
            path.resolve(registrationAdaptersRoot, adapter.id, "ui"),
        );
        for (const message of adapter.authTypingMessages ?? []) {
            ctx.uiRegistry?.registerAuthTypingMessage({
                id: message.id,
                textKey: message.textKey,
                ownerType: "adapter",
                ownerId: adapter.id,
                isEnabled: () =>
                    isGatewayEnabled() &&
                    gateway.isAdapterEnabled(adapter.id) &&
                    (!message.publicRegistrationOnly ||
                        gateway.isPublicEnabled()),
            });
        }
    }
    ctx.uiRegistry?.registerNavbarPlugin({
        scriptUrl: "/static/gateways/registration/navbar.js",
        providesCapabilities: ["users:getLeadingControls"],
    });

    ctx.capabilities.contribute(
        "registration:public:isEnabled",
        () => isGatewayEnabled() && gateway.isPublicEnabled(),
    );
    ctx.capabilities.contribute(
        "registration:public:register",
        async (input: {
            username: string;
            password: string;
            email?: string;
            displayName?: string;
        }) => {
            if (!isGatewayEnabled()) throw new Error("gateway_disabled");
            return gateway.registerPublic(input);
        },
    );

    if (ctx.flow.exists("gateAccountCreation")) {
        ctx.flow.extend(
            "gateAccountCreation",
            "authorizeCreation",
            { id: "registration-gateway:authorize-account-creation" },
            (stageContext) =>
                authorizeAccountCreation(
                    gateway,
                    isGatewayEnabled(),
                    (stageContext.input ?? {}) as {
                        providerId?: string;
                        accountId?: string;
                        email?: string;
                        registrationToken?: string;
                    },
                    listProviders,
                ),
        );
    }

    if (ctx.flow.exists("constructRegistrationUi")) {
        ctx.flow.extend(
            "constructRegistrationUi",
            "compose-form",
            { id: "registration:accountCreationUi" },
            () => ({
                integrations: isGatewayEnabled()
                    ? gateway.listRegistrationUi().map((integration) => ({
                          ...integration,
                          scriptUrl:
                              ctx.uiRegistry?.resolveAssetUrl(
                                  integration.scriptUrl,
                              ) ?? integration.scriptUrl,
                      }))
                    : [],
            }),
        );
    }

    ctx.routeRegistry.register(
        createGatewayAdapterRoutes(
            "registration",
            gateway,
            ctx.gatewayRegistry,
            routeContext,
        ),
        "registration",
    );

    ctx.routeRegistry.registerPrefix("/api/v1/registration", "registration");
    ctx.uiRegistry?.registerCapabilityProvider({
        scriptUrl: "/static/gateways/registration/tutorials.js",
        providesCapabilities: ["registration:pageTutorials"],
        access: { minRole: "admin" },
    });
    ctx.gatewayRegistry.register({
        id: "registration",
        name: "Registration Gateway",
        version: manifestVersion,
        description:
            "Registration workflows through mandatory tokens and optional public registration.",
        publisher: "Cognis Labs HQ",
        hasAdapters: true,
    });
    ctx.log?.("info", "Registration gateway initialized.", {
        component: "registration-gateway",
        adapterCount: gateway.listAdapters().length,
    });

    if (ctx.flow.exists("bootstrap-platform")) {
        ctx.flow.extend(
            "bootstrap-platform",
            "register-flows",
            { id: "registration-gateway:bootstrap-registration" },
            () => ({
                gatewayId: "registration",
                registeredFlowIds: [REGISTRATION_PREFLIGHT_FLOW],
            }),
        );
    }
}

export { createRegistrationPageRoutes, createRegistrationRoutes };
