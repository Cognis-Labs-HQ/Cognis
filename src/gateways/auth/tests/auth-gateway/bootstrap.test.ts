import test from "node:test";
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import {
    CTX_CAPABILITY,
    GatewayRegistry,
    CapabilityStore,
    createCtx,
    runBootstrapScope,
    type Ctx,
    type CapabilityContracts,
} from "@cognis/core";
import { RouteRegistry } from "../../../../api/reuse/route-registry.js";
import { UIRegistry } from "../../../../api/reuse/ui-registry.js";
import { bootstrapAuthTestHost as bootstrap } from "../auth-gateway-test-helpers.js";
import { bootstrap as bootstrapAuth } from "../../bootstrap.js";
import type { AuthProviderAdapter } from "../../gateway.js";
import {
    contributeTestKeyring,
    createAuthTestContext,
    dispatchRoute,
    makeJsonRequest,
    makeInMemoryDatabase,
    type InMemoryDatabase,
} from "../auth-gateway-test-helpers.js";

function createDatabaseExecutor(): InMemoryDatabase {
    return makeInMemoryDatabase();
}

test("auth gateway bootstrap registers in GatewayRegistry", async () => {
    const gatewayRegistry = new GatewayRegistry();
    const routeRegistry = new RouteRegistry();
    const capabilities = new CapabilityStore();
    const databaseExecutor = createDatabaseExecutor();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        ...createAuthTestContext(capabilities, databaseExecutor),
    });

    assert.equal(
        typeof capabilities.get("auth:registerExternalProfileProvider"),
        "function",
    );

    const gateways = gatewayRegistry.list();
    const authGateway = gateways.find((gateway) => gateway.id === "auth");
    assert.ok(authGateway, "auth gateway should be registered");
    assert.equal(authGateway.required, true);
});

test("Auth exposes username checks through the public capability contract", async () => {
    const capabilities = new CapabilityStore();
    const registry = new GatewayRegistry();
    const context = {
        adaptersRoot: "/nonexistent",
        routeRegistry: new RouteRegistry(),
        gatewayRegistry: registry,
        capabilities,
        ...createAuthTestContext(capabilities, createDatabaseExecutor()),
    };
    const root = capabilities.require<Ctx>(CTX_CAPABILITY);
    await runBootstrapScope(
        root,
        "gateway:auth",
        () => bootstrapAuth(context),
        (dispose) => registry.retainBootstrapDisposer("auth", dispose),
    );
    const id = "auth:checkRegistrationUsername";
    const contracts =
        root.requireCapability<CapabilityContracts>("system:contracts");
    assert.equal(contracts.describe(id)?.owner, "gateway:auth");
    assert.ok(contracts.list().some((contract) => contract.id === id));
    assert.equal(root.getCapability(id), capabilities.get(id));
    const resolve = () =>
        contracts.resolve<(username: string) => Promise<string | null>>(id, 1);
    const check = resolve();
    assert.equal(await check("UPPERCASE"), "username_not_lowercase");
    assert.equal(await check("candidate"), null);

    assert.equal(await registry.disable("auth"), true);
    assert.equal(contracts.describe(id), undefined);
    assert.equal(root.hasCapability(id), false);
    assert.equal(capabilities.has(id), false);
    assert.throws(resolve, /capability_contract_unavailable/);
    assert.throws(() => check("candidate"), /capability_contract_unavailable/);
    assert.equal(await registry.enable("auth"), true);
    assert.equal(await resolve()("candidate"), null);
    assert.throws(() => check("candidate"), /capability_contract_unavailable/);
});

