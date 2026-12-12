import { validateUsername } from "../reuse/account-store.js";
import { readCredentialClaims } from "../guard.js";
import {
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
    const publishUsernameCheck = () => {
        if (
            root.hasCapability(usernameCheckCapability) ||
            ctx.capabilities.has(usernameCheckCapability)
        )
            throw new Error("registration_username_check_capability_conflict");
        root.contributePublicCapability(
            usernameCheckCapability,
            checkRegistrationUsername,
        );
        ctx.capabilities.contribute(
            usernameCheckCapability,
            checkRegistrationUsername,
        );
    };
    publishUsernameCheck();
    const unpublishUsernameCheck = () => {
        if (
            root.getCapability(usernameCheckCapability) ===
            checkRegistrationUsername
        )
            root.removeCapability(usernameCheckCapability);
        if (
            ctx.capabilities.get(usernameCheckCapability) ===
            checkRegistrationUsername
        )
            ctx.capabilities.remove(usernameCheckCapability);
    };
    unpublishUsernameCheck.reactivate = publishUsernameCheck;
    requireBootstrapScope(root).registerDisposer(unpublishUsernameCheck);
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
            return () => {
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
