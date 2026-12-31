import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
    addedSourceCommentIssues,
    commentSourceLanguage,
} from "../reuse/source-comments.js";
import { writeTerminalReport } from "../reuse/terminal-output.ts";

function git(args) {
    const result = spawnSync("git", args, {
        encoding: "utf8",
        maxBuffer: 20 * 1024 * 1024,
    });
    if (result.error || result.status !== 0)
        throw new Error(result.error?.message ?? result.stderr);
    return result.stdout;
}

const baseIndex = process.argv.indexOf("--base");
if (baseIndex < 0 || !process.argv[baseIndex + 1])
    throw new Error("Use --base <commit or ref>");
const base = git(["merge-base", process.argv[baseIndex + 1], "HEAD"]).trim();
const changed = git([
    "diff",
    "--name-status",
    "-z",
    "--find-renames",
    base,
    "--",
])
    .split("\0")
    .filter(Boolean);
const issues = [];
for (let index = 0; index < changed.length;) {
    const status = changed[index++];
    const previousPath = changed[index++];
    const path =
        status.startsWith("R") || status.startsWith("C")
            ? changed[index++]
            : previousPath;
    const language = commentSourceLanguage(path);
    if (!language || status.startsWith("D")) continue;
    const previous =
        status.startsWith("A") ||
        status.startsWith("C") ||
        commentSourceLanguage(previousPath) !== language
            ? ""
            : git(["show", `${base}:${previousPath}`]);
    const current = readFileSync(path, "utf8");
    for (const issue of addedSourceCommentIssues(previous, current, language)) {
        issues.push(
            `${path}:${issue.line} — move explanatory comments to the owning TECHNICAL documentation`,
        );
    }
}
if (issues.length) {
    writeTerminalReport("stderr", issues.join("\n"));
    process.exitCode = 1;
} else {
    writeTerminalReport("stdout", "No new explanatory source comments.");
}
