import { createCtx } from "@cognis/core";
import {
    createDefaultRouteContext,
    type RouteContextOptions,
} from "../../reuse/route-context.js";
import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { createModuleRoutes } from "../../routes/modules/index.js";
import { scheduledTarget } from "../../routes/modules/schedule.js";
import { ModuleTasks, ModuleTaskError } from "../../routes/modules/tasks.js";

const notes = {
    id: "notes",
    uuid: "65767584-c720-4130-8069-c7f94855f996",
    version: "1.0.0",
    installed: true,
    installedBranch: "stable",
    installedCommit: "old",
    branches: [{ name: "stable", commit: "new", version: "1.0.1" }],
    releases: [],
};
const maps = {
    ...notes,
    id: "maps",
    uuid: "bbdbc570-e8a0-476d-9db9-6c50c8b10277",
};

function moduleContext(options: RouteContextOptions = {}) {
    const context = createDefaultRouteContext(options);
    context.requireAuth = (req, res, minRole) => {
        assert.equal(minRole, "admin");
        const user = req.headers["x-test-user"];
        if (user === "first" || user === "second")
            return { sub: user, role: "admin" };
        res.writeHead(403);
        res.end();
        return null;
    };
    return context;
}

async function request(
    route: ReturnType<typeof createModuleRoutes>,
    path: string,
    method = "GET",
    user = "first",
    body = {},
) {
    let status = 0;
    let payload;
    await route(
        {
            method,
            headers: {
                "x-test-user": user,
                prefer: "respond-async",
            },
            async *[Symbol.asyncIterator]() {
                yield Buffer.from(JSON.stringify(body));
            },
        } as never,
        {
            writeHead(code: number) {
                status = code;
            },
            end(value: string) {
                payload = value && JSON.parse(value);
            },
        } as never,
        new URL("http://localhost/api/v1/modules/" + path),
    );
    return {
        status,
        ...(payload as unknown as { data: any; error: { code: string } }),
    };
}

test("non-administrators cannot enqueue operations or inspect shared tasks", async () => {
    const route = createModuleRoutes({} as never, undefined, moduleContext());
    for (const [path, method] of [
        ["notes/enable", "POST"],
        ["tasks", "GET"],
        ["tasks/" + notes.uuid, "GET"],
    ]) {
        const denied = await request(route, path, method, "member");
        assert.equal(denied.status, 403, path);
        assert.equal(denied.data, undefined);
    }
    assert.deepEqual((await request(route, "tasks")).data, []);
});

test("administrators share detached operations and can read the same outcome repeatedly", async () => {
    let release!: () => void;
    const wait = new Promise<void>((resolve) => (release = resolve));
    const route = createModuleRoutes(
        {
            list: async () => [notes, maps],
            disable: async (id: string) => {
                if (id === "notes") await wait;
                return { moduleId: id, enabled: false };
            },
        } as never,
        undefined,
        moduleContext(),
    );
    const receipt = await request(route, "notes/disable", "POST");
    assert.equal(receipt.status, 202);
    assert.equal(
        (await request(route, "tasks", "GET", "second")).data[0].status,
        "queued",
    );
    await setImmediate();
    assert.equal(
        (await request(route, "tasks", "GET", "second")).data[0].status,
        "running",
    );
    assert.equal(
        (await request(route, "notes/enable", "POST", "second")).error.code,
        "module_busy",
    );
    const other = await request(route, "maps/disable", "POST", "second");
    await setImmediate();
    assert.equal(
        (await request(route, "tasks/" + other.data.jobId)).data.status,
        "succeeded",
    );
    release();
    await setImmediate();
    for (const admin of ["second", "first"]) {
        const outcome = await request(
            route,
            "tasks/" + receipt.data.jobId,
            "GET",
            admin,
        );
        assert.equal(outcome.data.data.moduleId, "notes");
        assert.equal(outcome.data.status, "succeeded");
    }
});

