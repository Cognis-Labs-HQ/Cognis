import type { Logger } from "../logger.js";
import { gzipSync } from "node:zlib";
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import {
    makeContext,
    bootstrap,
    RequestRecorder,
    ResponseRecorder,
} from "./fixtures/runtime.js";

test("log snapshots include every matching entry unless an explicit limit selects the latest", async () => {
    const directory = await mkdtemp(
        path.join(tmpdir(), "cognis-logging-results-"),
    );
    const previous = process.env.LOG_FILE;
    process.env.LOG_FILE = path.join(directory, "app.log");
    try {
        const rows = Array.from({ length: 402 }, (_, index) =>
            JSON.stringify({
                ts: "2026-12-02T00:00:00Z",
                level: index === 401 ? "info" : "error",
                message: "entry-" + index,
            }),
        );
        await writeFile(process.env.LOG_FILE, rows.join("\n") + "\n");
        const ctx = await makeContext();
        await bootstrap(ctx);
        const handler = ctx.routeRegistry.getHandlers()[0];
        const token = "admin-fixture";
        for (const [suffix, count] of [
            ["", 401],
            ["&limit=2", 2],
            ["&limit=0", 0],
        ] as const) {
            const req = new RequestRecorder("GET", token);
            const res = new ResponseRecorder();
            try {
                await handler(
                    req as any,
                    res as any,
                    new URL(
                        "http://localhost/api/v1/logging/stream?severity=error" +
                            suffix,
                    ),
                );
                assert.equal(res.statusCode, count ? 200 : 400);
                assert.equal(
                    res.payload.match(/entry-\d+/g)?.length ?? 0,
                    count,
                );
                if (count) assert.match(res.payload, /entry-400/);
            } finally {
                req.emit("close");
                res.emit("close");
            }
        }
        const stages: string[] = [];
        const expected = ["discover", "calendarIndex", "filter", "publish"];
        for (const stage of expected)
            assert.ok(
                ctx.runtime.flow.extend(
                    "logging:readHistory",
                    stage,
                    { id: "observer" },
                    ({ stageId }) => stages.push(stageId),
                ),
            );
        const archive = process.env.LOG_FILE + ".2026-12-01T00-00-00-000Z-abc";
        await writeFile(
            archive + ".gz",
            gzipSync(
                '{"ts":"2026-11-28T04:00:00Z","level":"debug","message":"archived"}\n',
            ),
        );
        for (const [page, dates] of [
            [1, ""],
            [41, "&from=2026-11-28&to=2026-12-02"],
            [41, "&from=2026-11-28&to=2026-12-02"],
            [1, "&from=2026-12-02&to=2026-12-02"],
            [1, ""],
        ] as const) {
            if (page === 1 && dates) {
                await access(archive + ".gz.dates");
                // Calendar metadata remains usable without opening unrelated gzip data.
                await writeFile(archive + ".gz", "unreadable");
            }
            const req = new RequestRecorder("GET", token);
            const res = new ResponseRecorder();
            try {
                await handler(
                    req as any,
                    res as any,
                    new URL(
                        "http://localhost/api/v1/logging/stream?page=" +
                            page +
                            "&limit=10" +
                            dates,
                    ),
                );
                assert.deepEqual(stages.splice(0), expected);
                const result = JSON.parse(res.payload.split("data: ")[1]);
                assert.deepEqual(result.dates, ["2026-11-28", "2026-12-02"]);
                assert.equal(result.total, page === 1 ? 402 : 403);
                assert.equal(result.items.length, page === 1 ? 10 : 3);
                assert.equal(
                    result.items.at(-1).message,
                    page === 1 ? "entry-392" : "archived",
                );
            } finally {
                res.emit("close");
            }
        }
    } finally {
        if (previous === undefined) delete process.env.LOG_FILE;
        else process.env.LOG_FILE = previous;
        await rm(directory, { recursive: true, force: true });
    }
});

