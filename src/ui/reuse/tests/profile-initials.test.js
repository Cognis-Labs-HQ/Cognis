import test from "node:test";
import assert from "node:assert/strict";
import { buildProfileInitialImage } from "../profile-initials.js";

test("initial images preserve graphemes, ignore handle annotations and escape untrusted text", () => {
    const image = (label) =>
        buildProfileInitialImage({ label, colorSeed: "@admin" });
    assert.match(image("admin (@admin)"), />A<\/text>/);
    assert.match(image("👩🏽‍🎨_Studio"), />👩🏽‍🎨S<\/text>/);
    assert.match(image("A. B. C."), />AB<\/text>/);
    assert.doesNotMatch(image('"><script>alert(1)</script>'), /<script>/);
    assert.match(image("<test>"), />&lt;<\/text>/);
    assert.equal(
        image("admin"),
        buildProfileInitialImage({ label: "admin", colorSeed: "admin" }),
    );
});