test("checks and automatic installation run independently and exclusions still permit manual updates", async () => {
    const events: string[] = [];
    let settings = {
        checkHours: 1,
        applyHours: 0,
        excludedModuleUuids: [maps.uuid],
    };
    const route = createModuleRoutes(
        {
            list: async () => [notes, maps],
            disable: async (id: string) => events.push("disable " + id),
        } as never,
        {
            getStatus: () => "enabled",
            onDisabled: (_id, options) => {
                assert.equal(options.preserveEnabledState, true);
            },
            validateInstallDependencies: () => {
                events.push("validate");
            },
            onImported: (id) => {
                events.push("import " + id);
            },
        },
        moduleContext(),
        {
            getSettings: async () => settings,
            listSources: async () => [{ uuid: "source" }],
            discoverWithReport: async (ids: string[], force: boolean) => {
                assert.deepEqual(ids, ["source"]);
                assert.equal(force, true);
                events.push("check");
                return { modules: [notes, maps], sourceFailures: [] };
            },
            listCachedModules: async () => [notes, maps],
            install: async (
                module: typeof notes,
                branch: string,
                validate: (manifest: unknown) => Promise<void>,
            ) => {
                events.push(module.id + " " + branch);
                const manifest = { ...module, version: "1.0.1" };
                await validate(manifest);
                return manifest;
            },
        } as never,
    );
    const hour = 3_600_000;
    const start = Date.now();
    await route.tick!(start + hour);
    await route.tick!(start + hour);
    assert.deepEqual(events, ["check"]);
    settings = { ...settings, checkHours: 0, applyHours: 1 };
    await route.tick!(start + 2 * hour);
    await setImmediate();
    assert.deepEqual(events, [
        "check",
        "notes stable",
        "validate",
        "disable notes",
        "import notes",
    ]);
    const task = (await request(route, "tasks")).data[0];
    assert.equal(task.status, "completed");
    assert.equal(task.scheduled, true);
    assert.equal(
        (await request(route, "tasks/" + task.jobId)).data.data.restartRequired,
        true,
    );
    await route.tick!(start + 3 * hour);
    await setImmediate();
    assert.equal(events.length, 5);
    const result = await request(route, "install", "POST", "second", {
        module: maps,
        branch: "stable",
        action: "upgrade",
    });
    assert.equal(result.status, 202);
    await setImmediate();
    assert.equal(events.at(-1), "import maps");
});

test("automatic updates stay on the installed channel and skip ambiguous or lower versions", () => {
    assert.equal(scheduledTarget(notes as never, "1.0.0")?.name, "stable");
    for (const current of ["1.0.10", "2.0.0", "unknown"])
        assert.equal(scheduledTarget(notes as never, current), undefined);
    assert.equal(
        scheduledTarget(
            { ...notes, installedBranch: "missing" } as never,
            "1.0.0",
        ),
        undefined,
    );
});

test("failed tasks release their module and never expose internal errors in shared history", async () => {
    const tasks = new ModuleTasks();
    const identity = {
        moduleUuid: notes.uuid,
        moduleId: notes.id,
        action: "enable",
        scheduled: false,
    };
    const failure = () =>
        new ModuleTaskError("module_action_failed", "Module action failed.");
    const job = tasks.enqueue(
        identity,
        async () => {
            throw new Error("internal detail");
        },
        failure,
    );
    await job?.finished;
    assert.equal(tasks.snapshot()[0].status, "failed");
    assert.doesNotMatch(JSON.stringify(tasks.snapshot()), /internal detail/);
    const retry = tasks.enqueue(identity, async () => true, failure);
    await retry?.finished;
    assert.equal(tasks.snapshot()[0].status, "completed");
});

test("disabling a transitive dependency waits for validation and activation to finish", async () => {
    const events: string[] = [];
    let release!: () => void;
    const wait = new Promise<void>((resolve) => (release = resolve));
    const route = createModuleRoutes(
        {
            list: async () => [
                { ...notes, hardDependencies: ["calendar"] },
                {
                    id: "calendar",
                    uuid: "calendar-uuid",
                    hardDependencies: [maps.uuid],
                },
                maps,
            ],
            enable: async () => events.push("enable"),
            disable: async () => events.push("disable"),
        } as never,
        {
            beforeEnable: async () => {
                events.push("validate");
                await wait;
            },
            onEnabled: async () => {
                events.push("activated");
            },
        },
        moduleContext(),
    );
    await request(route, "notes/enable", "POST");
    await setImmediate();
    const receipt = await request(route, "maps/disable", "POST", "second");
    await setImmediate();
    assert.deepEqual(events, ["validate"]);
    assert.equal((await request(route, "tasks")).data[0].status, "queued");
    release();
    await setImmediate();
    assert.deepEqual(events, ["validate", "enable", "activated", "disable"]);
    assert.equal(
        (await request(route, "tasks/" + receipt.data.jobId)).data.status,
        "succeeded",
    );
});

