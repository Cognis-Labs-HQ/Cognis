import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from "../reuse/locale-policy.js";
import { buildLanguagePriority } from "../reuse/i18n.js";

test("the default locale is supported, unique and appended only when missing", () => {
    const directories = readdirSync("src/ui/languages", { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);
    assert.deepEqual([...SUPPORTED_LOCALES].sort(), directories.sort());
    assert.ok(SUPPORTED_LOCALES.includes(DEFAULT_LOCALE));
    const other = SUPPORTED_LOCALES.find((locale) => locale !== DEFAULT_LOCALE);
    assert.deepEqual(buildLanguagePriority([], []), [DEFAULT_LOCALE]);
    assert.deepEqual(buildLanguagePriority([other], []), [
        other,
        DEFAULT_LOCALE,
    ]);
    assert.deepEqual(buildLanguagePriority([DEFAULT_LOCALE, other], []), [
        DEFAULT_LOCALE,
        other,
    ]);
});

test("application fallback paths use the shared locale policy", () => {
    const issues = [];
    const literalFallback =
        /(?:\|\||\?\?|(?:default|fallback)(?:_?ui)?_?(?:locale|language)\s*[:=]|\b(?:locale|language)\s*=)\s*["']en["']|\blang=["']en["']|\/languages\/en\/strings\.xml|\[\s*["']en["']\s*\]/i;
    for (const path of globSync(
        "src/{api,ui,core,gateways,adapters}/**/*.{ts,js,html}",
    )) {
        if (
            /\/(?:tests|vendor|fixtures|dist|node_modules)\/|\.test\.|\/locale-policy\.js$/.test(
                path,
            )
        )
            continue;
        const lines = readFileSync(path, "utf8").split("\n");
        lines.forEach((line, index) => {
            if (!line.trimStart().startsWith("*") && literalFallback.test(line))
                issues.push(path + ":" + (index + 1));
        });
    }
    assert.deepEqual(issues, []);
});

function catalog(path) {
    return new Map(
        Array.from(
            readFileSync(path, "utf8").matchAll(
                /<string name="([^"]+)">([\s\S]*?)<\/string>/g,
            ),
            (match) => [match[1], match[2].trim()],
        ),
    );
}

test("every application catalog supplies non-empty translations in each supported locale", () => {
    const missing = [];
    for (const source of globSync(
        `src/{ui,gateways,adapters}/**/languages/${DEFAULT_LOCALE}/strings.xml`,
    )) {
        if (/\/(?:tests|fixtures|vendor)\//.test(source)) continue;
        const keys = catalog(source);
        for (const locale of SUPPORTED_LOCALES) {
            const path = join(dirname(dirname(source)), locale, "strings.xml");
            const translated = catalog(path);
            for (const key of keys.keys())
                if (!translated.get(key)) missing.push(path + " " + key);
        }
    }
    assert.deepEqual(missing, []);
});

test("localized browser titles follow each language's navigation labels", () => {
    for (const locale of SUPPORTED_LOCALES) {
        const strings = catalog(`src/ui/languages/${locale}/strings.xml`);
        for (const page of [
            "dashboard",
            "docs",
            "administration",
            "settings",
        ]) {
            assert.equal(
                strings.get("ui.page.title." + page),
                strings.get("ui.shared.brand.name") +
                    " - " +
                    strings.get("ui.reuse." + page),
            );
        }
    }
});