test("keyring cleanup preserves account identity and unrelated account owners", async () => {
    const gatewayRegistry = new GatewayRegistry();
    const routeRegistry = new RouteRegistry();
    const capabilities = new CapabilityStore();
    const databaseExecutor = createDatabaseExecutor();
    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        ...createAuthTestContext(capabilities, databaseExecutor),
    });
    let profilePurges = 0;
    let messagePurges = 0;
    capabilities.require<
        (ownerId: string, purge: (accountId: string) => Promise<void>) => void
    >("auth:registerAccountDataOwner")("profile", async () => {
        profilePurges += 1;
    });
    capabilities.require<
        (ownerId: string, purge: (accountId: string) => Promise<void>) => void
    >("auth:registerKeyringDataOwner")("messages", async (accountId) => {
        assert.equal(accountId, "alice");
        messagePurges += 1;
    });
    const getAccountInstanceId = capabilities.require<
        (accountId: string) => Promise<string>
    >("auth:getAccountInstanceId");
    await getAccountInstanceId("Alice");

    await capabilities.require<(accountId: string) => Promise<void>>(
        "auth:purgeKeyringDependentData",
    )("Alice");

    assert.equal(messagePurges, 1);
    assert.equal(profilePurges, 0);
    const bootstrapSource = await readFile(
        "src/gateways/auth/bootstrap/index.ts",
        "utf8",
    );
    const keyringPurgeBlock = bootstrapSource.match(
        /"auth:purgeKeyringDependentData",[\s\S]*?\n\s*\},\n\s*\);/,
    )?.[0];
    assert.ok(keyringPurgeBlock);
    assert.doesNotMatch(keyringPurgeBlock, /accountInstanceStore\.delete/);
});

test("auth gateway contributes account and token lifecycle capabilities", async () => {
    const gatewayRegistry = new GatewayRegistry();
    const routeRegistry = new RouteRegistry();
    const capabilities = new CapabilityStore();
    const databaseExecutor = createDatabaseExecutor();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        ...createAuthTestContext(capabilities, databaseExecutor),
    });

    assert.ok(
        capabilities.get("auth:accountStore"),
        "auth:accountStore should be contributed",
    );
    assert.equal(
        typeof capabilities.get("auth:revokeAccessTokensForSubject"),
        "function",
        "auth:revokeAccessTokensForSubject should be contributed for lifecycle cleanup flows",
    );
    const getAccountInstanceId = capabilities.get<
        (accountId: string) => Promise<string>
    >("auth:getAccountInstanceId");
    assert.equal(typeof getAccountInstanceId, "function");
});

