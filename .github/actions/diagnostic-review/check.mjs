import { execFileSync } from "node:child_process";
import { addedEvents, errorLogEvents } from "./events.mjs";

const [mode, revision, repository = "."] = process.argv.slice(2);
if (!["--base", "--audit"].includes(mode) || !revision)
    throw new Error(
        "Usage: node check.mjs --base <revision> or --audit <revision> [repository]",
    );

function git(...args) {
    return execFileSync("git", ["-C", repository, ...args], {
        encoding: "utf8",
        maxBuffer: 32 * 1024 * 1024,
    });
}

function isSource(path) {
    return (
        /\.[cm]?[jt]sx?$/.test(path) &&
        !/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path) &&
        !path
            .split("/")
            .some((part) =>
                [
                    "tests",
                    "test",
                    "fixtures",
                    "vendor",
                    "node_modules",
                    "dist",
                    "coverage",
                ].includes(part),
            )
    );
}

function inspect(commit, path) {
    if (!isSource(path)) return [];
    try {
        return errorLogEvents(git("show", `${commit}:${path}`));
    } catch (error) {
        throw new Error(`Cannot inspect ${path} at ${commit}`, {
            cause: error,
        });
    }
}

function changes(base) {
    const records = git(
        "diff",
        "--find-renames",
        "--diff-filter=ACMR",
        "--name-status",
        "-z",
        base,
        "HEAD",
        "--",
    ).split("\0");
    const entries = [];
    for (let index = 0; records[index];) {
        const status = records[index++];
        const originalPath = records[index++];
        const path = /^[RC]/.test(status) ? records[index++] : originalPath;
        if (isSource(path)) entries.push({ status, originalPath, path });
    }
    return entries;
}

const commit = git(
    "rev-parse",
    "--verify",
    "--end-of-options",
    `${revision}^{commit}`,
).trim();
let findings;
if (mode === "--audit") {
    findings = git("ls-tree", "-r", "--name-only", "-z", commit)
        .split("\0")
        .filter(isSource)
        .flatMap((path) =>
            inspect(commit, path).map((issue) => ({ path, ...issue })),
        );
    process.stdout.write(JSON.stringify(findings) + "\n");
} else {
    const base = git("merge-base", commit, "HEAD").trim();
    findings = changes(base).flatMap(({ status, originalPath, path }) => {
        const before =
            status === "A" || status.startsWith("C")
                ? []
                : inspect(base, originalPath);
        return addedEvents(before, inspect("HEAD", path)).map((issue) => ({
            path,
            ...issue,
        }));
    });
    for (const { path, line } of findings) {
        const hint =
            "Use a stable diagnostic event ID and structured metadata for error logs.";
        if (process.env.GITHUB_ACTIONS === "true") {
            const file = path
                .replaceAll("%", "%25")
                .replaceAll("\r", "%0D")
                .replaceAll("\n", "%0A")
                .replaceAll(",", "%2C")
                .replaceAll(":", "%3A");
            process.stderr.write(
                `::error file=${file},line=${line}::${hint}\n`,
            );
        } else {
            process.stderr.write(`${path}:${line}: ${hint}\n`);
        }
    }
    process.stdout.write(
        `Diagnostic review found ${findings.length} new hardcoded error log messages.\n`,
    );
    process.exitCode = findings.length ? 1 : 0;
}
