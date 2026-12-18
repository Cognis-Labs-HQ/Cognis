import { spawnSync } from "node:child_process";

const [mode, revision, repository = "."] = process.argv.slice(2);
if (!["--base", "--audit"].includes(mode) || !revision)
    throw new Error(
        "Usage: node check.mjs --base <revision> or --audit <revision> [repository]",
    );

function runGit(...args) {
    return spawnSync("git", ["-C", repository, ...args], {
        encoding: "utf8",
        env: { ...process.env, LC_ALL: "C" },
        maxBuffer: 32 * 1024 * 1024,
    });
}

function gitOutput(result) {
    if (result.error) throw result.error;
    if (result.status !== 0)
        throw new Error(
            result.stderr.trim() || `Git exited with status ${result.status}`,
        );
    return result.stdout;
}

function git(...args) {
    return gitOutput(runGit(...args));
}

function comparisonInput() {
    const version = runGit("--version");
    if (version.error?.code === "ENOENT")
        return { unavailable: "Git is not installed" };
    gitOutput(version);

    const checkout = runGit("rev-parse", "--git-dir");
    if (
        checkout.status === 128 &&
        checkout.stderr.includes("not a git repository")
    )
        return { unavailable: "the checkout has no Git metadata" };
    gitOutput(checkout);

    const commit = runGit(
        "rev-parse",
        "--verify",
        "--end-of-options",
        `${revision}^{commit}`,
    );
    if (mode === "--base" && commit.status === 128)
        return { unavailable: "the pull request base revision is unavailable" };
    const resolved = gitOutput(commit).trim();
    if (mode === "--audit") return { commit: resolved };

    const mergeBase = runGit("merge-base", resolved, "HEAD");
    if (mergeBase.status === 1)
        return {
            unavailable:
                "the checkout lacks a common ancestor with the pull request base",
        };
    return { commit: gitOutput(mergeBase).trim() };
}

const { commit, unavailable } = comparisonInput();
if (unavailable) {
    if (mode === "--audit") {
        process.stderr.write(
            `Cannot audit diagnostic events because ${unavailable}.\n`,
        );
        process.exit(1);
    }
    const prefix = process.env.GITHUB_ACTIONS === "true" ? "::warning::" : "";
    process.stdout.write(
        `${prefix}Skipped diagnostic review because ${unavailable}.\n`,
    );
    process.exit(0);
}

const { addedEvents, errorLogEvents } = await import("./events.mjs");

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
    findings = changes(commit).flatMap(({ status, originalPath, path }) => {
        const before =
            status === "A" || status.startsWith("C")
                ? []
                : inspect(commit, originalPath);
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
