import assert from "node:assert/strict";
import test from "node:test";
import examples from "./fixtures/error-events.json" with { type: "json" };
import {
    addedEvents,
    errorLogEvents,
} from "../../../../.github/actions/diagnostic-review/events.mjs";

test("identifies literal prose across supported error logging forms", () => {
    for (const [source, message] of examples.rejected)
        assert.deepEqual(errorLogEvents(source), [{ line: 1, message }]);
});

test("accepts diagnostic identifiers, runtime values, and unrelated strings", () => {
    for (const source of examples.accepted)
        assert.deepEqual(errorLogEvents(source), [], source);
});

test("resolves messages and logging aliases in their own lexical scopes", () => {
    const source = [
        'const detail = "Display label";',
        'const report = bindCapability("ui:log");',
        'function one(detail) { report("error", detail); }',
        'function two(report) { report("error", "User callback argument"); }',
        'function three() { const detail = "Failed to load."; report("error", detail); }',
        'function four() { const detail = "Failed to save."; report("error", detail); }',
        'function five({ detail }) { log("error", detail); }',
        'function six() { if (ok) { var detail = read(); } log("error", detail); }',
        'try { work(); } catch (detail) { report("error", detail); }',
        '{ const report = sendText; report("error", "An unrelated string"); }',
        '{ const relay = report; const detail = "A block failure"; relay("error", detail); }',
        "const original = detail;",
        '{ const detail = getMessage(); log("error", original); }',
    ].join("\n");
    assert.deepEqual(errorLogEvents(source), [
        { line: 5, message: "Failed to load." },
        { line: 6, message: "Failed to save." },
        { line: 11, message: "A block failure" },
        { line: 13, message: "Display label" },
    ]);
});

test("checks both branches of conditional messages reached through local aliases", () => {
    const source = [
        'const message = ok ? "Failed to save" : "Failed to load";',
        "const alias = message;",
        'log("error", alias);',
        'log("error", ok ? "Failed to close" : "close_failed");',
        'const structured = { message: ok ? "Failed to read" : "read_failed" };',
        "logger.error(structured);",
        'const recursive = ok ? "Failed to retry" : recursive;',
        'log("error", recursive);',
        "function report(alias) { log('error', alias); }",
        "console.error(new Error(message));",
    ].join("\n");
    assert.deepEqual(errorLogEvents(source), [
        { line: 3, message: "Failed to save" },
        { line: 3, message: "Failed to load" },
        { line: 4, message: "Failed to close" },
        { line: 6, message: "Failed to read" },
        { line: 8, message: "Failed to retry" },
        { line: 10, message: "Failed to save" },
        { line: 10, message: "Failed to load" },
    ]);
});

test("existing debt does not hide an additional copy or a new message", () => {
    const existing = { line: 3, message: "Old prose" };
    const moved = { ...existing, line: 8 };
    const duplicate = { ...existing, line: 9 };
    const introduced = { line: 14, message: "New prose" };
    assert.deepEqual(addedEvents([existing], [moved, duplicate, introduced]), [
        duplicate,
        introduced,
    ]);
});

test("checks logical error message fallbacks through aliases", () => {
    const source = [
        'log("error", provided || "Failed to save");',
        'const message = "Failed to load" || "load_failed";',
        'log("error", message);',
        'log("error", provided ?? "Failed to read");',
        'log("error", provided && "Failed to retry");',
        'log("error", "A truthy condition" && "retry_failed");',
    ].join("\n");
    assert.deepEqual(errorLogEvents(source), [
        { line: 1, message: "Failed to save" },
        { line: 3, message: "Failed to load" },
        { line: 4, message: "Failed to read" },
        { line: 5, message: "Failed to retry" },
    ]);
});

test("unwraps TypeScript assertions around messages and branches", () => {
    const source = [
        'const message = "Failed to save" as const;',
        'log("error" as const, message);',
        'const conditional = (ok ? "Failed to read" : "read_failed") satisfies string;',
        'log("error", conditional!);',
        'log("error", <string>("Could " + ("not load" as const)));',
        'log("error", "save_failed" as const);',
    ].join("\n");
    assert.deepEqual(errorLogEvents(source), [
        { line: 2, message: "Failed to save" },
        { line: 4, message: "Failed to read" },
        { line: 5, message: "Could not load" },
    ]);
});

test("checks browser log strings while keeping structured metadata out of the message", () => {
    const source = [
        'const log = bindCapability("ui:log");',
        'log("error", "save_failed", { message: "Diagnostic metadata" }, "Failed to save.");',
        "const browserLog = log;",
        'browserLog("error", "load_failed", metadata, provided ?? "Failed to load.");',
        'ctx.capabilities.get("ui:log")?.("error", "read_failed", "Failed to read.");',
        'log("error", "retry_failed", {}, { message: "Detail metadata" }, new Error("Error metadata"));',
        'const serverLog = ctx.getCapability("logging:log");',
        'serverLog("error", "save_failed", { message: "Server metadata" }, "Ignored server argument");',
        'function report(browserLog) { browserLog("error", "save_failed", {}, "Unrelated argument"); }',
    ].join("\n");
    assert.deepEqual(errorLogEvents(source), [
        { line: 2, message: "Failed to save." },
        { line: 4, message: "Failed to load." },
        { line: 5, message: "Failed to read." },
    ]);
});

test("checks nested alternatives inside message templates and concatenations", () => {
    const source = [
        'log("error", `${ok ? "Failed to save" : "Failed to load"}`);',
        'const fallback = detail ?? "Failed to read";',
        'log("error", `[${code}] ${fallback}`);',
        'log("error", (ok ? "Unable to " : "Could not ") + "connect");',
        'log("error", `${ok ? "save_failed" : "load_failed"}`);',
        'log("error", `[${ok ? code : other}] ${detail}`);',
        'const recursive = ok ? "Try again" : recursive;',
        'log("error", `${recursive}`);',
    ].join("\n");
    assert.deepEqual(errorLogEvents(source), [
        { line: 1, message: "Failed to save" },
        { line: 1, message: "Failed to load" },
        { line: 3, message: "[slot] Failed to read" },
        { line: 4, message: "Unable to connect" },
        { line: 4, message: "Could not connect" },
        { line: 8, message: "Try again" },
    ]);
});

test("checks structured browser entries and ignores structured metadata", () => {
    const source = [
        'const report = ctx.getCapability("logging:browser");',
        'report({ level: "error", message: "Failed to save." });',
        'const entry = { level: "fatal", message: provided || "Failed to load.", meta: { message: "Diagnostic metadata" } };',
        "report(entry);",
        'ctx.capabilities.get("logging:browser")?.({ level: "info", message: "Task started." });',
        'report({ level: "error", message: "task_failed", meta: { message: "Diagnostic metadata" } });',
        'report({ level: "error", message: "task_failed", details: [{ message: "Detail metadata" }, "Failed to start."] });',
        'report({ level: fatal ? "fatal" : "error", message: "Failed to close." });',
    ].join("\n");
    assert.deepEqual(errorLogEvents(source), [
        { line: 2, message: "Failed to save." },
        { line: 4, message: "Failed to load." },
        { line: 7, message: "Failed to start." },
        { line: 8, message: "Failed to close." },
    ]);
});