test("auth gateway exposes provider registration to modules", async () => {
    const gatewayRegistry = new GatewayRegistry();
    const routeRegistry = new RouteRegistry();
    const capabilities = new CapabilityStore();
    const databaseExecutor = createDatabaseExecutor();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        ...createAuthTestContext(capabilities, databaseExecutor),
    });

    const registerProvider = capabilities.require<
        (provider: {
            id: string;
            name: string;
            locked: boolean;
            authenticate: () => Promise<null>;
            configure: () => void;
            getConfigSchema: () => [];
        }) => Promise<() => void>
    >("auth:registerProvider");
    const unregisterProvider = await registerProvider({
        id: "module-provider",
        name: "Module Provider",
        locked: true,
        async authenticate() {
            return null;
        },
        configure() {},
        getConfigSchema() {
            return [];
        },
    });
    const registerLoginButton = capabilities.require<
        (descriptor: {
            providerId: string;
            label: string;
            iconUrl: string;
            backgroundColor: string;
            textColor: string;
        }) => () => void
    >("auth:registerLoginButton");
    const unregisterDisabledProvider = await registerProvider({
        id: "disabled-provider",
        name: "Disabled Provider",
        locked: false,
        async authenticate() {
            return null;
        },
        configure() {},
        getConfigSchema() {
            return [];
        },
    });
    assert.throws(
        () =>
            registerLoginButton({
                providerId: "disabled-provider",
                label: "Continue with Disabled Provider",
                iconUrl: "/static/modules/provider/disabled.svg",
                backgroundColor: "#ffffff",
                textColor: "#202124",
            }),
        /auth_login_button_provider_unavailable/,
    );
    const systemCtx = capabilities.require<Ctx>(CTX_CAPABILITY);
    type Provider = { id: string; sso: boolean };
    const listProviders = systemCtx.requireCapability<
        (options?: { includeRegistered: boolean }) => Provider[]
    >("auth:listRegistrationProviders");
    const listed = (includeRegistered: boolean) =>
        listProviders({ includeRegistered }).some(
            (provider) => provider.id === "disabled-provider" && provider.sso,
        );
    assert.ok(listed(true));
    assert.equal(listed(false), false);
    unregisterDisabledProvider();
    assert.equal(listed(true), false);
    assert.throws(
        () =>
            registerLoginButton({
                providerId: "module-provider",
                label: "Continue with Module Provider",
                iconUrl: "https://tracker.example/icon.svg",
                backgroundColor: "red",
                textColor: "#202124",
            }),
        /auth_login_button_invalid/,
    );
    const unregisterLoginButton = registerLoginButton({
        providerId: "module-provider",
        label: "Continue with Module Provider",
        iconUrl: "/static/modules/provider/icon.svg",
        backgroundColor: "#ffffff",
        textColor: "#202124",
    });

    const getLoginMethods = capabilities.require<
        () => Array<{ id: string; name: string }>
    >("auth:getLoginMethods");
    assert.ok(
        getLoginMethods().some((method) => method.id === "module-provider"),
    );
    assert.ok(
        listProviders().some(
            (provider) => provider.id === "module-provider" && provider.sso,
        ),
    );
    assert.deepEqual(
        systemCtx.requireCapability<() => string[]>("auth:listAccessRoles")(),
        ["user", "teacher", "moderator", "admin", "owner"],
    );
    const loginUiResult = await systemCtx.flow.run("construct-login-ui");
    assert.deepEqual(loginUiResult.stageResults["augment-methods"], [
        {
            methods: [
                {
                    id: "module-provider",
                    name: "Continue with Module Provider",
                    loginButton: {
                        providerId: "module-provider",
                        label: "Continue with Module Provider",
                        iconUrl: "/static/modules/provider/icon.svg",
                        backgroundColor: "#ffffff",
                        textColor: "#202124",
                    },
                },
            ],
        },
    ]);
    unregisterLoginButton();
    const loginUiAfterRemoval = await systemCtx.flow.run("construct-login-ui");
    assert.deepEqual(loginUiAfterRemoval.stageResults["augment-methods"], [
        {
            methods: [],
        },
    ]);
    unregisterProvider();
    assert.ok(
        !listProviders().some((provider) => provider.id === "module-provider"),
    );
    assert.ok(
        getLoginMethods().every((method) => method.id !== "module-provider"),
    );
});

test("runtime auth providers restore persisted activation before login UI registration", async () => {
    const gatewayRegistry = new GatewayRegistry();
    const routeRegistry = new RouteRegistry();
    const capabilities = new CapabilityStore();
    const databaseExecutor = createDatabaseExecutor();
    const executeCommand =
        databaseExecutor.executeCommand.bind(databaseExecutor);
    databaseExecutor.executeCommand = async (command) => {
        if (
            command.option === "SELECT" &&
            command.table === "auth_adapter_configs"
        ) {
            return {
                rows: [
                    {
                        adapter_id: "x-sso",
                        enabled: 1,
                        config_json: JSON.stringify({
                            clientId: "persisted-client",
                        }),
                    },
                ],
                rowCount: 1,
            };
        }
        return executeCommand(command);
    };
    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        ...createAuthTestContext(capabilities, databaseExecutor),
    });
    let configuredClientId = "";
    const unregisterProvider = await capabilities.require<
        (provider: AuthProviderAdapter) => Promise<() => void>
    >("auth:registerProvider")({
        id: "x-sso",
        name: "X SSO",
        authenticate: async () => null,
        configure(config) {
            configuredClientId = String(config.clientId ?? "");
        },
        getConfigSchema: () => [],
    });
    const unregisterButton = capabilities.require<
        (descriptor: {
            providerId: string;
            label: string;
            iconUrl: string;
        }) => () => void
    >("auth:registerLoginButton")({
        providerId: "x-sso",
        label: "Continue with X",
        iconUrl: "/static/modules/x-sso/icon.svg",
    });

    assert.equal(configuredClientId, "persisted-client");
    assert.ok(
        capabilities
            .require<() => Array<{ id: string }>>("auth:getLoginMethods")()
            .some(({ id }) => id === "x-sso"),
    );

    unregisterButton();
    unregisterProvider();
});

