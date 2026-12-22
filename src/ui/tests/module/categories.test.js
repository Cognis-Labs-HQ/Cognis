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

test("legacy category keys stay in the same filter across display languages", async () => {
    const module = { categories: ["module.example.category"] };
    await localizeModulePresentation(
        module,
        { locale: "de" },
        async ({ locale }) => ({
            t: () => (locale === "de" ? "Lernen" : "Learning"),
        }),
    );
    assert.deepEqual(module.localizedPresentation.categories, ["Lernen"]);
    assert.deepEqual(moduleCategories(module), ["education"]);
});

test("category filters use the shared taxonomy, count modules once and ignore free-form tags", () => {
    const modules = [
        {
            categories: ["module.one.category.education", "Education"],
            tags: ["one", "video"],
        },
        { categories: ["Education", "productivity", "security"] },
        {
            categories: ["module.voice.category"],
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
