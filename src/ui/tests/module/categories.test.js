import test from "node:test";
import assert from "node:assert/strict";
import {
    applyModuleFilterSelection,
    createModuleFilters,
    categoryCounts,
    moduleCategories,
    filterModules,
} from "../../app/modules/filters.js";
import { localizeModulePresentation } from "../../app/modules/presentation.js";

test("hyphenated module IDs select the same category in every locale with one bundle lookup", async () => {
    const module = { categories: ["module.jitsi-meet.category.communication"] };
    const locales = [];
    await localizeModulePresentation(
        module,
        { locale: "de" },
        async ({ locale }) => {
            locales.push(locale);
            return { t: () => "Kommunikation" };
        },
    );
    assert.deepEqual(locales, ["de"]);
    assert.deepEqual(moduleCategories(module), ["communication"]);
    const filters = createModuleFilters();
    applyModuleFilterSelection(filters, { storeCategory: "communication" });
    assert.deepEqual(filterModules([module], filters), [module]);
});

test("generic translation keys never infer a category from the label", async () => {
    const module = { categories: ["module.example.category"] };
    const locales = [];
    await localizeModulePresentation(
        module,
        { locale: "de" },
        async ({ locale }) => {
            locales.push(locale);
            return { t: () => "Audio" };
        },
    );
    assert.deepEqual(locales, ["de"]);
    assert.deepEqual(moduleCategories(module), ["other"]);
});

test("category filters use the shared taxonomy, count modules once and ignore free-form tags", () => {
    const modules = [
        {
            categories: ["module.one.category.education", "Education"],
            tags: ["one", "video"],
        },
        { categories: ["Education", "productivity", "security"] },
        {
            categories: ["module.voice-synth.category.audio"],
            localizedPresentation: { categories: ["Audio"] },
        },
        { categories: ["arbitrary"], tags: ["education"] },
        { categories: ["education"], template: true },
    ];
    assert.deepEqual(moduleCategories(modules[1]), [
        "education",
        "productivity",
    ]);
    const filters = createModuleFilters();
    const options = categoryCounts(modules, filters, {
        locale: "en",
        t: (key) => key.split(".").at(-1),
    });
    assert.deepEqual(
        options.map(({ id, count }) => [id, count]),
        [
            ["audio", 1],
            ["education", 2],
            ["other", 1],
            ["productivity", 1],
        ],
    );
    assert.equal(
        applyModuleFilterSelection(filters, { storeCategory: "video" }),
        false,
    );
    applyModuleFilterSelection(filters, { storeCategory: "education" });
    assert.deepEqual(filterModules(modules, filters), modules.slice(0, 2));
});