test("the system context exposes ordered, removable schedule hooks and releases owned flows", async () => {
    const ctx = createCtx();
    const context = moduleContext({
        getCapability: <T>(id: string) =>
            id === "system:ctx" ? (ctx as T) : undefined,
    });
    const route = createModuleRoutes({} as never, undefined, context, {
        getSettings: async () => ({
            checkHours: 1,
            applyHours: 1,
            excludedModuleUuids: [],
        }),
        listSources: async () => [],
        listCachedModules: async () => [],
    } as never);
    const events: string[] = [];
    for (const [id, stage] of [
        ["modules:schedule", "plan"],
        ["modules:schedule:check", "sources"],
        ["modules:schedule:check", "after"],
        ["modules:schedule:apply", "select"],
        ["modules:schedule:apply", "enqueue"],
        ["modules:schedule", "after"],
    ] as const)
        ctx.flow.extend(id, stage, { id: "observer" }, () =>
            events.push(stage),
        );
    const now = Date.now();
    await route.tick!(now + 3600000);
    assert.deepEqual(events, [
        "plan",
        "sources",
        "after",
        "select",
        "enqueue",
        "after",
    ]);
    ctx.removeFlowStageHook("modules:schedule:check", "sources", "observer");
    events.length = 0;
    await route.tick!(now + 7200000);
    assert.deepEqual(events, ["plan", "after", "select", "enqueue", "after"]);
    route.tick!.dispose();
    assert.deepEqual(ctx.listFlows(), []);
});

test("catalog activity records manual and automatic scans without logging reads or private responses", async () => {
    let fail = false;
    const route = createModuleRoutes({} as never, undefined, moduleContext(), {
        listRecommendedModuleUuids: async () => [],
        listCachedModules: async () => [],
        discoverWithReport: async () => ({
            modules: [],
            sourceFailures: fail ? [{ sourceName: "private source" }] : [],
        }),
    } as never);
    await request(route, "catalog");
    assert.deepEqual((await request(route, "tasks")).data, []);
    await request(route, "catalog", "POST", "first", { forceRefresh: true });
    fail = true;
    await request(route, "catalog", "POST", "second", {
        forceRefresh: false,
        automatic: true,
    });
    const events = (await request(route, "tasks")).data;
    assert.deepEqual(
        events.map(
            ({
                action,
                scheduled,
                status,
            }: {
                action: string;
                scheduled: boolean;
                status: string;
            }) => [action, scheduled, status],
        ),
        [
            ["refresh", true, "failed"],
            ["refresh", false, "completed"],
        ],
    );
    assert.doesNotMatch(JSON.stringify(events), /private source/);
});

test("catalog refreshes keep the entire operation history for the current server", async () => {
    const tasks = new ModuleTasks();
    for (let i = 0; i < 105; i++)
        await tasks.trackRefresh(i !== 0, async () => ({ sourceFailures: [] }));
    const history = tasks.snapshot();
    assert.equal(history.length, 105);
    assert.equal(history.at(-1)?.scheduled, false);
});

test("queued uninstall stops before cleanup when enabling a dependency restores the module", async () => {
    let restored = false;
    const changes: string[] = [];
    const route = createModuleRoutes(
        {
            list: async () => [
                { ...notes, hardDependencies: [maps.uuid] },
                maps,
            ],
            enable: async () => ({ moduleId: maps.id, enabled: true }),
        } as never,
        {
            getStatus: () => (restored ? "enabled" : "disabled"),
            onEnabled: () => {
                restored = true;
            },
            beforeUninstall: async () => {
                changes.push("cleanup");
                return true;
            },
        },
        moduleContext(),
        { uninstall: async () => changes.push("uninstall") } as never,
    );
    await request(route, "maps/enable", "POST");
    const receipt = await request(route, notes.uuid + "/uninstall", "DELETE");
    assert.equal(receipt.status, 202);
    await setImmediate();
    assert.ok(restored);
    const result = await request(route, "tasks/" + receipt.data.jobId);
    assert.equal(result.status, 409);
    assert.equal(result.error.code, "module_enabled");
    assert.deepEqual(changes, []);
});
