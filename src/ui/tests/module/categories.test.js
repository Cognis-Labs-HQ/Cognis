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
            return { translate: () => "Kommunikation" };
        },
    );
    assert.deepEqual(locales, ["de"]);
    assert.deepEqual(
        [...moduleCategories(module)],
        [["communication", "Kommunikation"]],
    );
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
            return { translate: () => "Audio" };
        },
    );
    assert.deepEqual(locales, ["de"]);
    assert.deepEqual(
        [...moduleCategories(module)],
        [["module.example.category", "Audio"]],
    );
});

test("manifest categories share counts across namespaces and keep catalog translations", () => {
    const modules = [
        {
            catalogPresentation: {
                categories: ["module.one.category.science", "Science"],
            },
            localizedPresentation: { categories: ["Wissenschaft", "Science"] },
            tags: ["video"],
        },
        {
            categories: ["module.two.category.science", "Design", "Legacy"],
            localizedPresentation: {
                categories: ["Wissenschaft", "Design", "Legacy"],
            },
        },
        { categories: ["All"], tags: ["Science"] },
        { categories: ["Science"], template: true },
    ];
    const filters = createModuleFilters();
    assert.deepEqual(categoryCounts(modules, filters, { locale: "de" }), [
        { id: "all", label: "All", count: 1 },
        { id: "design", label: "Design", count: 1 },
        { id: "science", label: "Wissenschaft", count: 2 },
    ]);
    applyModuleFilterSelection(filters, { storeCategory: "science" });
    assert.deepEqual(filterModules(modules, filters), modules.slice(0, 2));
    applyModuleFilterSelection(filters, { storeCategory: "" });
    applyModuleFilterSelection(filters, { storeCategory: "all" });
    assert.deepEqual(filterModules(modules, filters), [modules[2]]);
});
