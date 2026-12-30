import assert from "node:assert/strict";
import test from "node:test";
import { splitFileSize, parseFileSize } from "../file-size.js";

test("file size controls preserve exact storage units", () => {
    for (const bytes of [
        1,
        1024,
        1073741824,
        5368709120,
        Number.MAX_SAFE_INTEGER,
    ]) {
        const { value, unit } = splitFileSize(bytes);
        assert.equal(parseFileSize(value, unit), bytes);
    }
    assert.deepEqual(splitFileSize(5368709120), { value: 5, unit: "GiB" });
    assert.equal(parseFileSize("1.5", "GiB", "MiB"), 1536);
    assert.equal(parseFileSize("1.5", "KiB"), 1536);
    for (const value of ["", 0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1])
        assert.equal(parseFileSize(value, "B"), null);
    assert.equal(parseFileSize(1, "unknown"), null);
});
