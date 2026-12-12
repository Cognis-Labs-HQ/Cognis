import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { existsSync } from "node:fs";
import {
    CTX_CAPABILITY,
    GatewayRegistry,
    createCtx,
    runBootstrapScope,
    type Ctx,
} from "@cognis/core";
import { RouteRegistry } from "../../../api/reuse/route-registry.js";
import { bootstrap as bootstrapRegistration } from "../bootstrap.js";
import { createCapabilities, createEmptyExecutor } from "./reuse/bootstrap.js";

import { UIRegistry } from "../../../api/reuse/ui-registry.js";
import type { DatabaseExecutor } from "../../db/reuse/db-executor.js";
import {
    createRequest,
    createResponse,
    createRouteContext,
} from "./reuse/http.js";

async function bootstrap(context: Parameters<typeof bootstrapRegistration>[0]) {
    const root = context.capabilities.require<Ctx>(CTX_CAPABILITY);
    return runBootstrapScope(
        root,
        "gateway:registration",
        () => bootstrapRegistration(context),
        (dispose) =>
            context.gatewayRegistry.retainBootstrapDisposer(
                "registration",
                dispose,
            ),
    );
}

async function dispatchRoute(
    routeRegistry: RouteRegistry,
    request: Parameters<typeof createRequest>[0],
    response: ReturnType<typeof createResponse>,
    url: URL,
): Promise<boolean> {
    for (const routeEntry of routeRegistry.getEntries()) {
        if (
            await routeEntry.handler(
                createRequest(request),
                response.response,
                url,
            )
        )
            return true;
    }
    return false;
}

test("registration gateway bootstrap registers admin section, navbar plugin, and static dir", async () => {
    const systemCtx = createCtx();
    systemCtx.registerFlow({
        id: "gateAccountCreation",
        stages: ["inspectIdentity", "authorizeCreation"],
    });
    systemCtx.registerFlow({
        id: "constructRegistrationUi",
        stages: ["compose-form"],
    });
    const databaseExecutor: DatabaseExecutor = {
        executeCommand: async (command: { table?: string }) =>
            command.table === "registration_adapter_configs"
                ? {
                      rows: [
                          { adapter_id: "public", enabled: 0 },
                          { adapter_id: "token", enabled: 1 },
                      ],
                      rowCount: 2,
                  }
                : { rows: [], rowCount: 0 },
        ensureTable: async () => {},
        transaction: async (callback) => callback(databaseExecutor),
    };
    const map = createCapabilities(databaseExecutor, systemCtx);

    class AssetRegistry extends UIRegistry {
        override resolveAssetUrl(assetUrl: string): string {
            return assetUrl.endsWith("authorization.js")
                ? "/assets/registration-token-authorization.js"
                : assetUrl;
        }
    }
    const uiRegistry = new AssetRegistry();
    const routeRegistry = new RouteRegistry();
    await bootstrap({
        capabilities: map,
        routeRegistry,
        uiRegistry,
        gatewayRegistry: new GatewayRegistry(),
        adaptersRoot: path.resolve(process.cwd(), "src", "adapters"),
        flow: systemCtx.flow,
    });

    assert.equal(systemCtx.flow.exists("registration:checkAccount"), true);
    const preflightResponse = createResponse();
    assert.equal(
        await dispatchRoute(
            routeRegistry,
            { method: "POST", body: JSON.stringify({ username: "candidate" }) },
            preflightResponse,
            new URL("http://localhost/api/v1/registration/check"),
        ),
        true,
    );
    assert.equal(preflightResponse.statusCode, 403);
    assert.equal(
        JSON.parse(preflightResponse.payload).error.code,
        "registrations_disabled",
    );

    assert.equal(
        uiRegistry
            .listAdminSections()
            .some((section) => section.id === "registration"),
        true,
    );
    assert.equal(
        uiRegistry
            .listNavbarPlugins()
            .some(
                (plugin) =>
                    plugin.scriptUrl ===
                        "/static/gateways/registration/navbar.js" &&
                    plugin.providesCapabilities?.includes(
                        "users:getLeadingControls",
                    ),
            ),
        true,
    );
    assert.ok(
        uiRegistry
            .listCapabilityProviders()
            .some(
                (provider) =>
                    provider.providesCapabilities.includes(
                        "registration:pageTutorials",
                    ) && provider.access?.minRole === "admin",
            ),
    );
    const staticDirectory = uiRegistry.getStaticDirectory("registration");
    assert.ok(staticDirectory);
    assert.equal(
        existsSync(path.resolve(staticDirectory, "admin-section.js")),
        true,
    );
    assert.equal(existsSync(path.resolve(staticDirectory, "navbar.js")), true);
    assert.equal(existsSync(path.resolve(staticDirectory, "client.js")), true);
    const tokenStaticDirectory = uiRegistry.getAdapterStaticDirectory(
        "registration",
        "token",
    );
    assert.ok(tokenStaticDirectory);
    assert.equal(
        existsSync(path.resolve(tokenStaticDirectory, "authorization.js")),
        true,
    );
    const registeredTypingMessages = uiRegistry.listAuthTypingMessages();
    assert.equal(registeredTypingMessages.length, 1);
    const message = registeredTypingMessages[0];
    assert.equal(message.id, "registration-register-today");
    assert.equal(message.textKey, "ui.app.login.typing.sample.7");
    assert.equal(message.ownerType, "adapter");
    assert.equal(message.ownerId, "public");
    assert.equal(typeof message.isEnabled, "function");
    const gateResult = await systemCtx.flow.run("gateAccountCreation", {
        accountId: "sso-user",
        providerId: "external-sso",
    });
    assert.deepEqual(gateResult.stageResults["authorizeCreation"], [
        {
            authorized: false,
            emailRequired: true,
            reason: "registration_token_required",
        },
    ]);
    const registrationUi = await systemCtx.flow.run(
        "constructRegistrationUi",
        {},
    );
    assert.deepEqual(registrationUi.stageResults["compose-form"], [
        {
            integrations: [
                {
                    id: "registration-token-authorization",
                    scriptUrl: "/assets/registration-token-authorization.js",
                    stringsBaseUrl:
                        "/static/adapters/registration/token/languages",
                },
            ],
        },
    ]);
});

