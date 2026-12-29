import { moduleManifest } from "../../reuse/module-fixtures.js";
import { readFile } from "node:fs/promises";
import { discoverCoreComponentDependencies } from "../../../components/discovery.js";
import { isModuleCapabilityAvailable } from "../../../reuse/module-capability-availability.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
    createCtx,
    GatewayRegistry,
    HealthService,
    type ModuleRuntimeGateway,
} from "@cognis/core";
import {
    assertModuleInstallDependencies,
    assertExternalModuleDependencies,
    resolveHardDependencyDisableOrder,
    assertModuleEnableDependencies,
    assertModuleCapabilityDependencies,
    buildServer,
} from "../../../server.js";
import { RouteRegistry } from "../../../reuse/route-registry.js";
import { createDefaultRouteContext } from "../../../reuse/route-context.js";
import { UIRegistry } from "../../../reuse/ui-registry.js";

test("external module dependencies must be installed and enabled", () => {
    const dependency = moduleManifest({
        id: "calendar",
        uuid: "calendar-uuid",
        name: "Calendar",
    });
    assert.doesNotThrow(() =>
        assertExternalModuleDependencies(
            "classroom",
            [dependency.uuid],
            [dependency],
            (id) => id === dependency.id,
        ),
    );
    assert.throws(
        () =>
            assertExternalModuleDependencies(
                "classroom",
                [dependency.uuid],
                [dependency],
                () => false,
            ),
        /requires disabled external module Calendar/,
    );
});

test("hard dependency disable order cascades through enabled dependents", () => {
    const manifests = [
        { id: "calendar", uuid: "calendar-uuid" },
        {
            id: "classroom",
            uuid: "classroom-uuid",
            hardDependencies: ["calendar-uuid"],
        },
        {
            id: "assignments",
            uuid: "assignments-uuid",
            hardDependencies: ["classroom"],
        },
        {
            id: "optional-notes",
            uuid: "notes-uuid",
            softDependencies: ["calendar-uuid"],
        },
    ] as never;
    assert.deepEqual(
        resolveHardDependencyDisableOrder("calendar", manifests, () => true),
        ["assignments", "classroom"],
    );
    assert.deepEqual(
        resolveHardDependencyDisableOrder("calendar", manifests, () => false),
        [],
    );
});

test("module enable validation resolves browser and server capabilities", () => {
    assert.doesNotThrow(() =>
        assertModuleCapabilityDependencies(
            "external-module",
            ["ui:profileAvatarRenderer", "auth:requireAuth"],
            (capabilityId) =>
                ["ui:profileAvatarRenderer", "auth:requireAuth"].includes(
                    capabilityId,
                ),
        ),
    );
    assert.throws(
        () =>
            assertModuleCapabilityDependencies(
                "external-module",
                ["ui:missingRenderer"],
                () => false,
            ),
        (error) =>
            (error as { code?: string }).code ===
            "module_capability_unavailable",
    );
});

test("module enable validation resolves public ctx capabilities", () => {
    const systemCtx = createCtx();
    systemCtx.contributePublicCapability("study:library:provider", {
        registerLookupProvider: () => {},
    });
    systemCtx.contributeCapability("study:library:private", true);
    const routeContext = createDefaultRouteContext({
        getCapability: <T>(capabilityId: string) =>
            (capabilityId === "system:ctx" ? systemCtx : undefined) as
                T | undefined,
    });

    assert.equal(
        isModuleCapabilityAvailable("study:library:provider", routeContext),
        true,
    );
    assert.equal(
        isModuleCapabilityAvailable("study:library:private", routeContext),
        false,
    );
});

test("module enablement refreshes installed runtime state before validation", () => {
    const source = readFileSync(
        path.resolve(import.meta.dirname, "../../../server.ts"),
        "utf8",
    );
    const enableValidation = source.slice(
        source.indexOf("const validateModuleForEnable"),
        source.indexOf("const assertModuleIntegrity"),
    );
    assert.ok(
        enableValidation.indexOf("moduleRuntimeGateway.refresh") <
            enableValidation.indexOf("moduleRuntimeGateway.listManifests"),
        "runtime refresh must precede manifest validation",
    );
});

function listen(server: import("node:http").Server): Promise<number> {
    return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
            const address = server.address();
            if (!address || typeof address === "string") {
                reject(new Error("server_address_unavailable"));
                return;
            }
            resolve(address.port);
        });
    });
}

