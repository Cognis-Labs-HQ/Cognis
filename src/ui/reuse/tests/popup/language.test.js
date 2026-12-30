import test from "node:test";
import assert from "node:assert/strict";
import { popupFixture } from "./dom-fixture.js";
import { bundledStrings } from "../../bundled-strings.js";
import { selectUiLanguage } from "../../ui-language-state.js";
import { installI18nEnvironment } from "../../../../tooling/reuse/i18n-environment.js";
import { renderHorizontalCarousel } from "../../horizontal-carousel.js";
import { renderSecretVisibilityField } from "../../secret-visibility-toggle.js";

test("shared controls follow display changes without a network request", async (context) => {
    const { storage, requests } = installI18nEnvironment(() =>
        assert.fail("Unexpected request"),
    );
    storage.set("cognis_language_priority", JSON.stringify(["en", "ja", "de"]));
    const fixture = await popupFixture(
        context,
        undefined,
        new Map(),
        bundledStrings,
    );
    globalThis.document = fixture.document;
    for (const locale of ["ja", "de"]) {
        const undo = selectUiLanguage(locale);
        const strings = bundledStrings([locale]);
        const popup = await fixture.open();
        assert.equal(
            popup.overlay
                .querySelector('[data-popup-action="close"]')
                .getAttribute("aria-label"),
            strings.translate("ui.reuse.close"),
        );
        const root = fixture.document.createElement("div");
        root.innerHTML =
            renderHorizontalCarousel({ id: "items", label: "", items: [] }) +
            renderSecretVisibilityField({ id: "secret", value: "" });
        assert.equal(
            root
                .querySelector("[data-carousel-add]")
                .getAttribute("aria-label"),
            strings.translate("ui.reuse.add"),
        );
        assert.equal(
            root
                .querySelector("[data-secret-visibility-toggle]")
                .getAttribute("aria-label"),
            strings.translate("ui.reuse.toggle_secret_visibility"),
        );
        popup.dismiss();
        await popup.result;
        undo();
    }
    assert.equal(requests.length, 0);
});
