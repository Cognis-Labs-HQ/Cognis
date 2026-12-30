import assert from "node:assert/strict";
import test from "node:test";
import { popupFixture } from "./dom-fixture.js";

test("registered search categories keep independent filters when their translated labels coincide", async (context) => {
    const { importModule, document } = await popupFixture(context);
    const { search, filterLocalGroupsIncrementally, mergeSearchGroups } =
        await importModule("search-util/matching.js");
    const { renderGroupedResults } = await importModule(
        "search-util/results.js",
    );
    const release = search.registerAvenue("catalog", {
        id: "catalog",
        categoryId: "catalog",
        stageId: "component-indexes",
        provider: ({ i18n }) =>
            ["recent", "archived"].map((category) => ({
                category,
                categoryLabel: i18n.translate(category),
                items: [{ id: category, label: "Record " + category }],
            })),
    });
    context.after(release);
    const results = document.createElement("div");
    const filters = document.createElement("div");
    async function render(translate) {
        const groups = [];
        await filterLocalGroupsIncrementally(
            [
                {
                    category: "recent",
                    items: [{ id: "other", label: "Record other" }],
                },
            ],
            "Record",
            { i18n: { translate } },
            (partial) => groups.push(...partial),
        );
        const merged = mergeSearchGroups(groups);
        assert.deepEqual(
            Array.from(merged, (group) => group.category),
            ["recent", "archived"],
        );
        renderGroupedResults(
            results,
            merged,
            () => {},
            () => {},
            filters,
        );
    }
    await render(() => "記録");
    assert.deepEqual(
        Array.from(filters.children, (button) => button.textContent),
        ["記録", "記録"],
    );
    assert.equal(results.querySelectorAll("h3").length, 2);
    filters.lastElementChild.click();
    assert.equal(results.querySelectorAll("li").length, 1);
    assert.equal(results.querySelector("li").textContent, "Record archived");
    await render((key) => (key === "archived" ? "Archiv" : "Aktuell"));
    assert.equal(results.querySelector("h3").textContent, "Archiv");
    assert.equal(filters.lastElementChild.getAttribute("aria-pressed"), "true");
});

test("unlabelled results never expose a category identifier", async (context) => {
    const { document, importModule } = await popupFixture(context);
    const { renderGroupedResults } = await importModule(
        "search-util/results.js",
    );
    const results = document.createElement("section");
    const filters = document.createElement("nav");
    renderGroupedResults(
        results,
        [{ category: "private-index", items: [{ label: "Result" }] }],
        () => {},
        () => {},
        filters,
    );
    assert.equal(results.textContent, "Result");
    assert.equal(filters.textContent, "");
});
