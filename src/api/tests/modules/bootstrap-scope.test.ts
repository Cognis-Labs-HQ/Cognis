import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { copyFile, mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
    createCtx,
    registerEngagementCapabilities,
    requireBootstrapScope,
    type BootstrapScope,
    type ModuleManifest,
} from "@cognis/core";
import { createModuleExtensionRoutes } from "../../reuse/module-extension-routes.js";
import { createDefaultRouteContext } from "../../reuse/route-context.js";

function gate() {
    let resolve!: () => void;
    const promise = new Promise<void>((finish) => {
        resolve = finish;
    });
    return { promise, resolve };
}

async function fixture(
    testContext: TestContext,
    work: (
        scope: BootstrapScope,
        ctx: import("../../reuse/module-extension-contracts.js").ModuleBootstrapCtx,
    ) => Promise<void>,
) {
    const root = createCtx();
    const directory = await mkdtemp(
        path.join(tmpdir(), "cognis-bootstrap-authority-"),
    );
    const uuid = "16359445-87eb-4ceb-82b1-98db4fb21301";
    const moduleRoot = path.join(directory, uuid);
    await mkdir(moduleRoot);
    await copyFile(
        new URL("./fixtures/bootstrap-scope/bootstrap.mjs", import.meta.url),
        path.join(moduleRoot, "bootstrap.mjs"),
    );
    const previous = process.env.COGNIS_EXTERNAL_MODULES_ROOT;
    process.env.COGNIS_EXTERNAL_MODULES_ROOT = directory;
    testContext.after(async () => {
        if (previous === undefined)
            delete process.env.COGNIS_EXTERNAL_MODULES_ROOT;
        else process.env.COGNIS_EXTERNAL_MODULES_ROOT = previous;
        await rm(directory, { recursive: true, force: true });
    });
    root.contributePublicCapability(
        "fixture:bootstrap",
        (
            ctx: import("../../reuse/module-extension-contracts.js").ModuleBootstrapCtx,
        ) => work(requireBootstrapScope(root), ctx),
    );
    let enabled = true;
    const extension = createModuleExtensionRoutes(
        {
            listManifests: async () => [
                {
                    id: "scope-plugin",
                    uuid,
                    version: "1.0.0",
                    entrypoints: { bootstrap: "./bootstrap.mjs" },
                } as ModuleManifest,
            ],
        } as never,
        () => enabled,
        undefined,
        {
            bootstrapTimeoutMs: 50,
            routeContext: createDefaultRouteContext({
                getCapability: <T>(id: string) =>
                    (id === "system:ctx" ? root : undefined) as T | undefined,
                flow: root.flow,
            }),
        },
    );
    return {
        root,
        extension,
        disable: async () => {
            enabled = false;
            await extension.refresh();
        },
    };
}

for (const fail of [false, true]) {
    test(`module bootstrap exposes revocable host authority and owns disposal (fail=${fail})`, async (testContext) => {
        const events: string[] = [];
        const host = await fixture(testContext, async (scope) => {
            events.push(scope.owner);
            scope.registerDisposer(() => {
                events.push("dispose");
            });
            if (fail) throw new Error("bootstrap_failed");
        });
        if (fail)
            await assert.rejects(
                host.extension.refresh({ throwOnFailure: true }),
                /bootstrap_failed/,
            );
        else await host.extension.refresh({ throwOnFailure: true });
        assert.equal(events[0], "module:scope-plugin");
        assert.throws(
            () => requireBootstrapScope(host.root),
            /bootstrap_registration_closed/,
        );
        if (!fail) await host.disable();
        assert.deepEqual(events, ["module:scope-plugin", "dispose"]);
    });
}

test("timed-out module bootstrap revokes authority before its detached work finishes", async (testContext) => {
    const entered = gate();
    const release = gate();
    let late!: Promise<void>;
    let disposed = false;
    const host = await fixture(testContext, async (scope) => {
        scope.registerDisposer(() => {
            disposed = true;
        });
        late = release.promise.then(() => {
            assert.throws(
                () => requireBootstrapScope(host.root),
                /bootstrap_registration_closed/,
            );
        });
        entered.resolve();
        await late;
    });
    testContext.mock.timers.enable({ apis: ["setTimeout"] });
    const outcome = assert.rejects(
        host.extension.refresh({ throwOnFailure: true }),
        /timed out/,
    );
    await entered.promise;
    testContext.mock.timers.tick(51);
    await outcome;
    assert.equal(disposed, true);
    release.resolve();
    await late;
});

test("module engagement isolates receipts, revokes retained references and releases badge registrations", async (context) => {
    let read!: () => Promise<unknown>;
    const host = await fixture(context, async (_, ctx) => {
        assert.equal(ctx.getCapability("engagement:store"), undefined);
        const ledger = ctx.capabilities.require<{
            summary(id: string): Promise<unknown>;
        }>("engagement:ledger");
        read = () => ledger.summary("participant");
        const record = ctx.capabilities.require<
            (
                value: unknown,
            ) => Promise<import("@cognis/core").EngagementReceipt>
        >("engagement:recordActivity");
        const badges = ctx.capabilities.require<
            import("@cognis/core").AchievementCapability
        >("engagement:achievements");
        badges.register({
            id: "first",
            providerId: "module:scope-plugin",
            difficulty: "normal",
            title: { en: "First" },
            description: { en: "First session" },
            icon: "/first.svg",
            evaluate: () => true,
        });
        await assert.rejects(
            record({ providerId: "study" }),
            /provider_mismatch/,
        );
        await assert.rejects(
            ctx.flow.run("engagement:scoreActivity", {}),
            /capability_required/,
        );
        const receipt = await record({
            participantId: "participant",
            activityId: "session",
            difficulty: 1,
            completedAt: "2026-11-01T12:00:00Z",
            events: [
                {
                    id: "one",
                    activityType: "quiz",
                    correct: true,
                    independentCorrect: true,
                    hints: 0,
                    durationMs: 100,
                },
            ],
        });
        assert.equal(receipt.activity.providerId, "module:scope-plugin");
        assert.equal(
            receipt.awards[0].definitionId,
            "module:scope-plugin:first",
        );
        assert.equal("data" in receipt, false);
    });
    const platform = registerEngagementCapabilities(host.root);
    await host.extension.refresh({ throwOnFailure: true });
    assert.deepEqual(
        await read(),
        await platform.ledger.summary("participant", "module:scope-plugin"),
    );
    assert.equal(
        (await platform.ledger.summary("participant", "study")).activities,
        0,
    );
    const previous = read;
    await host.extension.refresh({ throwOnFailure: true });
    assert.throws(previous, /provider_inactive/);
    await host.disable();
    assert.throws(read, /provider_inactive/);
    assert.equal((await platform.ledger.summary("participant")).activities, 1);
});
