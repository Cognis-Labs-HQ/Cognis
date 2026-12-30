import { boundedVaultBytes, DEFAULT_MAX_VAULT_BYTES } from "./limits.js";
import type { CapabilityStore } from "../../../gateways/shared.js";
import path from "node:path";
import {
    createKeyringRoutes,
    type KeyringRouteContext,
} from "./api/routes/index.js";
import {
    DatabaseKeyringVaultStore,
    type KeyringDatabaseExecutor,
    type KeyringVaultStore,
} from "./store.js";
import type { AuthProviderAdapter } from "../../../gateways/auth/gateway.js";
import type { CapabilityContracts, FlowApi } from "@cognis/core";

export {
    createKeyringRoutes,
    DatabaseKeyringVaultStore,
    type KeyringVaultStore,
};

const DEFAULT_MAX_VAULT_MIB = DEFAULT_MAX_VAULT_BYTES / (1024 * 1024);
const DEFAULT_DERIVATION_ITERATIONS = 310_000;
const keyringConfig = {
    maxVaultMiB: DEFAULT_MAX_VAULT_MIB,
    derivationIterations: DEFAULT_DERIVATION_ITERATIONS,
};

function positiveNumber(value: unknown, fallback: number): number {
    const parsedValue = Number(value);
    return Number.isFinite(parsedValue) && parsedValue > 0
        ? parsedValue
        : fallback;
}

function getKeyringPolicy() {
    return {
        maxVaultBytes: boundedVaultBytes(
            keyringConfig.maxVaultMiB * 1024 * 1024,
        ),
        derivationIterations: Math.floor(keyringConfig.derivationIterations),
    };
}

export function createAdapter(): AuthProviderAdapter {
    return {
        id: "keyring",
        name: "User Keyring",
        locked: true,
        authenticationProvider: false,
        stringsBaseUrl: "/static/adapters/auth/keyring/languages",
        async authenticate() {
            return null;
        },
        getConfigSchema() {
            return [
                {
                    key: "maxVaultMiB",
                    sizeUnit: "MiB",
                    label: "adapter.auth.keyring.config.maximum_vault_size",
                    type: "number",
                    required: true,
                },
                {
                    key: "derivationIterations",
                    label: "adapter.auth.keyring.config.derivation_iterations",
                    type: "number",
                    required: true,
                },
            ];
        },
        configure(config) {
            keyringConfig.maxVaultMiB = positiveNumber(
                config.maxVaultMiB,
                DEFAULT_MAX_VAULT_MIB,
            );
            keyringConfig.derivationIterations = positiveNumber(
                config.derivationIterations,
                DEFAULT_DERIVATION_ITERATIONS,
            );
        },
    };
}

export async function bootstrapAuthAdapter(input: {
    capabilities: CapabilityStore;
    adapterRoot: string;
    registerStaticDirectory?: (adapterId: string, absolutePath: string) => void;
    registerNavbarPlugin?: (scriptUrl: string) => void;
    registerSettingsSection?: (section: {
        id: string;
        label: string;
        scriptUrl: string;
        stringsBaseUrl?: string;
    }) => void;
    flow?: FlowApi;
    log?: (
        level: "info" | "warn" | "error",
        message: string,
        metadata?: Record<string, unknown>,
    ) => void;
}): Promise<void> {
    const store = new DatabaseKeyringVaultStore(
        input.capabilities.require<KeyringDatabaseExecutor>("db:executor"),
    );
    await store.ensureSchema();
    input.capabilities.contribute("auth:keyringVaultStore", store);
    input.capabilities.contribute(
        "auth:deleteKeyringVault",
        (accountId: string) => store.delete(accountId),
    );
    input.capabilities.contribute(
        "auth:keyringRouteFactory",
        (routeContext: KeyringRouteContext) =>
            createKeyringRoutes({
                routeContext,
                store,
                getGuestClaims: (req) =>
                    input.capabilities.get<
                        (
                            req: import("node:http").IncomingMessage,
                        ) => Promise<{ sub: string; role: string } | null>
                    >("share:getGuestClaims")?.(req) ?? Promise.resolve(null),
                getAccountInstanceId: input.capabilities.require(
                    "auth:getAccountInstanceId",
                ),
                purgeDependentAccountData: input.capabilities.require(
                    "auth:purgeKeyringDependentData",
                ),
                getPolicy: getKeyringPolicy,
                log: input.log,
            }),
    );
    input.registerStaticDirectory?.(
        "keyring",
        path.join(input.adapterRoot, "ui"),
    );
    input.registerNavbarPlugin?.("/static/adapters/auth/keyring/keyring.js");
    input.registerSettingsSection?.({
        id: "keyring",
        label: "Keyring",
        scriptUrl: "/static/adapters/auth/keyring/settings.js",
        stringsBaseUrl: "/static/adapters/auth/keyring/languages",
    });
    input.flow?.extend(
        "deprovision-user",
        "cleanup-dependencies",
        { id: "auth-keyring:purge-deleted-user", order: 1_000 },
        async (stageContext) => {
            const username = stageContext.ctx
                .requireCapability<CapabilityContracts>("system:contracts")
                .resolve<{
                    deletedAccount(
                        input: unknown,
                        stageResults: object,
                    ): string | undefined;
                }>("auth:deprovisionOutcome", 1)
                .deletedAccount(stageContext.input, stageContext.stageResults);
            if (typeof username !== "string" || !username.trim()) {
                return { purged: false };
            }
            const accountId = username.trim().toLowerCase();
            await store.delete(accountId);
            input.log?.("info", "Deleted user keyring vault.", {
                component: "auth-keyring-adapter",
                operation: "delete_user_keyring",
                accountId,
            });
            return { purged: true, accountId };
        },
    );
}
