import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";

export function findChromium() {
    return [
        process.env.COGNIS_TEST_CHROMIUM,
        "chromium",
        "chromium-browser",
        "google-chrome",
    ]
        .filter(Boolean)
        .find(
            (candidate) =>
                spawnSync(candidate, ["--version"], { stdio: "ignore" })
                    .status === 0,
        );
}

class DebuggingPortTimeout extends Error {}

export async function launchChromium(
    executable,
    { attemptTimeoutMs = 10_000 } = {},
) {
    // Split the startup budget across two profiles. Never retry a test or a CDP command.
    try {
        return await startChromium(executable, attemptTimeoutMs);
    } catch (error) {
        if (!(error instanceof DebuggingPortTimeout)) throw error;
        return startChromium(executable, attemptTimeoutMs);
    }
}

async function startChromium(executable, attemptTimeoutMs) {
    const directory = await mkdtemp(join(tmpdir(), "cognis-browser-"));
    const processHandle = spawn(
        executable,
        [
            "--headless=new",
            "--no-sandbox",
            "--disable-dev-shm-usage",
            "--disable-background-networking",
            "--no-first-run",
            "--remote-debugging-port=0",
            `--user-data-dir=${directory}`,
            "about:blank",
        ],
        { stdio: ["ignore", "ignore", "pipe"] },
    );
    let diagnostics = "";
    let startupError;
    processHandle.stderr.on("data", (chunk) => {
        diagnostics = (diagnostics + chunk).slice(-6000);
    });
    processHandle.on("error", (error) => {
        startupError = error;
    });
    const pending = new Map();
    const events = [];
    let socket;
    let sequence = 0;
    async function close() {
        for (const request of pending.values()) {
            clearTimeout(request.timeout);
            request.reject(
                new Error("Chromium closed before completing its command."),
            );
        }
        pending.clear();
        socket?.close();
        processHandle.kill("SIGKILL");
        await new Promise((resolve) => {
            if (
                !processHandle.pid ||
                processHandle.exitCode !== null ||
                processHandle.signalCode !== null
            )
                resolve();
            else processHandle.once("exit", resolve);
        });
        await rm(directory, {
            recursive: true,
            force: true,
            maxRetries: 3,
        });
    }
    try {
        let port;
        const startupDeadline = performance.now() + attemptTimeoutMs;
        while (performance.now() < startupDeadline) {
            if (startupError) throw startupError;
            if (
                processHandle.exitCode !== null ||
                processHandle.signalCode !== null
            ) {
                throw new Error(
                    `Chromium exited before startup: ${diagnostics}`,
                );
            }
            try {
                const contents = await readFile(
                    join(directory, "DevToolsActivePort"),
                    "utf8",
                );
                // The file can be visible before Chromium finishes writing the port.
                const firstLine = /^(\d+)\r?\n/.exec(contents);
                if (firstLine) {
                    port = Number(firstLine[1]);
                    if (port > 0 && port <= 65535) break;
                    throw new Error(
                        "Chromium published an invalid debugging port.",
                    );
                }
            } catch (error) {
                if (error.code !== "ENOENT") throw error;
            }
            await setTimeout(50);
        }
        if (!port)
            throw new DebuggingPortTimeout(
                `Chromium did not expose its debugging endpoint: ${diagnostics}`,
            );
        let target;
        for (let attempt = 0; attempt < 100; attempt++) {
            const targets = await (
                await fetch(`http://127.0.0.1:${port}/json/list`)
            ).json();
            target = targets.find((candidate) => candidate.type === "page");
            if (target) break;
            await setTimeout(50);
        }
        if (!target) throw new Error("Chromium did not create a page target.");
        socket = new WebSocket(target.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
            socket.addEventListener("open", resolve, { once: true });
            socket.addEventListener("error", reject, { once: true });
        });
        socket.addEventListener("message", (event) => {
            const message = JSON.parse(event.data);
            const request = pending.get(message.id);
            if (request) {
                pending.delete(message.id);
                clearTimeout(request.timeout);
                if (message.error)
                    request.reject(new Error(JSON.stringify(message.error)));
                else request.resolve(message.result);
            } else events.push(message);
        });
        function command(method, params = {}) {
            return new Promise((resolve, reject) => {
                const id = ++sequence;
                const timeout = globalThis.setTimeout(() => {
                    pending.delete(id);
                    reject(new Error(`Chromium command timed out: ${method}`));
                }, 10000);
                pending.set(id, { resolve, reject, timeout });
                socket.send(JSON.stringify({ id, method, params: params }));
            });
        }
        function valueFromResult(result) {
            if (result.exceptionDetails) {
                throw new Error(
                    result.exceptionDetails.exception?.description ??
                        result.exceptionDetails.text,
                );
            }
            return result.result.value;
        }
        async function evaluate(expression) {
            return valueFromResult(
                await command("Runtime.evaluate", {
                    expression,
                    awaitPromise: true,
                    returnByValue: true,
                }),
            );
        }
        async function callFunction(functionDeclaration, args = []) {
            const global = await command("Runtime.evaluate", {
                expression: "globalThis",
            });
            return valueFromResult(
                await command("Runtime.callFunctionOn", {
                    objectId: global.result.objectId,
                    functionDeclaration,
                    arguments: args.map((value) => ({ value })),
                    awaitPromise: true,
                    returnByValue: true,
                }),
            );
        }
        async function resize(width, height) {
            await command("Emulation.setDeviceMetricsOverride", {
                width,
                height,
                deviceScaleFactor: 1,
                mobile: false,
                screenOrientation: {
                    type:
                        width > height ? "landscapePrimary" : "portraitPrimary",
                    angle: width > height ? 90 : 0,
                },
            });
            await setTimeout(180);
        }
        async function waitFor(
            expression,
            { timeoutMs: timeoutMs = 5000 } = {},
        ) {
            const deadline = Date.now() + timeoutMs;
            while (Date.now() < deadline) {
                if (await evaluate(expression)) return;
                await setTimeout(50);
            }
            throw new Error(
                `Browser condition did not become true: ${expression}`,
            );
        }
        await command("Runtime.enable");
        await command("Page.enable");
        return {
            command,
            evaluate,
            callFunction,
            resize,
            waitFor,
            close,
            events,
        };
    } catch (error) {
        await close();
        throw error;
    }
}
