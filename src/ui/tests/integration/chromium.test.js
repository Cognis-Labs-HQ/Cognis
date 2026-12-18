import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { EventEmitter } from "node:events";
import filesystem from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { dirname } from "node:path";
import test from "node:test";
import { launchChromium } from "./chromium.js";

function simulateStartup(context, readPort) {
    const processes = [];
    context.mock.method(childProcess, "spawn", () => {
        const browser = Object.assign(new EventEmitter(), {
            stderr: new EventEmitter(),
            exitCode: null,
            signalCode: null,
            kill(signal) {
                this.signalCode = signal;
            },
        });
        processes.push(browser);
        return browser;
    });
    context.mock.method(filesystem, "readFile", readPort);
    syncBuiltinESMExports();
    context.after(() => {
        context.mock.restoreAll();
        syncBuiltinESMExports();
    });
    return processes;
}

test("Chromium waits for a complete port line before requesting targets", async (context) => {
    const chunks = ["", "45", "45977\n/devtools/browser/test"];
    const processes = simulateStartup(context, async () => chunks.shift());
    const targetError = new Error("target request failed");
    const fetchTargets = context.mock.method(globalThis, "fetch", async () => {
        throw targetError;
    });
    await assert.rejects(launchChromium("chromium"), targetError);
    assert.equal(fetchTargets.mock.callCount(), 1);
    assert.equal(
        fetchTargets.mock.calls[0].arguments[0],
        "http://127.0.0.1:45977/json/list",
    );
    assert.equal(processes.length, 1);
    assert.equal(processes[0].signalCode, "SIGKILL");
});

test("a stalled Chromium startup gets one fresh profile and cleans up both attempts", async (context) => {
    let now = 0;
    context.mock.method(performance, "now", () => now);
    const directories = new Set();
    const processes = simulateStartup(context, async (path) => {
        directories.add(dirname(path));
        now += 21000;
        throw Object.assign(new Error("port pending"), { code: "ENOENT" });
    });
    await assert.rejects(
        launchChromium("chromium"),
        /did not expose its debugging endpoint/,
    );
    assert.equal(processes.length, 2);
    assert.equal(directories.size, 2);
    for (const browser of processes)
        assert.equal(browser.signalCode, "SIGKILL");
    for (const directory of directories)
        await assert.rejects(filesystem.access(directory), { code: "ENOENT" });
});

test("a slow cold start can publish its port on the original profile", async (context) => {
    let now = 0;
    context.mock.method(performance, "now", () => now);
    const processes = simulateStartup(context, async () => {
        if (now === 0) {
            now = 15_000;
            throw Object.assign(new Error("port pending"), { code: "ENOENT" });
        }
        return "45977\n/devtools/browser/test";
    });
    const targetError = new Error("target request failed");
    context.mock.method(globalThis, "fetch", async () => {
        throw targetError;
    });
    await assert.rejects(
        launchChromium("chromium", { attemptTimeoutMs: 30_000 }),
        targetError,
    );
    assert.equal(processes.length, 1);
    assert.equal(processes[0].signalCode, "SIGKILL");
});
