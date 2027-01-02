import test from "node:test";
import assert from "node:assert/strict";
import {
    addedSourceCommentIssues,
    commentSourceLanguage,
} from "../../reuse/source-comments.js";

test("rejects added prose comments without examining comment-like literals", () => {
    const before = 'const url = "https://example.test";\n// existing\n';
    const after = `${before}const pattern = /\\/\\//;\nconst template = \`/* text */\`;\n// explanation\n/** extra */\n`;
    assert.deepEqual(
        addedSourceCommentIssues(before, after, "typescript").map(
            (issue) => issue.text,
        ),
        ["explanation", "extra"],
    );
});

test("counts duplicates and allows removals and a retained comment to move", () => {
    assert.deepEqual(
        addedSourceCommentIssues(
            "// old\nconst value = 1;",
            "const value = 1;\n// old",
            "typescript",
        ),
        [],
    );
    assert.deepEqual(
        addedSourceCommentIssues("// old\n// remove", "// old", "typescript"),
        [],
    );
    assert.equal(
        addedSourceCommentIssues("// old", "// old\n// old", "typescript")
            .length,
        1,
    );
});

test("distinguishes required legal and executable tool directives from narrative", () => {
    const source =
        '// SPDX-License-Identifier: AGPL-3.0-only\n// @ts-expect-error\nconst value = 1;\n// prettier-ignore\nconst label = "one";\n// This is a note about @ts-ignore\n';
    assert.deepEqual(
        addedSourceCommentIssues("", source, "typescript").map(
            (issue) => issue.text,
        ),
        ["This is a note about @ts-ignore"],
    );
});

test("checks CSS annotations but not string data", () => {
    assert.deepEqual(
        addedSourceCommentIssues(
            "",
            'a /* selector */ { content: "/* text */"; color: red /* property */; }',
            "css",
        ).map((issue) => issue.text),
        ["selector", "property"],
    );
});

test("checks HTML annotations including nested style and script, not attribute text", () => {
    const source =
        '<a title="<!-- literal -->"><!-- markup --><style>a{color:red /* style */}</style><script>const value=1; // script\n</script></a>';
    assert.deepEqual(
        addedSourceCommentIssues("", source, "html").map((issue) => issue.text),
        ["markup", "style", "script"],
    );
    assert.deepEqual(
        addedSourceCommentIssues("", "<!-- first --><div></div>", "html").map(
            (issue) => issue.text,
        ),
        ["first"],
    );
    assert.equal(commentSourceLanguage("example.mjs"), "typescript");
    assert.equal(commentSourceLanguage("README.en.md"), undefined);
});

test("CSS unquoted URL content is not a comment", () => {
    assert.deepEqual(
        addedSourceCommentIssues(
            "",
            "a{background:url(https://example.test/*file);/* real */}",
            "css",
        ).map((issue) => issue.text),
        ["real"],
    );
});

test("language-specific directives do not exempt inert prose in CSS and HTML", () => {
    const css =
        "/* eslint prose */ /* @ts-ignore */ /* prettier-ignore */ /* SPDX-License-Identifier: AGPL-3.0-only */";
    assert.deepEqual(
        addedSourceCommentIssues("", css, "css").map((issue) => issue.text),
        ["eslint prose", "@ts-ignore"],
    );
    const html =
        "<!-- eslint-disable --><!-- prettier-ignore-start --><style>/* @ts-expect-error */ /* prettier-ignore */</style><script>// @ts-ignore\nconst value = 1;\n// eslint prose\n// eslint-disable-next-line no-unused-vars\n</script><!-- prettier-ignore-end -->";
    assert.deepEqual(
        addedSourceCommentIssues("", html, "html").map((issue) => issue.text),
        ["eslint-disable", "@ts-expect-error", "eslint prose"],
    );
    assert.equal(
        addedSourceCommentIssues(
            "<script>// @ts-ignore\n</script>",
            "<style>/* @ts-ignore */</style>",
            "html",
        ).length,
        1,
    );
});

test("type-affecting JSDoc and tool directives are distinguished from ordinary annotations", () => {
    const source =
        "/** @type {string} */\nlet value;\n/**\n * @template T\n * @param {T} input\n * @returns {T}\n */\nfunction identity(input) { return input; }\n// @type {string}\n/** @param {string} value explanatory prose */\n// prettier-ignore irrelevant prose\n";
    assert.deepEqual(
        addedSourceCommentIssues("", source, "typescript").map(
            (issue) => issue.text,
        ),
        [
            "@type {string}",
            "@param {string} value explanatory prose",
            "prettier-ignore irrelevant prose",
        ],
    );
});