function close(server: import("node:http").Server): Promise<void> {
    return new Promise((resolve, reject) => {
        server.close((error) => {
            if (error) {
                reject(error);
                return;
            }
            resolve();
        });
    });
}

test("module enablement rejects disabled gateway dependencies by name", async () => {
    const registry = new GatewayRegistry();
    registry.register({
        id: "file",
        uuid: "e87418db-9aa2-51c6-b85a-95b5ec099b6c",
        name: "File Gateway",
        version: "1.0.0",
    });
    await registry.disable("file");
    assert.throws(
        () =>
            assertModuleEnableDependencies(
                "nextcloud-whiteboard",
                ["e87418db-9aa2-51c6-b85a-95b5ec099b6c"],
                registry,
            ),
        /requires disabled component File Gateway/,
    );
    assert.equal(registry.get("file")?.status, "disabled");
});

test("module installation resolves active dependencies by component UUID", async () => {
    const registry = new GatewayRegistry();
    registry.register({
        id: "study",
        uuid: "338b9237-a2c8-5bcf-9437-bccc9abd9a27",
        name: "Study Gateway",
        version: "1.0.0",
    });

    assert.doesNotThrow(() =>
        assertModuleInstallDependencies(
            "study-language",
            ["338b9237-a2c8-5bcf-9437-bccc9abd9a27"],
            registry,
        ),
    );
    await registry.disable("study");
    assert.throws(
        () =>
            assertModuleInstallDependencies(
                "study-language",
                ["338b9237-a2c8-5bcf-9437-bccc9abd9a27"],
                registry,
            ),
        (error: unknown) =>
            (error as { code?: string }).code === "module_dependency_disabled",
    );
    assert.throws(
        () =>
            assertModuleInstallDependencies(
                "study-language",
                ["aaaaaaaa-bbbb-5ccc-8ddd-eeeeeeeeeeee"],
                registry,
            ),
        (error: unknown) =>
            (error as { code?: string }).code ===
            "module_dependency_unavailable",
    );
});

test("module installation resolves adapter UUIDs through their owning gateway", async () => {
    const registry = new GatewayRegistry();
    registry.register({
        id: "social",
        uuid: "e8732526-8976-54ef-828b-ed0dfe21bd9e",
        name: "Social Gateway",
        version: "1.0.0",
    });
    const components = [
        {
            id: "social-profile",
            uuid: "4387fae9-26dd-5a80-84b2-e5f4833b7fb9",
            name: "Profile Adapter",
            gatewayId: "social",
        },
    ];

    assert.doesNotThrow(() =>
        assertModuleInstallDependencies(
            "external-module",
            ["4387fae9-26dd-5a80-84b2-e5f4833b7fb9"],
            registry,
            components,
        ),
    );
    await registry.disable("social");
    assert.throws(
        () =>
            assertModuleInstallDependencies(
                "external-module",
                ["4387fae9-26dd-5a80-84b2-e5f4833b7fb9"],
                registry,
                components,
            ),
        (error: unknown) =>
            (error as { code?: string }).code === "module_dependency_disabled",
    );
});

test("module enablement rejects disabled adapter dependencies by name", async () => {
    const registry = new GatewayRegistry();
    registry.register({
        id: "social",
        uuid: "e8732526-8976-54ef-828b-ed0dfe21bd9e",
        name: "Social Gateway",
        version: "1.0.0",
    });
    await registry.disable("social");
    assert.throws(
        () =>
            assertModuleEnableDependencies(
                "external-module",
                ["4387fae9-26dd-5a80-84b2-e5f4833b7fb9"],
                registry,
                [
                    {
                        id: "social-profile",
                        uuid: "4387fae9-26dd-5a80-84b2-e5f4833b7fb9",
                        name: "Profile Adapter",
                        gatewayId: "social",
                    },
                ],
            ),
        /requires disabled component Profile Adapter/,
    );
    assert.equal(registry.get("social")?.status, "disabled");
});

test("core component discovery reads adapter dependency identities", async () => {
    const components = await discoverCoreComponentDependencies([
        path.resolve(
            import.meta.dirname,
            "../../../../adapters/social/profile",
        ),
    ]);
    assert.deepEqual(components, [
        {
            id: "social-profile",
            uuid: "4387fae9-26dd-5a80-84b2-e5f4833b7fb9",
            name: "Profile Adapter",
            gatewayId: "social",
            adapterId: "profile",
            version: JSON.parse(
                await readFile(
                    new URL(
                        "../../../../adapters/social/profile/manifest.json",
                        import.meta.url,
                    ),
                    "utf8",
                ),
            ).version,
        },
    ]);
});