test("Registration rolls back and reactivates the preflight with the gateway", async () => {
    const root = createCtx();
    const capabilities = createCapabilities(createEmptyExecutor(), root);
    const flowId = "registration:checkAccount";
    class FailingAssetRegistry extends UIRegistry {
        override registerAdminSection(): never {
            throw new Error("fixture_registration_bootstrap_failure");
        }
    }
    const options = {
        capabilities,
        routeRegistry: new RouteRegistry(),
        gatewayRegistry: new GatewayRegistry(),
        adaptersRoot: path.resolve(process.cwd(), "src", "adapters"),
        flow: root.flow,
    };
    await assert.rejects(
        bootstrap({ ...options, uiRegistry: new FailingAssetRegistry() }),
        /fixture_registration_bootstrap_failure/,
    );
    assert.equal(root.flow.exists(flowId), false);
    assert.equal(root.hasFlow(flowId), false);

    const input = { username: "fixture" };
    const requestPreflight = () =>
        dispatchRoute(
            options.routeRegistry,
            { method: "POST", body: JSON.stringify(input) },
            createResponse(),
            new URL("http://localhost/api/v1/registration/check"),
        );
    assert.equal(await requestPreflight(), false);
    await bootstrap(options);
    assert.equal(await requestPreflight(), true);
    const initial = await root.flow.run(flowId, input);
    assert.deepEqual(initial.stageResults, {
        authorizeRegistration: ["registrations_disabled"],
        validateUsername: [null],
    });
    assert.equal(await options.gatewayRegistry.disable("registration"), true);
    assert.equal(root.flow.exists(flowId), false);
    assert.equal(await requestPreflight(), false);
    await assert.rejects(root.flow.run(flowId, input), /not registered/);
    assert.equal(await options.gatewayRegistry.enable("registration"), true);
    assert.equal(await requestPreflight(), true);
    assert.deepEqual(
        (await root.flow.run(flowId, input)).stageResults,
        initial.stageResults,
    );
});

test("registration:public:isEnabled capability returns false when gateway is disabled", async () => {
    const databaseExecutor = createEmptyExecutor();
    const map = createCapabilities(databaseExecutor);

    const registry = new GatewayRegistry();

    await bootstrap({
        capabilities: map,
        routeRegistry: new RouteRegistry(),
        uiRegistry: new UIRegistry(),
        gatewayRegistry: registry,
        adaptersRoot: path.resolve(process.cwd(), "src", "adapters"),
        flow: map.require<Ctx>("system:ctx").flow,
    });

    const isEnabled = map.require<() => boolean>(
        "registration:public:isEnabled",
    );
    assert.equal(typeof isEnabled, "function");

    await registry.enable("registration");
    assert.equal(
        isEnabled(),
        false,
        "disabled when public adapter not enabled",
    );

    await registry.disable("registration");
    assert.equal(isEnabled(), false, "disabled when gateway is disabled");
});