test("logging stream route emits appended log entries during an open stream", async () => {
    const temporaryRoot = await mkdtemp(
        path.join(tmpdir(), "cognis-logging-test-"),
    );
    const logPath = path.join(temporaryRoot, "app.log");
    const previousLogFile = process.env.LOG_FILE;
    process.env.LOG_FILE = logPath;

    try {
        await writeFile(
            logPath,
            `${JSON.stringify({
                ts: "2026-05-09T00:00:00.000Z",
                level: "info",
                message: "Initial snapshot entry",
            })}\n`,
            "utf8",
        );

        const ctx = await makeContext();
        await bootstrap(ctx);

        const handlers = ctx.routeRegistry.getHandlers();
        const streamHandler = handlers[0];
        const token = "admin-fixture";
        const req = new RequestRecorder("GET", token);
        const res = new ResponseRecorder();

        const handled = await streamHandler(
            req as any,
            res as any,
            new URL("/api/v1/logging/stream", "http://localhost"),
        );

        assert.equal(handled, true);
        assert.match(res.payload, /Initial snapshot entry/);

        await writeFile(
            logPath,
            [
                JSON.stringify({
                    ts: "2026-05-09T00:00:00.000Z",
                    level: "info",
                    message: "Initial snapshot entry",
                }),
                JSON.stringify({
                    ts: "2026-05-09T00:00:02.000Z",
                    level: "warn",
                    message: "Polled incremental entry",
                }),
            ].join("\n") + "\n",
            "utf8",
        );

        await new Promise((resolve) => setTimeout(resolve, 1700));

        assert.match(res.payload, /Polled incremental entry/);

        req.emit("close");
        res.emit("close");
    } finally {
        if (previousLogFile === undefined) {
            delete process.env.LOG_FILE;
        } else {
            process.env.LOG_FILE = previousLogFile;
        }
        await rm(temporaryRoot, { recursive: true, force: true });
    }
});

test("damaged archive warnings follow console and file policy without hiding active logs", async (context) => {
    const directory = await mkdtemp(path.join(tmpdir(), "cognis-log-policy-"));
    context.after(() => rm(directory, { recursive: true, force: true }));
    const filePath = path.join(directory, "app.log");
    await writeFile(
        filePath,
        '{"ts":"2026-12-02T00:00:00Z","level":"info","message":"active entry"}\n',
    );
    await writeFile(filePath + ".2026-12-01T00-00-00-000Z-abc.gz", "damaged");
    const ctx = await makeContext();
    const writes: string[] = [];
    ctx.capabilities.contribute(
        "file:append",
        async (_path: string, line: string) => {
            writes.push(line);
        },
    );
    await bootstrap(ctx);
    const logger = ctx.capabilities.require<Logger>("logging:logger");
    const handler = ctx.routeRegistry.getHandlers()[0];
    const output: string[] = [];
    const original = process.stdout.write;
    try {
        process.stdout.write = ((chunk: string | Uint8Array) => {
            output.push(String(chunk));
            return true;
        }) as typeof process.stdout.write;
        for (const consoleLevel of ["error", "warn"] as const) {
            logger.configure({
                filePath,
                consoleLevel,
                consoleFormat: "json",
                fileLevel: "info",
            });
            const res = new ResponseRecorder();
            try {
                await handler(
                    new RequestRecorder("GET", "admin-fixture") as any,
                    res as any,
                    new URL(
                        "http://localhost/api/v1/logging/stream?page=1&limit=10",
                    ),
                );
                assert.match(res.payload, /active entry/);
            } finally {
                res.emit("close");
            }
            assert.equal(output.length, consoleLevel === "error" ? 0 : 1);
        }
    } finally {
        process.stdout.write = original;
    }
    // Await the same write queue before checking both file records.
    await logger.info("test_log_flush");
    const warnings = writes
        .map((line) => JSON.parse(line))
        .filter((entry) => entry.message === "logging_calendar_unavailable");
    assert.equal(warnings.length, 2);
    for (const entry of [JSON.parse(output[0]), ...warnings]) {
        assert.equal(entry.level, "warn");
        assert.equal(entry.message, "logging_calendar_unavailable");
        assert.equal(entry.operation, "calendar");
        assert.equal(entry.code, "Z_DATA_ERROR");
    }
});