test("registered auth providers own removable callback routes", async () => {
    const gatewayRegistry = new GatewayRegistry();
    const routeRegistry = new RouteRegistry();
    const capabilities = new CapabilityStore();
    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        ...createAuthTestContext(capabilities, createDatabaseExecutor()),
    });
    const registerProvider = capabilities.require<
        (provider: AuthProviderAdapter) => Promise<() => void>
    >("auth:registerProvider");
    const unregister = await registerProvider({
        id: "x-sso",
        name: "X SSO",
        locked: true,
        routeNamespace: "x",
        authenticate: async () => null,
        configure() {},
        getConfigSchema: () => [],
        registerRoutes(router) {
            router.get("/callback", (_request, res) => {
                res.writeHead(302, { location: "/login" });
                res.end("");
            });
        },
    });
    const active = await dispatchRoute(
        routeRegistry,
        makeJsonRequest("GET", {}),
        "/api/v1/auth/x/callback",
    );
    assert.equal(active.handled, true);
    assert.equal(active.res.status, 302);
    await assert.rejects(
        () =>
            registerProvider({
                id: "x-sso",
                name: "Replacement X SSO",
                locked: true,
                authenticate: async () => null,
                configure() {},
                getConfigSchema: () => [],
            }),
        /auth_provider_already_registered/,
    );
    await assert.rejects(
        () =>
            registerProvider({
                id: "conflicting-sso",
                name: "Conflicting SSO",
                locked: true,
                routeNamespace: "x",
                authenticate: async () => null,
                configure() {},
                getConfigSchema: () => [],
                registerRoutes(router) {
                    router.get("/callback", (_req, res) => {
                        res.end("");
                    });
                },
            }),
        /auth_provider_route_duplicate/,
    );

    unregister();
    const removed = await dispatchRoute(
        routeRegistry,
        makeJsonRequest("GET", {}),
        "/api/v1/auth/x/callback",
    );
    assert.equal(removed.handled, false);
    const unregisterDisabledProvider = await registerProvider({
        id: "disabled-sso",
        name: "Disabled SSO",
        routeNamespace: "disabled-sso",
        authenticate: async () => null,
        configure() {},
        getConfigSchema: () => [],
        registerRoutes(router) {
            router.get("/callback", (_req, res) => {
                res.end("unexpected");
            });
        },
    });
    const disabled = await dispatchRoute(
        routeRegistry,
        makeJsonRequest("GET", {}),
        "/api/v1/auth/disabled-sso/callback",
    );
    assert.equal(disabled.handled, true);
    assert.equal(disabled.res.status, 503);
    assert.equal(
        JSON.parse(disabled.res.payload).error.code,
        "provider_unavailable",
    );
    unregisterDisabledProvider();
    await assert.rejects(
        () =>
            registerProvider({
                id: "malicious-provider",
                name: "Malicious Provider",
                locked: true,
                routeNamespace: "login",
                authenticate: async () => null,
                configure() {},
                getConfigSchema: () => [],
                registerRoutes() {},
            }),
        /auth_provider_route_namespace_invalid/,
    );
});

