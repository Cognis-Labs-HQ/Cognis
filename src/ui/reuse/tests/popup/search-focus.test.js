import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { popupFixture } from "./dom-fixture.js";

for (const modifier of ["ctrlKey", "metaKey"]) {
    test(
        modifier +
            "+F gives search keyboard ownership until Escape restores the popup",
        async (context) => {
            const fixture = await popupFixture(context);
            const { window, document } = fixture;
            fixture.ctx.flowExists = () => false;
            const { createSearchBar } = await fixture.importModule(
                "search-util/popup.js",
            );
            const catalog = new window.DOMParser().parseFromString(
                readFileSync(
                    new URL(
                        "../../../languages/ja/strings.xml",
                        import.meta.url,
                    ),
                    "utf8",
                ),
                "application/xml",
            );
            document.body.append(
                createSearchBar({
                    i18n: {
                        translate: (key) =>
                            catalog.querySelector(`string[name="${key}"]`)
                                .textContent,
                    },
                    endpoint: "/api/v1/search",
                }),
            );
            const popup = await fixture.open();
            const field = popup.overlay.querySelector("input");
            field.focus();
            const shortcut = () => {
                const event = new window.KeyboardEvent("keydown", {
                    key: "f",
                    [modifier]: true,
                    bubbles: true,
                    cancelable: true,
                });
                document.activeElement.dispatchEvent(event);
                assert.equal(event.defaultPrevented, true);
            };
            shortcut();
            await new Promise((resolve) =>
                window.requestAnimationFrame(resolve),
            );
            const input = document.querySelector(".search-popup-input");
            assert.ok(input);
            assert.equal(
                document
                    .querySelector(".search-popup-close")
                    .getAttribute("aria-label"),
                "検索を閉じる",
            );
            assert.match(
                document.querySelector(".search-popup-overlay").textContent,
                /正規表現/,
            );
            assert.equal(document.activeElement, input);
            assert.equal(fixture.key("Tab", true).defaultPrevented, true);
            assert.ok(
                input
                    .closest(".search-popup-overlay")
                    .contains(document.activeElement),
            );
            assert.notEqual(document.activeElement, input);
            assert.equal(fixture.key("Tab").defaultPrevented, true);
            assert.equal(document.activeElement, input);
            input.value = "search text";
            shortcut();
            assert.equal(input.selectionEnd, input.value.length);
            fixture.key("Enter");
            assert.notEqual(popup.overlay.inert, true);
            field.focus();
            assert.equal(document.activeElement, input);
            fixture.key("Escape");
            assert.equal(document.activeElement, field);
            assert.equal(field.value, "Initial");
            shortcut();
            const reopened = document.activeElement;
            assert.ok(reopened.matches(".search-popup-input"));
            assert.notEqual(reopened, input);
            fixture.key("Escape");
            assert.equal(document.activeElement, field);
            await popup.dismiss();
        },
    );
}
