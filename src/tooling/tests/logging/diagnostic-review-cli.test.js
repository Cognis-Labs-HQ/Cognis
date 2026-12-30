import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const checker = fileURLToPath(
    new URL(
        "../../../../.github/actions/diagnostic-review/check.mjs",
        import.meta.url,
    ),
);
const gitAvailable = spawnSync("git", ["--version"]).status === 0;

function checkout(context) {
    const directory = mkdtempSync(join(tmpdir(), "diagnostic-review-"));
    context.after(() => rmSync(directory, { recursive: true, force: true }));
    return directory;
}

function review(directory, base, options = {}, mode = "--base") {
    return spawnSync(process.execPath, [checker, mode, base, directory], {
        encoding: "utf8",
        env: { ...process.env, GITHUB_ACTIONS: "true", ...options },
    });
}

test("a runner with no Git can continue its build after an annotated skip", (context) => {
    const directory = checkout(context);
    const options = { PATH: directory };
    const result = review(directory, "HEAD", options);
    assert.equal(result.status, 0, result.stderr);
    assert.match(
        result.stdout,
        /::warning::Skipped diagnostic review.*Git is not installed/,
    );

    const audit = review(directory, "HEAD", options, "--audit");
    assert.equal(audit.status, 1);
    assert.match(
        audit.stderr,
        /Cannot audit diagnostic events.*Git is not installed/,
    );
});

test(
    "a source archive can continue its build after an annotated skip",
    { skip: !gitAvailable },
    (context) => {
        const result = review(checkout(context), "HEAD");
        assert.equal(result.status, 0, result.stderr);
        assert.match(
            result.stdout,
            /::warning::Skipped diagnostic review.*no Git metadata/,
        );
    },
);

test(
    "comparison flags new prose only when the base is available",
    { skip: !gitAvailable },
    (context) => {
        const directory = checkout(context);
        const git = (...args) =>
            execFileSync("git", ["-C", directory, ...args], {
                encoding: "utf8",
            });
        git("init", "--quiet");
        git("config", "user.name", "Diagnostic Review");
        git("config", "user.email", "diagnostic-review@example.invalid");
        git("config", "commit.gpgsign", "false");
        git("commit", "--quiet", "--allow-empty", "-m", "Base");

        writeFileSync(
            join(directory, "service.js"),
            'log("error", "Service failed to start.");\n',
        );
        git("add", "service.js");
        git("commit", "--quiet", "-m", "Introduce a hardcoded message");

        const unavailable = review(directory, "missing-base");
        assert.equal(unavailable.status, 0, unavailable.stderr);
        assert.match(
            unavailable.stdout,
            /::warning::Skipped diagnostic review.*base revision is unavailable/,
        );

        const disconnected = git(
            "commit-tree",
            "HEAD^{tree}",
            "-m",
            "Disconnected base",
        ).trim();
        const missingHistory = review(directory, disconnected);
        assert.equal(missingHistory.status, 0, missingHistory.stderr);
        assert.match(
            missingHistory.stdout,
            /::warning::Skipped diagnostic review.*lacks a common ancestor/,
        );

        const result = review(directory, "HEAD~");
        assert.equal(result.status, 1, result.stderr);
        assert.match(result.stderr, /::error file=service.js,line=1::/);
    },
);