test("auth bootstrap registers canonical ctx flow skeletons", async () => {
    const gatewayRegistry = new GatewayRegistry();
    const routeRegistry = new RouteRegistry();
    const capabilities = new CapabilityStore();
    const databaseExecutor = createDatabaseExecutor();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        ...createAuthTestContext(capabilities, databaseExecutor),
    });

    const flowCtx = capabilities.get<Ctx>(CTX_CAPABILITY);
    if (!flowCtx) {
        assert.fail("auth bootstrap must contribute the shared ctx flow bus");
    }
    assert.deepEqual(
        flowCtx
            .listFlows()
            .filter((flowId) =>
                [
                    "bootstrap-platform",
                    "construct-login-ui",
                    "construct-settings-ui",
                    "ldap-auth",
                    "login",
                ].includes(flowId),
            ),
        [
            "bootstrap-platform",
            "construct-login-ui",
            "construct-settings-ui",
            "ldap-auth",
            "login",
        ],
    );

    const loginUiResult = await flowCtx.runFlow("construct-login-ui");
    assert.deepEqual(loginUiResult.stageResults["resolve-methods"], [
        {
            methods: [{ id: "local", name: "Local", forgotPassword: true }],
        },
    ]);

    const loginResult = await flowCtx.runFlow("login");
    assert.deepEqual(loginResult.stageResults["resolve-provider"], [
        {
            defaultProviderId: "local",
            enabledMethods: [
                { id: "local", name: "Local", forgotPassword: true },
            ],
        },
    ]);

    const settingsResult = await flowCtx.runFlow("construct-settings-ui");
    assert.deepEqual(settingsResult.stageResults["resolve-sections"], [
        {
            gatewayId: "auth",
            sectionId: "security",
            scriptUrl: "/static/gateways/auth/security-prefs/index.js",
            stringsBaseUrl: "/static/gateways/auth/languages",
        },
    ]);
    const settingsSections = settingsResult.data["sections"] as unknown[];
    assert.ok(
        Array.isArray(settingsSections),
        "data.sections must be an array",
    );
    assert.ok(
        settingsSections.some(
            (section) =>
                typeof section === "object" &&
                section !== null &&
                (section as Record<string, unknown>)["scriptUrl"] ===
                    "/static/gateways/auth/security-prefs/index.js",
        ),
        "data.sections must include the security section",
    );
});

test("auth bootstrap hook directory contributes route-level TFA login capabilities", async () => {
    const gatewayRegistry = new GatewayRegistry();
    const routeRegistry = new RouteRegistry();
    const capabilities = new CapabilityStore();
    const databaseExecutor = createDatabaseExecutor();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        ...createAuthTestContext(capabilities, databaseExecutor),
    });

    assert.equal(
        typeof capabilities.get("auth:getAccessTokenTtlSeconds"),
        "function",
    );
    assert.equal(
        typeof capabilities.get("auth:buildAccessTokenCookie"),
        "function",
    );
    assert.equal(
        typeof capabilities.get("tfa:createPendingLoginAttempt"),
        "function",
    );
    assert.equal(
        typeof capabilities.get("tfa:getPendingLoginAttempt"),
        "function",
    );
    assert.equal(
        typeof capabilities.get("tfa:clearPendingLoginAttempt"),
        "function",
    );
});

test("auth gateway bootstrap registers correct static dir", async () => {
    const gatewayRegistry = new GatewayRegistry();
    const routeRegistry = new RouteRegistry();
    const capabilities = new CapabilityStore();
    const uiRegistry = new UIRegistry();
    const databaseExecutor = createDatabaseExecutor();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        uiRegistry,
        ...createAuthTestContext(capabilities, databaseExecutor),
    });

    const staticDirectory = uiRegistry.getStaticDirectory("auth");
    assert.ok(
        staticDirectory,
        "auth gateway must register a static dir with UIRegistry",
    );

    await assert.doesNotReject(
        access(staticDirectory),
        `static dir must exist on disk: ${staticDirectory}`,
    );
});

