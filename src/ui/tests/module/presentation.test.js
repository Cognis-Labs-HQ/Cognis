import assert from "node:assert/strict";
import test from "node:test";
import { localizeModulePresentation } from "../../reuse/presentation.js";

test("module presentation discovers conventional strings and rejects missing translations", async () => {
    const module = { id: "example", name: "module.example.name" };
    let requestedStringsBaseUrl;
    await assert.rejects(
        localizeModulePresentation(
            module,
            { locale: "en" },
            async (_base, stringsBaseUrl) => {
                requestedStringsBaseUrl = stringsBaseUrl;
                return {
                    translate(key) {
                        throw new Error(`missing_translation:${key}`);
                    },
                };
            },
        ),
        /missing_translation:module.example.name/,
    );
    assert.equal(requestedStringsBaseUrl, "/static/modules/example/languages");
});

test("module presentation discovers conventional strings and preserves literal values", async () => {
    const module = {
        id: "example",
        name: "module.example.name",
        summary: "Literal summary",
    };
    let requestedStringsBaseUrl;
    await localizeModulePresentation(
        module,
        { locale: "en", translate: () => "" },
        async (_baseI18n, stringsBaseUrl) => {
            requestedStringsBaseUrl = stringsBaseUrl;
            return { locale: "en", translate: () => "Localized name" };
        },
    );
    assert.equal(requestedStringsBaseUrl, "/static/modules/example/languages");
    assert.equal(module.localizedPresentation.name, "Localized name");
    assert.equal(module.localizedPresentation.summary, "Literal summary");
});

test("module presentation respects catalog suppression of unavailable strings", async () => {
    const module = {
        id: "incomplete",
        name: "module.incomplete.name",
        ui: {},
    };
    let requestedStringsBaseUrl = "not-called";
    await assert.rejects(
        localizeModulePresentation(
            module,
            {
                locale: "en",
                translate: (key) => {
                    throw Object.assign(new Error("missing_translation"), {
                        code: "missing_translation",
                        key,
                    });
                },
            },
            async (baseI18n, stringsBaseUrl) => {
                requestedStringsBaseUrl = stringsBaseUrl;
                return baseI18n;
            },
        ),
        { code: "missing_translation", key: "module.incomplete.name" },
    );
    assert.equal(requestedStringsBaseUrl, undefined);
});
