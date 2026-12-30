import { registerDeprovisionFlow } from "./deprovision.js";
import type { DeprovisionOutcomes } from "../contracts/deprovision-outcome.js";
import type { PendingLoginLifetime } from "../pending-login-lifetimes.js";
import type { LoginContinuation } from "../login-continuation.js";
import * as verificationCodes from "../../reuse/verification-codes.js";
import { registerUserValidationModes } from "../user-validation.js";
import type { LocalAccountStore } from "../reuse/account-store.js";
import { CTX_CAPABILITY, type Ctx } from "@cognis/core";
import { readGatewayManifestVersion } from "../../reuse/manifest-version.js";
import path from "node:path";
import { AccountInstanceStore } from "../account-instance-store.js";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import type { UserPreferenceStore } from "../../../api/reuse/preference-store.js";
import {
    createDefaultRouteContext,
    type RouteContext,
} from "../../../api/reuse/route-context.js";
import {
    type CapabilityStore,
    type GatewayBootstrapContext,
} from "../../shared.js";
import { type AccessRole } from "../access-tokens.js";
import { CoreAuthGateway } from "../gateway.js";
import type { DatabaseExecutor } from "../../db/reuse/db-executor.js";
import { createAdapterAdminRoutes } from "./adapter-admin-routes.js";
import {
    createAuthGatewayRoutes,
    type SecuritySubsection,
} from "./auth-routes.js";
import { loadLocalAccountStore } from "./local-account.js";
import { createAuthRouteBootstrapRuntime } from "./route-runtime.js";
import { runBootstrapDirectoryHooks } from "../../reuse/bootstrap-loader.js";
import {
    parseSecuritySettings,
    defaultSecuritySettings,
    SECURITY_SETTINGS_KEY,
} from "../../../api/reuse/security-settings.js";
import { createAuthPageRoutes } from "./routes/pages.js";

export interface AuthAccountStore {
    getUsername(accountId: string): Promise<string | null>;
    updateLastLogin(username: string): Promise<void>;
    ensureSchema(): Promise<void>;
    has(username: string): Promise<boolean>;
    delete(
        username: string,
        options?: { recordExternalIdentityDeletion?: boolean },
    ): Promise<void>;
    isFounder(username: string): Promise<boolean>;
    verify(username: string, password: string): Promise<boolean>;
    getDisplayName(username: string): Promise<string | null>;
    ensureExternalAccount?(identity: {
        accountId: string;
        accountNamespace?: string;
        username?: string;
        provider: string;
        externalUserId: string;
        email?: string;
        displayName?: string;
        role?: string;
    }): Promise<string>;
    resolveExternalAccountId?(
        provider: string,
        externalUserId: string,
    ): Promise<string | null>;
    isExternalIdentityDeleted?(
        provider: string,
        externalUserId: string,
    ): Promise<boolean>;
    getInfo(username: string): Promise<{
        username: string;
        enabled: boolean;
        role?: string;
    } | null>;
    setFounder(username: string, isFounder: boolean): Promise<void>;
    /**
     * Registers a new account. Optional — only implemented by stores that
     * support local account creation (e.g. local/LDAP adapters). Absent on
     * read-only or SSO-only stores. Returns the created account record.
     */
    register?: LocalAccountStore["register"];
    /**
     * Enables or disables an account. Optional — only available on stores that
     * support toggling account status. Absent on read-only stores.
     */
    setEnabled?(username: string, enabled: boolean): Promise<void>;
}

export interface PendingTfaLoginAttempt {
    id: string;
    accountId: string;
    role: AccessRole;
    isFounder: boolean;
    provider: string;
    providerId: string;
    displayName: string;
    userValidationMode: string;
    requiredUserValidation: boolean;
    ttlSeconds: number | null;
    expiresAt: number;
}

export interface PendingAccountCreationAttempt {
    id: string;
    providerId: string;
    emailRequired: boolean;
    session: {
        accountId: string;
        provider: string;
        externalUserId?: string;
        accountNamespace?: string;
        email?: string;
        emails?: string[];
        displayName?: string;
        role?: string;
    };
    expiresAt: number;
}

export interface SecuritySettings {
    userValidationMode: string;
    loginSessionTimeoutMinutes: number;
}

export interface AuthBootstrapHookContext {
    accountStore: AuthAccountStore;
    authGateway: CoreAuthGateway;
    ctx: GatewayBootstrapContext;
    routeContext: RouteContext;
    authRouteBootstrapRuntime: AuthRouteBootstrapRuntime;
    readSecuritySettings: () => Promise<SecuritySettings>;
}