test("registration:public:register capability throws when gateway is disabled", async () => {
    const databaseExecutor = createEmptyExecutor();
    const map = createCapabilities(databaseExecutor);

    const registry = new GatewayRegistry();

    await bootstrap({
        capabilities: map,
        routeRegistry: new RouteRegistry(),
        uiRegistry: new UIRegistry(),
        gatewayRegistry: registry,
        adaptersRoot: path.resolve(process.cwd(), "src", "adapters"),
        flow: map.require<Ctx>("system:ctx").flow,
    });

    await registry.disable("registration");
    const registerCallback = map.require<(input: unknown) => Promise<unknown>>(
        "registration:public:register",
    );
    assert.equal(typeof registerCallback, "function");

    await assert.rejects(
        () => registerCallback({ username: "u", password: "p" }),
        /gateway_disabled/,
        "should throw gateway_disabled when gateway is disabled",
    );
});

test("registration adapter routes announce controls and accept empty config saves", async () => {
    const routeRegistry = new RouteRegistry();
    const databaseExecutor: DatabaseExecutor = {
        executeCommand: async ({
            option,
            table,
        }: {
            option?: string;
            table?: string;
        }) => {
            if (
                option === "SELECT" &&
                table === "registration_adapter_configs"
            ) {
                return {
                    rows: [{ adapter_id: "token", enabled: 0 }],
                    rowCount: 1,
                };
            }
            return { rows: [], rowCount: 0 };
        },
        ensureTable: async () => {},
        transaction: async <T>(
            callback: (executor: DatabaseExecutor) => Promise<T>,
        ) => callback(databaseExecutor),
    };

    const capabilityStore = createCapabilities(databaseExecutor);
    capabilityStore.contribute("auth:routeContext", createRouteContext());
    await bootstrap({
        capabilities: capabilityStore,
        routeRegistry,
        uiRegistry: new UIRegistry(),
        gatewayRegistry: new GatewayRegistry(),
        adaptersRoot: path.resolve(process.cwd(), "src", "adapters"),
        flow: capabilityStore.require<Ctx>("system:ctx").flow,
    });

    const deniedResponse = createResponse();
    assert.equal(
        await dispatchRoute(
            routeRegistry,
            { method: "GET", bearerToken: "invalid-test-token" },
            deniedResponse,
            new URL("http://localhost/api/v1/gateways/registration/adapters"),
        ),
        true,
    );
    assert.equal(deniedResponse.statusCode, 403);

    const adminToken = "admin-test-token";
    const listResponse = createResponse();
    const listHandled = await dispatchRoute(
        routeRegistry,
        { method: "GET", bearerToken: adminToken },
        listResponse,
        new URL("http://localhost/api/v1/gateways/registration/adapters"),
    );

    assert.equal(listHandled, true);
    assert.equal(listResponse.statusCode, 200);
    const listPayload = JSON.parse(listResponse.payload) as {
        data: Array<{
            id: string;
            enabled: boolean;
            controls?: Record<string, string>;
        }>;
    };
    assert.equal(
        listPayload.data.find((adapter) => adapter.id === "token")?.enabled,
        true,
    );
    const publicAdapter = listPayload.data.find(
        (adapter) => adapter.id === "public",
    );
    assert.equal(
        publicAdapter?.controls?.config,
        "/api/v1/gateways/registration/adapters/public/config",
    );
    assert.equal(
        publicAdapter?.controls?.disable,
        "/api/v1/gateways/registration/adapters/public/disable",
    );

    const saveResponse = createResponse();
    const saveHandled = await dispatchRoute(
        routeRegistry,
        {
            method: "PUT",
            bearerToken: adminToken,
            body: JSON.stringify({ enabled: true }),
        },
        saveResponse,
        new URL(
            "http://localhost/api/v1/gateways/registration/adapters/public/config",
        ),
    );

    assert.equal(saveHandled, true);
    assert.equal(saveResponse.statusCode, 200);
    assert.match(saveResponse.payload, /"saved":true/);
});
