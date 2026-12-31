import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

async function documentedOperations(language) {
    const document = await readFile(
        new URL(`../docs/TECHNICAL.${language}.md`, import.meta.url),
        "utf8",
    );
    return document
        .split("\n")
        .filter((line) => /^\| `(?:GET|POST|PUT|PATCH|DELETE) \//.test(line))
        .map((line) =>
            line
                .replace(/\s+\|\s+/g, " | ")
                .replace(/\s*\|$/, "")
                .trim(),
        );
}

test("Library HTTP contract tables preserve API identifiers and shapes across locales", async () => {
    const english = await documentedOperations("en");
    assert.ok(english.length > 0);
    const identifiers = english.map((row) => row.split("`")[1]);
    assert.equal(new Set(identifiers).size, identifiers.length);
    for (const language of ["de", "id", "ja"])
        assert.deepEqual(
            await documentedOperations(language),
            english,
            language,
        );
});
