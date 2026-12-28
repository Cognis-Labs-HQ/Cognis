import test from "node:test";
import assert from "node:assert/strict";
import { buildProfileInitialImage } from "../profile-initials.js";

test("initial images preserve graphemes, ignore handle annotations and escape untrusted text", () => {
    const image = (label) =>
        buildProfileInitialImage({ label, colorSeed: "@admin" });
    assert.match(image("admin (@admin)"), />A<\/text>/);
    assert.match(image("👩🏽‍🎨_Studio"), />👩🏽‍🎨S<\/text>/);
    assert.match(image("A. B. C."), />AB<\/text>/);
    for (const tag of ["script", "SCRIPT"]) {
        const output = image(`"><${tag}>alert(1)</${tag}>`);
        assert.ok(
            output.includes(
                `aria-label="&quot;&gt;&lt;${tag}&gt;alert(1)&lt;/${tag}&gt;"`,
            ),
        );
        assert.ok(output.endsWith('<text x="16" y="16">&quot;</text></svg>'));
    }
    assert.match(image("<test>"), />&lt;<\/text>/);
    assert.equal(
        image("admin"),
        buildProfileInitialImage({ label: "admin", colorSeed: "admin" }),
    );
});