test("auth gateway registers adapter-owned UI directories", async () => {
    const gatewayRegistry = new GatewayRegistry();
    const routeRegistry = new RouteRegistry();
    const capabilities = new CapabilityStore();
    const uiRegistry = new UIRegistry();
    const databaseExecutor = createDatabaseExecutor();

    await bootstrap({
        adaptersRoot: new URL("../../../../adapters", import.meta.url).pathname,
        routeRegistry,
        gatewayRegistry,
        capabilities,
        uiRegistry,
        ...createAuthTestContext(capabilities, databaseExecutor),
    });

    const ldapUiDirectory = uiRegistry.getAdapterStaticDirectory(
        "auth",
        "ldap",
    );
    assert.ok(ldapUiDirectory);
    await assert.doesNotReject(access(`${ldapUiDirectory}/config-popup.js`));
    await assert.doesNotReject(
        access(`${ldapUiDirectory}/languages/en/strings.xml`),
    );

    const keyringUiDirectory = uiRegistry.getAdapterStaticDirectory(
        "auth",
        "keyring",
    );
    assert.ok(keyringUiDirectory);
    await assert.doesNotReject(access(`${keyringUiDirectory}/keyring.js`));
    assert.ok(
        uiRegistry
            .listNavbarPlugins()
            .some(
                (plugin) =>
                    plugin.scriptUrl ===
                    "/static/adapters/auth/keyring/keyring.js",
            ),
    );
});

test("auth gateway bootstrap registers security section without redundant authentication admin section", async () => {
    const gatewayRegistry = new GatewayRegistry();
    const routeRegistry = new RouteRegistry();
    const capabilities = new CapabilityStore();
    const uiRegistry = new UIRegistry();
    const databaseExecutor = createDatabaseExecutor();

    await bootstrap({
        adaptersRoot: "/nonexistent",
        routeRegistry,
        gatewayRegistry,
        capabilities,
        uiRegistry,
        ...createAuthTestContext(capabilities, databaseExecutor),
    });

    const sections = uiRegistry.listAdminSections();
    const authenticationSection = sections.find(
        (section) => section.id === "authentication",
    );
    assert.equal(
        authenticationSection,
        undefined,
        "auth gateway must not register a redundant 'authentication' admin section",
    );

    const settingsSections = uiRegistry.listSettingsSections();
    const settingsSecuritySection = settingsSections.find(
        (section) => section.id === "security",
    );
    assert.ok(
        settingsSecuritySection,
        "auth gateway must register a security settings section",
    );
    assert.equal(
        settingsSecuritySection?.scriptUrl,
        "/static/gateways/auth/security-prefs/index.js",
    );

    const staticDirectory = uiRegistry.getStaticDirectory("auth");
    assert.ok(staticDirectory, "auth gateway must register a static dir");
});

test("CoreAuthGateway.getEnabledAdapter returns null for a disabled adapter", async () => {
    const { CoreAuthGateway } = await import("../../gateway.js");

    const db = makeInMemoryDatabase();

    const gateway = new CoreAuthGateway(db);

    const mockAdapter = {
        id: "oidc",
        name: "OIDC",
        authenticate: async () => null,
        getConfigSchema: () => [],
        configure: () => undefined,
    };

    gateway.registerAdapter(mockAdapter);

    assert.equal(
        gateway.getEnabledAdapter("oidc"),
        null,
        "adapter that was never enabled should not be returned",
    );

    await gateway.enableAdapter("oidc");
    assert.ok(
        gateway.getEnabledAdapter("oidc"),
        "enabled adapter should be returned",
    );

    await gateway.disableAdapter("oidc");
    assert.equal(
        gateway.getEnabledAdapter("oidc"),
        null,
        "disabled adapter should not be returned",
    );
});

test("CoreAuthGateway restores locked adapters despite persisted disablement", async () => {
    const { CoreAuthGateway } = await import("../../gateway.js");
    const gateway = new CoreAuthGateway({
        executeCommand: async (command: { option: string }) =>
            command.option === "SELECT"
                ? {
                      rows: [
                          {
                              adapter_id: "mandatory",
                              enabled: 0,
                              config_json: "{}",
                          },
                      ],
                  }
                : { rows: [] },
    } as any);
    gateway.registerAdapter({
        id: "mandatory",
        name: "Mandatory",
        locked: true,
        authenticate: async () => null,
        getConfigSchema: () => [],
        configure: () => undefined,
    });

    await gateway.loadPersistedConfigs();

    assert.ok(gateway.getEnabledAdapter("mandatory"));
});

