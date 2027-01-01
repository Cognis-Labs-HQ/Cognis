import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
    validateMarkdown,
    languages,
    documents,
} from "../../reuse/documentation/validate.js";
import structure from "../../reuse/documentation/structure.json" with { type: "json" };
import { markdown } from "./fixtures/documents.js";

const root = resolve(import.meta.dirname, "../../../..");

for (const language of languages) {
    for (const kind of Object.keys(documents)) {
        test(`${language} ${kind} rejects missing, duplicated and reordered sections`, () => {
            const valid = markdown(kind, language);
            const sections = structure[language][kind];
            for (const heading of sections) {
                const block = `## ${heading}\n\nConcrete instructions and expected behavior.\n`;
                for (const invalid of [
                    valid.replace(block, ""),
                    valid + "\n" + block,
                ])
                    assert.ok(
                        validateMarkdown(invalid, kind, language).length,
                        invalid,
                    );
            }
            for (let index = 1; index < sections.length; index++) {
                const invalid = valid
                    .replace(`## ${sections[index - 1]}\n`, "## SWAP\n")
                    .replace(
                        `## ${sections[index]}\n`,
                        `## ${sections[index - 1]}\n`,
                    )
                    .replace("## SWAP\n", `## ${sections[index]}\n`);
                assert.ok(
                    validateMarkdown(invalid, kind, language).some((issue) =>
                        issue.startsWith("Required H2 order:"),
                    ),
                );
            }
        });

        test(`${language} ${kind} rejects content and heading layout bypasses`, () => {
            const valid = markdown(kind, language);
            for (const intro of [
                "<!-- Invisible introduction -->",
                "- A list is not an introductory paragraph.",
                "### Hidden Subsection",
                "```txt\nOnly code\n```",
                "    Only indented code",
            ])
                assert.ok(
                    validateMarkdown(
                        valid.replace(
                            "A useful introduction for the component.",
                            intro,
                        ),
                        kind,
                        language,
                    ).includes("Missing introductory paragraph"),
                );
            for (const invalid of [
                valid.replace(
                    "Concrete instructions and expected behavior.",
                    "<!-- Hidden section text -->",
                ),
                valid + "\n### Empty Subsection\n\n<!-- Nothing visible -->\n",
                valid + "\n#### Skipped Level\n\nDetails.\n",
                valid.replace("# Example", "# " + "x".repeat(31)),
                valid.replace("# Example", "#  "),
                valid.replace("# Example\n\n", "# Example\n"),
                valid.replace(
                    `## ${structure[language][kind][0]}`,
                    `  ## ${structure[language][kind][0]}`,
                ),
                valid + "\nHidden Heading\n==============\n",
                valid + "\n<h2>Unregistered Heading</h2>\n",
                valid + "\n<div><h2>Unregistered Heading</h2></div>\n",
                valid.replace(
                    "Concrete instructions and expected behavior.",
                    "~~~txt\n\n~~~",
                ),
                valid + "\n<!-- Unclosed comment\n",
                valid + "\n~~~js\ncontent\n~~~not-a-closing-fence\n",
            ])
                assert.ok(
                    validateMarkdown(invalid, kind, language).length,
                    invalid,
                );
        });
    }
}

test("Info rejects both code fence styles while technical examples remain opaque", () => {
    for (const language of languages) {
        for (const fence of ["```", "~~~"]) {
            const example = `\n${fence}md\n# Embedded Title\n## Embedded Section\n<!-- comment example -->\n${fence}\n`;
            assert.ok(
                validateMarkdown(
                    markdown("readme", language) + example,
                    "readme",
                    language,
                ).some((issue) =>
                    issue.startsWith("README is for non-technical"),
                ),
            );
            for (const kind of ["usage", "technical"])
                assert.deepEqual(
                    validateMarkdown(
                        markdown(kind, language) + example,
                        kind,
                        language,
                    ),
                    [],
                );
        }
        assert.deepEqual(
            validateMarkdown(
                markdown("technical", language) +
                    "\n<!-- ## Commented Heading -->\n",
                "technical",
                language,
            ),
            [],
        );
        assert.deepEqual(
            validateMarkdown(
                markdown("technical", language) +
                    "\nUse `<!--` and `<h2>` as literal syntax examples.\n",
                "technical",
                language,
            ),
            [],
        );
    }
});

