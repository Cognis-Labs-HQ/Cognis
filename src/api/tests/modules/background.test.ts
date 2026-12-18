import assert from "node:assert/strict";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { createModuleRoutes } from "../../routes/modules/index.js";
import { scheduledTarget } from "../../routes/modules/schedule.js";
import { ModuleTasks, ModuleTaskError } from "../../routes/modules/tasks.js";
import { issueAccessToken } from "../../../gateways/auth/access-tokens.js";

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
                authorization: "Bearer " + issueAccessToken(user, "admin", 60),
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

test("administrators share detached operations and can read the same outcome repeatedly", async () => {
    let release!: () => void;
    const wait = new Promise<void>((resolve) => (release = resolve));
    const route = createModuleRoutes({
        list: async () => [notes, maps],
        disable: async (id: string) => {
            if (id === "notes") await wait;
            return { moduleId: id, enabled: false };
        },
    } as never);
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
        undefined,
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
