import assert from "node:assert/strict";
import { once } from "node:events";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { randomUUID } from "node:crypto";
import type { ModuleMarketplaceService } from "@cognis/core";
import type { ModuleBootstrapCtx } from "../../reuse/module-extension-contracts.js";
import { buildServer } from "../../server.js";
import { createDefaultRouteContext } from "../../reuse/route-context.js";
import { moduleManifest } from "../reuse/module-fixtures.js";

test(
    "an administrator can reload Modules and read task status during extension teardown",
    { timeout: 15000 },
    async (context) => {
        const root = await mkdtemp(path.join(tmpdir(), "cognis-reload-"));
        const previous = process.env.COGNIS_EXTERNAL_MODULES_ROOT;
        process.env.COGNIS_EXTERNAL_MODULES_ROOT = root;
        context.after(async () => {
            if (previous === undefined)
                delete process.env.COGNIS_EXTERNAL_MODULES_ROOT;
            else process.env.COGNIS_EXTERNAL_MODULES_ROOT = previous;
            await rm(root, { recursive: true, force: true });
        });
        const manifest = moduleManifest({
            id: "reload-" + randomUUID(),
            enabledByDefault: true,
            entrypoints: { bootstrap: "./bootstrap.mjs" },
        });
        const directory = path.join(root, manifest.uuid);
        await mkdir(directory);
        await copyFile(
            new URL(
                "./fixtures/bootstrap-scope/bootstrap.mjs",
                import.meta.url,
            ),
            path.join(directory, "bootstrap.mjs"),
        );
        const started = Promise.withResolvers<void>();
        const release = Promise.withResolvers<void>();
        const persisted = Promise.withResolvers<void>();
        function bootstrap(ctx: ModuleBootstrapCtx) {
            ctx.registerDisposer(async () => {
                started.resolve();
                await release.promise;
            });
        }
        const admin = { sub: "fixture", role: "admin" } as const;
        const server = buildServer({
            moduleMarketplaceService: {
                listSources: async () => [],
                listCachedModules: async () => [],
                listRecommendedModuleUuids: async () => [],
            } as unknown as ModuleMarketplaceService,
            persistModuleState: async () => persisted.resolve(),
            moduleRuntimeGateway: {
                listManifests: async () => [manifest],
                disable: async (moduleId) => ({ moduleId, enabled: false }),
                enable: async () => {
                    throw new Error("unexpected enable");
                },
                installFromZip: async () => {
                    throw new Error("unexpected install");
                },
            },
            routeContext: {
                ...createDefaultRouteContext({
                    getCapability: <T>(id: string) =>
                        id === "fixture:bootstrap"
                            ? (bootstrap as T)
                            : undefined,
                }),
                getCookieSession: () => admin,
                lookupAccessToken: () => ({ ...admin, revoked: false }),
                getAuthClaims: () => admin,
                requireAuth: () => admin,
            },
        });
        server.listen(0, "127.0.0.1");
        await once(server, "listening");
        context.after(() => {
            release.resolve();
            server.close();
            server.closeAllConnections();
        });
        const address = server.address();
        assert.ok(address && typeof address !== "string");
        const base = "http://127.0.0.1:" + address.port;
        const receipt = await fetch(
            base + "/api/v1/modules/" + manifest.id + "/disable",
            {
                method: "POST",
                headers: { prefer: "respond-async" },
            },
        );
        assert.equal(receipt.status, 202);
        const {
            data: { jobId },
        } = await receipt.json();
        await started.promise;
        const read = (pathname: string) =>
            fetch(base + pathname, {
                headers: { cookie: "cognis_access_token=fixture" },
                redirect: "manual",
                signal: AbortSignal.timeout(3000),
            });
        const page = await read("/administration/modules");
        assert.equal(page.status, 200);
        assert.match(await page.text(), /app\/modules\/index\.js/);
        for (const pathname of [
            "/api/v1/ui/app-routes",
            "/api/v1/ui/navbar-plugins",
            "/api/v1/ui/capability-providers",
        ]) {
            const response = await read(pathname);
            assert.equal(response.status, 200);
            assert.ok(Array.isArray((await response.json()).data));
        }
        const tasks = await read("/api/v1/modules/tasks");
        const [task] = (await tasks.json()).data;
        assert.equal(task.jobId, jobId);
        assert.equal(task.status, "running");
        const state = await read("/api/v1/modules/marketplace-state");
        assert.equal(state.status, 200);
        assert.deepEqual((await state.json()).data.tasks, [task]);
        release.resolve();
        await persisted.promise;
        const result = await read("/api/v1/modules/tasks/" + jobId);
        assert.equal((await result.json()).data.status, "succeeded");
    },
);