test("every localized standard publishes the exact section matrix consumed by validation", () => {
    for (const language of languages) {
        const manual = readFileSync(
            resolve(root, `src/docs/standard/TECHNICAL.${language}.md`),
            "utf8",
        );
        const rows = [
            ...manual.matchAll(
                /^\|\s*(en|de|id|ja)\s*\|([^|]+)\|([^|]+)\|([^|]+)\|$/gm,
            ),
        ];
        assert.equal(rows.length, languages.length, language);
        const published = Object.fromEntries(
            rows.map((row) => [
                row[1],
                Object.fromEntries(
                    Object.keys(documents).map((kind, index) => [
                        kind,
                        [...row[index + 2].matchAll(/`([^`]+)`/g)].map(
                            (match) => match[1],
                        ),
                    ]),
                ),
            ]),
        );
        assert.deepEqual(published, structure, language);
    }
});

for (const language of languages) {
    test(`${language} technical rejects duplicate sibling subheadings but allows related headings under other sections`, () => {
        const baseline = markdown("technical", language);
        const [firstSection, secondSection] = structure[language].technical;
        const text = "A source-verified contract.";
        const valid = baseline
            .replace(
                `## ${firstSection}\n`,
                `## ${firstSection}\n\n### Endpoint details\n\n${text}\n`,
            )
            .replace(
                `## ${secondSection}\n`,
                `## ${secondSection}\n\n### Endpoint details\n\n${text}\n`,
            );
        assert.deepEqual(validateMarkdown(valid, "technical", language), []);
        const duplicate = valid.replace(
            `## ${secondSection}\n`,
            `### ENDPOINT  DETAILS\n\n${text}\n\n## ${secondSection}\n`,
        );
        assert.ok(
            validateMarkdown(duplicate, "technical", language).some((issue) =>
                issue.startsWith("Duplicate sibling heading:"),
            ),
        );
        const fenced = valid + "\n```md\n### Example\n### Example\n```\n";
        assert.deepEqual(validateMarkdown(fenced, "technical", language), []);
    });
}

for (const language of languages) {
    test(`${language} usage rejects JavaScript and TypeScript integrations but accepts command and configuration examples`, () => {
        const baseline = markdown("usage", language);
        for (const example of [
            "```js\nconst client = ctx.capabilities.require('example');\n```",
            "~~~typescript\nconst value = 1;\n~~~",
            "~~~http\nPOST /api/v1/example HTTP/1.1\nContent-Type: application/json\n\n{}\n~~~",
            "Resolve `ctx.requireCapability` to register the integration.",
        ]) {
            assert.ok(
                validateMarkdown(
                    baseline + "\n" + example + "\n",
                    "usage",
                    language,
                ).includes(
                    "Developer integration examples belong in TECHNICAL, not USAGE",
                ),
            );
        }
        for (const example of [
            "```sh\ncognisctl modules:list\n```",
            '```json\n{"enabled": true}\n```',
        ])
            assert.deepEqual(
                validateMarkdown(
                    baseline + "\n" + example + "\n",
                    "usage",
                    language,
                ),
                [],
            );
    });
}

test("README diagnostic distinguishes developer contracts from operator procedures", () => {
    const baseline = markdown("readme", "en");
    const issues = validateMarkdown(
        baseline +
            "\n```js\nconst client = ctx.capabilities.require('example');\n```\n",
        "readme",
        "en",
    );
    assert.ok(
        issues.includes(
            "README is for non-technical readers; move user procedures and operator examples to USAGE, developer integration examples and API contracts to TECHNICAL",
        ),
    );
});

for (const language of languages) {
    test(`${language} list continuation preserves reader roles and opaque code examples`, () => {
        const list = "\n1.  First step.\n\n";
        const nested = (example) =>
            list +
            example
                .split("\n")
                .map((line) => "    " + line)
                .join("\n") +
            "\n";
        const developerExamples = [
            "```js\nconst value = 1;\n```",
            "~~~http\nPOST /api/v1/example HTTP/1.1\n~~~",
        ];
        for (const example of developerExamples) {
            assert.ok(
                validateMarkdown(
                    markdown("usage", language) + nested(example),
                    "usage",
                    language,
                ).includes(
                    "Developer integration examples belong in TECHNICAL, not USAGE",
                ),
            );
            assert.deepEqual(
                validateMarkdown(
                    markdown("technical", language) + nested(example),
                    "technical",
                    language,
                ),
                [],
            );
        }
        assert.deepEqual(
            validateMarkdown(
                markdown("readme", language) +
                    nested("Additional plain prose for this item."),
                "readme",
                language,
            ),
            [],
        );
        assert.deepEqual(
            validateMarkdown(
                markdown("usage", language) +
                    nested("```sh\ncognisctl modules:list\n```"),
                "usage",
                language,
            ),
            [],
        );
        assert.deepEqual(
            validateMarkdown(
                markdown("technical", language) +
                    nested("```md\n## Opaque heading\n```"),
                "technical",
                language,
            ),
            [],
        );
    });
}

test("Markdown code classification follows list containers rather than absolute indentation", () => {
    const usage = markdown("usage", "en");
    const readme = markdown("readme", "en");
    const technical = markdown("technical", "en");
    for (const example of [
        "\n- First step.\n\n  ```js\n  const value = 1;\n  ```\n",
        "\n1.  First step.\n\n    - Substep.\n\n      ```js\n      const value = 1;\n      ```\n",
        "\n1.  First step.\n\n\t```js\n\tconst value = 1;\n\t```\n",
        "\n> ```js\n> const value = 1;\n> ```\n",
    ]) {
        assert.ok(
            validateMarkdown(usage + example, "usage", "en").includes(
                "Developer integration examples belong in TECHNICAL, not USAGE",
            ),
        );
        assert.deepEqual(
            validateMarkdown(technical + example, "technical", "en"),
            [],
        );
    }
    assert.ok(
        validateMarkdown(
            readme +
                "\n1.  First step.\n\nOrdinary prose.\n\n    Standalone code.\n",
            "readme",
            "en",
        ).some((issue) => issue.startsWith("README is for non-technical")),
    );
    assert.ok(
        validateMarkdown(
            technical +
                "\n1.  First step.\n\n    ````js\n    const value = 1;\n    ```\n",
            "technical",
            "en",
        ).includes("Unclosed code fence"),
    );
});
