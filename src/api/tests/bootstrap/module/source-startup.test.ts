import {
    moduleSource,
    marketplaceModule,
} from "../../reuse/module-fixtures.js";
import assert from "node:assert/strict";
import test from "node:test";
import { discoverModuleSourcesOnStartup } from "../../../server.js";

test("startup refreshes module sources once and reports discovered modules", async () => {
    const calls: unknown[][] = [];
    const logs: Array<Record<string, unknown>> = [];

    await discoverModuleSourcesOnStartup(
        {
            listSources: async () => [
                moduleSource({
                    uuid: "public-source",
                    scanPrivateRepos: false,
                }),
                moduleSource({
                    uuid: "private-source",
                    scanPrivateRepos: true,
                }),
            ],
            discoverWithReport: async (...args: unknown[]) => {
                calls.push(args);
                return {
                    modules: [marketplaceModule({ uuid: "module-uuid" })],
                    sourceFailures: [],
                };
            },
        },
        (level, message, meta) => logs.push({ level, message, ...meta }),
    );

    assert.deepEqual(calls, [[["public-source", "private-source"], true]]);
    assert.deepEqual(logs, [
        {
            level: "info",
            message: "Initial module marketplace discovery completed.",
            component: "api-modules",
            operation: "startup-source-discovery",
            catalogModulesFound: 1,
        },
    ]);
});

test("startup reports module source refresh failures", async () => {
    const logs: Array<Record<string, unknown>> = [];

    await discoverModuleSourcesOnStartup(
        {
            listSources: async () => [moduleSource({ uuid: "public-source" })],
            discoverWithReport: async () => {
                throw new Error("source unavailable");
            },
        },
        (level, message, meta) => logs.push({ level, message, ...meta }),
    );

    assert.deepEqual(logs, [
        {
            level: "warn",
            message: "Initial module marketplace discovery failed.",
            component: "api-modules",
            operation: "startup-source-discovery",
            error: "source unavailable",
        },
    ]);
});

test("startup scans credentialed sources with server-owned credentials", async () => {
    let discoveryCalled = false;

    await discoverModuleSourcesOnStartup(
        {
            listSources: async () => [
                moduleSource({
                    uuid: "private-source",
                    scanPrivateRepos: true,
                }),
            ],
            discoverWithReport: async () => {
                discoveryCalled = true;
                return { modules: [], sourceFailures: [] };
            },
        },
        () => undefined,
    );

    assert.equal(discoveryCalled, true);
});
