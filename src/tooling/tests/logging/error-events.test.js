import assert from "node:assert/strict";
import test from "node:test";
import examples from "./fixtures/error-events.json" with { type: "json" };
import {
    addedEvents,
    errorLogEvents,
} from "../../../../.github/actions/diagnostic-review/events.mjs";

test("identifies literal prose across supported error logging forms", () => {
    for (const [source, message] of examples.rejected)
        assert.deepEqual(errorLogEvents(source), [{ line: 1, message }]);
});

test("accepts diagnostic identifiers, runtime values, and unrelated strings", () => {
    for (const source of examples.accepted)
        assert.deepEqual(errorLogEvents(source), [], source);
});

test("existing debt does not hide an additional copy or a new message", () => {
    const existing = { line: 3, message: "Old prose" };
    const moved = { ...existing, line: 8 };
    const duplicate = { ...existing, line: 9 };
    const introduced = { line: 14, message: "New prose" };
    assert.deepEqual(addedEvents([existing], [moved, duplicate, introduced]), [
        duplicate,
        introduced,
    ]);
});
