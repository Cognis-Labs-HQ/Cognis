import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ModuleMarketplaceService } from "../../../index.js";

test("marketplace schedules survive restart and invalid settings preserve the last saved values", async (context) => {
    const root = await mkdtemp(path.join(os.tmpdir(), "module-schedule-"));
    context.after(() => rm(root, { recursive: true, force: true }));
    const service = () =>
        new ModuleMarketplaceService(
            path.join(root, "sources.json"),
            path.join(root, "modules"),
        );
    const settings = {
        ...(await service().getSettings()),
        checkHours: 6,
        applyHours: 24,
        excludedModuleUuids: ["bbdbc570-e8a0-476d-9db9-6c50c8b10277"],
    };
    await service().saveSettings(settings);
    await assert.rejects(
        service().saveSettings({ ...settings, applyHours: -1 }),
        /invalid_module_schedule/,
    );
    await assert.rejects(
        service().saveSettings({ ...settings, excludedModuleUuids: ["bad"] }),
        /invalid_module_schedule/,
    );
    assert.deepEqual(await service().getSettings(), settings);
});
