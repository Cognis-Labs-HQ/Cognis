import { getEnabledLoginMethods } from "./flow-registrations.js";
import { validateUsername } from "../reuse/account-store.js";
import { readCredentialClaims } from "../guard.js";
import {
    listAccessRoles,
    requireBootstrapScope,
    type CapabilityContracts,
    type Ctx,
} from "@cognis/core";
import { registerPageScriptOrigins } from "../../shared.js";
import {
    issueAccessToken,
    revokeAccessTokensForSubject,
    revokeSetupPendingAccessTokens,
} from "../access-tokens.js";
import type { AuthProviderAdapter } from "../gateway.js";
import type { AuthBootstrapHookContext } from "./index.js";
import { registerAuthProviderRoutes } from "../provider-route-registrar.js";
import {
    createExternalProfileRegistry,
    type ExternalProfileResolver,
    type ExternalProfileRequest,
} from "../external-profile.js";

export async function registerAuthBootstrapHook({
    accountStore,
    authGateway,
    ctx,
    routeContext,
}: AuthBootstrapHookContext): Promise<void> {
    const externalProfiles = createExternalProfileRegistry();
    const root = ctx.capabilities.require<Ctx>("system:ctx");
    const contracts =
        root.requireCapability<CapabilityContracts>("system:contracts");
    contracts.define("auth:listAccessRoles", {
        version: 1,
        kind: "function",
        description: "List all supported account roles.",
    });
    contracts.define("auth:listRegistrationProviders", {
        version: 1,
        kind: "function",
        description:
            "List enabled login providers and their SSO registration eligibility.",
    });
    const contributedProviders = new Map<string, AuthProviderAdapter>();
    function listRegistrationProviders({ includeRegistered = false } = {}) {
        const providers = new Map<
            string,
            { id: string; name: string; sso: boolean }
        >();
        for (const method of getEnabledLoginMethods({ authGateway })) {
            if (!providers.has(method.adapterId) || !method.credential) {
                providers.set(method.adapterId, {
                    id: method.adapterId,
                    name: method.name,
                    sso: !method.credential,
                });
            }
        }
        // Policy can be configured before sign-in is enabled. Authorization uses enabled methods only.
        if (includeRegistered)
            for (const provider of contributedProviders.values()) {
                if (
                    providers.has(provider.id) ||
                    provider.authenticationProvider === false
                )
                    continue;
                const methods = provider.getLoginMethods?.();
                if (methods && !methods.some((method) => !method.credential))
                    continue;
                providers.set(provider.id, {
                    id: provider.id,
                    name: provider.name,
                    sso: true,
                });
            }
        return [...providers.values()];
    }
    contracts.define("auth:readCredentialClaims", {
        version: 1,
        kind: "function",
        description: "Verify a credential for an explicitly selected purpose.",
    });
    ctx.capabilities.contribute(
        "auth:readCredentialClaims",
        readCredentialClaims,
    );
    ctx.capabilities.contribute("auth:accountStore", accountStore);
    const usernameCheckCapability = "auth:checkRegistrationUsername";
    contracts.define(usernameCheckCapability, {
        version: 1,
        kind: "function",
        description: "Check a proposed local registration username.",
    });
    const checkRegistrationUsername = async (username: string) => {
        const invalid = validateUsername(username);
        if (invalid) return invalid;
        return (await accountStore.has(username)) ||
            (await accountStore.getInfo(username))
            ? "username_taken"
            : null;
    };
    for (const [key, query] of [
        [usernameCheckCapability, checkRegistrationUsername],
        ["auth:listAccessRoles", listAccessRoles],
        ["auth:listRegistrationProviders", listRegistrationProviders],
    ] as const) {
        const publish = () => {
            if (root.hasCapability(key) || ctx.capabilities.has(key))
                throw new Error("auth_query_capability_conflict");
            root.contributePublicCapability(key, query);
            ctx.capabilities.contribute(key, query);
        };
        publish();
        const unpublish = () => {
            if (root.getCapability(key) === query) root.removeCapability(key);
            if (ctx.capabilities.get(key) === query)
                ctx.capabilities.remove(key);
        };
        unpublish.reactivate = publish;
        requireBootstrapScope(root).registerDisposer(unpublish);
    }
    ctx.capabilities.contribute(
        "auth:registerExternalProfileProvider",
        (providerId: string, resolver: ExternalProfileResolver) =>
            externalProfiles.register(providerId, resolver),
    );
    ctx.capabilities.contribute(
        "auth:resolveExternalProfile",
        (request: ExternalProfileRequest) => externalProfiles.resolve(request),
    );
    ctx.capabilities.contribute(
        "auth:registerProvider",
        async (provider: AuthProviderAdapter, requires?: string[]) => {
            if (
                authGateway
                    .listAdapters()
                    .some((adapter) => adapter.id === provider.id)
            ) {
                throw new Error("auth_provider_already_registered");
            }
            const unregisterProvider = authGateway.registerAdapter(
                provider,
                requires,
            );
            let unregisterRoutes: () => void;
            try {
                await authGateway.restoreRegisteredAdapter(provider.id);
                unregisterRoutes = registerAuthProviderRoutes(
                    ctx.routeRegistry,
                    provider,
                    () => authGateway.getEnabledAdapter(provider.id) !== null,
                );
            } catch (error) {
                unregisterProvider();
                throw error;
            }
            ctx.log?.(
                "info",
                "Registered an external authentication provider.",
                {
                    component: "auth-gateway",
                    operation: "register_external_provider",
                    providerId: provider.id,
                },
            );
            contributedProviders.set(provider.id, provider);
            return () => {
                if (contributedProviders.get(provider.id) === provider)
                    contributedProviders.delete(provider.id);
                unregisterRoutes();
                if (!unregisterProvider()) return;
                ctx.log?.(
                    "info",
                    "Unregistered an external authentication provider.",
                    {
                        component: "auth-gateway",
                        operation: "unregister_external_provider",
                        providerId: provider.id,
                    },
                );
            };
        },
    );
    ctx.capabilities.contribute(
        "auth:registerPageScriptOrigins",
        registerPageScriptOrigins,
    );
    ctx.capabilities.contribute(
        "auth:createLocalAdmin",
        async (username: string, password: string) => {
            const localAdapter = authGateway.getLocalAdapter();
            if (!localAdapter) throw new Error("local_adapter_unavailable");
            const has = await accountStore.has(username);
            if (!has) {
                await localAdapter.register(username, password, "admin");
            }
            await accountStore.setFounder(username, true);
        },
    );
    ctx.capabilities.contribute("auth:getLoginMethods", () =>
        authGateway.getEnabledAdapters().map((adapter) => ({
            id: adapter.id,
            name: adapter.name,
        })),
    );
    ctx.capabilities.contribute("auth:issueAccessToken", issueAccessToken);
    ctx.capabilities.contribute(
        "auth:getAuthClaims",
        routeContext.getAuthClaims,
    );
    ctx.capabilities.contribute("auth:requireAuth", routeContext.requireAuth);
    ctx.capabilities.contribute(
        "auth:requireRoleAccess",
        routeContext.requireRoleAccess,
    );
    ctx.capabilities.contribute(
        "auth:revokeAccessTokensForSubject",
        revokeAccessTokensForSubject,
    );
    ctx.capabilities.contribute(
        "auth:revokeSetupPendingAccessTokens",
        revokeSetupPendingAccessTokens,
    );
    ctx.capabilities.contribute("auth:routeContext", routeContext);
}
