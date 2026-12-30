import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { createTransferTables } from "../transfer-tables.js";

test("independent transfer pairs isolate gestures, focus and cancellation on a shared root", (context) => {
    const { window } = new JSDOM("<main></main>");
    context.after(() => window.close());
    const root = window.document.querySelector("main");
    const catalog = [
        { id: "a", label: "First" },
        { id: "b", label: "Second" },
    ];
    function pair(name) {
        const availableId = name + "-available";
        const activeId = name + "-active";
        for (const id of [availableId, activeId]) {
            const table = window.document.createElement("table");
            table.id = id;
            root.append(table);
        }
        const changes = [];
        const controller = new window.AbortController();
        const render = createTransferTables(root, {
            availableId,
            activeId,
            signal: controller.signal,
            onChange(next) {
                changes.push(next);
                render(catalog, next);
            },
        });
        render(catalog, ["a"]);
        return {
            controller,
            changes,
            render,
            available: root.querySelector("#" + availableId),
            active: root.querySelector("#" + activeId),
        };
    }
    function drag(node, type) {
        const event = new window.Event(type, {
            bubbles: true,
            cancelable: true,
        });
        node.dispatchEvent(event);
        return event.defaultPrevented;
    }

    const first = pair("first");
    const second = pair("second");
    const source = first.available.querySelector("tr");
    drag(source, "dragstart");
    assert.equal(drag(second.active.querySelector("tr"), "dragover"), false);
    assert.equal(drag(first.active.querySelector("tr"), "dragover"), true);
    assert.ok(first.active.querySelector(".drop-target-before"));
    second.render(catalog, ["a"]);
    assert.ok(first.active.querySelector(".drop-target-before"));
    first.render(catalog, ["a"]);
    assert.equal(source.classList.contains("language-row-dragging"), false);
    assert.equal(drag(first.active, "drop"), false);
    assert.deepEqual(first.changes, []);

    first.controller.abort();
    const enter = () =>
        new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true });
    first.available.querySelector("tr").dispatchEvent(enter());
    assert.deepEqual(first.changes, []);
    second.available.querySelector("tr").dispatchEvent(enter());
    assert.deepEqual(second.changes, [["a", "b"]]);
    assert.equal(
        window.document.activeElement,
        second.active.querySelector('[data-transfer-id="b"]'),
    );
    drag(second.active.querySelector("tr"), "dragstart");
    assert.equal(
        drag(second.available.querySelector("[data-drop-placeholder]"), "drop"),
        true,
    );
    assert.deepEqual(second.changes, [["a", "b"], ["b"]]);
    second.controller.abort();
});