export interface AuthRouteBootstrapRuntime {
    loginContinuation: LoginContinuation;
    getPendingLoginLifetime: (id: string) => PendingLoginLifetime | null;
    buildAccessTokenCookie: (
        req: IncomingMessage,
        rawToken: string,
        ttlSeconds: number | null,
    ) => string;
    clearPendingTfaLoginAttempt: (loginAttemptId: string) => void;
    consumePendingTfaLoginAttempt: (loginAttemptId: string) => boolean;
    clearPendingTfaLoginAttempts: () => void;
    createPendingTfaLoginAttempt: (
        input: Omit<PendingTfaLoginAttempt, "id" | "expiresAt">,
    ) => PendingTfaLoginAttempt;
    creditLoginDeliveryWait: (
        id: string,
        req: IncomingMessage,
    ) => (() => string | undefined) | undefined;
    getAccessTokenTtlSeconds: () => number;
    getPendingTfaLoginAttempt: (
        loginAttemptId: string,
    ) => PendingTfaLoginAttempt | null;
    clearPendingAccountCreationAttempt: (attemptId: string) => void;
    createPendingAccountCreationAttempt: (
        input: Omit<PendingAccountCreationAttempt, "id" | "expiresAt">,
    ) => PendingAccountCreationAttempt;
    getPendingAccountCreationAttempt: (
        attemptId: string,
    ) => PendingAccountCreationAttempt | null;
    buildPendingAccountCreationCookie: (
        req: IncomingMessage,
        attemptId: string,
    ) => string;
    clearPendingAccountCreationCookie: (req: IncomingMessage) => string;
    extractPendingAccountCreationAttemptId: (
        req: IncomingMessage,
    ) => string | null;
}

export interface AuthRouteBootstrapHookContext {
    capabilities: CapabilityStore;
    runtime: AuthRouteBootstrapRuntime;
}

const bootstrapDirectoryUrl = new URL(".", import.meta.url);

export async function runAuthBootstrapHooks(
    context: AuthBootstrapHookContext,
): Promise<void> {
    await runBootstrapDirectoryHooks({
        context,
        directoryUrl: bootstrapDirectoryUrl,
        exportName: "registerAuthBootstrapHook",
    });
}

export async function runAuthRouteBootstrapHooks(
    context: AuthRouteBootstrapHookContext,
): Promise<void> {
    await runBootstrapDirectoryHooks({
        context,
        directoryUrl: bootstrapDirectoryUrl,
        exportName: "registerAuthRouteBootstrapHook",
    });
}