test("buildServer loads external module assets before accepting requests", async () => {
    const externalRoot = await mkdtemp(
        path.join(tmpdir(), "cognis-server-external-module-"),
    );
    const uuid = "11111111-2222-4333-8444-555555555555";
    const moduleRoot = path.join(externalRoot, uuid);
    await mkdir(path.join(moduleRoot, "ui"), { recursive: true });
    await writeFile(
        path.join(moduleRoot, "bootstrap.js"),
        `export function bootstrapModule(ctx) {
            ctx.registerStaticDirectory("", ctx.moduleRoot + "/ui");
        }`,
    );
    await writeFile(path.join(moduleRoot, "ui", "app.js"), "export {};");
    const previousExternalRoot = process.env.COGNIS_EXTERNAL_MODULES_ROOT;
    process.env.COGNIS_EXTERNAL_MODULES_ROOT = externalRoot;
    const systemCtx = createCtx();
    systemCtx.contributeCapability("system:ctx", systemCtx);
    const server = buildServer({
        moduleRuntimeGateway: {
            listManifests: async () => [
                {
                    id: "external-module",
                    uuid,
                    class: "extension",
                    enabledByDefault: true,
                    entrypoints: { bootstrap: "./bootstrap.js" },
                },
            ],
        } as unknown as ModuleRuntimeGateway,
        uiRegistry: new UIRegistry(),
        routeContext: createDefaultRouteContext({
            getCapability: (id) => systemCtx.getCapability(id),
            flow: systemCtx.flow,
        }),
    });

    try {
        const port = await listen(server);
        const response = await fetch(
            `http://127.0.0.1:${port}/static/modules/external-module/app.js`,
        );
        assert.equal(response.status, 200);
        assert.equal(await response.text(), "export {};");
    } finally {
        await close(server);
        await rm(externalRoot, { recursive: true, force: true });
        if (previousExternalRoot === undefined) {
            delete process.env.COGNIS_EXTERNAL_MODULES_ROOT;
        } else {
            process.env.COGNIS_EXTERNAL_MODULES_ROOT = previousExternalRoot;
        }
    }
});

test("buildServer returns gateway_disabled for disabled gateway prefixes", async () => {
    const routeRegistry = new RouteRegistry();
    routeRegistry.registerPrefix("/api/v1/notify", "notify");

    const gatewayRegistry = new GatewayRegistry();
    gatewayRegistry.register({
        id: "notify",
        name: "Notification Gateway",
        version: "1.4.9",
        description: "Dispatches notifications via pluggable adapter senders.",
        publisher: "Cognis Labs HQ",
        required: false,
        hasAdapters: true,
    });
    await gatewayRegistry.disable("notify");

    const server = buildServer({
        moduleRuntimeGateway: {
            listManifests: async () => [],
        } as unknown as ModuleRuntimeGateway,
        routeRegistry,
        gatewayRegistry,
        routeContext: createDefaultRouteContext(),
    });

    try {
        const port = await listen(server);
        const response = await fetch(
            `http://127.0.0.1:${port}/api/v1/notify/providers`,
        );
        const payload = (await response.json()) as {
            error: { code: string; message: string };
        };

        assert.equal(response.status, 503);
        assert.deepEqual(payload, {
            error: {
                code: "gateway_disabled",
                message: "Gateway disabled",
            },
        });
    } finally {
        await close(server);
    }
});

test("buildServer serves static UI assets before registered catch-all routes", async () => {
    const routeRegistry = new RouteRegistry();
    routeRegistry.register(async (_request, res, url) => {
        if (url.pathname.startsWith("/static/")) {
            res.writeHead(401, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    error: { code: "unauthorized", message: "Login required" },
                }),
            );
            return true;
        }
        return false;
    }, "test");

    const server = buildServer({
        moduleRuntimeGateway: {
            listManifests: async () => [],
        } as unknown as ModuleRuntimeGateway,
        routeRegistry,
        routeContext: createDefaultRouteContext(),
    });

    try {
        const port = await listen(server);
        const response = await fetch(
            `http://127.0.0.1:${port}/static/reuse/escape-html.js`,
        );
        const body = await response.text();

        assert.equal(response.status, 200);
        assert.equal(
            response.headers.get("content-type"),
            "text/javascript; charset=utf-8",
        );
        assert.match(body, /export function escapeHtml/);
    } finally {
        await close(server);
    }
});

