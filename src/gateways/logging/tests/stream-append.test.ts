import { gzipSync } from "node:zlib";
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { EventEmitter } from "node:events";
import { GatewayRegistry, CapabilityStore } from "@cognis/core";
import { RouteRegistry } from "../../../api/reuse/route-registry.js";
import { UIRegistry } from "../../../api/reuse/ui-registry.js";
import { issueAccessToken } from "../../auth/access-tokens.js";
import { bootstrap } from "../bootstrap.js";
import type { Logger } from "../logger.js";
import type { DatabaseExecutor } from "../../db/reuse/db-executor.js";
import type { StructuredDatabaseCommand } from "../../db/reuse/db-command.js";

class PreferenceDatabase implements DatabaseExecutor {
    readonly preferences = new Map<string, string>();

    async ensureTable() {}

    async executeCommand(command: StructuredDatabaseCommand) {
        if (command.option === "SELECT") {
            return {
                rows: [...this.preferences].map(
                    ([adapter_id, config_json]) => ({
                        adapter_id,
                        config_json,
                    }),
                ),
            };
        }
        if (command.option === "INSERT") {
            this.preferences.set(
                String(command.values.adapter_id),
                String(command.values.config_json),
            );
        }
        if (command.option === "DELETE") {
            this.preferences.delete(String(command.where?.[0]?.value));
        }
        return { rowCount: 1 };
    }

    async transaction<Result>(
        callback: (executor: DatabaseExecutor) => Promise<Result>,
    ): Promise<Result> {
        return callback(this);
    }
}

class ResponseRecorder extends EventEmitter {
    statusCode = 0;
    headers: Record<string, string> = {};
    payload = "";

    writeHead(code: number, headers?: Record<string, string>) {
        this.statusCode = code;
        this.headers = { ...this.headers, ...(headers ?? {}) };
    }

    setHeader(name: string, value: string) {
        this.headers[name.toLowerCase()] = value;
    }

    write(chunk: string | Buffer) {
        this.payload += String(chunk);
        return true;
    }

    end(chunk?: string | Buffer) {
        if (chunk) this.payload += String(chunk);
        this.emit("close");
    }
}

class RequestRecorder extends EventEmitter {
    method: string;
    headers: Record<string, string>;
    body: string;

    constructor(method: string, token?: string, body = "") {
        super();
        this.method = method;
        this.headers = token ? { authorization: `Bearer ${token}` } : {};
        this.body = body;
    }

    async *[Symbol.asyncIterator]() {
        if (this.body) yield Buffer.from(this.body);
    }
}

async function makeContext(
    databaseExecutor: DatabaseExecutor = new PreferenceDatabase(),
) {
    const capabilities = new CapabilityStore();
    capabilities.contribute("db:executor", databaseExecutor);
    capabilities.contribute("file:append", async () => undefined);
    return {
        gatewayRegistry: new GatewayRegistry(),
        routeRegistry: new RouteRegistry(),
        capabilities,
        uiRegistry: new UIRegistry(),
        adaptersRoot: path.resolve(process.cwd(), "src", "adapters"),
    };
}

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
        await bootstrap(ctx as any);
        const handler = ctx.routeRegistry.getHandlers()[0];
        const token = issueAccessToken("admin-test", "admin", 300);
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
        await bootstrap(ctx as any);

        const handlers = ctx.routeRegistry.getHandlers();
        const streamHandler = handlers[0];
        const token = issueAccessToken("admin-test", "admin", 300);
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
