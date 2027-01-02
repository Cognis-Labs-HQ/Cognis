import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { parsers } from "prettier/plugins/markdown";

export function declaredGuidancePaths(instructions) {
    return [
        ...new Set(
            instructions.match(/\.github\/guidance\/[A-Za-z0-9-]+\.md/g),
        ),
    ].sort();
}

export function guidanceLinkIssues(root, file, markdown) {
    const issues = [];
    const pending = [parsers.markdown.parse(markdown, {})];
    while (pending.length) {
        const node = pending.pop();
        pending.push(...(node.children ?? []));
        if (node.type !== "link" && node.type !== "definition") continue;
        const url = node.url;
        const path = url.split("#")[0].split("?")[0];
        if (!path || path.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(path))
            continue;
        const target = resolve(dirname(resolve(root, file)), path);
        const targetRelative = relative(root, target);
        if (
            targetRelative === ".." ||
            targetRelative.startsWith(".." + sep) ||
            !existsSync(target)
        ) {
            issues.push(`${file}: unknown repository link ${url}`);
        }
    }
    return issues;
}

export function repositoryGuidancePaths(root) {
    return declaredGuidancePaths(
        readFileSync(resolve(root, ".github/copilot-instructions.md"), "utf8"),
    );
}
