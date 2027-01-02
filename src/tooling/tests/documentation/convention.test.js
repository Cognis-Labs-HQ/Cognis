import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, readlinkSync } from "node:fs";
import { resolve, relative } from "node:path";

import {
    changelogFiles,
    changelogLinkIssues,
} from "../../reuse/documentation/content.js";

import {
    declaredGuidancePaths,
    guidanceLinkIssues,
} from "../../reuse/documentation/guidance.js";

const ROOT = resolve(import.meta.dirname, "../../../..");

test("changelogs identify their feature branch and commits", () => {
    const violations = changelogFiles(ROOT).flatMap((path) => {
        const markdown = readFileSync(path, "utf8");
        const branchMatches = [
            ...markdown.matchAll(
                /^\*\*(?:Feature Branch|Feature-Zweig|Cabang Fitur|機能ブランチ):\*\*\s+(.+)$/gm,
            ),
        ];
        const branch = branchMatches[0]?.[1]?.trim();
        const hasCommitSection =
            /^## .*?(?:commits?|änderungen|komit|コミット).*$/im.test(markdown);
        const commitUrls = [
            ...markdown.matchAll(
                /https:\/\/github\.com\/Cognis-Labs-HQ\/Cognis\/commit\/[0-9a-f]+/gi,
            ),
        ];
        const valid =
            branchMatches.length === 1 &&
            branch &&
            hasCommitSection &&
            (branch === "N/A"
                ? commitUrls.length === 0
                : commitUrls.length > 0);
        return valid ? [] : [relative(ROOT, path)];
    });
    assert.deepEqual(violations, []);
});

test("AI instructions document the complete changelog structure", () => {
    for (const path of [
        resolve(ROOT, "AGENTS.md"),
        resolve(ROOT, ".github/copilot-instructions.md"),
    ]) {
        const instructions = readFileSync(path, "utf8");
        assert.match(instructions, /`\*\*Feature Branch:\*\* \.\.\.`/);
        assert.match(instructions, /`## Commits`/);
        assert.match(instructions, /bookkeeping metadata/);
    }
});

test("AI instructions require tests to tolerate missing system binaries", () => {
    for (const path of [
        resolve(ROOT, "AGENTS.md"),
        resolve(ROOT, ".github/copilot-instructions.md"),
    ]) {
        const instructions = readFileSync(path, "utf8");
        assert.match(instructions, /Tests must never assume/);
        assert.match(instructions, /optional system binaries such as `git`/);
        assert.match(instructions, /skip with an explicit reason/);
    }
});

test("instructions have one canonical source and a bounded startup size", () => {
    const canonical = resolve(ROOT, ".github/copilot-instructions.md");
    const alias = resolve(ROOT, "AGENTS.md");
    assert.equal(resolve(ROOT, readlinkSync(alias)), canonical);
    const instructions = readFileSync(canonical, "utf8");
    assert.ok(Buffer.byteLength(instructions, "utf8") <= 32 * 1024);
    assert.match(instructions, /Comments in code are forbidden/);
    assert.match(instructions, /developer\/API specification/);
    assert.match(instructions, /USAGE serves users\/operators/);
    assert.match(instructions, /README\/INFO covers product purpose/);
});

test("startup guidance references every detailed companion and retains review precedents", () => {
    const instructions = readFileSync(
        resolve(ROOT, ".github/copilot-instructions.md"),
        "utf8",
    );
    const directory = ".github/guidance";
    const files = readdirSync(resolve(ROOT, directory))
        .filter((name) => name.endsWith(".md"))
        .map((name) => `${directory}/${name}`)
        .sort();
    const linked = declaredGuidancePaths(instructions);
    assert.ok(files.length > 0);
    assert.deepEqual(linked, files);
    assert.deepEqual(
        files.flatMap((file) =>
            guidanceLinkIssues(
                ROOT,
                file,
                readFileSync(resolve(ROOT, file), "utf8"),
            ),
        ),
        [],
    );
    assert.deepEqual(
        declaredGuidancePaths(
            "See .github/guidance/README.md and src/docs/README.md",
        ),
        [".github/guidance/README.md"],
    );
    assert.equal(
        guidanceLinkIssues(
            ROOT,
            ".github/guidance/README.md",
            "[missing](missing-reference.md)",
        ).length,
        1,
    );
    const detailedGuidance = [
        instructions,
        ...files.map((file) => readFileSync(resolve(ROOT, file), "utf8")),
    ].join("\n");
    for (const review of [
        "5453771603",
        "5273631083",
        "5000121369",
        "4814252284",
        "4770189279",
        "4750770814",
        "4727685799",
        "4719732992",
        "4444490335",
        "4351935184",
        "6589812118",
    ]) {
        assert.ok(
            detailedGuidance.includes(`#pullrequestreview-${review}`),
            `missing maintainer review ${review}`,
        );
    }
});

test("changelog link labels keep full SHAs in destinations only", () => {
    const sha = "1234567890abcdef1234567890abcdef12345678";
    const url = `https://github.com/Cognis-Labs-HQ/Cognis/commit/${sha}`;
    for (const valid of [
        `[${sha.slice(0, 7)}](${url})`,
        `[Grant enforcement](${url})`,
        `[${sha.slice(0, 7)}][implementation]\n[implementation]: ${url}`,
        `<a href="${url}">${sha.slice(0, 7)}</a>`,
    ])
        assert.deepEqual(changelogLinkIssues(valid), []);
    for (const label of [
        sha,
        `\`${sha}\``,
        `Commit ${sha}`,
        sha.toUpperCase(),
        sha + "abcdef",
    ]) {
        for (const invalid of [
            `[${label}](${url})`,
            `[${label}][implementation]\n[implementation]: ${url}`,
            `[${label}]: ${url}`,
            `<a href="${url}"><code>${label}</code></a>`,
        ])
            assert.ok(changelogLinkIssues(invalid).length, invalid);
    }
});

test("all shipped changelogs use concise link labels", () => {
    assert.deepEqual(
        changelogFiles(ROOT).flatMap((path) =>
            changelogLinkIssues(readFileSync(path, "utf8")).map(
                (issue) => `${relative(ROOT, path)}: ${issue}`,
            ),
        ),
        [],
    );
});

test("HTML commit-label detection counts text across markup without producing sanitized HTML", () => {
    const sha = "1234567890abcdef1234567890abcdef12345678";
    for (const body of [
        sha,
        `<code>${sha}</code>`,
        `${sha.slice(0, 20)}<em></em>${sha.slice(20)}`,
        `<script<script>>${sha}</script>`,
    ]) {
        assert.ok(
            changelogLinkIssues(`<a href="https://example.test">${body}</a>`)
                .length,
        );
    }
    for (const body of [
        "<script<script>>ordinary text</script>",
        "<code>1234567</code>",
        '<span title="' + sha + '">short</span>',
        '<span title=">' + sha + '">short</span>',
    ]) {
        assert.deepEqual(
            changelogLinkIssues(`<a href="https://example.test">${body}</a>`),
            [],
        );
    }
});