export async function bootstrap(ctx: GatewayBootstrapContext): Promise<void> {
    const manifestVersion = await readGatewayManifestVersion(
        import.meta.url,
        "../manifest.json",
    );
    ctx.capabilities
        .require<Ctx>("system:ctx")
        .requireCapability<import("@cognis/core").CapabilityContracts>(
            "system:contracts",
        )
        .define("auth:verificationCodes", {
            version: 1,
            kind: "object",
            description:
                "Cryptographic verification code generation and length validation.",
            members: {
                generateNumericVerificationCode: "function",
                clampVerificationCodeLength: "function",
                DEFAULT_VERIFICATION_CODE_LENGTH: "number",
                MIN_VERIFICATION_CODE_LENGTH: "number",
                MAX_VERIFICATION_CODE_LENGTH: "number",
            },
        });
    ctx.capabilities.contribute("auth:verificationCodes", verificationCodes);
    ctx.capabilities
        .require<Ctx>("system:ctx")
        .contributePublicCapability(
            "auth:verificationCodes",
            verificationCodes,
        );
    const databaseExecutor =
        ctx.capabilities.require<DatabaseExecutor>("db:executor");

    const accountStore = await loadLocalAccountStore(databaseExecutor, ctx.log);
    await accountStore.ensureSchema();
    ctx.capabilities.contribute("auth:getUsername", (accountId: string) =>
        accountStore.getUsername(accountId),
    );
    ctx.log?.("info", "Auth gateway account schema ready.", {
        component: "auth-gateway",
    });
    const accountInstanceStore = new AccountInstanceStore(databaseExecutor);
    await accountInstanceStore.ensureSchema();
    const accountDataOwners = new Map<
        string,
        (accountId: string) => Promise<void>
    >();
    const keyringDataOwners = new Map<
        string,
        (accountId: string) => Promise<void>
    >();
    ctx.capabilities.contribute(
        "auth:registerAccountDataOwner",
        (ownerId: string, purge: (accountId: string) => Promise<void>) => {
            accountDataOwners.set(ownerId, purge);
        },
    );
    ctx.capabilities.contribute(
        "auth:registerKeyringDataOwner",
        (ownerId: string, purge: (accountId: string) => Promise<void>) => {
            if (keyringDataOwners.has(ownerId))
                throw new Error("keyring_data_owner_conflict");
            keyringDataOwners.set(ownerId, purge);
            return () => {
                if (keyringDataOwners.get(ownerId) === purge)
                    keyringDataOwners.delete(ownerId);
            };
        },
    );
    const systemCtx = ctx.capabilities.get<Ctx>(CTX_CAPABILITY);
    systemCtx?.contributePublicCapability(
        "auth:registerKeyringDataOwner",
        ctx.capabilities.get("auth:registerKeyringDataOwner"),
    );
    ctx.capabilities.contribute(
        "auth:purgeKeyringDependentData",
        async (accountId: string) => {
            const normalizedAccountId = accountId.trim().toLowerCase();
            for (const purge of keyringDataOwners.values()) {
                await purge(normalizedAccountId);
            }
        },
    );
    ctx.capabilities.contribute(
        "auth:getAccountInstanceId",
        async (accountId: string) => {
            const instanceId =
                await accountInstanceStore.getOrCreate(accountId);
            for (const [ownerId, purge] of accountDataOwners) {
                const mismatched =
                    await accountInstanceStore.reconcileDataOwner(
                        ownerId,
                        accountId,
                        instanceId,
                        purge,
                    );
                if (mismatched) {
                    ctx.log?.("info", "Purged stale account-owned data.", {
                        component: "auth-gateway",
                        operation: "purge_stale_account_data",
                        ownerId,
                        accountId: accountId.trim().toLowerCase(),
                    });
                }
            }
            return instanceId;
        },
    );
    const authGateway = new CoreAuthGateway(databaseExecutor);
    await authGateway.ensureSchema();
    ctx.log?.("info", "Auth gateway adapter schema ready.", {
        component: "auth-gateway",
    });

    const localAdapterPath = path.resolve(
        process.cwd(),
        "src",
        "adapters",
        "auth",
        "local",
        "index.ts",
    );
    try {
        const moduleExports = await import(
            `${localAdapterPath}?t=${Date.now()}`
        );
        if (typeof moduleExports.createAdapter === "function") {
            const localAdapter = moduleExports.createAdapter(accountStore);
            const packageRaw = await readFile(
                path.resolve(localAdapterPath, "..", "package.json"),
                "utf8",
            );
            const packageJson = JSON.parse(packageRaw) as { version?: string };
            if (packageJson.version) {
                Object.assign(localAdapter, { version: packageJson.version });
            }
            const manifestRaw = await readFile(
                path.resolve(localAdapterPath, "..", "manifest.json"),
                "utf8",
            );
            const manifest = JSON.parse(manifestRaw) as {
                publisher?: string;
            };
            if (manifest.publisher) {
                Object.assign(localAdapter, { publisher: manifest.publisher });
            }
            authGateway.setLocalAdapter(localAdapter);
            ctx.log?.("info", "Loaded local authentication adapter.", {
                component: "auth-gateway",
                adapterId: "local",
            });
        }
    } catch (error) {
        ctx.log?.("warn", "Local authentication adapter could not be loaded.", {
            component: "auth-gateway",
            adapterId: "local",
            error: error instanceof Error ? error.message : String(error),
        });
    }

    const authAdaptersRoot = path.join(ctx.adaptersRoot, "auth");
    await authGateway.discoverAdapters(authAdaptersRoot, {
        capabilities: ctx.capabilities,
        registerStaticDirectory: (adapterId, absolutePath) =>
            ctx.uiRegistry?.registerAdapterStaticDirectory(
                "auth",
                adapterId,
                absolutePath,
            ),
        registerNavbarPlugin: (scriptUrl) =>
            ctx.uiRegistry?.registerNavbarPlugin({ scriptUrl }),
        registerSettingsSection: (section) =>
            ctx.uiRegistry?.registerSettingsSection(section),
        flow: ctx.flow,
        log: ctx.log,
    });
    ctx.capabilities.require("auth:keyringVaultStore");
    for (const adapter of authGateway.listAdapters()) {
        const adapterUiDirectory = path.join(
            authAdaptersRoot,
            adapter.id,
            "ui",
        );
        if (existsSync(adapterUiDirectory)) {
            ctx.uiRegistry?.registerAdapterStaticDirectory(
                "auth",
                adapter.id,
                adapterUiDirectory,
            );
        }
    }
    await authGateway.loadPersistedConfigs();
    ctx.log?.("info", "Authentication adapters discovered and configured.", {
        component: "auth-gateway",
        adaptersRoot: authAdaptersRoot,
        adapterCount: authGateway.listAdapters().length,
    });

    ctx.capabilities.contribute(
        "auth:confirmPassword",
        (accountId: string, password: string, providerId?: string) =>
            authGateway.confirmPassword(accountId, password, providerId),
    );

    const authRouteBootstrapRuntime = createAuthRouteBootstrapRuntime();
    await runAuthRouteBootstrapHooks({
        capabilities: ctx.capabilities,
        runtime: authRouteBootstrapRuntime,
    });

    async function readSecuritySettings(): Promise<SecuritySettings> {
        const preferenceStore =
            ctx.capabilities.get<UserPreferenceStore>("preferences:store");
        const raw = await preferenceStore?.get(
            "__system__",
            SECURITY_SETTINGS_KEY,
        );
        return parseSecuritySettings(raw ?? null) ?? defaultSecuritySettings();
    }

    const validationModes = registerUserValidationModes(ctx);
    ctx.capabilities.contribute(
        "auth:assertRegistrationValidationAvailable",
        async () => {
            const { userValidationMode } = await readSecuritySettings();
            await validationModes.assertSelectable(userValidationMode);
        },
    );
    ctx.capabilities.contribute(
        "auth:getSetupIntegrations",
        async (accountId: string, role: string) => {
            const settings = await readSecuritySettings();
            const isFounder = await accountStore.isFounder(accountId);
            return (
                await validationModes.evaluate(settings.userValidationMode, {
                    accountId,
                    role,
                    isFounder,
                })
            ).integrations;
        },
    );
    const securitySubsections: SecuritySubsection[] = [];
    ctx.capabilities.contribute(
        "auth:registerSecuritySection",
        (section: SecuritySubsection) => {
            securitySubsections.push(section);
        },
    );

    const routeContext: RouteContext = createDefaultRouteContext({
        getCapability: ctx.capabilities.get.bind(ctx.capabilities),
        requireCapability: ctx.capabilities.require.bind(ctx.capabilities),
        flow: ctx.flow,
    });

    ctx.routeRegistry.register(
        createAuthGatewayRoutes(
            authGateway,
            accountStore,
            ctx.capabilities,
            routeContext,
            authRouteBootstrapRuntime,
            securitySubsections,
            ctx.log,
            readSecuritySettings,
            (url) => ctx.uiRegistry?.resolveAssetUrl(url) ?? url,
        ),
        "auth",
    );
    ctx.routeRegistry.register(
        createAdapterAdminRoutes("auth", authGateway, ctx.flow, ctx.log),
        "auth",
    );
    ctx.routeRegistry.register(createAuthPageRoutes(routeContext), "auth");
    ctx.log?.("info", "Auth gateway routes registered.", {
        component: "auth-gateway",
    });

    ctx.routeRegistry.registerPrefix("/api/v1/auth", "auth");
    ctx.uiRegistry?.registerCapabilityProvider({
        scriptUrl: "/static/gateways/auth/onboarding-client.js",
        providesCapabilities: ["auth:registrationClient"],
        public: true,
    });
    ctx.uiRegistry?.registerCapabilityProvider({
        scriptUrl: "/static/gateways/auth/adapter-client.js",
        providesCapabilities: ["auth:adapterClient"],
        access: { minRole: "admin" },
    });
    ctx.uiRegistry?.registerCapabilityProvider({
        scriptUrl: "/static/gateways/auth/tutorials.js",
        providesCapabilities: ["auth:pageTutorials"],
        access: { minRole: "user" },
    });
    ctx.gatewayRegistry.register({
        id: "auth",
        name: "Authentication Gateway",
        version: manifestVersion,
        description: "Manages authentication providers and user login.",
        publisher: "Cognis Labs HQ",
        required: true,
    });

    const uiDirectory = path.resolve(
        process.cwd(),
        "src",
        "gateways",
        "auth",
        "ui",
    );
    ctx.uiRegistry?.registerStaticDirectory("auth", uiDirectory);
    ctx.uiRegistry?.registerSettingsSection({
        id: "security",
        label: "ui.app.admin.security.title",
        scriptUrl: "/static/gateways/auth/security-prefs/index.js",
        stringsBaseUrl: "/static/gateways/auth/languages",
    });
    await runAuthBootstrapHooks({
        accountStore,
        authGateway,
        ctx,
        routeContext,
        authRouteBootstrapRuntime,
        readSecuritySettings,
    });

    registerDeprovisionFlow({ ctx, accountStore });
    ctx.flow.extend(
        "deprovision-user",
        "cleanup-dependencies",
        { id: "auth-gateway:delete-account-instance" },
        async (stageContext) => {
            const account = ctx.capabilities
                .get<DeprovisionOutcomes>("auth:deprovisionOutcome")
                ?.deletedAccount(stageContext.input, stageContext.stageResults);
            if (!account) return { cleaned: false };
            await accountInstanceStore.delete(account);
            const accountId = account.trim().toLowerCase();
            ctx.log?.("info", "auth_account_instance_deleted", {
                component: "auth-gateway",
                operation: "delete_account_instance",
                accountId,
            });
            return {
                cleaned: true,
                accountId,
            };
        },
    );

    ctx.log?.("info", "Auth gateway initialized.", {
        component: "auth-gateway",
        adapterCount: authGateway.listAdapters().length,
    });
}

export { completeBootstrap } from "./email-actions.js";
