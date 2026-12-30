import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
    DEFAULT_LOCALE,
    SUPPORTED_LOCALES,
} from "../../ui/reuse/locale-policy.js";
import japanese from "../../ui/languages/ja/strings.json" with { type: "json" };
import { bundledStrings } from "../../ui/reuse/bundled-strings.js";
import { readCatalog } from "../../ui/reuse/read-catalog.js";

const root = new URL("../../ui/languages/", import.meta.url);

test("language JSON belongs beside each XML catalog", () => {
    assert.deepEqual(readdirSync(root).sort(), [...SUPPORTED_LOCALES].sort());
    assert.equal(bundledStrings(["xx"]).locale, DEFAULT_LOCALE);
});
for (const locale of SUPPORTED_LOCALES) {
    test(`${locale} strings.json mirrors strings.xml (run sync-language-catalogs.mjs)`, () => {
        const xml = readFileSync(
            new URL(`${locale}/strings.xml`, root),
            "utf8",
        );
        const catalog = JSON.parse(
            readFileSync(new URL(`${locale}/strings.json`, root), "utf8"),
        );
        const expected = Object.fromEntries(
            [...readCatalog(xml)].map(([key, value]) => [key, value.trim()]),
        );
        assert.deepEqual(catalog, expected);
        const bundled = bundledStrings(["xx", locale + "-XX"]);
        assert.equal(bundled.locale, locale);
        for (const [key, value] of Object.entries(expected))
            assert.equal(bundled.translate(key), value, key);
    });
}

test("bundled labels reject keys missing from the fallback catalog", () => {
    assert.throws(() => bundledStrings(["ja"]).translate("missing.test.key"), {
        code: "missing_translation",
        key: "missing.test.key",
    });
});

test("a blank bundled translation uses the default locale", (context) => {
    const key = "ui.reuse.copy";
    const original = japanese[key];
    context.after(() => {
        japanese[key] = original;
    });
    japanese[key] = " ";
    assert.equal(
        bundledStrings(["ja"]).translate(key),
        bundledStrings([DEFAULT_LOCALE]).translate(key),
    );
});