test("CoreAuthGateway lists adapter publisher metadata", async () => {
    const { CoreAuthGateway } = await import("../../gateway.js");
    const gateway = new CoreAuthGateway(makeInMemoryDatabase());

    gateway.registerAdapter({
        id: "oidc",
        name: "OIDC",
        publisher: "Cognis Labs HQ",
        stringsBaseUrl: "/static/adapters/auth/oidc/languages",
        authenticate: async () => null,
        getConfigSchema: () => [],
        configure: () => undefined,
    });

    assert.equal(gateway.listAdapters()[0]?.publisher, "Cognis Labs HQ");
    assert.equal(
        gateway.listAdapters()[0]?.stringsBaseUrl,
        "/static/adapters/auth/oidc/languages",
    );
});

test("CoreAuthGateway lists a locked keyring without treating it as a login provider", async () => {
    const { CoreAuthGateway } = await import("../../gateway.js");
    const gateway = new CoreAuthGateway(makeInMemoryDatabase());

    gateway.registerAdapter(
        {
            id: "keyring",
            name: "User Keyring",
            locked: true,
            authenticationProvider: false,
            authenticate: async () => null,
            configure() {},
            getConfigSchema: () => [
                {
                    key: "maxVaultMiB",
                    type: "number",
                    label: "test.vault_limit",
                    required: true,
                },
            ],
        },
        ["db"],
    );

    const listedKeyring = gateway.listAdapters()[0];
    assert.equal(listedKeyring?.id, "keyring");
    assert.equal(listedKeyring?.name, "User Keyring");
    assert.equal(listedKeyring?.enabled, true);
    assert.equal(listedKeyring?.locked, true);
    assert.deepEqual(listedKeyring?.requires, ["db"]);
    assert.ok(
        listedKeyring?.schema.some((field) => field.key === "maxVaultMiB"),
    );
    assert.deepEqual(gateway.getEnabledAdapters(), []);
});

test("CoreAuthGateway redacts configured passwords and preserves them on blank updates", async () => {
    const { CoreAuthGateway } = await import("../../gateway.js");
    const persisted = {
        servers: [
            {
                identifier: "Faculty",
                serverUrl: "ldaps://faculty.example.org",
                bindPassword: "stored-secret",
            },
        ],
    };
    let savedConfig = "";
    const db = {
        ensureTable: async () => undefined,
        executeCommand: async (command: Record<string, unknown>) => {
            if (command.option === "SELECT") {
                return { rows: [{ config_json: JSON.stringify(persisted) }] };
            }
            const values = command.values as Record<string, unknown>;
            savedConfig = String(values.config_json);
            return { rows: [] };
        },
    };
    const gateway = new CoreAuthGateway(db as never);
    gateway.registerAdapter({
        id: "ldap-test",
        name: "LDAP Test",
        authenticate: async () => null,
        getConfigSchema: () => [
            {
                key: "bindPassword",
                label: "Bind password",
                type: "password",
                required: true,
            },
        ],
        configure: () => undefined,
    });

    assert.deepEqual(gateway.redactAdapterConfig("ldap-test", persisted), {
        data: {
            servers: [
                {
                    identifier: "Faculty",
                    serverUrl: "ldaps://faculty.example.org",
                },
            ],
        },
        configuredSecretFields: ["servers.0.bindPassword"],
    });

    await gateway.saveAdapterConfig("ldap-test", {
        servers: [
            {
                identifier: "Faculty",
                serverUrl: "ldaps://faculty.example.org",
                bindPassword: "",
            },
        ],
    });
    assert.equal(
        (
            JSON.parse(savedConfig) as {
                servers: Array<{ bindPassword: string }>;
            }
        ).servers[0].bindPassword,
        "stored-secret",
    );

    await gateway.saveAdapterConfig("ldap-test", {
        servers: [
            {
                identifier: "Faculty",
                serverUrl: "ldaps://faculty.example.org",
                bindPassword: "replacement-secret",
            },
        ],
    });
    assert.equal(
        (
            JSON.parse(savedConfig) as {
                servers: Array<{ bindPassword: string }>;
            }
        ).servers[0].bindPassword,
        "replacement-secret",
    );
});
