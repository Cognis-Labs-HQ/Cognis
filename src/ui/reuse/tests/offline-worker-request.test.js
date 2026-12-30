import { createDiagnosticFixture } from "../../../tooling/reuse/diagnostic-fixture.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { loadTestModule } from "../../../tooling/reuse/test-module.ts";

function fixture() {
    const channels = [];
    const timers = new Map();
    let next = 0;
    let posted = 0;
    let fail = false;
    const worker = {
        postMessage() {
            posted++;
            if (fail) throw new Error("worker_stopped");
        },
    };
    class MessageChannel {
        constructor() {
            this.port1 = {
                close() {
                    this.closed = true;
                },
            };
            this.port2 = {
                close() {
                    this.closed = true;
                },
            };
            channels.push(this);
        }
    }
    const module = loadTestModule(
        new URL("../offline-state.js", import.meta.url),
        { "./capabilities.js": createDiagnosticFixture() },
        {
            navigator: { serviceWorker: { controller: worker } },
            MessageChannel,
            console,
            setTimeout: (callback) => {
                timers.set(++next, callback);
                return next;
            },
            clearTimeout: (id) => timers.delete(id),
        },
    );
    return {
        module,
        channels,
        timers,
        posted: () => posted,
        stop: () => {
            fail = true;
        },
    };
}

test("identical catalog requests share a worker exchange and release their ports", async () => {
    const state = fixture();
    const first = state.module.offlineWorkerRequest(
        "COGNIS_REFRESH_OFFLINE_ROUTES",
    );
    const second = state.module.offlineWorkerRequest(
        "COGNIS_REFRESH_OFFLINE_ROUTES",
    );
    assert.equal(state.posted(), 1);
    state.channels[0].port1.onmessage({ data: { result: ["route"] } });
    assert.deepEqual(await first, ["route"]);
    assert.deepEqual(await second, ["route"]);
    assert.equal(state.timers.size, 0);
    assert.equal(state.channels[0].port1.closed, true);
    assert.equal(state.channels[0].port2.closed, true);
});

test("stopped or unresponsive workers clean up channels and allow subsequent requests", async () => {
    const state = fixture();
    const pending = state.module.offlineWorkerRequest("COGNIS_OFFLINE_ROUTES");
    state.timers.values().next().value();
    await assert.rejects(pending, /offline_worker_timeout/);
    assert.equal(state.channels[0].port1.closed, true);
    assert.equal(state.channels[0].port2.closed, true);
    state.stop();
    await assert.rejects(
        state.module.offlineWorkerRequest("COGNIS_OFFLINE_ROUTES"),
        /worker_stopped/,
    );
    assert.equal(state.timers.size, 0);
});

test("policy sync coalesces identical requests but preserves changed access decisions", async () => {
    const state = fixture();
    const first = state.module.offlineWorkerRequest("COGNIS_OFFLINE_ACCESS", {
        allowed: true,
    });
    const second = state.module.offlineWorkerRequest("COGNIS_OFFLINE_ACCESS", {
        allowed: true,
    });
    const revoked = state.module.offlineWorkerRequest("COGNIS_OFFLINE_ACCESS", {
        allowed: false,
    });
    assert.equal(state.posted(), 2);
    state.channels[0].port1.onmessage({ data: { result: "allowed" } });
    state.channels[1].port1.onmessage({ data: { result: "revoked" } });
    assert.equal(await first, "allowed");
    assert.equal(await second, "allowed");
    assert.equal(await revoked, "revoked");
    assert.equal(state.timers.size, 0);
});

test("storage pressure defers only optional writes and propagates revocation errors", async () => {
    const state = fixture();
    const reply = {
        data: { error: "offline_catalog_unavailable", storagePressure: true },
    };
    for (const type of [
        "COGNIS_REFRESH_OFFLINE_ROUTES",
        "COGNIS_OFFLINE_ACCESS",
        "COGNIS_OFFLINE_PREFERENCE",
    ]) {
        const pending = state.module.offlineWorkerRequest(type, {
            allowed: true,
            enabled: true,
        });
        state.channels.at(-1).port1.onmessage(reply);
        const outcome = await pending;
        assert.equal(outcome.stored, false);
        assert.equal(outcome.storagePressure, true);
    }
    for (const type of [
        "COGNIS_OFFLINE_ACCESS",
        "COGNIS_OFFLINE_REQUIREMENTS",
        "COGNIS_INVALIDATE_OFFLINE_ROUTES",
    ]) {
        const pending = state.module.offlineWorkerRequest(type, {
            allowed: false,
        });
        state.channels.at(-1).port1.onmessage(reply);
        await assert.rejects(pending, /offline_catalog_unavailable/);
    }
    assert.equal(state.timers.size, 0);
});
