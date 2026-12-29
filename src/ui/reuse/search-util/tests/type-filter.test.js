import assert from "node:assert/strict";
import test from "node:test";
import { normalizeApiGroup } from "../api-results.js";
import { buildSearchUrl, filterSearchGroupsForType } from "../matching.js";

test("singular user filter requests the users API result type", () => {
    assert.equal(
        buildSearchUrl("/api/v1/search", "ali", "user"),
        "/api/v1/search?q=ali&type=users",
    );
});

test("user filter excludes unrelated registered result categories", () => {
    const groups = [
        {
            category: "Users",
            items: [{ id: "alice", label: "Alice", resultClass: "text" }],
        },
        {
            category: "Pages",
            items: [{ id: "settings", label: "Settings", resultClass: "page" }],
        },
        {
            category: "Results",
            items: [{ id: "bob", label: "Bob", resultClass: "user" }],
        },
    ];

    assert.deepEqual(filterSearchGroupsForType(groups, "user"), [
        groups[0],
        { ...groups[2], items: [groups[2].items[0]] },
    ]);
});

test("server category keys localize labels without changing type filters", () => {
    const group = normalizeApiGroup(
        {
            category: "Users",
            categoryLabelKey: "ui.reuse.users",
            items: [{ id: "alice", label: "Alice" }],
        },
        {
            t(key) {
                assert.equal(key, "ui.reuse.users");
                return "ユーザー";
            },
        },
    );
    assert.equal(group.categoryLabel, "ユーザー");
    assert.equal(group.category, "Users");
    assert.deepEqual(filterSearchGroupsForType([group], "user"), [group]);
});
