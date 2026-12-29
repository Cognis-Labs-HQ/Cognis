import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_LOCALE } from "../../ui/reuse/locale-policy.js";
import {
    loadingMessagesFromXml,
    emergencyMessagesFromXml,
} from "../reuse/loading-messages.mjs";

const xml = readFileSync(
    new URL(
        `../../ui/languages/${DEFAULT_LOCALE}/strings.xml`,
        import.meta.url,
    ),
    "utf8",
);
test("eager loading copy matches English XML; regenerate with sync-loading-messages.mjs", () => {
    const bundle = JSON.parse(
        readFileSync(
            new URL("../../ui/languages/loading.json", import.meta.url),
            "utf8",
        ),
    );
    assert.deepEqual(bundle, loadingMessagesFromXml(xml));
});
test("eager loading extraction rejects absent or empty English fallback keys", () => {
    assert.throws(() => loadingMessagesFromXml(""), /Missing translation/);
    assert.throws(
        () =>
            loadingMessagesFromXml(
                xml.replace(
                    /(<string name="ui.reuse.loading_joke_1">)[^<]*/,
                    "$1 ",
                ),
            ),
        /Missing translation/,
    );
});

test("emergency messages match the default translation catalog", () => {
    const bundle = JSON.parse(
        readFileSync(
            new URL("../../ui/languages/runtime-error.json", import.meta.url),
            "utf8",
        ),
    );
    assert.deepEqual(bundle, emergencyMessagesFromXml(xml));
});