test("buildServer serves system health from the injected health service", async () => {
    const healthService = new HealthService();
    healthService.contribute("test-gateway", () => ({
        componentId: "test-gateway",
        componentType: "gateway",
        status: "warning",
        message: "Injected health contribution",
        checkedAt: "2026-07-20T05:02:58.073Z",
    }));

    const server = buildServer({
        moduleRuntimeGateway: {
            listManifests: async () => [],
        } as unknown as ModuleRuntimeGateway,
        healthService,
        routeContext: createDefaultRouteContext(),
    });

    try {
        const port = await listen(server);
        const response = await fetch(
            `http://127.0.0.1:${port}/api/v1/system/health`,
        );
        const payload = (await response.json()) as {
            data: {
                status: string;
                contributions: Array<{
                    componentId: string;
                    componentType: string;
                    status: string;
                    message?: string;
                }>;
            };
        };

        assert.equal(response.status, 200);
        assert.equal(payload.data.status, "warning");
        assert.deepEqual(payload.data.contributions, [
            {
                componentId: "test-gateway",
                componentType: "gateway",
                status: "warning",
                message: "Injected health contribution",
                checkedAt: "2026-07-20T05:02:58.073Z",
            },
        ]);
    } finally {
        await close(server);
    }
});

test("request policies precede all dispatch, including static, health and page entry", async () => {
    const system = createCtx();
    system.contributeCapability("system:ctx", system);
    const context = createDefaultRouteContext({
        getCapability: (id) => system.getCapability(id),
        flow: system.flow,
    });
    context.getAuthClaims = () => ({ sub: "member", role: "user" });
    const server = buildServer({
        routeContext: context,
        moduleRuntimeGateway: {
            listManifests: async () => [],
        } as unknown as ModuleRuntimeGateway,
    });
    const seen: unknown[] = [];
    system.flow.extend(
        "access:request",
        "authorize",
        { id: "test:deny" },
        ({ input }) => {
            seen.push(input);
            const { path } = input as { path: string };
            if (path === "/error") throw new Error("private details");
            if (path === "/bad") return null;
            return {
                allowed: false,
                redirectTo: path === "/unsafe" ? "//outside.invalid" : "/renew",
            };
        },
    );
    system.flow.extend(
        "access:request",
        "authorize",
        { id: "test:allow" },
        () => ({ allowed: true }),
    );
    try {
        const base = "http://127.0.0.1:" + (await listen(server));
        for (const path of [
            "/api/v1/system/health",
            "/api/v1/modules",
            "/api/v1/users",
            "/api/v1/ui/app-routes",
        ]) {
            const response = await fetch(base + path + "?secret=hidden");
            assert.equal(response.status, 403);
            assert.deepEqual(seen.at(-1), {
                kind: "api",
                method: "GET",
                path,
                account: { accountId: "member", role: "user" },
            });
        }
        for (const path of ["/dashboard", "/static/a.js"]) {
            const response = await fetch(base + path, { redirect: "manual" });
            assert.equal(response.status, 303);
            assert.equal(response.headers.get("location"), "/renew");
        }
        const check = (path: string) =>
            fetch(base + "/api/v1/ui/page-access", {
                method: "POST",
                body: JSON.stringify({ path, account: { role: "owner" } }),
            });
        const blocked = await check("/profile");
        assert.equal(blocked.status, 403);
        assert.equal((await blocked.json()).redirectTo, "/renew");
        assert.deepEqual(seen.at(-1), {
            kind: "page",
            method: "GET",
            path: "/profile",
            account: { accountId: "member", role: "user" },
        });
        assert.equal((await check("//external")).status, 400);
        assert.equal(
            (await (await check("/unsafe")).json()).redirectTo,
            undefined,
        );
        for (const path of ["/error", "/bad"]) {
            const response = await check(path);
            assert.equal(response.status, 503);
            assert.doesNotMatch(await response.text(), /private details/);
        }
        system.removeFlowStageHook("access:request", "authorize", "test:deny");
        assert.equal((await check("/profile")).status, 200);
    } finally {
        await close(server);
    }
});
